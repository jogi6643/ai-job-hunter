-- ==============================================================================
-- AI Job Hunter Agent - Initial Database Schema (PostgreSQL 16 + pgvector)
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "vector";

-- Auto-update updated_at column trigger
CREATE OR REPLACE FUNCTION trigger_set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ------------------------------------------------------------------------------
-- 1. users
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name VARCHAR(255) NOT NULL,
  role VARCHAR(50) NOT NULL DEFAULT 'candidate',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS set_users_updated_at ON users;
CREATE TRIGGER set_users_updated_at
BEFORE UPDATE ON users
FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();

-- ------------------------------------------------------------------------------
-- 2. user_profiles
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS user_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  experience_years NUMERIC(4,1),
  current_job_title VARCHAR(255),
  preferred_roles TEXT[] NOT NULL DEFAULT '{}',
  preferred_locations TEXT[] NOT NULL DEFAULT '{}',
  preferred_categories TEXT[] NOT NULL DEFAULT '{}',
  -- Eligibility fields are nullable by design: never assumed, always user-editable
  highest_qualification VARCHAR(255),
  degree_specialization VARCHAR(255),
  percentage_or_cgpa VARCHAR(50),
  graduation_year INTEGER,
  date_of_birth DATE,
  category VARCHAR(50),
  expected_salary_min INTEGER,
  expected_salary_max INTEGER,
  salary_currency VARCHAR(10) NOT NULL DEFAULT 'INR',
  certifications TEXT[] NOT NULL DEFAULT '{}',
  notification_preferences JSONB NOT NULL DEFAULT '{
    "telegram_enabled": false,
    "email_enabled": false,
    "min_match_score": 70,
    "preferred_categories": [],
    "daily_frequency": "once",
    "quiet_hours_start": "22:00",
    "quiet_hours_end": "08:00"
  }'::jsonb,
  ai_preferences JSONB NOT NULL DEFAULT '{
    "provider": "ollama",
    "model": "llama3.2:3b",
    "temperature": 0.2,
    "max_tokens": 2048,
    "scoring_weights": {
      "skills": 30,
      "experience": 20,
      "qualification": 20,
      "role_similarity": 15,
      "location": 10,
      "other": 5
    }
  }'::jsonb,
  extra_details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS set_user_profiles_updated_at ON user_profiles;
CREATE TRIGGER set_user_profiles_updated_at
BEFORE UPDATE ON user_profiles
FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();

-- ------------------------------------------------------------------------------
-- 3. resumes
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS resumes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  original_filename VARCHAR(255) NOT NULL,
  stored_filename VARCHAR(255) NOT NULL UNIQUE,
  storage_path TEXT NOT NULL,
  mime_type VARCHAR(150) NOT NULL,
  file_size_bytes BIGINT NOT NULL,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  extracted_text TEXT,
  parsed_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  embedding vector(768),
  parse_status VARCHAR(50) NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_resumes_user_id ON resumes(user_id);
DROP TRIGGER IF EXISTS set_resumes_updated_at ON resumes;
CREATE TRIGGER set_resumes_updated_at
BEFORE UPDATE ON resumes
FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();

-- ------------------------------------------------------------------------------
-- 4. user_skills
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS user_skills (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  skill_name VARCHAR(120) NOT NULL,
  category VARCHAR(50) NOT NULL DEFAULT 'additional',
  proficiency_level VARCHAR(50),
  years_experience NUMERIC(4,1),
  source VARCHAR(50) NOT NULL DEFAULT 'profile',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_user_skills_user_skill UNIQUE (user_id, skill_name)
);

CREATE INDEX IF NOT EXISTS idx_user_skills_user_id ON user_skills(user_id);

-- ------------------------------------------------------------------------------
-- 5. job_sources
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS job_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(255) NOT NULL,
  slug VARCHAR(120) NOT NULL UNIQUE,
  source_type VARCHAR(50) NOT NULL,
  connector_type VARCHAR(50) NOT NULL,
  base_url TEXT NOT NULL,
  feed_url TEXT,
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  requires_manual_import BOOLEAN NOT NULL DEFAULT FALSE,
  check_interval_minutes INTEGER NOT NULL DEFAULT 360,
  last_checked_at TIMESTAMPTZ,
  last_status VARCHAR(50) NOT NULL DEFAULT 'idle',
  last_error TEXT,
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_job_sources_type ON job_sources(source_type);
DROP TRIGGER IF EXISTS set_job_sources_updated_at ON job_sources;
CREATE TRIGGER set_job_sources_updated_at
BEFORE UPDATE ON job_sources
FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();

