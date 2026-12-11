import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db/pool.js';
import { requireAuth } from '../middleware/auth.js';

export const settingsRouter = Router();

const aiSettingsSchema = z.object({
  provider: z.enum(['ollama', 'gemini']),
  model: z.string().min(1).max(120),
  temperature: z.number().min(0).max(1),
  max_tokens: z.number().int().min(64).max(8192),
  scoring_weights: z.object({
    skills: z.number().min(0).max(100),
    experience: z.number().min(0).max(100),
    qualification: z.number().min(0).max(100),
    role_similarity: z.number().min(0).max(100),
    location: z.number().min(0).max(100),
    other: z.number().min(0).max(100),
  }),
});

settingsRouter.get('/ai', requireAuth, async (req, res, next) => {
  try {
    const resRow = await query<{ ai_preferences: Record<string, unknown> }>(
      'SELECT ai_preferences FROM user_profiles WHERE user_id = $1',
      [req.user!.userId],
    );
    res.json({
      aiPreferences: resRow.rows[0]?.ai_preferences ?? {},
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  } catch (err) {
    next(err);
  }
});

settingsRouter.put('/ai', requireAuth, async (req, res, next) => {
  try {
    const body = aiSettingsSchema.parse(req.body);
    const updated = await query<{ ai_preferences: Record<string, unknown> }>(
      `UPDATE user_profiles
       SET ai_preferences = $2::jsonb
       WHERE user_id = $1
       RETURNING ai_preferences`,
      [req.user!.userId, JSON.stringify(body)],
    );
    res.json({
      aiPreferences: updated.rows[0]?.ai_preferences ?? body,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  } catch (err) {
    next(err);
  }
});
