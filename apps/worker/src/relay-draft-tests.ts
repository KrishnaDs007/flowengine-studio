import { Queue } from 'bullmq';
import { Pool } from 'pg';
import {
  draftTestQueueName,
  recoverDraftTestBatch,
  relayDraftTestBatch,
} from './draft-test-dispatch';
import { getRedisConnection } from './queue';

async function run(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is required.');
  }
  const queue = new Queue<{ runId: string }>(draftTestQueueName, {
    connection: {
      ...getRedisConnection(),
      connectTimeout: 5_000,
      commandTimeout: 5_000,
      maxRetriesPerRequest: 1,
      retryStrategy: () => null,
    },
  });
  queue.on('error', () => {});
  const database = new Pool({
    connectionString,
    connectionTimeoutMillis: 5_000,
  });
  try {
    await queue.waitUntilReady();
    const dispatch = await relayDraftTestBatch(database, queue);
    const recovery = await recoverDraftTestBatch(database, queue);
    const failed = dispatch.failed + recovery.failed;
    console.log(
      `Draft-test relay dispatched ${dispatch.dispatched}, recovered ${recovery.recovered}, with ${failed} failure(s).`,
    );
    if (failed > 0) {
      process.exitCode = 1;
    }
  } finally {
    await Promise.all([queue.close(), database.end()]);
  }
}

void run().catch(() => {
  console.error('Draft-test relay could not complete the batch.');
  process.exitCode = 1;
});
