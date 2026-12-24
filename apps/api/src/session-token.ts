import { createHash } from 'node:crypto';

export const sessionCookieName = '__Host-flowengine-session';
export const sessionCookieAttributes = 'Path=/; Secure; HttpOnly; SameSite=Lax';

export function readSessionToken(
  cookieHeader: string | undefined,
): string | null {
  const cookies = (cookieHeader ?? '')
    .split(';')
    .map((cookie) => cookie.trim())
    .filter((cookie) => cookie.startsWith(`${sessionCookieName}=`));
  const token = cookies[0]?.slice(sessionCookieName.length + 1);
  return cookies.length === 1 && token && /^[A-Za-z0-9_-]{43}$/.test(token)
    ? token
    : null;
}

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
