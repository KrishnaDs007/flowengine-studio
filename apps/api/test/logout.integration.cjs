const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { after, before, test } = require('node:test');
const request = require('supertest');
const { createApi } = require('../dist/create-api.js');
const { PostgresService } = require('../dist/postgres.service.js');

const path = '/api/v1/auth/logout';
const origin = 'https://studio.example';
const token = Buffer.alloc(32, 97).toString('base64url');
const tokenHash = createHash('sha256').update(token).digest('hex');
const cookie = `__Host-flowengine-session=${token}`;
const userId = '00000000-0000-4000-8000-000000000001';
const originalOrigin = process.env.WEB_ORIGIN;
let app;

before(async () => {
  process.env.WEB_ORIGIN = origin;
  app = await createApi({ logger: false });
  await app.init();
});

after(async () => {
  if (originalOrigin === undefined) delete process.env.WEB_ORIGIN;
  else process.env.WEB_ORIGIN = originalOrigin;
  await app?.close();
});

test('reports only the current authenticated user and disables caching', async (t) => {
  const lookup = t.mock.method(
    app.get(PostgresService),
    'findActiveSessionUser',
    async (hash) => (hash === tokenHash ? userId : null),
  );
  const session = () =>
    request(app.getHttpServer()).get('/api/v1/auth/session');
  await session().set('X-User-Id', userId).expect(401);
  assert.equal(lookup.mock.callCount(), 0);
  await session()
    .set('Cookie', cookie)
    .set('X-User-Id', 'untrusted')
    .expect('Cache-Control', 'no-store')
    .expect(200, { userId });
  assert.deepEqual(lookup.mock.calls[0].arguments, [tokenHash]);
});

test('revokes only the authenticated session and expires its cookie', async (t) => {
  const postgres = app.get(PostgresService);
  let active = true;
  t.mock.method(postgres, 'findActiveSessionUser', async (hash) =>
    active && hash === tokenHash ? userId : null,
  );
  const revoke = t.mock.method(postgres, 'revokeSession', async () => {
    active = false;
  });

  const response = await request(app.getHttpServer())
    .post(path)
    .set('Origin', origin)
    .set('Cookie', cookie)
    .expect(204)
    .expect('Cache-Control', 'no-store');
  assert.deepEqual(
    revoke.mock.calls.map((call) => call.arguments),
    [[userId, tokenHash]],
  );
  assert.deepEqual(response.headers['set-cookie'], [
    '__Host-flowengine-session=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0',
  ]);

  await request(app.getHttpServer())
    .post(path)
    .set('Origin', origin)
    .set('Cookie', cookie)
    .expect(401);
  assert.equal(revoke.mock.callCount(), 1);
  await request(app.getHttpServer())
    .get('/api/v1/auth/session')
    .set('Cookie', cookie)
    .expect(401);
});

test('blocks unauthenticated and cross-origin logout before revocation', async (t) => {
  const postgres = app.get(PostgresService);
  const lookup = t.mock.method(
    postgres,
    'findActiveSessionUser',
    async () => userId,
  );
  const revoke = t.mock.method(postgres, 'revokeSession', async () => {});
  const crossOrigin = await request(app.getHttpServer())
    .post(path)
    .set('Origin', 'https://untrusted.example')
    .set('Cookie', cookie)
    .expect(403);
  await request(app.getHttpServer())
    .post(path)
    .set('Origin', origin)
    .expect(401);
  assert.equal(crossOrigin.headers['set-cookie'], undefined);
  assert.equal(lookup.mock.callCount(), 0);
  assert.equal(revoke.mock.callCount(), 0);
});

test('keeps the cookie available for retry when revocation fails', async (t) => {
  const postgres = app.get(PostgresService);
  t.mock.method(postgres, 'findActiveSessionUser', async () => userId);
  t.mock.method(postgres, 'revokeSession', async () => {
    throw new Error('Database unavailable');
  });
  const response = await request(app.getHttpServer())
    .post(path)
    .set('Origin', origin)
    .set('Cookie', cookie)
    .expect(500);
  assert.equal(response.headers['set-cookie'], undefined);
});
