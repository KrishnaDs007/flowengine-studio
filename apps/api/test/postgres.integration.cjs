const assert = require('node:assert/strict');
const { createHash, randomUUID } = require('node:crypto');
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

test(
  'rotates the previous browser session atomically after login',
  { skip: process.env.FLOWENGINE_TEST_POSTGRES !== '1' },
  async () => {
    const app = await createApi({ logger: false });
    const postgres = app.get(PostgresService);
    const database = new Client({ connectionString: process.env.DATABASE_URL });
    const hash = (token) => createHash('sha256').update(token).digest('hex');
    const tokenFromCookie = (cookie) => {
      const token = /^__Host-flowengine-session=([A-Za-z0-9_-]{43});/.exec(
        cookie,
      )?.[1];
      assert.ok(token);
      return token;
    };
    let previousUser;
    let verifiedUser;
    try {
      await app.init();
      await database.connect();
      previousUser = (
        await database.query('INSERT INTO users DEFAULT VALUES RETURNING id')
      ).rows[0].id;
      verifiedUser = (
        await database.query('INSERT INTO users DEFAULT VALUES RETURNING id')
      ).rows[0].id;
      const issuer = app.get(SessionIssuanceService);
      const previous = tokenFromCookie(
        await issuer.issueForVerifiedUser(previousUser),
      );
      const other = tokenFromCookie(
        await issuer.issueForVerifiedUser(previousUser),
      );

      await assert.rejects(
        postgres.createSession(verifiedUser, hash(other), hash(previous)),
        { code: '23505' },
      );
      assert.equal(
        await postgres.findActiveSessionUser(hash(previous)),
        previousUser,
      );

      const replacement = tokenFromCookie(
        await issuer.issueForVerifiedUser(verifiedUser, previous),
      );
      assert.notEqual(replacement, previous);
      assert.equal(await postgres.findActiveSessionUser(hash(previous)), null);
      assert.equal(
        await postgres.findActiveSessionUser(hash(replacement)),
        verifiedUser,
      );
      assert.equal(
        await postgres.findActiveSessionUser(hash(other)),
        previousUser,
      );
    } finally {
      try {
        const users = [previousUser, verifiedUser].filter(Boolean);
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
        await Promise.all([database.end(), app.close()]);
      }
    }
  },
);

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
  'concurrent enrollment creates one user and identity with no workspace grants',
  { skip: process.env.FLOWENGINE_TEST_POSTGRES !== '1' },
  async () => {
    const app = await createApi({ logger: false });
    const postgres = app.get(PostgresService);
    const database = new Client({ connectionString: process.env.DATABASE_URL });
    const issuer = 'https://issuer.example';
    const subject = randomUUID();
    let userId;
    try {
      await app.init();
      await database.connect();
      const before = await database.query(
        'SELECT count(*)::int AS count FROM users',
      );
      const enrolled = await Promise.all(
        Array.from({ length: 8 }, () =>
          postgres.findOrEnrollIdentityUser(issuer, subject),
        ),
      );
      userId = enrolled[0];
      assert.ok(userId);
      assert.ok(enrolled.every((id) => id === userId));
      assert.equal(
        await postgres.findOrEnrollIdentityUser(issuer, subject),
        userId,
      );
      const after = await database.query(
        'SELECT count(*)::int AS count FROM users',
      );
      assert.equal(after.rows[0].count, before.rows[0].count + 1);
      const { rows } = await database.query(
        `SELECT (SELECT count(*)::int FROM identities WHERE user_id = $1) AS identities,
                (SELECT count(*)::int FROM organization_memberships WHERE user_id = $1) AS memberships,
                (SELECT count(*)::int FROM workspace_memberships WHERE user_id = $1) AS grants`,
        [userId],
      );
      assert.deepEqual(rows, [{ identities: 1, memberships: 0, grants: 0 }]);
    } finally {
      try {
        if (userId) {
          await database.query('DELETE FROM identities WHERE user_id = $1', [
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

test(
  'issues sessions, revokes only the logged-out session and rejects expired sessions in PostgreSQL',
  { skip: process.env.FLOWENGINE_TEST_POSTGRES !== '1' },
  async () => {
    const app = await createApi({ logger: false });
    const postgres = app.get(PostgresService);
    const database = new Client({ connectionString: process.env.DATABASE_URL });
    const originalOrigin = process.env.WEB_ORIGIN;
    const origin = 'https://studio.example';
    process.env.WEB_ORIGIN = origin;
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

      const secondCookie = await app
        .get(SessionIssuanceService)
        .issueForVerifiedUser(userId);
      const secondToken =
        /^__Host-flowengine-session=([A-Za-z0-9_-]{43});/.exec(
          secondCookie,
        )?.[1];
      assert.ok(secondToken);
      const secondHash = createHash('sha256').update(secondToken).digest('hex');
      const logout = await request(app.getHttpServer())
        .post('/api/v1/auth/logout')
        .set('Origin', origin)
        .set('Cookie', cookie.split(';')[0])
        .expect(204);
      assert.match(logout.headers['set-cookie'][0], /Max-Age=0$/);
      assert.equal(await postgres.findActiveSessionUser(tokenHash), null);
      assert.equal(await postgres.findActiveSessionUser(secondHash), userId);

      await database.query(
        "UPDATE sessions SET expires_at = now() - interval '1 hour' WHERE token_hash = $1",
        [secondHash],
      );
      assert.equal(await postgres.findActiveSessionUser(secondHash), null);
    } finally {
      if (originalOrigin === undefined) delete process.env.WEB_ORIGIN;
      else process.env.WEB_ORIGIN = originalOrigin;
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
