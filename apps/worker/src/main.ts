import { Worker } from 'bullmq';
import { getRedisConnection, queueName, smokeJobName } from './queue';

function start(): void {
  const worker = new Worker(
    queueName,
    async (job) => {
      if (job.name !== smokeJobName) {
        throw new Error('Unsupported execution job.');
      }

      return { status: 'ok' };
    },
    { connection: getRedisConnection() },
  );

  worker.on('error', (error) =>
    console.error('Execution worker error:', error.message),
  );
  worker.on('ready', () => console.log('Execution worker ready.'));
  worker.on('completed', (job) => console.log(`Completed job ${job.id}.`));

  async function shutdown(): Promise<void> {
    try {
      await worker.close();
    } catch {
      console.error('Could not close the execution worker.');
      process.exitCode = 1;
    }
  }

  process.once('SIGINT', () => void shutdown());
  process.once('SIGTERM', () => void shutdown());
}

try {
  start();
} catch (error) {
  console.error(
    error instanceof Error ? error.message : 'Worker startup failed.',
  );
  process.exitCode = 1;
}
