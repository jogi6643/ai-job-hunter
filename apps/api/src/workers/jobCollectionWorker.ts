import { Queue, Worker } from 'bullmq';
import { env } from '../config/env.js';
import { runAllEnabledSources, runSourceCollection } from '../services/jobCollectorService.js';
import { runDailyDigestForAllUsers } from '../services/dailyDigestService.js';
import { logger } from '../utils/logger.js';

const QUEUE_NAME = 'job-collection';

function parseRedisConnection() {
  const url = new URL(env.REDIS_URL);
  return {
    host: url.hostname,
    port: Number(url.port || 6379),
    password: url.password || undefined,
    maxRetriesPerRequest: null,
  };
}

let collectionQueue: Queue | null = null;
let collectionWorker: Worker | null = null;

export function getJobCollectionQueue(): Queue {
  if (!collectionQueue) {
    collectionQueue = new Queue(QUEUE_NAME, {
      connection: parseRedisConnection(),
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 5000 },
        removeOnComplete: 50,
        removeOnFail: 100,
      },
    });
  }
  return collectionQueue;
}

export async function startJobCollectionWorker(): Promise<void> {
  if (collectionWorker) return;

  const connection = parseRedisConnection();
  collectionWorker = new Worker(
    QUEUE_NAME,
    async (job) => {
      if (job.name === 'collect-source' && job.data?.sourceId) {
        return runSourceCollection(job.data.sourceId as string);
      }
      if (job.name === 'collect-all') {
        return runAllEnabledSources();
      }
      if (job.name === 'daily-job-digest') {
        return runDailyDigestForAllUsers();
      }
      return null;
    },
    { connection, concurrency: 2 },
  );

  collectionWorker.on('failed', (job, err) => {
    logger.error({ jobId: job?.id, name: job?.name, err: err.message }, 'BullMQ job failed');
  });

  const queue = getJobCollectionQueue();
  await queue.add(
    'collect-all',
    {},
    {
      jobId: 'scheduled-collect-all',
      repeat: { every: 6 * 60 * 60 * 1000 },
    },
  );
  await queue.add(
    'daily-job-digest',
    {},
    {
      jobId: 'scheduled-daily-digest',
      repeat: { pattern: '0 9 * * *' },
    },
  );
  logger.info('BullMQ job-collection worker, 6h collector, & 9:00 AM daily digest schedule started');
}

export async function stopJobCollectionWorker(): Promise<void> {
  await collectionWorker?.close().catch(() => undefined);
  await collectionQueue?.close().catch(() => undefined);
  collectionWorker = null;
  collectionQueue = null;
}
