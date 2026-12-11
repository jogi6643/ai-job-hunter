import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db/pool.js';
import { requireAuth } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { runAllEnabledSources, runSourceCollection } from '../services/jobCollectorService.js';

export const sourcesRouter = Router();

const patchSourceSchema = z.object({
  isEnabled: z.boolean().optional(),
  checkIntervalMinutes: z.number().int().min(15).max(10080).optional(),
});

sourcesRouter.get('/', requireAuth, async (_req, res, next) => {
  try {
    const result = await query(
      `SELECT s.*,
              (SELECT row_to_json(r)
               FROM (
                 SELECT id, status, jobs_found, jobs_new, jobs_duplicate, error_message, started_at, finished_at
                 FROM source_runs
                 WHERE source_id = s.id
                 ORDER BY started_at DESC
                 LIMIT 1
               ) r) AS latest_run
       FROM job_sources s
       ORDER BY s.source_type, s.name`,
    );
    res.json({ sources: result.rows });
  } catch (err) {
    next(err);
  }
});

sourcesRouter.patch('/:id', requireAuth, async (req, res, next) => {
  try {
    const body = patchSourceSchema.parse(req.body);
    const updated = await query(
      `UPDATE job_sources
       SET is_enabled = COALESCE($2, is_enabled),
           check_interval_minutes = COALESCE($3, check_interval_minutes)
       WHERE id = $1
       RETURNING *`,
      [req.params.id, body.isEnabled ?? null, body.checkIntervalMinutes ?? null],
    );
    if (updated.rowCount === 0) {
      throw new AppError(404, 'Job source not found', 'SOURCE_NOT_FOUND');
    }
    res.json({ source: updated.rows[0] });
  } catch (err) {
    next(err);
  }
});

sourcesRouter.post('/run-all', requireAuth, async (_req, res, next) => {
  try {
    const results = await runAllEnabledSources();
    res.json({ results });
  } catch (err) {
    next(err);
  }
});

sourcesRouter.post('/:id/run', requireAuth, async (req, res, next) => {
  try {
    const summary = await runSourceCollection(String(req.params.id));
    res.json({ result: summary });
  } catch (err) {
    next(err);
  }
});
