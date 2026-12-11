const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5001';
const TOKEN_KEY = 'ai_job_hunter_token';

export function getStoredToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = data?.error?.message || `Request failed (${res.status})`;
    throw new Error(message);
  }
  return data as T;
}

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: string;
}

export interface UserSkill {
  id?: string;
  skill_name?: string;
  skillName?: string;
  category: 'primary' | 'additional' | 'ai' | 'cloud' | 'other';
  proficiency_level?: string | null;
  years_experience?: number | null;
}

export interface UserProfile {
  user_id: string;
  email: string;
  full_name: string;
  experience_years: number | null;
  current_role: string | null;
  preferred_roles: string[];
  preferred_locations: string[];
  preferred_categories: string[];
  highest_qualification: string | null;
  degree_specialization: string | null;
  percentage_or_cgpa: string | null;
  graduation_year: number | null;
  date_of_birth: string | null;
  category: string | null;
  expected_salary_min: number | null;
  expected_salary_max: number | null;
  salary_currency: string;
  certifications: string[];
}

export interface DashboardStats {
  totalJobs: number;
  newJobs: number;
  eligibleJobs: number;
  notEligibleJobs: number;
  needsVerification: number;
  highMatchJobs: number;
  pendingApplications: number;
  submittedApplications: number;
  upcomingDeadlines: number;
}

export const authApi = {
  register: (payload: { email: string; password: string; fullName: string }) =>
    apiFetch<{ token: string; user: AuthUser }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (payload: { email: string; password: string }) =>
    apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  me: () => apiFetch<{ user: AuthUser }>('/api/auth/me'),
};

