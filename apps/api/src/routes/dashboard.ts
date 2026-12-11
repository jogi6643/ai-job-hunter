import { Router } from 'express';
import { query } from '../db/pool.js';
import { requireAuth } from '../middleware/auth.js';

export const dashboardRouter = Router();

dashboardRouter.get('/stats', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.userId;

    const [jobsRes, matchesRes, appsRes, resumeRes, topMatchesRes, profileRes] = await Promise.all([
      query<{ total_jobs: string; new_jobs: string; upcoming_deadlines: string }>(
        `SELECT
           COUNT(*) FILTER (WHERE is_mock = FALSE)::text AS total_jobs,
           COUNT(*) FILTER (WHERE is_mock = FALSE AND discovered_at >= NOW() - INTERVAL '48 hours')::text AS new_jobs,
           COUNT(*) FILTER (WHERE is_mock = FALSE AND closing_date BETWEEN CURRENT_DATE AND CURRENT_DATE + INTERVAL '7 days')::text AS upcoming_deadlines
         FROM jobs
         WHERE status = 'active'`,
      ),
      query<{
        eligible_jobs: string;
        not_eligible_jobs: string;
        needs_verification: string;
        high_match_jobs: string;
      }>(
        `SELECT
           COUNT(*) FILTER (WHERE eligibility_status = 'ELIGIBLE')::text AS eligible_jobs,
           COUNT(*) FILTER (WHERE eligibility_status = 'NOT_ELIGIBLE')::text AS not_eligible_jobs,
           COUNT(*) FILTER (WHERE eligibility_status = 'NEEDS_MANUAL_VERIFICATION')::text AS needs_verification,
           COUNT(*) FILTER (WHERE overall_score >= 75)::text AS high_match_jobs
         FROM job_matches
         WHERE user_id = $1`,
        [userId],
      ),
      query<{ pending_applications: string; submitted_applications: string }>(
        `SELECT
           COUNT(*) FILTER (WHERE status IN ('draft', 'awaiting_approval', 'approved'))::text AS pending_applications,
           COUNT(*) FILTER (WHERE status IN ('submitted', 'manual_handoff'))::text AS submitted_applications
         FROM applications
         WHERE user_id = $1`,
        [userId],
      ),
      query(
        `SELECT id, original_filename, parse_status, is_primary, parsed_data, created_at
         FROM resumes
         WHERE user_id = $1
         ORDER BY is_primary DESC, created_at DESC
         LIMIT 1`,
        [userId],
      ),
      query(
        `SELECT jm.job_id, jm.overall_score, jm.eligibility_status, j.title, j.organization, j.location
         FROM job_matches jm
         JOIN jobs j ON j.id = jm.job_id
         WHERE jm.user_id = $1
         ORDER BY jm.overall_score DESC
         LIMIT 5`,
        [userId],
      ),
      query<{ notification_preferences: Record<string, unknown> }>(
        'SELECT notification_preferences FROM user_profiles WHERE user_id = $1',
        [userId],
      ),
    ]);

    const j = jobsRes.rows[0];
    const m = matchesRes.rows[0];
    const a = appsRes.rows[0];

    res.json({
      stats: {
        totalJobs: Number(j?.total_jobs ?? 0),
        newJobs: Number(j?.new_jobs ?? 0),
        eligibleJobs: Number(m?.eligible_jobs ?? 0),
        notEligibleJobs: Number(m?.not_eligible_jobs ?? 0),
        needsVerification: Number(m?.needs_verification ?? 0),
        highMatchJobs: Number(m?.high_match_jobs ?? 0),
        pendingApplications: Number(a?.pending_applications ?? 0),
        submittedApplications: Number(a?.submitted_applications ?? 0),
        upcomingDeadlines: Number(j?.upcoming_deadlines ?? 0),
      },
      primaryResume: resumeRes.rows[0] ?? null,
      topMatches: topMatchesRes.rows,
      notificationPrefs: profileRes.rows[0]?.notification_preferences ?? null,
    });
  } catch (err) {
    next(err);
  }
});