-- ------------------------------------------------------------------------------
-- 6. source_runs
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS source_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id UUID NOT NULL REFERENCES job_sources(id) ON DELETE CASCADE,
  status VARCHAR(50) NOT NULL DEFAULT 'running',
  jobs_found INTEGER NOT NULL DEFAULT 0,
  jobs_new INTEGER NOT NULL DEFAULT 0,
  jobs_duplicate INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_source_runs_source_id ON source_runs(source_id);
CREATE INDEX IF NOT EXISTS idx_source_runs_started_at ON source_runs(started_at DESC);

-- ------------------------------------------------------------------------------
-- 7. jobs
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id UUID REFERENCES job_sources(id) ON DELETE SET NULL,
  external_id VARCHAR(255),
  content_hash VARCHAR(64) NOT NULL UNIQUE,
  title VARCHAR(500) NOT NULL,
  organization VARCHAR(255) NOT NULL,
  job_category VARCHAR(50) NOT NULL,
  department VARCHAR(255),
  location VARCHAR(255),
  is_remote BOOLEAN NOT NULL DEFAULT FALSE,
  salary_display VARCHAR(255),
  salary_min INTEGER,
  salary_max INTEGER,
  min_experience_years NUMERIC(4,1),
  max_experience_years NUMERIC(4,1),
  opening_date DATE,
  closing_date DATE,
  application_fee VARCHAR(255),
  official_notification_url TEXT,
  application_url TEXT,
  source_url TEXT NOT NULL,
  raw_text TEXT,
  parsed_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  embedding vector(768),
  status VARCHAR(50) NOT NULL DEFAULT 'active',
  parse_status VARCHAR(50) NOT NULL DEFAULT 'pending',
  is_mock BOOLEAN NOT NULL DEFAULT FALSE,
  discovered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_jobs_source_external UNIQUE (source_id, external_id)
);

CREATE INDEX IF NOT EXISTS idx_jobs_category ON jobs(job_category);
CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status);
CREATE INDEX IF NOT EXISTS idx_jobs_closing_date ON jobs(closing_date);
CREATE INDEX IF NOT EXISTS idx_jobs_discovered_at ON jobs(discovered_at DESC);
CREATE INDEX IF NOT EXISTS idx_jobs_embedding_hnsw
  ON jobs USING hnsw (embedding vector_cosine_ops);

DROP TRIGGER IF EXISTS set_jobs_updated_at ON jobs;
CREATE TRIGGER set_jobs_updated_at
BEFORE UPDATE ON jobs
FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();

-- ------------------------------------------------------------------------------
-- 8. job_requirements
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS job_requirements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL UNIQUE REFERENCES jobs(id) ON DELETE CASCADE,
  educational_qualification TEXT,
  degree_specialization TEXT,
  min_percentage_or_cgpa VARCHAR(100),
  min_age INTEGER,
  max_age INTEGER,
  age_relaxation_rules JSONB NOT NULL DEFAULT '{}'::jsonb,
  category_eligibility JSONB NOT NULL DEFAULT '{}'::jsonb,
  location_requirements TEXT,
  mandatory_certifications TEXT[] NOT NULL DEFAULT '{}',
  other_conditions TEXT[] NOT NULL DEFAULT '{}',
  source_reference TEXT,
  needs_manual_verification BOOLEAN NOT NULL DEFAULT FALSE,
  extracted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 9. job_skills
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS job_skills (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  skill_name VARCHAR(120) NOT NULL,
  requirement_type VARCHAR(30) NOT NULL DEFAULT 'required',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_job_skills_job_skill UNIQUE (job_id, skill_name, requirement_type)
);

CREATE INDEX IF NOT EXISTS idx_job_skills_job_id ON job_skills(job_id);

