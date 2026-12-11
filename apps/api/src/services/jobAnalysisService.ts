import { env } from '../config/env.js';
import { query } from '../db/pool.js';
import { AppError } from '../middleware/errorHandler.js';

export async function analyzeJobForUser(userId: string, jobId: string) {
  const [jobRes, profileRes, skillsRes] = await Promise.all([
    query('SELECT * FROM jobs WHERE id = $1', [jobId]),
    query('SELECT * FROM user_profiles WHERE user_id = $1', [userId]),
    query<{ skill_name: string }>('SELECT skill_name FROM user_skills WHERE user_id = $1', [userId]),
  ]);

  const job = jobRes.rows[0];
  if (!job) {
    throw new AppError(404, 'Job not found', 'JOB_NOT_FOUND');
  }
  const profile = profileRes.rows[0] ?? {};

  const parseResp = await fetch(`${env.AI_SERVICE_URL}/ai/parse-job`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: job.title,
      organization: job.organization,
      job_category: job.job_category,
      raw_text: job.raw_text || job.title,
      location: job.location,
      salary_display: job.salary_display,
      opening_date: job.opening_date ? String(job.opening_date).slice(0, 10) : null,
      closing_date: job.closing_date ? String(job.closing_date).slice(0, 10) : null,
      official_notification_url: job.official_notification_url,
      application_url: job.application_url,
    }),
    signal: AbortSignal.timeout(15000),
  });

  if (!parseResp.ok) {
    throw new AppError(502, `AI parse-job failed (${parseResp.status})`, 'AI_SERVICE_ERROR');
  }
  const { parsed_job: parsed } = (await parseResp.json()) as {
    parsed_job: Record<string, unknown>;
  };

  const sourceRef = job.official_notification_url || job.source_url;

  await query(
    `INSERT INTO job_requirements (
       job_id, educational_qualification, degree_specialization, min_percentage_or_cgpa,
       min_age, max_age, category_eligibility, location_requirements,
       mandatory_certifications, other_conditions, source_reference, needs_manual_verification
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11, $12)
     ON CONFLICT (job_id) DO UPDATE SET
       educational_qualification = EXCLUDED.educational_qualification,
       degree_specialization = EXCLUDED.degree_specialization,
       min_percentage_or_cgpa = EXCLUDED.min_percentage_or_cgpa,
       min_age = EXCLUDED.min_age,
       max_age = EXCLUDED.max_age,
       source_reference = EXCLUDED.source_reference,
       needs_manual_verification = EXCLUDED.needs_manual_verification,
       extracted_at = NOW()`,
    [
      jobId,
      parsed.educational_qualification ?? 'Not specified',
      parsed.degree_specialization ?? 'Not specified',
      parsed.min_percentage_or_cgpa ?? null,
      parsed.min_age ?? null,
      parsed.max_age ?? null,
      JSON.stringify(parsed.category_eligibility ?? {}),
      parsed.location ?? null,
      parsed.mandatory_certifications ?? [],
      parsed.other_conditions ?? [],
      sourceRef,
      Boolean(parsed.needs_manual_verification),
    ],
  );

  const requiredSkills = Array.isArray(parsed.required_skills)
    ? (parsed.required_skills as string[])
    : [];
  for (const s of requiredSkills) {
    await query(
      `INSERT INTO job_skills (job_id, skill_name, requirement_type)
       VALUES ($1, $2, 'required')
       ON CONFLICT (job_id, skill_name, requirement_type) DO NOTHING`,
      [jobId, s],
    );
  }

  await query(
    `UPDATE jobs
     SET parse_status = 'parsed',
         min_experience_years = COALESCE($2, min_experience_years),
         max_experience_years = COALESCE($3, max_experience_years),
         application_fee = COALESCE($4, application_fee),
         parsed_data = $5::jsonb
     WHERE id = $1`,
    [
      jobId,
      parsed.min_experience_years ?? null,
      parsed.max_experience_years ?? null,
      parsed.application_fee ?? null,
      JSON.stringify(parsed),
    ],
  );

  const eligResp = await fetch(`${env.AI_SERVICE_URL}/ai/check-eligibility`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      profile: {
        experience_years: profile.experience_years ?? null,
        highest_qualification: profile.highest_qualification ?? null,
        degree_specialization: profile.degree_specialization ?? null,
        percentage_or_cgpa: profile.percentage_or_cgpa ?? null,
        date_of_birth: profile.date_of_birth ? String(profile.date_of_birth).slice(0, 10) : null,
        category: profile.category ?? null,
        certifications: profile.certifications ?? [],
      },
      job_requirements: {
        educational_qualification: parsed.educational_qualification,
        min_percentage_or_cgpa: parsed.min_percentage_or_cgpa,
        min_age: parsed.min_age,
        max_age: parsed.max_age,
        mandatory_certifications: parsed.mandatory_certifications ?? [],
        needs_manual_verification: parsed.needs_manual_verification ?? false,
        source_reference: sourceRef,
      },
      min_experience_years: parsed.min_experience_years ?? null,
      max_experience_years: parsed.max_experience_years ?? null,
      source_reference: sourceRef,
    }),
    signal: AbortSignal.timeout(15000),
  });

  if (!eligResp.ok) {
    throw new AppError(502, `AI check-eligibility failed (${eligResp.status})`, 'AI_SERVICE_ERROR');
  }
  const eligData = (await eligResp.json()) as {
    eligibility_status: string;
    reasons: unknown[];
  };

  const candidateSkills = skillsRes.rows.map((r) => r.skill_name);
  const aiPrefs = (profile.ai_preferences as Record<string, unknown>) || {};

  const matchResp = await fetch(`${env.AI_SERVICE_URL}/ai/match-job`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      profile: {
        experience_years: profile.experience_years ?? null,
        preferred_roles: profile.preferred_roles ?? [],
        preferred_locations: profile.preferred_locations ?? [],
        preferred_categories: profile.preferred_categories ?? [],
      },
      candidate_skills: candidateSkills,
      job: {
        title: job.title,
        organization: job.organization,
        job_category: job.job_category,
        location: job.location,
        is_remote: job.is_remote,
        min_experience_years: parsed.min_experience_years ?? null,
        max_experience_years: parsed.max_experience_years ?? null,
      },
      required_skills: requiredSkills,
      eligibility_status: eligData.eligibility_status,
      weights: aiPrefs.scoring_weights ?? null,
      ai_config: aiPrefs,
    }),
    signal: AbortSignal.timeout(25000),
  });

  if (!matchResp.ok) {
    throw new AppError(502, `AI match-job failed (${matchResp.status})`, 'AI_SERVICE_ERROR');
  }
  const matchPayload = (await matchResp.json()) as {
    match: Record<string, unknown>;
    llm_explanation: string;
    provider_used: string;
    model_used: string;
  };
  const m = matchPayload.match;

  await query(
    `INSERT INTO job_matches (
       user_id, job_id, overall_score, skills_score, experience_score,
       qualification_score, role_similarity_score, location_score, other_score,
       eligibility_status, eligibility_reasons, matching_skills, missing_skills,
       experience_gap, qualification_match, location_match, llm_explanation,
       recommended_action, score_breakdown
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, $13, $14, $15, $16, $17, $18, $19::jsonb)
     ON CONFLICT (user_id, job_id) DO UPDATE SET
       overall_score = EXCLUDED.overall_score,
       skills_score = EXCLUDED.skills_score,
       experience_score = EXCLUDED.experience_score,
       qualification_score = EXCLUDED.qualification_score,
       role_similarity_score = EXCLUDED.role_similarity_score,
       location_score = EXCLUDED.location_score,
       other_score = EXCLUDED.other_score,
       eligibility_status = EXCLUDED.eligibility_status,
       eligibility_reasons = EXCLUDED.eligibility_reasons,
       matching_skills = EXCLUDED.matching_skills,
       missing_skills = EXCLUDED.missing_skills,
       experience_gap = EXCLUDED.experience_gap,
       qualification_match = EXCLUDED.qualification_match,
       location_match = EXCLUDED.location_match,
       llm_explanation = EXCLUDED.llm_explanation,
       recommended_action = EXCLUDED.recommended_action,
       score_breakdown = EXCLUDED.score_breakdown,
       analyzed_at = NOW()`,
    [
      userId,
      jobId,
      m.overall_score ?? 0,
      m.skills_score ?? 0,
      m.experience_score ?? 0,
      m.qualification_score ?? 0,
      m.role_similarity_score ?? 0,
      m.location_score ?? 0,
      m.other_score ?? 0,
      eligData.eligibility_status,
      JSON.stringify(eligData.reasons ?? []),
      m.matching_skills ?? [],
      m.missing_skills ?? [],
      m.experience_gap ?? null,
      m.qualification_match ?? null,
      m.location_match ?? null,
      matchPayload.llm_explanation ?? null,
      m.recommended_action ?? null,
      JSON.stringify({
        ...(m.score_breakdown as Record<string, unknown>),
        provider_used: matchPayload.provider_used,
        model_used: matchPayload.model_used,
      }),
    ],
  );

  return {
    parsed_job: parsed,
    eligibility: eligData,
    match: m,
    llm_explanation: matchPayload.llm_explanation,
  };
}
