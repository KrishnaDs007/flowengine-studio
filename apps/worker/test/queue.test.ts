import { afterEach, describe, expect, it, vi } from 'vitest';
import { getRedisConnection } from '../src/queue';

afterEach(() => vi.unstubAllEnvs());

describe('getRedisConnection', () => {
  it('uses the local Redis defaults when REDIS_URL is unset', () => {
    vi.stubEnv('REDIS_URL', undefined);

    expect(getRedisConnection()).toEqual({
      host: '127.0.0.1',
      port: 6379,
      db: 0,
      username: undefined,
      password: undefined,
      tls: undefined,
    });
  });

  it('parses a TLS connection with IPv6, credentials and a database', () => {
    vi.stubEnv('REDIS_URL', 'rediss://operator:sample%3Avalue@[::1]:6380/2');

    expect(getRedisConnection()).toEqual({
      host: '::1',
      port: 6380,
      db: 2,
      username: 'operator',
      password: 'sample:value',
      tls: {},
    });
  });

  it.each([
    'http://localhost',
    'redis://127.0.0.1:0',
    'redis://127.0.0.1/invalid',
    'redis://127.0.0.1/0?unexpected=1',
    'redis://operator:sample%ZZ@localhost',
  ])('rejects an invalid URL (%s) without including it in the error', (url) => {
    vi.stubEnv('REDIS_URL', url);

    expect(() => getRedisConnection()).toThrow(
      /^REDIS_URL must be a valid redis:\/\/ or rediss:\/\/ URL\.$/,
    );
  });
});
