import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { query } from '../db/pool.js';
import { requireAuth } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';

export const agentRouter = Router();

const resumeSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  notes: z.string().max(1000).optional(),
});

agentRouter.get('/runs', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.userId;
    const [agentRuns, sourceRuns, auditLogs] = await Promise.all([
      query(
        `SELECT ar.*, j.title AS job_title, j.organization
         FROM agent_runs ar
         LEFT JOIN jobs j ON j.id = ar.job_id
         WHERE ar.user_id = $1
         ORDER BY ar.started_at DESC
         LIMIT 50`,
        [userId],
      ),
      query(
        `SELECT sr.*, s.name AS source_name, s.slug
         FROM source_runs sr
         JOIN job_sources s ON s.id = sr.source_id
         ORDER BY sr.started_at DESC
         LIMIT 30`,
      ),
      query(
        `SELECT * FROM audit_logs WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50`,
        [userId],
      ),
    ]);

    res.json({
      agentRuns: agentRuns.rows,
      sourceRuns: sourceRuns.rows,
      auditLogs: auditLogs.rows,
    });
  } catch (err) {
    next(err);
  }
});

agentRouter.post('/run/:jobId', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.userId;
    const jobId = String(req.params.jobId);

    const [jobRes, profileRes, skillsRes, resumeRes] = await Promise.all([
      query('SELECT * FROM jobs WHERE id = $1', [jobId]),
      query('SELECT * FROM user_profiles WHERE user_id = $1', [userId]),
      query<{ skill_name: string }>('SELECT skill_name FROM user_skills WHERE user_id = $1', [userId]),
      query<{ id: string; extracted_text: string }>(
        'SELECT id, extracted_text FROM resumes WHERE user_id = $1 ORDER BY is_primary DESC, created_at DESC LIMIT 1',
        [userId],
      ),
    ]);

    const job = jobRes.rows[0];
    if (!job) throw new AppError(404, 'Job not found', 'JOB_NOT_FOUND');

    const profile = profileRes.rows[0] ?? {};
    const resume = resumeRes.rows[0];
    const threadId = `thread-${crypto.randomUUID()}`;

    const aiResp = await fetch(`${env.AI_SERVICE_URL}/ai/workflow/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        thread_id: threadId,
        job: {
          id: job.id,
          title: job.title,
          organization: job.organization,
          job_category: job.job_category,
          location: job.location,
          is_remote: job.is_remote,
          salary_display: job.salary_display,
          opening_date: job.opening_date ? String(job.opening_date).slice(0, 10) : null,
          closing_date: job.closing_date ? String(job.closing_date).slice(0, 10) : null,
          official_notification_url: job.official_notification_url,
          application_url: job.application_url,
          source_url: job.source_url,
          raw_text: job.raw_text || job.title,
        },
        profile: {
          experience_years: profile.experience_years ?? null,
          highest_qualification: profile.highest_qualification ?? null,
          percentage_or_cgpa: profile.percentage_or_cgpa ?? null,
          date_of_birth: profile.date_of_birth ? String(profile.date_of_birth).slice(0, 10) : null,
          preferred_roles: profile.preferred_roles ?? [],
          preferred_locations: profile.preferred_locations ?? [],
          preferred_categories: profile.preferred_categories ?? [],
          certifications: profile.certifications ?? [],
        },
        resume_text: resume?.extracted_text ?? '',
        candidate_skills: skillsRes.rows.map((s) => s.skill_name),
      }),
      signal: AbortSignal.timeout(25000),
    });

    if (!aiResp.ok) {
      throw new AppError(502, `LangGraph workflow start failed (${aiResp.status})`, 'AI_SERVICE_ERROR');
    }

    const wf = (await aiResp.json()) as {
      thread_id: string;
      status: string;
      current_node: string;
      state: Record<string, unknown>;
    };

    const logs = (wf.state.execution_logs as unknown[]) ?? [];
    await query(
      `INSERT INTO agent_runs (user_id, job_id, thread_id, current_node, status, state_snapshot, execution_logs, completed_at)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8)`,
      [
        userId,
        jobId,
        wf.thread_id,
        wf.current_node,
        wf.status,
        JSON.stringify(wf.state),
        JSON.stringify(logs),
        wf.status === 'completed' ? new Date().toISOString() : null,
      ],
    );

    // If paused at human_approval, create awaiting_approval application draft
    if (wf.status === 'waiting_approval') {
      const draft = (wf.state.application_draft as Record<string, unknown>) ?? {};
      await query(
        `INSERT INTO applications (
           user_id, job_id, resume_id, status, draft_answers,
           document_checklist, missing_info, official_application_url
         )
         VALUES ($1, $2, $3, 'awaiting_approval', $4::jsonb, $5::jsonb, $6::jsonb, $7)
         ON CONFLICT (user_id, job_id) DO UPDATE SET
           status = 'awaiting_approval',
           draft_answers = EXCLUDED.draft_answers,
           document_checklist = EXCLUDED.document_checklist,
           missing_info = EXCLUDED.missing_info`,
        [
          userId,
          jobId,
          resume?.id ?? null,
          JSON.stringify(draft),
          JSON.stringify(draft.document_checklist ?? []),
          JSON.stringify(draft.missing_info ?? []),
          (draft.official_application_url as string) ?? job.application_url ?? job.source_url,
        ],
      );
    }

    res.json({ workflow: wf });
  } catch (err) {
    next(err);
  }
});

agentRouter.post('/resume/:threadId', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.userId;
    const threadId = String(req.params.threadId);
    const body = resumeSchema.parse(req.body);

    const runRes = await query('SELECT * FROM agent_runs WHERE thread_id = $1 AND user_id = $2', [
      threadId,
      userId,
    ]);
    if (runRes.rowCount === 0) {
      throw new AppError(404, 'Agent run not found', 'AGENT_RUN_NOT_FOUND');
    }

    const aiResp = await fetch(`${env.AI_SERVICE_URL}/ai/workflow/resume`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        thread_id: threadId,
        decision: body.decision,
        notes: body.notes ?? '',
      }),
      signal: AbortSignal.timeout(15000),
    });

    if (!aiResp.ok) {
      throw new AppError(502, `LangGraph resume failed (${aiResp.status})`, 'AI_SERVICE_ERROR');
    }

    const wf = (await aiResp.json()) as {
      thread_id: string;
      status: string;
      current_node: string;
      state: Record<string, unknown>;
    };

    await query(
      `UPDATE agent_runs
       SET status = $2, current_node = $3, state_snapshot = $4::jsonb, execution_logs = $5::jsonb, completed_at = NOW()
       WHERE thread_id = $1`,
      [
        threadId,
        wf.status,
        wf.current_node,
        JSON.stringify(wf.state),
        JSON.stringify(wf.state.execution_logs ?? []),
      ],
    );

    res.json({ workflow: wf });
  } catch (err) {
    next(err);
  }
});
