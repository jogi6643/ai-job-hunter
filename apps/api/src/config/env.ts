import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

// Load root .env if present
dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().positive().default(5000),
  FRONTEND_URL: z.string().default('http://localhost:3000'),
  AI_SERVICE_URL: z.string().default('http://localhost:8000'),
  DATABASE_URL: z
    .string()
    .min(1)
    .default('postgresql://jobhunter:change_me_local_postgres_password@localhost:5432/ai_job_hunter'),
  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
  JWT_SECRET: z.string().min(16).default('dev_only_secret_change_in_env_min_32_chars'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  RESUME_STORAGE_DIR: z.string().default('../../storage/resumes'),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
