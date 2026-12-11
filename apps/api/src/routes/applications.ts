import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { pool, query } from '../db/pool.js';
import { requireAuth } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { recordAuditLog } from '../services/auditService.js';

export const applicationsRouter = Router();

const prepareSchema = z.object({
  jobId: z.string().uuid(),
  resumeId: z.string().uuid().optional(),
});

const updateDraftSchema = z.object({
  resumeId: z.string().uuid().nullable().optional(),
  draftAnswers: z.record(z.string()).optional(),
});

const decisionSchema = z.object({
  notes: z.string().max(1000).optional(),
});

const markSubmittedSchema = z.object({
  submissionReference: z.string().min(1).max(255).optional(),
});

applicationsRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.userId;
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';

    const params: unknown[] = [userId];
    let filter = '';
    if (status) {
      const statuses = status.split(',').map((s) => s.trim()).filter(Boolean);
      if (statuses.length > 0) {
        params.push(statuses);
        filter = `AND a.status = ANY($2)`;
      }
    }

    const rows = await query(
      `SELECT a.*, j.title AS job_title, j.organization, j.job_category, j.closing_date,
              r.original_filename AS resume_filename
       FROM applications a
       JOIN jobs j ON j.id = a.job_id
       LEFT JOIN resumes r ON r.id = a.resume_id
       WHERE a.user_id = $1 ${filter}
       ORDER BY a.updated_at DESC`,
      params,
    );

    res.json({ applications: rows.rows });
  } catch (err) {
    next(err);
  }
});

applicationsRouter.post('/prepare', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.userId;
    const body = prepareSchema.parse(req.body);

    const [userRes, profileRes, jobRes, skillsRes, resumeRes] = await Promise.all([
      query<{ email: string; full_name: string }>('SELECT email, full_name FROM users WHERE id = $1', [
        userId,
      ]),
      query('SELECT * FROM user_profiles WHERE user_id = $1', [userId]),
      query('SELECT * FROM jobs WHERE id = $1', [body.jobId]),
      query<{ skill_name: string }>('SELECT skill_name FROM user_skills WHERE user_id = $1', [userId]),
      body.resumeId
        ? query('SELECT id, original_filename FROM resumes WHERE id = $1 AND user_id = $2', [
            body.resumeId,
            userId,
          ])
        : query(
            'SELECT id, original_filename FROM resumes WHERE user_id = $1 ORDER BY is_primary DESC, created_at DESC LIMIT 1',
            [userId],
          ),
    ]);

    const job = jobRes.rows[0];
    if (!job) throw new AppError(404, 'Job not found', 'JOB_NOT_FOUND');

    const userRow = userRes.rows[0] ?? { email: req.user!.email, full_name: '' };
    const profile = profileRes.rows[0] ?? {};
    const resume = resumeRes.rows[0] ?? null;

    const aiResp = await fetch(`${env.AI_SERVICE_URL}/ai/prepare-application`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user: userRow,
        profile: {
          experience_years: profile.experience_years ?? null,
          highest_qualification: profile.highest_qualification ?? null,
          degree_specialization: profile.degree_specialization ?? null,
          percentage_or_cgpa: profile.percentage_or_cgpa ?? null,
          date_of_birth: profile.date_of_birth ? String(profile.date_of_birth).slice(0, 10) : null,
        },
        job: {
          title: job.title,
          organization: job.organization,
          application_url: job.application_url,
          source_url: job.source_url,
        },
        resume,
        skills: skillsRes.rows.map((s) => s.skill_name),
      }),
      signal: AbortSignal.timeout(15000),
    });

    if (!aiResp.ok) {
      throw new AppError(502, `AI prepare-application failed (${aiResp.status})`, 'AI_SERVICE_ERROR');
    }

    const prep = (await aiResp.json()) as {
      form_fields: unknown[];
      draft_answers: Record<string, string>;
      document_checklist: unknown[];
      missing_info: unknown[];
      official_application_url: string;
    };

    const upserted = await query(
      `INSERT INTO applications (
         user_id, job_id, resume_id, status, form_fields, draft_answers,
         document_checklist, missing_info, official_application_url
       )
       VALUES ($1, $2, $3, 'awaiting_approval', $4::jsonb, $5::jsonb, $6::jsonb, $7::jsonb, $8)
       ON CONFLICT (user_id, job_id) DO UPDATE SET
         resume_id = EXCLUDED.resume_id,
         form_fields = EXCLUDED.form_fields,
         draft_answers = EXCLUDED.draft_answers,
         document_checklist = EXCLUDED.document_checklist,
         missing_info = EXCLUDED.missing_info,
         official_application_url = EXCLUDED.official_application_url
       RETURNING *`,
      [
        userId,
        body.jobId,
        resume?.id ?? null,
        JSON.stringify(prep.form_fields),
        JSON.stringify(prep.draft_answers),
        JSON.stringify(prep.document_checklist),
        JSON.stringify(prep.missing_info),
        prep.official_application_url,
      ],
    );

    res.status(201).json({ application: upserted.rows[0] });
  } catch (err) {
    next(err);
  }
});

