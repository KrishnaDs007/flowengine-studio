import 'reflect-metadata';
import {
  ConsoleLogger,
  type NestApplicationOptions,
  type Type,
  VersioningType,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { httpRequestMiddleware } from './http-request.middleware';

export async function createApi(
  options?: NestApplicationOptions,
  rootModule: Type<unknown> = AppModule,
) {
  const app = await NestFactory.create(rootModule, {
    logger: new ConsoleLogger({ json: true }),
    ...options,
  });
  app.use(httpRequestMiddleware);
  app.setGlobalPrefix('api', { exclude: ['health'] });
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  return app;
}
