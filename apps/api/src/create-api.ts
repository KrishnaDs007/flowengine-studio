import 'reflect-metadata';
import { ConsoleLogger, type NestApplicationOptions } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { httpRequestMiddleware } from './http-request.middleware';

export async function createApi(options?: NestApplicationOptions) {
  const app = await NestFactory.create(AppModule, {
    logger: new ConsoleLogger({ json: true }),
    ...options,
  });
  app.use(httpRequestMiddleware);
  return app;
}
