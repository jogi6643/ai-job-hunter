import { query } from '../db/pool.js';
import { dispatchNotification, NotificationPrefs } from './notificationService.js';
import { logger } from '../utils/logger.js';

export async function sendDailyDigestForUser(userId: string, bypassQuietHours = false) {
  const userRes = await query<{
    email: string;
    full_name: string;
    notification_preferences: Partial<NotificationPrefs> | null;
  }>(
    `SELECT u.email, u.full_name, p.notification_preferences
     FROM users u
     LEFT JOIN user_profiles p ON p.user_id = u.id
     WHERE u.id = $1`,
    [userId],
  );

  const user = userRes.rows[0];
  if (!user) return { sentChannels: 0, jobsIncluded: 0 };

  const prefs = user.notification_preferences ?? {};
  const minScore = Number(prefs.min_match_score ?? 70);
  const telegramOn = Boolean(prefs.telegram_enabled);
  const emailOn = Boolean(prefs.email_enabled);

  if (!telegramOn && !emailOn && !bypassQuietHours) {
    return { sentChannels: 0, jobsIncluded: 0, reason: 'No notification channels enabled' };
  }

  // Prefer matched jobs >= minScore; fallback to newest active jobs if none analyzed yet
  const matchedRes = await query<{
    title: string;
    organization: string;
    overall_score: number | null;
    eligibility_status: string | null;
    closing_date: string | null;
    official_notification_url: string | null;
    source_url: string;
  }>(
    `SELECT j.title, j.organization, jm.overall_score, jm.eligibility_status,
            j.closing_date, j.official_notification_url, j.source_url
     FROM jobs j
     LEFT JOIN job_matches jm ON jm.job_id = j.id AND jm.user_id = $1
     WHERE j.is_mock = FALSE
       AND j.status = 'active'
       AND (jm.overall_score IS NULL OR jm.overall_score >= $2)
       AND j.discovered_at >= NOW() - INTERVAL '48 hours'
     ORDER BY jm.overall_score DESC NULLS LAST, j.discovered_at DESC
     LIMIT 10`,
    [userId, minScore],
  );

  const jobs = matchedRes.rows;
  if (jobs.length === 0) {
    return { sentChannels: 0, jobsIncluded: 0, reason: 'No matching recent jobs' };
  }

  const today = new Date().toISOString().slice(0, 10);
  const lines = jobs.map((j, i) => {
    const scoreText = j.overall_score != null ? ` [${Number(j.overall_score).toFixed(0)}%]` : '';
    const eligText = j.eligibility_status ? ` (${j.eligibility_status})` : '';
    const deadlineText = j.closing_date ? ` | Deadline: ${String(j.closing_date).slice(0, 10)}` : '';
    const url = j.official_notification_url || j.source_url;
    return `${i + 1}. ${j.title} — ${j.organization}${scoreText}${eligText}${deadlineText}\n   ${url}`;
  });

  const title = `Daily Job Digest (${today}) — ${jobs.length} Opportunities`;
  const message = `Hi ${user.full_name},\n\nHere are today's top discovered/matched jobs:\n\n${lines.join('\n\n')}`;

  let sentChannels = 0;
  const results: Record<string, unknown> = {};

  if (telegramOn) {
    const r = await dispatchNotification({
      userId,
      userEmail: user.email,
      channel: 'telegram',
      notificationType: 'daily_summary',
      title,
      message,
      dedupeKey: `daily-digest-${userId}-${today}-telegram`,
      quietHoursStart: prefs.quiet_hours_start,
      quietHoursEnd: prefs.quiet_hours_end,
      bypassQuietHours,
    });
    results.telegram = r;
    if (r.status === 'sent') sentChannels += 1;
  }

  if (emailOn) {
    const r = await dispatchNotification({
      userId,
      userEmail: user.email,
      channel: 'email',
      notificationType: 'daily_summary',
      title,
      message,
      dedupeKey: `daily-digest-${userId}-${today}-email`,
      quietHoursStart: prefs.quiet_hours_start,
      quietHoursEnd: prefs.quiet_hours_end,
      bypassQuietHours,
    });
    results.email = r;
    if (r.status === 'sent') sentChannels += 1;
  }

  return { sentChannels, jobsIncluded: jobs.length, results };
}

export async function runDailyDigestForAllUsers() {
  const users = await query<{ id: string }>(
    `SELECT u.id
     FROM users u
     JOIN user_profiles p ON p.user_id = u.id
     WHERE u.is_active = TRUE
       AND (
         (p.notification_preferences->>'telegram_enabled')::boolean = TRUE
         OR (p.notification_preferences->>'email_enabled')::boolean = TRUE
       )`,
  );

  const summary = [];
  for (const row of users.rows) {
    try {
      summary.push({ userId: row.id, ...(await sendDailyDigestForUser(row.id)) });
    } catch (err) {
      logger.warn({ userId: row.id, err }, 'Daily digest failed for user');
    }
  }
  return summary;
}
