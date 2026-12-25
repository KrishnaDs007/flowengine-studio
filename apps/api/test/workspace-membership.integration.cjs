const assert = require('node:assert/strict');
const { test } = require('node:test');
const { Client } = require('pg');
const request = require('supertest');
const { createApi } = require('../dist/create-api.js');
const { PostgresService } = require('../dist/postgres.service.js');
const {
  SessionIssuanceService,
} = require('../dist/session-issuance.service.js');

test(
  'grants and revokes workspace memberships with atomic, tenant-scoped audit events',
  { skip: process.env.FLOWENGINE_TEST_POSTGRES !== '1' },
  async (t) => {
    const previousOrigin = process.env.WEB_ORIGIN;
    const origin = 'https://studio.example';
    process.env.WEB_ORIGIN = origin;
    const app = await createApi({ logger: false });
    const database = new Client({ connectionString: process.env.DATABASE_URL });
    const users = [];
    const organizations = [];
    let workspace;

    try {
      await app.init();
      await database.connect();
      const id = async (sql, params) =>
        (await database.query(sql, params)).rows[0].id;
      for (let i = 0; i < 3; i++) {
        users.push(await id('INSERT INTO users DEFAULT VALUES RETURNING id'));
      }
      const [admin, target, outsider] = users;
      organizations.push(
        await id(
          "INSERT INTO organizations (name) VALUES ('Membership fixture') RETURNING id",
        ),
      );
      organizations.push(
        await id(
          "INSERT INTO organizations (name) VALUES ('Other tenant') RETURNING id",
        ),
      );
      const [organization, otherOrganization] = organizations;
      workspace = await id(
        "INSERT INTO workspaces (organization_id, name) VALUES ($1, 'Membership fixture') RETURNING id",
        [organization],
      );
      await database.query(
        'INSERT INTO organization_memberships (organization_id, user_id) VALUES ($1, $2), ($1, $3), ($4, $5)',
        [organization, admin, target, otherOrganization, outsider],
      );
      await database.query(
        "INSERT INTO workspace_memberships (organization_id, workspace_id, user_id, role) VALUES ($1, $2, $3, 'admin')",
        [organization, workspace, admin],
      );
      const session = app.get(SessionIssuanceService);
      const cookie = (await session.issueForVerifiedUser(admin)).split(';')[0];
      const targetCookie = (await session.issueForVerifiedUser(target)).split(
        ';',
      )[0];
      const path = (org) =>
        `/api/v1/organizations/${org}/workspaces/${workspace}/memberships`;
      const post = (org = organization, sessionCookie = cookie) =>
        request(app.getHttpServer())
          .post(path(org))
          .set('Origin', origin)
          .set('Cookie', sessionCookie);
      const remove = (org = organization) =>
        request(app.getHttpServer())
          .delete(`${path(org)}/${target}`)
          .set('Origin', origin)
          .set('Cookie', cookie);
      const grant = { userId: target, role: 'editor' };
      const postgres = app.get(PostgresService);
      const events = async () =>
        (
          await database.query(
            `SELECT actor_user_id, action, target_type, target_id, request_id
         FROM audit_events WHERE organization_id = $1 AND workspace_id = $2`,
            [organization, workspace],
          )
        ).rows;

      await post(otherOrganization).send(grant).expect(404);
      await post().send({ userId: outsider, role: 'editor' }).expect(404);
      await post()
        .send({ ...grant, role: 'unknown' })
        .expect(400);
      await request(app.getHttpServer())
        .post(path(organization))
        .set('Cookie', cookie)
        .send(grant)
        .expect(403);
      const failedAudit = t.mock.method(
        postgres,
        'appendWorkspaceAuditEvent',
        async () => {
          throw new Error('Audit write failed');
        },
      );
      try {
        await post().send(grant).expect(500);
      } finally {
        failedAudit.mock.restore();
      }
      const targetScope = {
        organizationId: organization,
        workspaceId: workspace,
        userId: target,
      };
      assert.equal(await postgres.findWorkspaceGrant(targetScope), null);
      assert.deepEqual(await events(), []);

      const granted = await post().send(grant).expect(201, grant);
      assert.equal(
        (await postgres.findWorkspaceGrant(targetScope)).role,
        'editor',
      );
      await post().send(grant).expect(409);
      await post(organization, targetCookie).send(grant).expect(403);
      await remove(otherOrganization).expect(404);
      const failedRevocationAudit = t.mock.method(
        postgres,
        'appendWorkspaceAuditEvent',
        async () => {
          throw new Error('Audit write failed');
        },
      );
      try {
        await remove().expect(500);
      } finally {
        failedRevocationAudit.mock.restore();
      }
      assert.equal(
        (await postgres.findWorkspaceGrant(targetScope)).role,
        'editor',
      );
      const revoked = await remove().expect(204);
      assert.equal(await postgres.findWorkspaceGrant(targetScope), null);
      await remove().expect(404);

      const expectedEvent = (action, res) => ({
        actor_user_id: admin,
        action,
        target_type: 'user',
        target_id: target,
        request_id: res.headers['x-request-id'],
      });
      assert.deepEqual(
        (await events()).sort((a, b) => a.action.localeCompare(b.action)),
        [
          expectedEvent('membership.granted', granted),
          expectedEvent('membership.revoked', revoked),
        ],
      );
    } finally {
      try {
        if (workspace) {
          await database.query(
            'DELETE FROM audit_events WHERE workspace_id = $1',
            [workspace],
          );
          await database.query(
            'DELETE FROM workspace_memberships WHERE workspace_id = $1',
            [workspace],
          );
          await database.query('DELETE FROM workspaces WHERE id = $1', [
            workspace,
          ]);
        }
        if (organizations.length) {
          await database.query(
            'DELETE FROM organization_memberships WHERE organization_id = ANY($1::uuid[])',
            [organizations],
          );
          await database.query(
            'DELETE FROM organizations WHERE id = ANY($1::uuid[])',
            [organizations],
          );
        }
        if (users.length) {
          await database.query(
            'DELETE FROM sessions WHERE user_id = ANY($1::uuid[])',
            [users],
          );
          await database.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [
            users,
          ]);
        }
      } finally {
        if (previousOrigin === undefined) delete process.env.WEB_ORIGIN;
        else process.env.WEB_ORIGIN = previousOrigin;
        await Promise.all([database.end(), app.close()]);
      }
    }
  },
);
