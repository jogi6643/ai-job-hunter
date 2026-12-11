import nodemailer from 'nodemailer';
import { query } from '../db/pool.js';
import { logger } from '../utils/logger.js';

export interface NotificationPrefs {
  telegram_enabled: boolean;
  email_enabled: boolean;
  min_match_score: number;
  preferred_categories: string[];
  daily_frequency: 'immediate' | 'once' | 'twice';
  quiet_hours_start: string;
  quiet_hours_end: string;
}

export function isWithinQuietHours(
  startHHMM: string,
  endHHMM: string,
  now = new Date(),
): boolean {
  const parseMinutes = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    if (Number.isNaN(h) || Number.isNaN(m)) return null;
    return h * 60 + m;
  };
  const start = parseMinutes(startHHMM);
  const end = parseMinutes(endHHMM);
  if (start === null || end === null || start === end) return false;

  const current = now.getHours() * 60 + now.getMinutes();
  if (start < end) {
    return current >= start && current < end;
  }
  // Overnight quiet hours (e.g. 22:00 -> 08:00)
  return current >= start || current < end;
}

export async function sendTelegramMessage(text: string): Promise<{ sent: boolean; reason?: string }> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) {
    return { sent: false, reason: 'TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not configured' };
  }

  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      disable_web_page_preview: true,
    }),
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) {
    throw new Error(`Telegram API returned HTTP ${res.status}`);
  }
  return { sent: true };
}

export async function sendEmailMessage(
  to: string,
  subject: string,
  text: string,
): Promise<{ sent: boolean; reason?: string }> {
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!user || !pass) {
    return { sent: false, reason: 'SMTP_USER or SMTP_PASS not configured' };
  }

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: { user, pass },
  });

  await transporter.sendMail({
    from: process.env.SMTP_FROM || user,
    to,
    subject,
    text,
  });

  return { sent: true };
}

export async function dispatchNotification(input: {
  userId: string;
  userEmail?: string;
  jobId?: string | null;
  applicationId?: string | null;
  channel: 'telegram' | 'email';
  notificationType: string;
  title: string;
  message: string;
  dedupeKey: string;
  quietHoursStart?: string;
  quietHoursEnd?: string;
  bypassQuietHours?: boolean;
}): Promise<{ status: 'sent' | 'skipped' | 'failed'; reason?: string }> {
  // Check dedupe first
  const inserted = await query<{ id: string }>(
    `INSERT INTO notifications (
       user_id, job_id, application_id, channel, notification_type, title, message, dedupe_key, status
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending')
     ON CONFLICT (dedupe_key) DO NOTHING
     RETURNING id`,
    [
      input.userId,
      input.jobId ?? null,
      input.applicationId ?? null,
      input.channel,
      input.notificationType,
      input.title,
      input.message,
      input.dedupeKey,
    ],
  );

  if (inserted.rowCount === 0) {
    return { status: 'skipped', reason: 'Duplicate notification suppressed' };
  }

  const notifId = inserted.rows[0].id;

  if (
    !input.bypassQuietHours &&
    input.quietHoursStart &&
    input.quietHoursEnd &&
    isWithinQuietHours(input.quietHoursStart, input.quietHoursEnd)
  ) {
    await query(`UPDATE notifications SET status = 'skipped', error_message = 'Quiet hours active' WHERE id = $1`, [
      notifId,
    ]);
    return { status: 'skipped', reason: 'Quiet hours active' };
  }

  let lastError = '';
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const res =
        input.channel === 'telegram'
          ? await sendTelegramMessage(`${input.title}\n\n${input.message}`)
          : await sendEmailMessage(input.userEmail || '', input.title, input.message);

      if (!res.sent) {
        await query(
          `UPDATE notifications SET status = 'skipped', error_message = $2 WHERE id = $1`,
          [notifId, res.reason ?? 'Channel not configured'],
        );
        return { status: 'skipped', reason: res.reason };
      }

      await query(
        `UPDATE notifications SET status = 'sent', sent_at = NOW(), retry_count = $2 WHERE id = $1`,
        [notifId, attempt - 1],
      );
      return { status: 'sent' };
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Notification delivery failed';
      logger.warn({ notifId, attempt, err: lastError }, 'Notification delivery attempt failed');
    }
  }

  await query(
    `UPDATE notifications SET status = 'failed', retry_count = 2, error_message = $2 WHERE id = $1`,
    [notifId, lastError],
  );
  return { status: 'failed', reason: lastError };
}
