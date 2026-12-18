import { Queue, QueueEvents } from 'bullmq';
import { getRedisConnection, queueName, smokeJobName } from './queue';

async function run(): Promise<void> {
  const connection = {
    ...getRedisConnection(),
    connectTimeout: 5_000,
    retryStrategy: () => null,
  };
  const queue = new Queue(queueName, { connection });
  queue.on('error', () => {});
  const events = new QueueEvents(queueName, { connection });
  events.on('error', () => {});

  try {
    await events.waitUntilReady();
    const job = await queue.add(
      smokeJobName,
      {},
      {
        removeOnComplete: 25,
        removeOnFail: 25,
      },
    );
    const result: unknown = await job.waitUntilFinished(events, 10_000);
    console.log(`Job ${job.id} completed: ${JSON.stringify(result)}`);
  } finally {
    await Promise.all([events.close(), queue.close()]);
  }
}

void run().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : 'Queue smoke check failed.',
  );
  process.exitCode = 1;
});
