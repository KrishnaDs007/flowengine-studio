import { Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

const logger = new Logger('HttpRequest');

export function ensureRequestId(response: ServerResponse): string {
  const existingId = response.getHeader('X-Request-Id');
  if (typeof existingId === 'string') {
    return existingId;
  }

  const requestId = randomUUID();
  response.setHeader('X-Request-Id', requestId);
  return requestId;
}

export function httpRequestMiddleware(
  request: IncomingMessage,
  response: ServerResponse,
  next: () => void,
): void {
  const requestId = ensureRequestId(response);
  const startedAt = performance.now();

  response.once('finish', () => {
    logger.log({
      event: 'http.request.completed',
      requestId,
      method: request.method,
      statusCode: response.statusCode,
      durationMs: Math.round(performance.now() - startedAt),
    });
  });

  next();
}
