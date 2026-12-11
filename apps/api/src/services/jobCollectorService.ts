import crypto from 'node:crypto';
import { query } from '../db/pool.js';
import { resolveConnector } from '../connectors/connectorRegistry.js';
import { BlockedSourceError, CollectedJob, JobSourceRow } from '../connectors/types.js';
import { logger } from '../utils/logger.js';

export function computeContentHash(job: Pick<CollectedJob, 'title' | 'organization' | 'sourceUrl'>): string {
  const normalized = `${job.title.toLowerCase().trim()}|${job.organization.toLowerCase().trim()}|${job.sourceUrl.trim()}`;
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

export async function expireOutdatedJobs(): Promise<number> {
  const res = await query(
    `UPDATE jobs
     SET status = 'expired'
     WHERE status = 'active'
       AND closing_date IS NOT NULL
       AND closing_date < CURRENT_DATE`,
  );
  return res.rowCount ?? 0;
}

export async function runSourceCollection(sourceId: string): Promise<{
  sourceSlug: string;
  status: string;
  jobsFound: number;
  jobsNew: number;
  jobsDuplicate: number;
  error?: string;
}> {
  const sourceRes = await query<JobSourceRow>('SELECT * FROM job_sources WHERE id = $1', [sourceId]);
  const source = sourceRes.rows[0];
  if (!source) {
    throw new Error(`Job source ${sourceId} not found`);
  }

  const runRes = await query<{ id: string }>(
    `INSERT INTO source_runs (source_id, status) VALUES ($1, 'running') RETURNING id`,
    [sourceId],
  );
  const runId = runRes.rows[0].id;

  const connector = resolveConnector(source);
  if (!connector) {
    const msg = 'Manual import source — automated scraping disabled to respect site terms.';
    await query(
      `UPDATE source_runs SET status = 'partial', error_message = $2, finished_at = NOW() WHERE id = $1`,
      [runId, msg],
    );
    return {
      sourceSlug: source.slug,
      status: 'manual_only',
      jobsFound: 0,
      jobsNew: 0,
      jobsDuplicate: 0,
      error: msg,
    };
  }

  try {
    const collected = await connector.fetchJobs(source);
    let jobsNew = 0;
    let jobsDuplicate = 0;

    for (const job of collected) {
      const contentHash = computeContentHash(job);
      const insertRes = await query(
        `INSERT INTO jobs (
           source_id, external_id, content_hash, title, organization, job_category,
           department, location, is_remote, salary_display, opening_date, closing_date,
           official_notification_url, application_url, source_url, raw_text, is_mock
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::date, $12::date, $13, $14, $15, $16, FALSE)
         ON CONFLICT DO NOTHING
         RETURNING id`,
        [
          source.id,
          job.externalId,
          contentHash,
          job.title,
          job.organization,
          job.jobCategory,
          job.department ?? null,
          job.location ?? null,
          Boolean(job.isRemote),
          job.salaryDisplay ?? null,
          job.openingDate ?? null,
          job.closingDate ?? null,
          job.officialNotificationUrl ?? null,
          job.applicationUrl ?? null,
          job.sourceUrl,
          job.rawText,
        ],
      );

      if ((insertRes.rowCount ?? 0) > 0) {
        jobsNew += 1;
      } else {
        jobsDuplicate += 1;
      }
    }

    await expireOutdatedJobs();

    await query(
      `UPDATE source_runs
       SET status = 'success', jobs_found = $2, jobs_new = $3, jobs_duplicate = $4, finished_at = NOW()
       WHERE id = $1`,
      [runId, collected.length, jobsNew, jobsDuplicate],
    );

    await query(
      `UPDATE job_sources
       SET last_checked_at = NOW(), last_status = 'success', last_error = NULL
       WHERE id = $1`,
      [source.id],
    );

    return {
      sourceSlug: source.slug,
      status: 'success',
      jobsFound: collected.length,
      jobsNew,
      jobsDuplicate,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown collection error';
    const nextStatus = err instanceof BlockedSourceError ? 'blocked' : 'error';

    logger.warn({ sourceSlug: source.slug, err: message }, 'Job source collection failed');

    await query(
      `UPDATE source_runs SET status = 'failed', error_message = $2, finished_at = NOW() WHERE id = $1`,
      [runId, message],
    );

    await query(
      `UPDATE job_sources
       SET last_checked_at = NOW(), last_status = $2, last_error = $3
       WHERE id = $1`,
      [source.id, nextStatus, message],
    );

    return {
      sourceSlug: source.slug,
      status: nextStatus,
      jobsFound: 0,
      jobsNew: 0,
      jobsDuplicate: 0,
      error: message,
    };
  }
}

export async function runAllEnabledSources() {
  const sources = await query<{ id: string }>(
    `SELECT id FROM job_sources WHERE is_enabled = TRUE AND requires_manual_import = FALSE`,
  );
  const summaries = [];
  for (const row of sources.rows) {
    summaries.push(await runSourceCollection(row.id));
  }
  return summaries;
}
