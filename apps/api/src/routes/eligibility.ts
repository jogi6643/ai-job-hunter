import { Router } from 'express';
import { query } from '../db/pool.js';
import { requireAuth } from '../middleware/auth.js';

export const eligibilityRouter = Router();

eligibilityRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.userId;
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';

    const params: unknown[] = [userId];
    let statusFilter = '';
    if (status && ['ELIGIBLE', 'NOT_ELIGIBLE', 'NEEDS_MANUAL_VERIFICATION'].includes(status)) {
      params.push(status);
      statusFilter = `AND jm.eligibility_status = $2`;
    }

    const rows = await query(
      `SELECT jm.id, jm.job_id, jm.eligibility_status, jm.eligibility_reasons, jm.analyzed_at,
              j.title, j.organization, j.job_category, j.closing_date,
              j.official_notification_url, j.source_url,
              jr.educational_qualification, jr.min_percentage_or_cgpa, jr.min_age, jr.max_age
       FROM job_matches jm
       JOIN jobs j ON j.id = jm.job_id
       LEFT JOIN job_requirements jr ON jr.job_id = j.id
       WHERE jm.user_id = $1 ${statusFilter}
       ORDER BY jm.analyzed_at DESC`,
      params,
    );

    res.json({ items: rows.rows });
  } catch (err) {
    next(err);
  }
});
