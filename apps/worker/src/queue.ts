export const queueName = 'flowengine-execution';
export const smokeJobName = 'smoke';

export function getRedisConnection() {
  const value = process.env.REDIS_URL || 'redis://127.0.0.1:6379';

  try {
    const url = new URL(value);
    const database = url.pathname.slice(1);
    const db = Number(database);
    if (
      !['redis:', 'rediss:'].includes(url.protocol) ||
      !url.hostname ||
      url.port === '0' ||
      /\D/.test(database) ||
      !Number.isSafeInteger(db) ||
      url.search ||
      url.hash
    ) {
      throw new Error();
    }

    return {
      host: url.hostname.replace(/^\[|\]$/g, ''),
      port: Number(url.port || 6379),
      username: url.username ? decodeURIComponent(url.username) : undefined,
      password: url.password ? decodeURIComponent(url.password) : undefined,
      db,
      tls: url.protocol === 'rediss:' ? {} : undefined,
    };
  } catch {
    throw new Error('REDIS_URL must be a valid redis:// or rediss:// URL.');
  }
}
