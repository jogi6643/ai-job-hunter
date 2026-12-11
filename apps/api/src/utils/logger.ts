import pino from 'pino';
import { env } from '../config/env.js';

export const logger = pino({
  level: env.NODE_ENV === 'test' ? 'silent' : 'info',
  base: { service: 'ai-job-hunter-api' },
  timestamp: pino.stdTimeFunctions.isoTime,
});
