import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { pool, query } from '../db/pool.js';
import { requireAuth, signToken } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { recordAuditLog } from '../services/auditService.js';

export const authRouter = Router();

const registerSchema = z.object({
  email: z.string().email().max(255),
  password: z.string().min(8).max(128),
  fullName: z.string().min(2).max(255),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const INITIAL_SKILLS: Array<{ name: string; category: string }> = [
  { name: 'Node.js', category: 'primary' },
  { name: 'JavaScript', category: 'primary' },
  { name: 'TypeScript', category: 'primary' },
  { name: 'Express.js', category: 'primary' },
  { name: 'Python', category: 'additional' },
  { name: 'FastAPI', category: 'additional' },
  { name: 'REST APIs', category: 'additional' },
  { name: 'MySQL', category: 'additional' },
  { name: 'PostgreSQL', category: 'additional' },
  { name: 'MongoDB', category: 'additional' },
  { name: 'Redis', category: 'additional' },
  { name: 'Kafka', category: 'additional' },
  { name: 'LLM', category: 'ai' },
  { name: 'RAG', category: 'ai' },
  { name: 'LangChain', category: 'ai' },
  { name: 'LangGraph', category: 'ai' },
  { name: 'Agentic AI', category: 'ai' },
  { name: 'MCP', category: 'ai' },
  { name: 'Embeddings', category: 'ai' },
  { name: 'Vector Databases', category: 'ai' },
  { name: 'STT', category: 'ai' },
  { name: 'TTS', category: 'ai' },
  { name: 'Voice AI', category: 'ai' },
  { name: 'AWS', category: 'cloud' },
  { name: 'Docker', category: 'cloud' },
  { name: 'Kubernetes', category: 'cloud' },
  { name: 'CI/CD', category: 'cloud' },
];

authRouter.post('/register', async (req, res, next) => {
  try {
    const body = registerSchema.parse(req.body);
    const email = body.email.toLowerCase().trim();

    const existing = await query<{ id: string }>('SELECT id FROM users WHERE email = $1', [email]);
    if (existing.rowCount && existing.rowCount > 0) {
      throw new AppError(409, 'An account with this email already exists', 'EMAIL_EXISTS');
    }

    const passwordHash = await bcrypt.hash(body.password, 12);
    const client = await pool.connect();

    let createdUser: { id: string; email: string; full_name: string; role: string };
    try {
      await client.query('BEGIN');

      const userResult = await client.query<{
        id: string;
        email: string;
        full_name: string;
        role: string;
      }>(
        `INSERT INTO users (email, password_hash, full_name)
         VALUES ($1, $2, $3)
         RETURNING id, email, full_name, role`,
        [email, passwordHash, body.fullName.trim()],
      );
      createdUser = userResult.rows[0];

      // Initialize editable profile with preferred roles/locations/categories;
      // eligibility fields (qualification, age, category, salary) remain NULL until user enters them.
      await client.query(
        `INSERT INTO user_profiles (
           user_id, experience_years, current_job_title,
           preferred_roles, preferred_locations, preferred_categories
         )
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          createdUser.id,
          9.0,
          'Senior Backend Engineer',
          [
            'Senior Backend Engineer',
            'Node.js Developer',
            'AI Engineer',
            'GenAI Engineer',
            'AI/ML Engineer',
            'Python Backend Developer',
            'Full Stack Developer (AI)',
          ],
          ['Delhi NCR', 'Noida', 'Greater Noida', 'Gurgaon', 'Remote'],
          ['Government', 'Banking', 'PSU', 'State Government', 'Private Companies', 'MNC'],
        ],
      );

      for (const skill of INITIAL_SKILLS) {
        await client.query(
          `INSERT INTO user_skills (user_id, skill_name, category, source)
           VALUES ($1, $2, $3, 'profile')
           ON CONFLICT (user_id, skill_name) DO NOTHING`,
          [createdUser.id, skill.name, skill.category],
        );
      }

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    await recordAuditLog({
      userId: createdUser.id,
      action: 'AUTH_REGISTER',
      entityType: 'user',
      entityId: createdUser.id,
      ipAddress: req.ip ?? null,
    });

    const token = signToken({
      userId: createdUser.id,
      email: createdUser.email,
      role: createdUser.role,
    });

    res.status(201).json({
      token,
      user: {
        id: createdUser.id,
        email: createdUser.email,
        fullName: createdUser.full_name,
        role: createdUser.role,
      },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/login', async (req, res, next) => {
  try {
    const body = loginSchema.parse(req.body);
    const email = body.email.toLowerCase().trim();

    const result = await query<{
      id: string;
      email: string;
      password_hash: string;
      full_name: string;
      role: string;
      is_active: boolean;
    }>(
      `SELECT id, email, password_hash, full_name, role, is_active
       FROM users
       WHERE email = $1`,
      [email],
    );

    const user = result.rows[0];
    if (!user || !user.is_active) {
      throw new AppError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
    }

    const valid = await bcrypt.compare(body.password, user.password_hash);
    if (!valid) {
      throw new AppError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
    }

    await recordAuditLog({
      userId: user.id,
      action: 'AUTH_LOGIN',
      entityType: 'user',
      entityId: user.id,
      ipAddress: req.ip ?? null,
    });

    const token = signToken({
      userId: user.id,
      email: user.email,
      role: user.role,
    });

    res.json({
      token,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.full_name,
        role: user.role,
      },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireAuth, async (req, res, next) => {
  try {
    const result = await query<{
      id: string;
      email: string;
      full_name: string;
      role: string;
      created_at: string;
    }>(
      `SELECT id, email, full_name, role, created_at
       FROM users
       WHERE id = $1`,
      [req.user!.userId],
    );

    const user = result.rows[0];
    if (!user) {
      throw new AppError(404, 'User not found', 'USER_NOT_FOUND');
    }

    res.json({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.full_name,
        role: user.role,
        createdAt: user.created_at,
      },
    });
  } catch (err) {
    next(err);
  }
});