export const profileApi = {
  get: () => apiFetch<{ profile: UserProfile; skills: UserSkill[] }>('/api/profile'),
  update: (payload: Record<string, unknown>) =>
    apiFetch<{ profile: UserProfile; skills: UserSkill[] }>('/api/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
};

export const dashboardApi = {
  stats: () =>
    apiFetch<{
      stats: DashboardStats;
      primaryResume?: {
        id: string;
        original_filename: string;
        parse_status: string;
        parsed_data: { skills?: string[]; experience_years?: number | null; education?: string[] };
      } | null;
      topMatches?: Array<{
        job_id: string;
        overall_score: number;
        eligibility_status: string;
        title: string;
        organization: string;
        location: string | null;
      }>;
      notificationPrefs?: {
        telegram_enabled?: boolean;
        email_enabled?: boolean;
        daily_frequency?: string;
        min_match_score?: number;
      } | null;
    }>('/api/dashboard/stats'),
};

export interface ResumeRecord {
  id: string;
  original_filename: string;
  mime_type: string;
  file_size_bytes: number;
  is_primary: boolean;
  extracted_text: string;
  parsed_data: {
    skills?: string[];
    technologies?: string[];
    experience_years?: number | null;
    experience?: string[];
    education?: string[];
    projects?: string[];
    certifications?: string[];
  };
  parse_status: string;
  created_at: string;
}

export const resumesApi = {
  list: () => apiFetch<{ resumes: ResumeRecord[] }>('/api/resumes'),
  upload: (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return apiFetch<{ resume: ResumeRecord }>('/api/resumes/upload', {
      method: 'POST',
      body: formData,
    });
  },
  update: (id: string, payload: { isPrimary?: boolean; parsedData?: ResumeRecord['parsed_data'] }) =>
    apiFetch<{ resume: ResumeRecord }>(`/api/resumes/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  remove: (id: string) =>
    apiFetch<{ deleted: boolean; id: string }>(`/api/resumes/${id}`, {
      method: 'DELETE',
    }),
};

export interface JobRecord {
  id: string;
  title: string;
  organization: string;
  job_category: string;
  department: string | null;
  location: string | null;
  is_remote: boolean;
  salary_display: string | null;
  opening_date: string | null;
  closing_date: string | null;
  official_notification_url: string | null;
  application_url: string | null;
  source_url: string;
  raw_text?: string;
  status: string;
  parse_status: string;
  discovered_at: string;
  source_name?: string | null;
}

export interface JobSourceRecord {
  id: string;
  name: string;
  slug: string;
  source_type: string;
  connector_type: string;
  base_url: string;
  feed_url: string | null;
  is_enabled: boolean;
  requires_manual_import: boolean;
  last_checked_at: string | null;
  last_status: string;
  last_error: string | null;
  latest_run?: {
    jobs_found: number;
    jobs_new: number;
    jobs_duplicate: number;
    status: string;
  } | null;
}

export const jobsApi = {
  list: (params: Record<string, string | number | undefined>) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    });
    return apiFetch<{
      jobs: JobRecord[];
      pagination: { page: number; limit: number; total: number };
    }>(`/api/jobs?${qs.toString()}`);
  },
  get: (id: string) =>
    apiFetch<{
      job: JobRecord;
      requirements: Record<string, unknown> | null;
      skills: Array<{ skill_name: string; requirement_type: string }>;
      match: Record<string, unknown> | null;
    }>(`/api/jobs/${id}`),
  manualImport: (payload: Record<string, unknown>) =>
    apiFetch<{ job: JobRecord }>('/api/jobs/manual-import', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  analyze: (id: string) =>
    apiFetch<{
      parsed_job: Record<string, unknown>;
      eligibility: {
        eligibility_status: string;
        reasons: Array<{ criterion: string; status: string; detail: string; reference: string }>;
      };
      match?: Record<string, unknown>;
      llm_explanation?: string;
    }>(`/api/jobs/${id}/analyze`, { method: 'POST' }),
  analyzeAll: () => apiFetch<{ analyzed: number }>('/api/jobs/analyze-all', { method: 'POST' }),
  matches: (minScore = 0) =>
    apiFetch<{
      matches: Array<{
        id: string;
        job_id: string;
        title: string;
        organization: string;
        job_category: string;
        location: string | null;
        overall_score: number;
        skills_score: number;
        experience_score: number;
        qualification_score: number;
        role_similarity_score: number;
        location_score: number;
        other_score: number;
        eligibility_status: string;
        matching_skills: string[];
        missing_skills: string[];
        experience_gap: string | null;
        location_match: string | null;
        llm_explanation: string | null;
        recommended_action: string | null;
        official_notification_url: string | null;
        source_url: string;
      }>;
    }>(`/api/jobs/matches?minScore=${minScore}`),
};

export interface AiPreferences {
  provider: 'ollama' | 'gemini';
  model: string;
  temperature: number;
  max_tokens: number;
  scoring_weights: {
    skills: number;
    experience: number;
    qualification: number;
    role_similarity: number;
    location: number;
    other: number;
  };
}

export const aiSettingsApi = {
  get: () => apiFetch<{ aiPreferences: AiPreferences; geminiConfigured: boolean }>('/api/settings/ai'),
  update: (payload: AiPreferences) =>
    apiFetch<{ aiPreferences: AiPreferences; geminiConfigured: boolean }>('/api/settings/ai', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
};

export const agentApi = {
  run: (jobId: string) =>
    apiFetch<{ workflow: { thread_id: string; status: string; current_node: string; state: Record<string, unknown> } }>(
      `/api/agent/run/${jobId}`,
      { method: 'POST' },
    ),
  runs: () =>
    apiFetch<{
      agentRuns: Array<{
        id: string;
        thread_id: string;
        job_title: string | null;
        organization: string | null;
        current_node: string | null;
        status: string;
        execution_logs: Array<{ node: string; message: string; timestamp: string }>;
        started_at: string;
      }>;
      sourceRuns: Array<{
        id: string;
        source_name: string;
        status: string;
        jobs_found: number;
        jobs_new: number;
        started_at: string;
      }>;
      auditLogs: Array<{
        id: string;
        action: string;
        entity_type: string;
        created_at: string;
      }>;
    }>('/api/agent/runs'),
};

export interface NotificationSettings {
  telegram_enabled: boolean;
  email_enabled: boolean;
  min_match_score: number;
  preferred_categories: string[];
  daily_frequency: 'immediate' | 'once' | 'twice';
  quiet_hours_start: string;
  quiet_hours_end: string;
}

export const notificationsApi = {
  list: () =>
    apiFetch<{
      notifications: Array<{
        id: string;
        channel: string;
        notification_type: string;
        title: string;
        status: string;
        error_message: string | null;
        created_at: string;
      }>;
    }>('/api/notifications'),
  getSettings: () =>
    apiFetch<{
      settings: NotificationSettings;
      channelsConfigured: { telegram: boolean; email: boolean };
    }>('/api/notifications/settings'),
  updateSettings: (payload: NotificationSettings) =>
    apiFetch<{ settings: NotificationSettings }>('/api/notifications/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  sendTest: (channel: 'telegram' | 'email') =>
    apiFetch<{ result: { status: string; reason?: string } }>('/api/notifications/test', {
      method: 'POST',
      body: JSON.stringify({ channel }),
    }),
  sendDigest: () =>
    apiFetch<{ result: { sentChannels: number; jobsIncluded: number; reason?: string } }>(
      '/api/notifications/send-digest',
      { method: 'POST' },
    ),
};

export interface ApplicationRecord {
  id: string;
  job_id: string;
  resume_id: string | null;
  status: string;
  job_title: string;
  organization: string;
  job_category: string;
  resume_filename: string | null;
  draft_answers: Record<string, string>;
  document_checklist: Array<{ item: string; ready: boolean }>;
  missing_info: string[];
  official_application_url: string | null;
  submission_reference: string | null;
  submitted_at: string | null;
  updated_at: string;
}

export const applicationsApi = {
  list: (status?: string) =>
    apiFetch<{ applications: ApplicationRecord[] }>(
      `/api/applications${status ? `?status=${encodeURIComponent(status)}` : ''}`,
    ),
  prepare: (jobId: string, resumeId?: string) =>
    apiFetch<{ application: ApplicationRecord }>('/api/applications/prepare', {
      method: 'POST',
      body: JSON.stringify({ jobId, resumeId }),
    }),
  update: (id: string, payload: { resumeId?: string | null; draftAnswers?: Record<string, string> }) =>
    apiFetch<{ application: ApplicationRecord }>(`/api/applications/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  approve: (id: string, notes?: string) =>
    apiFetch<{ application: ApplicationRecord }>(`/api/applications/${id}/approve`, {
      method: 'POST',
      body: JSON.stringify({ notes }),
    }),
  reject: (id: string, notes?: string) =>
    apiFetch<{ application: ApplicationRecord }>(`/api/applications/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ notes }),
    }),
  markSubmitted: (id: string, submissionReference?: string) =>
    apiFetch<{ application: ApplicationRecord }>(`/api/applications/${id}/mark-submitted`, {
      method: 'POST',
      body: JSON.stringify({ submissionReference }),
    }),
};

export const eligibilityApi = {
  list: (status?: string) =>
    apiFetch<{
      items: Array<{
        id: string;
        job_id: string;
        eligibility_status: string;
        eligibility_reasons: Array<{ criterion: string; status: string; detail: string; reference: string }>;
        title: string;
        organization: string;
        job_category: string;
        closing_date: string | null;
        official_notification_url: string | null;
        source_url: string;
        educational_qualification: string | null;
        min_percentage_or_cgpa: string | null;
        min_age: number | null;
        max_age: number | null;
      }>;
    }>(`/api/eligibility${status ? `?status=${encodeURIComponent(status)}` : ''}`),
};

export const sourcesApi = {
  list: () => apiFetch<{ sources: JobSourceRecord[] }>('/api/sources'),
  toggle: (id: string, isEnabled: boolean) =>
    apiFetch<{ source: JobSourceRecord }>(`/api/sources/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isEnabled }),
    }),
  run: (id: string) =>
    apiFetch<{ result: Record<string, unknown> }>(`/api/sources/${id}/run`, {
      method: 'POST',
    }),
  runAll: () =>
    apiFetch<{ results: Array<Record<string, unknown>> }>('/api/sources/run-all', {
      method: 'POST',
    }),
};
