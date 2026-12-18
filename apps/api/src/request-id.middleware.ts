import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

export function ensureRequestId(response: ServerResponse): string {
  const existingId = response.getHeader('X-Request-Id');
  if (typeof existingId === 'string') {
    return existingId;
  }

  const requestId = randomUUID();
  response.setHeader('X-Request-Id', requestId);
  return requestId;
}

export function requestIdMiddleware(
  _request: IncomingMessage,
  response: ServerResponse,
  next: () => void,
): void {
  ensureRequestId(response);
  next();
}
