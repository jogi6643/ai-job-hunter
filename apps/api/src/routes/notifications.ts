import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db/pool.js';
import { requireAuth } from '../middleware/auth.js';
import { dispatchNotification } from '../services/notificationService.js';
import { sendDailyDigestForUser } from '../services/dailyDigestService.js';

export const notificationsRouter = Router();

const settingsSchema = z.object({
  telegram_enabled: z.boolean(),
  email_enabled: z.boolean(),
  min_match_score: z.number().min(0).max(100),
  preferred_categories: z.array(z.string()).default([]),
  daily_frequency: z.enum(['immediate', 'once', 'twice']),
  quiet_hours_start: z.string().regex(/^\d{2}:\d{2}$/),
  quiet_hours_end: z.string().regex(/^\d{2}:\d{2}$/),
});

notificationsRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const rows = await query(
      `SELECT n.*, j.title AS job_title
       FROM notifications n
       LEFT JOIN jobs j ON j.id = n.job_id
       WHERE n.user_id = $1
       ORDER BY n.created_at DESC
       LIMIT 50`,
      [req.user!.userId],
    );
    res.json({ notifications: rows.rows });
  } catch (err) {
    next(err);
  }
});

notificationsRouter.get('/settings', requireAuth, async (req, res, next) => {
  try {
    const resRow = await query<{ notification_preferences: Record<string, unknown> }>(
      'SELECT notification_preferences FROM user_profiles WHERE user_id = $1',
      [req.user!.userId],
    );
    res.json({
      settings: resRow.rows[0]?.notification_preferences ?? {},
      channelsConfigured: {
        telegram: Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID),
        email: Boolean(process.env.SMTP_USER && process.env.SMTP_PASS),
      },
    });
  } catch (err) {
    next(err);
  }
});

notificationsRouter.put('/settings', requireAuth, async (req, res, next) => {
  try {
    const body = settingsSchema.parse(req.body);
    const updated = await query<{ notification_preferences: Record<string, unknown> }>(
      `UPDATE user_profiles
       SET notification_preferences = $2::jsonb
       WHERE user_id = $1
       RETURNING notification_preferences`,
      [req.user!.userId, JSON.stringify(body)],
    );
    res.json({ settings: updated.rows[0]?.notification_preferences ?? body });
  } catch (err) {
    next(err);
  }
});

notificationsRouter.post('/test', requireAuth, async (req, res, next) => {
  try {
    const channel = req.body?.channel === 'email' ? 'email' : 'telegram';
    const result = await dispatchNotification({
      userId: req.user!.userId,
      userEmail: req.user!.email,
      channel,
      notificationType: 'status_update',
      title: 'AI Job Hunter Test Notification',
      message: 'Your local AI Job Hunter notification channel is working.',
      dedupeKey: `test-${req.user!.userId}-${channel}-${crypto.randomUUID()}`,
      bypassQuietHours: true,
    });
    res.json({ result });
  } catch (err) {
    next(err);
  }
});

notificationsRouter.post('/send-digest', requireAuth, async (req, res, next) => {
  try {
    const result = await sendDailyDigestForUser(req.user!.userId, true);
    res.json({ result });
  } catch (err) {
    next(err);
  }
});
