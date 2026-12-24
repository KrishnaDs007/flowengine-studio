import { createHash } from 'node:crypto';

export const sessionCookieName = '__Host-flowengine-session';

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
