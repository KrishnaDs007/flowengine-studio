require('reflect-metadata');

const assert = require('node:assert/strict');
const { after, before, test } = require('node:test');
const { Body, Controller, Module, Post } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const { IsString } = require('class-validator');
const request = require('supertest');
const { AppModule } = require('../dist/app.module.js');

class ValidationBody {}
IsString()(ValidationBody.prototype, 'name');

class ValidationController {
  create(body) {
    return { name: body.name };
  }
}

const route = ValidationController.prototype;
Reflect.defineMetadata('design:paramtypes', [ValidationBody], route, 'create');
Body()(route, 'create', 0);
Post()(route, 'create', Object.getOwnPropertyDescriptor(route, 'create'));
Controller('test/validation')(ValidationController);

class ValidationTestModule {}
Module({
  imports: [AppModule],
  controllers: [ValidationController],
})(ValidationTestModule);

let app;

before(async () => {
  app = await NestFactory.create(ValidationTestModule, { logger: false });
  await app.init();
});

after(async () => {
  await app?.close();
});

test('accepts a body that matches the DTO', async () => {
  await request(app.getHttpServer())
    .post('/test/validation')
    .send({ name: 'example' })
    .expect(201, { name: 'example' });
});

test('rejects invalid and undeclared fields with a correlated error', async () => {
  for (const body of [
    {},
    { name: 123 },
    { name: 'example', extra: 'private' },
  ]) {
    const response = await request(app.getHttpServer())
      .post('/test/validation')
      .send(body)
      .expect(400);

    const requestId = response.headers['x-request-id'];
    assert.ok(requestId);
    assert.deepEqual(response.body, {
      code: 'HTTP_400',
      message: 'Bad Request',
      requestId,
    });
  }
});
