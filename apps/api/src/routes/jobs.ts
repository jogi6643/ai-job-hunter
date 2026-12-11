import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db/pool.js';
import { requireAuth } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { analyzeJobForUser } from '../services/jobAnalysisService.js';
import { computeContentHash } from '../services/jobCollectorService.js';

export const jobsRouter = Router();

const manualImportSchema = z.object({
  title: z.string().min(3).max(500),
  organization: z.string().min(2).max(255),
  jobCategory: z.enum(['government', 'banking', 'psu', 'state_govt', 'private', 'mnc']),
  department: z.string().max(255).nullable().optional(),
  location: z.string().max(255).nullable().optional(),
  isRemote: z.boolean().optional(),
  salaryDisplay: z.string().max(255).nullable().optional(),
  closingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  officialNotificationUrl: z.string().url().nullable().optional(),
  applicationUrl: z.string().url().nullable().optional(),
  sourceUrl: z.string().url(),
  rawText: z.string().min(10),
});

jobsRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const location = typeof req.query.location === 'string' ? req.query.location.trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : 'active';
    const includeMock = req.query.includeMock === 'true';
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(50, Math.max(1, Number(req.query.limit || 20)));
    const offset = (page - 1) * limit;

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (!includeMock) {
      conditions.push('j.is_mock = FALSE');
    }
    if (status && status !== 'all') {
      params.push(status);
      conditions.push(`j.status = $${params.length}`);
    }
    if (category) {
      const cats = category.split(',').map((c) => c.trim()).filter(Boolean);
      if (cats.length > 0) {
        params.push(cats);
        conditions.push(`j.job_category = ANY($${params.length})`);
      }
    }
    if (location) {
      params.push(`%${location}%`);
      conditions.push(`j.location ILIKE $${params.length}`);
    }
    if (q) {
      params.push(`%${q}%`);
      conditions.push(
        `(j.title ILIKE $${params.length} OR j.organization ILIKE $${params.length} OR j.raw_text ILIKE $${params.length})`,
      );
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const sortBy =
      req.query.sort === 'closing_date'
        ? 'j.closing_date ASC NULLS LAST'
        : req.query.sort === 'title'
          ? 'j.title ASC'
          : 'j.discovered_at DESC';

    const countRes = await query<{ total: string }>(
      `SELECT COUNT(*)::text AS total FROM jobs j ${whereClause}`,
      params,
    );

    const rowsRes = await query(
      `SELECT j.id, j.title, j.organization, j.job_category, j.department,
              j.location, j.is_remote, j.salary_display, j.opening_date, j.closing_date,
              j.official_notification_url, j.application_url, j.source_url,
              j.status, j.parse_status, j.is_mock, j.discovered_at,
              s.name AS source_name, s.slug AS source_slug
       FROM jobs j
       LEFT JOIN job_sources s ON s.id = j.source_id
       ${whereClause}
       ORDER BY ${sortBy}
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset],
    );

    res.json({
      jobs: rowsRes.rows,
      pagination: {
        page,
        limit,
        total: Number(countRes.rows[0]?.total ?? 0),
      },
    });
  } catch (err) {
    next(err);
  }
});

jobsRouter.get('/matches', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.userId;
    const minScore = Number(req.query.minScore || 0);
    const rows = await query(
      `SELECT jm.*, j.title, j.organization, j.job_category, j.location, j.is_remote,
              j.salary_display, j.closing_date, j.official_notification_url, j.application_url, j.source_url
       FROM job_matches jm
       JOIN jobs j ON j.id = jm.job_id
       WHERE jm.user_id = $1 AND jm.overall_score >= $2
       ORDER BY jm.overall_score DESC, jm.analyzed_at DESC`,
      [userId, minScore],
    );
    res.json({ matches: rows.rows });
  } catch (err) {
    next(err);
  }
});

jobsRouter.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const jobRes = await query(
      `SELECT j.*, s.name AS source_name, s.slug AS source_slug
       FROM jobs j
       LEFT JOIN job_sources s ON s.id = j.source_id
       WHERE j.id = $1`,
      [req.params.id],
    );
    if (jobRes.rowCount === 0) {
      throw new AppError(404, 'Job not found', 'JOB_NOT_FOUND');
    }

    const [reqRes, skillsRes, matchRes] = await Promise.all([
      query('SELECT * FROM job_requirements WHERE job_id = $1', [req.params.id]),
      query('SELECT skill_name, requirement_type FROM job_skills WHERE job_id = $1', [req.params.id]),
      query('SELECT * FROM job_matches WHERE job_id = $1 AND user_id = $2', [
        req.params.id,
        req.user!.userId,
      ]),
    ]);

    res.json({
      job: jobRes.rows[0],
      requirements: reqRes.rows[0] ?? null,
      skills: skillsRes.rows,
      match: matchRes.rows[0] ?? null,
    });
  } catch (err) {
    next(err);
  }
});

jobsRouter.post('/manual-import', requireAuth, async (req, res, next) => {
  try {
    const body = manualImportSchema.parse(req.body);
    const contentHash = computeContentHash({
      title: body.title,
      organization: body.organization,
      sourceUrl: body.sourceUrl,
    });

    const inserted = await query(
      `INSERT INTO jobs (
         content_hash, title, organization, job_category, department,
         location, is_remote, salary_display, closing_date,
         official_notification_url, application_url, source_url, raw_text, is_mock
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::date, $10, $11, $12, $13, FALSE)
       ON CONFLICT (content_hash) DO NOTHING
       RETURNING *`,
      [
        contentHash,
        body.title.trim(),
        body.organization.trim(),
        body.jobCategory,
        body.department ?? null,
        body.location ?? null,
        Boolean(body.isRemote),
        body.salaryDisplay ?? null,
        body.closingDate ?? null,
        body.officialNotificationUrl ?? body.sourceUrl,
        body.applicationUrl ?? body.sourceUrl,
        body.sourceUrl,
        body.rawText,
      ],
    );

    if (inserted.rowCount === 0) {
      throw new AppError(409, 'This job vacancy already exists (duplicate prevented)', 'DUPLICATE_JOB');
    }

    res.status(201).json({ job: inserted.rows[0] });
  } catch (err) {
    next(err);
  }
});

jobsRouter.post('/analyze-all', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.userId;
    const jobsRes = await query<{ id: string }>(
      `SELECT j.id
       FROM jobs j
       LEFT JOIN job_matches jm ON jm.job_id = j.id AND jm.user_id = $1
       WHERE j.is_mock = FALSE AND j.status = 'active' AND jm.id IS NULL
       ORDER BY j.discovered_at DESC
       LIMIT 25`,
      [userId],
    );

    let analyzed = 0;
    for (const row of jobsRes.rows) {
      await analyzeJobForUser(userId, row.id);
      analyzed += 1;
    }

    res.json({ analyzed });
  } catch (err) {
    next(err);
  }
});

jobsRouter.post('/:id/analyze', requireAuth, async (req, res, next) => {
  try {
    const result = await analyzeJobForUser(req.user!.userId, String(req.params.id));
    res.json(result);
  } catch (err) {
    next(err);
  }
});
