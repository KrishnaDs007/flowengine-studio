import { Worker } from 'bullmq';
import { Pool } from 'pg';
import { consumeDraftTestJob } from './draft-test-consumer';
import { draftTestQueueName } from './draft-test-dispatch';
import { getRedisConnection } from './queue';

function start(): void {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is required.');
  }
  const connection = getRedisConnection();
  const database = new Pool({
    connectionString,
    connectionTimeoutMillis: 5_000,
  });
  database.on('error', () =>
    console.error('Draft-test database connection error.'),
  );
  const worker = new Worker(
    draftTestQueueName,
    (job) => consumeDraftTestJob(database, job),
    { connection },
  );
  worker.on('ready', () => console.log('Draft-test worker ready.'));
  worker.on('error', () =>
    console.error('Draft-test worker connection error.'),
  );
  worker.on('failed', () => console.error('Draft-test job failed.'));

  async function shutdown(): Promise<void> {
    try {
      await worker.close();
    } finally {
      await database.end();
    }
  }
  const stop = () =>
    void shutdown().catch(() => {
      console.error('Could not close the draft-test worker.');
      process.exitCode = 1;
    });
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

try {
  start();
} catch {
  console.error(
    'Could not start the draft-test worker. Check DATABASE_URL and REDIS_URL.',
  );
  process.exitCode = 1;
}
