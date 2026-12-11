import { createApp } from './app.js';
import { env } from './config/env.js';
import { pool } from './db/pool.js';
import { redis } from './db/redis.js';
import { logger } from './utils/logger.js';
import {
  startJobCollectionWorker,
  stopJobCollectionWorker,
} from './workers/jobCollectionWorker.js';

const app = createApp();

const server = app.listen(env.API_PORT, () => {
  logger.info(
    { port: env.API_PORT, docs: `http://localhost:${env.API_PORT}/api/docs` },
    'AI Job Hunter API server listening',
  );
  startJobCollectionWorker().catch((err) => {
    logger.warn({ err: err.message }, 'BullMQ worker failed to start (Redis may be offline)');
  });
});

async function shutdown(signal: string) {
  logger.info({ signal }, 'Shutting down API server...');
  await stopJobCollectionWorker();
  server.close(async () => {
    await pool.end().catch(() => undefined);
    await redis.quit().catch(() => undefined);
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
