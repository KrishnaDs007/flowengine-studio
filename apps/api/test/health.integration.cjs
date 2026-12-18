require('reflect-metadata');

const { after, before, test } = require('node:test');
const { NestFactory } = require('@nestjs/core');
const request = require('supertest');
const { AppModule } = require('../dist/app.module.js');

let app;

before(async () => {
  app = await NestFactory.create(AppModule, { logger: false });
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

test('POST /health returns HTTP 404', async () => {
  await request(app.getHttpServer()).post('/health').expect(404);
});