-- ------------------------------------------------------------------------------
-- 10. job_matches
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS job_matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job_id UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  resume_id UUID REFERENCES resumes(id) ON DELETE SET NULL,
  overall_score NUMERIC(5,2) NOT NULL DEFAULT 0,
  skills_score NUMERIC(5,2) NOT NULL DEFAULT 0,
  experience_score NUMERIC(5,2) NOT NULL DEFAULT 0,
  qualification_score NUMERIC(5,2) NOT NULL DEFAULT 0,
  role_similarity_score NUMERIC(5,2) NOT NULL DEFAULT 0,
  location_score NUMERIC(5,2) NOT NULL DEFAULT 0,
  other_score NUMERIC(5,2) NOT NULL DEFAULT 0,
  eligibility_status VARCHAR(50) NOT NULL DEFAULT 'NEEDS_MANUAL_VERIFICATION',
  eligibility_reasons JSONB NOT NULL DEFAULT '[]'::jsonb,
  matching_skills TEXT[] NOT NULL DEFAULT '{}',
  missing_skills TEXT[] NOT NULL DEFAULT '{}',
  experience_gap TEXT,
  qualification_match TEXT,
  location_match TEXT,
  llm_explanation TEXT,
  recommended_action TEXT,
  score_breakdown JSONB NOT NULL DEFAULT '{}'::jsonb,
  analyzed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_job_matches_user_job UNIQUE (user_id, job_id)
);

CREATE INDEX IF NOT EXISTS idx_job_matches_user_score ON job_matches(user_id, overall_score DESC);
CREATE INDEX IF NOT EXISTS idx_job_matches_eligibility ON job_matches(eligibility_status);

-- ------------------------------------------------------------------------------
-- 11. notifications
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job_id UUID REFERENCES jobs(id) ON DELETE SET NULL,
  application_id UUID,
  channel VARCHAR(30) NOT NULL,
  notification_type VARCHAR(50) NOT NULL,
  title VARCHAR(255) NOT NULL,
  message TEXT NOT NULL,
  dedupe_key VARCHAR(255) UNIQUE,
  status VARCHAR(30) NOT NULL DEFAULT 'pending',
  retry_count INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_status ON notifications(user_id, status);

-- ------------------------------------------------------------------------------
-- 12. applications
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job_id UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  resume_id UUID REFERENCES resumes(id) ON DELETE SET NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'draft',
  form_fields JSONB NOT NULL DEFAULT '[]'::jsonb,
  draft_answers JSONB NOT NULL DEFAULT '{}'::jsonb,
  document_checklist JSONB NOT NULL DEFAULT '[]'::jsonb,
  missing_info JSONB NOT NULL DEFAULT '[]'::jsonb,
  official_application_url TEXT,
  submission_reference VARCHAR(255),
  submitted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_applications_user_job UNIQUE (user_id, job_id)
);

CREATE INDEX IF NOT EXISTS idx_applications_user_status ON applications(user_id, status);
DROP TRIGGER IF EXISTS set_applications_updated_at ON applications;
CREATE TRIGGER set_applications_updated_at
BEFORE UPDATE ON applications
FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();

-- ------------------------------------------------------------------------------
-- 13. application_approvals
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS application_approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  decision VARCHAR(30) NOT NULL DEFAULT 'pending',
  notes TEXT,
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_application_approvals_app_id ON application_approvals(application_id);

-- ------------------------------------------------------------------------------
-- 14. agent_runs
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS agent_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  job_id UUID REFERENCES jobs(id) ON DELETE SET NULL,
  thread_id VARCHAR(255) NOT NULL UNIQUE,
  workflow_name VARCHAR(120) NOT NULL DEFAULT 'job_hunter_workflow',
  current_node VARCHAR(120),
  status VARCHAR(50) NOT NULL DEFAULT 'running',
  state_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  execution_logs JSONB NOT NULL DEFAULT '[]'::jsonb,
  error_message TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_agent_runs_status ON agent_runs(status);
DROP TRIGGER IF EXISTS set_agent_runs_updated_at ON agent_runs;
CREATE TRIGGER set_agent_runs_updated_at
BEFORE UPDATE ON agent_runs
FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();

-- ------------------------------------------------------------------------------
-- 15. audit_logs
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action VARCHAR(120) NOT NULL,
  entity_type VARCHAR(80) NOT NULL,
  entity_id UUID,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_user_created ON audit_logs(user_id, created_at DESC);
