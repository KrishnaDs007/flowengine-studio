import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

function readApiPort(value: string | undefined): number {
  if (value === undefined) {
    return 4000;
  }

  const port = Number(value);
  if (value.length > 5 || /\D/.test(value) || port < 1 || port > 65535) {
    throw new Error('API_PORT must be an integer from 1 to 65535.');
  }

  return port;
}

async function bootstrap(): Promise<void> {
  const port = readApiPort(process.env.API_PORT);
  const app = await NestFactory.create(AppModule);
  await app.listen(port, '127.0.0.1');
}

void bootstrap().catch((error: unknown) => {
  console.error('API startup failed', error);
  process.exitCode = 1;
});