applicationsRouter.put('/:id', requireAuth, async (req, res, next) => {
  try {
    const body = updateDraftSchema.parse(req.body);
    const updated = await query(
      `UPDATE applications
       SET resume_id = COALESCE($3, resume_id),
           draft_answers = COALESCE($4::jsonb, draft_answers)
       WHERE id = $1 AND user_id = $2
       RETURNING *`,
      [
        req.params.id,
        req.user!.userId,
        body.resumeId ?? null,
        body.draftAnswers ? JSON.stringify(body.draftAnswers) : null,
      ],
    );
    if (updated.rowCount === 0) {
      throw new AppError(404, 'Application not found', 'APPLICATION_NOT_FOUND');
    }
    res.json({ application: updated.rows[0] });
  } catch (err) {
    next(err);
  }
});

applicationsRouter.post('/:id/approve', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.userId;
    const appId = String(req.params.id);
    const body = decisionSchema.parse(req.body ?? {});

    const client = await pool.connect();
    let updatedApp: Record<string, unknown>;
    try {
      await client.query('BEGIN');

      const existing = await client.query<{ id: string; status: string; job_id: string }>(
        'SELECT id, status, job_id FROM applications WHERE id = $1 AND user_id = $2 FOR UPDATE',
        [appId, userId],
      );
      const appRow = existing.rows[0];
      if (!appRow) {
        throw new AppError(404, 'Application not found', 'APPLICATION_NOT_FOUND');
      }

      if (['approved', 'submitted', 'manual_handoff'].includes(appRow.status)) {
        throw new AppError(
          409,
          'Application already approved or submitted (duplicate submission prevented)',
          'DUPLICATE_SUBMISSION_PREVENTED',
        );
      }

      await client.query(
        `INSERT INTO application_approvals (application_id, user_id, decision, notes, decided_at)
         VALUES ($1, $2, 'approved', $3, NOW())`,
        [appId, userId, body.notes ?? null],
      );

      const upd = await client.query(
        `UPDATE applications SET status = 'manual_handoff' WHERE id = $1 RETURNING *`,
        [appId],
      );
      updatedApp = upd.rows[0];

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    await recordAuditLog({
      userId,
      action: 'APPLICATION_APPROVED',
      entityType: 'application',
      entityId: appId,
      details: { notes: body.notes ?? null },
      ipAddress: req.ip ?? null,
    });

    res.json({ application: updatedApp });
  } catch (err) {
    next(err);
  }
});

applicationsRouter.post('/:id/reject', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.userId;
    const appId = String(req.params.id);
    const body = decisionSchema.parse(req.body ?? {});

    const existing = await query<{ id: string }>(
      'SELECT id FROM applications WHERE id = $1 AND user_id = $2',
      [appId, userId],
    );
    if (existing.rowCount === 0) {
      throw new AppError(404, 'Application not found', 'APPLICATION_NOT_FOUND');
    }

    await query(
      `INSERT INTO application_approvals (application_id, user_id, decision, notes, decided_at)
       VALUES ($1, $2, 'rejected', $3, NOW())`,
      [appId, userId, body.notes ?? null],
    );

    const updated = await query(
      `UPDATE applications SET status = 'rejected' WHERE id = $1 RETURNING *`,
      [appId],
    );

    await recordAuditLog({
      userId,
      action: 'APPLICATION_REJECTED',
      entityType: 'application',
      entityId: appId,
      details: { notes: body.notes ?? null },
      ipAddress: req.ip ?? null,
    });

    res.json({ application: updated.rows[0] });
  } catch (err) {
    next(err);
  }
});

applicationsRouter.post('/:id/mark-submitted', requireAuth, async (req, res, next) => {
  try {
    const body = markSubmittedSchema.parse(req.body ?? {});
    const updated = await query(
      `UPDATE applications
       SET status = 'submitted',
           submission_reference = COALESCE($3, submission_reference),
           submitted_at = NOW()
       WHERE id = $1 AND user_id = $2 AND status IN ('approved', 'manual_handoff')
       RETURNING *`,
      [req.params.id, req.user!.userId, body.submissionReference ?? null],
    );
    if (updated.rowCount === 0) {
      throw new AppError(400, 'Application must be approved before marking as submitted', 'APPROVAL_REQUIRED');
    }
    res.json({ application: updated.rows[0] });
  } catch (err) {
    next(err);
  }
});
