const assert = require('node:assert/strict');
const { after, before, test } = require('node:test');
const request = require('supertest');
const { createApi } = require('../dist/create-api.js');

let app;
const requestLogs = [];

before(async () => {
  app = await createApi({
    logger: {
      log(entry) {
        if (entry?.event === 'http.request.completed') requestLogs.push(entry);
      },
      error() {},
      warn() {},
    },
  });
  app.getHttpAdapter().get('/test/unexpected-error', () => {
    throw new Error('internal test detail');
  });
  await app.init();
});

after(async () => {
  await app?.close();
});

test('GET /health returns the API liveness response', async () => {
  await request(app.getHttpServer())
    .get('/health')
    .expect('Content-Type', /application\/json/)
    .expect(200, { status: 'ok' });
});

test('liveness is available only at the unversioned health path', async () => {
  await request(app.getHttpServer()).get('/api/health').expect(404);
  await request(app.getHttpServer()).get('/api/v1/health').expect(404);
});

test('requests receive distinct server-generated IDs', async () => {
  const suppliedId = 'client-supplied-id';
  const server = app.getHttpServer();
  const first = await request(server)
    .get('/health')
    .set('X-Request-Id', suppliedId)
    .expect(200);
  const second = await request(server).get('/missing').expect(404);
  const uuidV4 =
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

  assert.match(first.headers['x-request-id'], uuidV4);
  assert.match(second.headers['x-request-id'], uuidV4);
  assert.notEqual(first.headers['x-request-id'], suppliedId);
  assert.notEqual(
    first.headers['x-request-id'],
    second.headers['x-request-id'],
  );
});

test('POST /health returns HTTP 404', async () => {
  const response = await request(app.getHttpServer())
    .post('/health')
    .expect(404);
  assert.deepEqual(response.body, {
    code: 'HTTP_404',
    message: 'Not Found',
    requestId: response.headers['x-request-id'],
  });
});

test('malformed JSON returns a correlated HTTP 400 error', async () => {
  const response = await request(app.getHttpServer())
    .post('/health')
    .set('Content-Type', 'application/json')
    .send('{broken')
    .expect(400);

  assert.ok(response.headers['x-request-id']);
  assert.deepEqual(response.body, {
    code: 'HTTP_400',
    message: 'Bad Request',
    requestId: response.headers['x-request-id'],
  });
});

test('unexpected errors return a generic HTTP 500 response', async () => {
  const response = await request(app.getHttpServer())
    .get('/test/unexpected-error')
    .expect(500);

  assert.ok(response.headers['x-request-id']);
  assert.deepEqual(response.body, {
    code: 'HTTP_500',
    message: 'Internal Server Error',
    requestId: response.headers['x-request-id'],
  });
});

test('logs one correlated record for a malformed request without its contents', async () => {
  const response = await request(app.getHttpServer())
    .post('/health?token=private-query')
    .set('Authorization', 'Bearer private-header')
    .set('Content-Type', 'application/json')
    .send('{private-body')
    .expect(400);
  const requestId = response.headers['x-request-id'];
  const entries = requestLogs.filter((entry) => entry.requestId === requestId);

  assert.equal(entries.length, 1);
  assert.deepEqual(entries[0], {
    event: 'http.request.completed',
    requestId,
    method: 'POST',
    statusCode: 400,
    durationMs: entries[0].durationMs,
  });
  assert.ok(Number.isInteger(entries[0].durationMs));
  assert.ok(entries[0].durationMs >= 0);
});
