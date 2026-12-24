const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { after, before, test } = require('node:test');
const { Controller, Get, Module } = require('@nestjs/common');
const request = require('supertest');
const { AppModule } = require('../dist/app.module.js');
const { createApi } = require('../dist/create-api.js');
const { PostgresService } = require('../dist/postgres.service.js');
const {
  RequireWorkspacePermission,
} = require('../dist/workspace-permission.guard.js');
const { RequireSession } = require('../dist/session-authentication.guard.js');

const organizationId = '00000000-0000-4000-8000-000000000001';
const otherOrganizationId = '00000000-0000-4000-8000-000000000002';
const workspaceId = '00000000-0000-4000-8000-000000000003';
const userId = '00000000-0000-4000-8000-000000000004';
const scope = { organizationId, workspaceId, userId };
const path = (org, workspace) =>
  `/api/v1/test/orgs/${org}/workspaces/${workspace}/runs`;
const lookups = [];
const sessionLookups = [];
const token = Buffer.alloc(32, 97).toString('base64url');
const tokenHash = createHash('sha256').update(token).digest('hex');
const cookie = `__Host-flowengine-session=${token}`;
let grant;
let app;

class WorkspaceTestController {
  listRuns() {
    return { runs: [] };
  }

  session() {
    return { authenticated: true };
  }
}
const route = WorkspaceTestController.prototype;
const descriptor = Object.getOwnPropertyDescriptor(route, 'listRuns');
Get('runs')(route, 'listRuns', descriptor);
RequireWorkspacePermission('read-runs')(route, 'listRuns', descriptor);
const sessionDescriptor = Object.getOwnPropertyDescriptor(route, 'session');
Get('session')(route, 'session', sessionDescriptor);
RequireSession()(route, 'session', sessionDescriptor);
Controller('test/orgs/:organizationId/workspaces/:workspaceId')(
  WorkspaceTestController,
);

class WorkspaceTestModule {}
Module({
  imports: [AppModule],
  controllers: [WorkspaceTestController],
  providers: [
    {
      provide: PostgresService,
      useValue: {
        async findActiveSessionUser(hash) {
          sessionLookups.push(hash);
          return hash === tokenHash ? userId : null;
        },
        async findWorkspaceGrant(requestedScope) {
          lookups.push(requestedScope);
          return grant &&
            grant.organizationId === requestedScope.organizationId &&
            grant.workspaceId === requestedScope.workspaceId &&
            grant.userId === requestedScope.userId
            ? grant
            : null;
        },
      },
    },
  ],
})(WorkspaceTestModule);

before(async () => {
  app = await createApi({ logger: false }, WorkspaceTestModule);
  await app.init();
});

after(async () => {
  await app?.close();
});

test('rejects unauthenticated requests and ignores an asserted user header', async () => {
  const before = lookups.length;
  await request(app.getHttpServer())
    .get(path(organizationId, workspaceId))
    .set('X-User-Id', userId)
    .expect(401);
  assert.equal(lookups.length, before);
});

test('rejects malformed scope without querying workspace grants', async () => {
  const before = lookups.length;
  await request(app.getHttpServer())
    .get(path(organizationId, 'invalid'))
    .set('Cookie', cookie)
    .expect(400);
  assert.equal(lookups.length, before);
});

test('returns 404 for cross-tenant or missing grants', async () => {
  grant = { ...scope, role: 'operator' };
  await request(app.getHttpServer())
    .get(path(otherOrganizationId, workspaceId))
    .set('Cookie', cookie)
    .expect(404);
  assert.deepEqual(lookups.at(-1), {
    ...scope,
    organizationId: otherOrganizationId,
  });

  grant = null;
  await request(app.getHttpServer())
    .get(path(organizationId, workspaceId))
    .set('Cookie', cookie)
    .expect(404);
});

test('allows the matching role and denies an insufficient role', async () => {
  grant = { ...scope, role: 'editor' };
  await request(app.getHttpServer())
    .get(path(organizationId, workspaceId))
    .set('Cookie', cookie)
    .expect(403);
  grant = { ...scope, role: 'operator' };
  await request(app.getHttpServer())
    .get(path(organizationId, workspaceId))
    .set('Cookie', cookie)
    .expect(200, { runs: [] });
  assert.deepEqual(lookups.at(-1), scope);
});

test('rejects malformed and duplicate cookies before looking up a session', async () => {
  const before = sessionLookups.length;
  for (const value of [
    '__Host-flowengine-session=short',
    `${cookie}; ${cookie}`,
  ]) {
    await request(app.getHttpServer())
      .get(path(organizationId, workspaceId))
      .set('Cookie', value)
      .expect(401);
  }
  assert.equal(sessionLookups.length, before);
});

test('hashes the cookie and requires an active session on a session-only route', async () => {
  const url = path(organizationId, workspaceId).replace(/runs$/, 'session');
  const unknown = Buffer.alloc(32, 98).toString('base64url');
  await request(app.getHttpServer())
    .get(url)
    .set('Cookie', `__Host-flowengine-session=${unknown}`)
    .expect(401);
  await request(app.getHttpServer())
    .get(url)
    .set('Cookie', `other=1; ${cookie}`)
    .expect(200, { authenticated: true });
  assert.equal(sessionLookups.at(-1), tokenHash);
});
