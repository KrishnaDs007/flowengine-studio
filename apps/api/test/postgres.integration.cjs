const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { test } = require('node:test');
const { Client } = require('pg');
const request = require('supertest');
const { createApi } = require('../dist/create-api.js');
const { PostgresService } = require('../dist/postgres.service.js');
const {
  SessionIssuanceService,
} = require('../dist/session-issuance.service.js');

const scope = {
  organizationId: '00000000-0000-0000-0000-000000000001',
  workspaceId: '00000000-0000-0000-0000-000000000002',
  userId: '00000000-0000-0000-0000-000000000003',
};

test('resolves the provider and keeps liveness available without a database URL', async () => {
  const connectionString = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;
  try {
    const app = await createApi({ logger: false });
    try {
      await app.init();
      await request(app.getHttpServer()).get('/health').expect(200);
      await assert.rejects(app.get(PostgresService).findWorkspaceGrant(scope), {
        message: 'DATABASE_URL is required for PostgreSQL access.',
      });
    } finally {
      await app.close();
    }
  } finally {
    if (connectionString !== undefined)
      process.env.DATABASE_URL = connectionString;
  }
});

test(
  'queries PostgreSQL through the provider and closes its pool with the app',
  { skip: process.env.FLOWENGINE_TEST_POSTGRES !== '1' },
  async () => {
    const app = await createApi({ logger: false });
    const postgres = app.get(PostgresService);
    try {
      await app.init();
      assert.equal(await postgres.findWorkspaceGrant(scope), null);
    } finally {
      await app.close();
    }
    await assert.rejects(postgres.findWorkspaceGrant(scope), /pool.*end/i);
  },
);

test(
  'issues sessions and rejects revoked and expired sessions in PostgreSQL',
  { skip: process.env.FLOWENGINE_TEST_POSTGRES !== '1' },
  async () => {
    const app = await createApi({ logger: false });
    const postgres = app.get(PostgresService);
    const database = new Client({ connectionString: process.env.DATABASE_URL });
    let userId;
    try {
      await app.init();
      await database.connect();
      const { rows } = await database.query(
        'INSERT INTO users DEFAULT VALUES RETURNING id',
      );
      userId = rows[0].id;
      const cookie = await app
        .get(SessionIssuanceService)
        .issueForVerifiedUser(userId);
      const token = /^__Host-flowengine-session=([A-Za-z0-9_-]{43});/.exec(
        cookie,
      )?.[1];
      assert.ok(token);
      const tokenHash = createHash('sha256').update(token).digest('hex');
      const { rows: sessions } = await database.query(
        'SELECT token_hash, created_at, expires_at FROM sessions WHERE user_id = $1',
        [userId],
      );
      assert.equal(sessions.length, 1);
      assert.equal(sessions[0].token_hash, tokenHash);
      assert.equal(
        sessions[0].expires_at - sessions[0].created_at,
        8 * 60 * 60 * 1000,
      );
      assert.ok(
        cookie.endsWith(`Expires=${sessions[0].expires_at.toUTCString()}`),
      );
      assert.equal(await postgres.findActiveSessionUser(tokenHash), userId);

      await database.query(
        'UPDATE sessions SET revoked_at = now() WHERE token_hash = $1',
        [tokenHash],
      );
      assert.equal(await postgres.findActiveSessionUser(tokenHash), null);

      await database.query(
        "UPDATE sessions SET revoked_at = NULL, expires_at = now() - interval '1 hour' WHERE token_hash = $1",
        [tokenHash],
      );
      assert.equal(await postgres.findActiveSessionUser(tokenHash), null);
    } finally {
      try {
        if (userId) {
          await database.query('DELETE FROM sessions WHERE user_id = $1', [
            userId,
          ]);
          await database.query('DELETE FROM users WHERE id = $1', [userId]);
        }
      } finally {
        await Promise.all([database.end(), app.close()]);
      }
    }
  },
);
