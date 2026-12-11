'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { DashboardShell } from '@/components/DashboardShell';
import { useAuth } from '@/context/AuthContext';
import { dashboardApi, DashboardStats, notificationsApi } from '@/lib/api';
import {
  Briefcase,
  Sparkles,
  ShieldCheck,
  ShieldAlert,
  HelpCircle,
  TrendingUp,
  Clock,
  CheckCircle2,
  CalendarClock,
  ArrowRight,
  FileText,
  Bell,
  Send,
} from 'lucide-react';

const DEFAULT_STATS: DashboardStats = {
  totalJobs: 0,
  newJobs: 0,
  eligibleJobs: 0,
  notEligibleJobs: 0,
  needsVerification: 0,
  highMatchJobs: 0,
  pendingApplications: 0,
  submittedApplications: 0,
  upcomingDeadlines: 0,
};

export default function DashboardOverviewPage() {
  const { user, loading: authLoading } = useAuth();
  const [stats, setStats] = useState<DashboardStats>(DEFAULT_STATS);
  const [primaryResume, setPrimaryResume] = useState<{
    id: string;
    original_filename: string;
    parse_status: string;
    parsed_data: { skills?: string[]; experience_years?: number | null; education?: string[] };
  } | null>(null);
  const [topMatches, setTopMatches] = useState<
    Array<{
      job_id: string;
      overall_score: number;
      eligibility_status: string;
      title: string;
      organization: string;
      location: string | null;
    }>
  >([]);
  const [notifPrefs, setNotifPrefs] = useState<{
    telegram_enabled?: boolean;
    email_enabled?: boolean;
    daily_frequency?: string;
    min_match_score?: number;
  } | null>(null);
  const [digestMsg, setDigestMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    dashboardApi
      .stats()
      .then((res) => {
        setStats(res.stats);
        setPrimaryResume(res.primaryResume ?? null);
        setTopMatches(res.topMatches ?? []);
        setNotifPrefs(res.notificationPrefs ?? null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load stats'));
  }, [user]);

  const handleSendDigestNow = async () => {
    setDigestMsg(null);
    setError(null);
    try {
      const res = await notificationsApi.sendDigest();
      setDigestMsg(
        `Daily digest processed: ${res.result.jobsIncluded} jobs included, ${res.result.sentChannels} channel(s) sent${res.result.reason ? ` (${res.result.reason})` : ''}.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send daily digest');
    }
  };

  const cards = [
    { label: 'Total Jobs Discovered', value: stats.totalJobs, icon: Briefcase, tone: 'text-indigo-500' },
    { label: 'New Jobs (48h)', value: stats.newJobs, icon: Sparkles, tone: 'text-sky-500' },
    { label: 'Eligible Jobs', value: stats.eligibleJobs, icon: ShieldCheck, tone: 'text-emerald-500' },
    { label: 'Not Eligible Jobs', value: stats.notEligibleJobs, icon: ShieldAlert, tone: 'text-rose-500' },
    { label: 'Needs Verification', value: stats.needsVerification, icon: HelpCircle, tone: 'text-amber-500' },
    { label: 'High-Match Jobs (75+)', value: stats.highMatchJobs, icon: TrendingUp, tone: 'text-violet-500' },
    { label: 'Pending Applications', value: stats.pendingApplications, icon: Clock, tone: 'text-orange-500' },
    { label: 'Submitted Applications', value: stats.submittedApplications, icon: CheckCircle2, tone: 'text-teal-500' },
    { label: 'Upcoming Deadlines (7d)', value: stats.upcomingDeadlines, icon: CalendarClock, tone: 'text-pink-500' },
  ];

  return (
    <DashboardShell
      title="Dashboard Overview"
      subtitle="Real-time summary of your resume, discovered vacancies, matches, and daily alerts"
    >
      {!authLoading && !user && (
        <div className="mb-6 rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/70 dark:bg-indigo-950/30 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-semibold text-base">Welcome to AI Job Hunter Agent</h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
              Create your local account or sign in to upload your resume, view matched jobs, and enable daily alerts.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <Link
              href="/register"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500"
            >
              Create Account
            </Link>
            <Link
              href="/login"
              className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm font-medium hover:bg-white dark:hover:bg-slate-800"
            >
              Sign In
            </Link>
          </div>
        </div>
      )}

      {digestMsg && (
        <div className="mb-6 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
          {digestMsg}
        </div>
      )}
      {error && (
        <div className="mb-6 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
                  {card.label}
                </span>
                <Icon className={`h-5 w-5 ${card.tone}`} />
              </div>
              <p className="mt-3 text-3xl font-bold tracking-tight">{card.value}</p>
            </div>
          );
        })}
      </div>

      {user && (
        <div className="mt-8 grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Active Primary Resume Card */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold flex items-center gap-2">
                <FileText className="h-4 w-4 text-indigo-500" /> Active Primary Resume
              </h2>
              <Link href="/resumes" className="text-xs text-indigo-500 hover:underline">
                Manage Resumes →
              </Link>
            </div>
            {primaryResume ? (
              <div className="space-y-3">
                <div className="text-sm font-medium">
                  {primaryResume.original_filename}{' '}
                  <span className="text-xs text-slate-500">({primaryResume.parse_status})</span>
                </div>
                {primaryResume.parsed_data?.experience_years != null && (
                  <div className="text-xs text-slate-500">
                    Detected Experience: <strong>{primaryResume.parsed_data.experience_years}+ years</strong>
                  </div>
                )}
                <div className="flex flex-wrap gap-1.5">
                  {(primaryResume.parsed_data?.skills || []).slice(0, 14).map((skill) => (
                    <span
                      key={skill}
                      className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-[11px]"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                No resume uploaded yet. Upload your PDF/DOCX in{' '}
                <Link href="/resumes" className="text-indigo-500 hover:underline">
                  Resume Management
                </Link>
                .
              </p>
            )}
          </section>

          {/* Daily Job Notification Schedule Card */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold flex items-center gap-2">
                <Bell className="h-4 w-4 text-indigo-500" /> Daily Job Notifications (9:00 AM Cron)
              </h2>
              <Link href="/settings/notifications" className="text-xs text-indigo-500 hover:underline">
                Settings →
              </Link>
            </div>
            <div className="text-xs text-slate-500 space-y-1">
              <div>
                Telegram: <strong>{notifPrefs?.telegram_enabled ? 'Enabled' : 'Disabled'}</strong> • Email:{' '}
                <strong>{notifPrefs?.email_enabled ? 'Enabled' : 'Disabled'}</strong>
              </div>
              <div>
                Min Match Score: <strong>{notifPrefs?.min_match_score ?? 70}%</strong> • Frequency:{' '}
                <strong>{notifPrefs?.daily_frequency ?? 'once'}</strong>
              </div>
            </div>
            <div className="pt-1">
              <button
                type="button"
                onClick={handleSendDigestNow}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Send className="h-3.5 w-3.5" /> Send Today&apos;s Digest Now
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Top Matched Jobs Preview */}
      {user && topMatches.length > 0 && (
        <section className="mt-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Top Matched Jobs</h2>
            <Link href="/jobs/matched" className="text-xs text-indigo-500 hover:underline">
              View All Matches →
            </Link>
          </div>
          <div className="space-y-2">
            {topMatches.map((m) => (
              <Link
                key={m.job_id}
                href={`/jobs/${m.job_id}`}
                className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-slate-800 p-3 hover:border-indigo-400 transition-colors"
              >
                <div>
                  <div className="text-sm font-medium">{m.title}</div>
                  <div className="text-xs text-slate-500">
                    {m.organization} {m.location ? `• ${m.location}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs text-slate-500">{m.eligibility_status}</span>
                  <span className="rounded-full bg-indigo-600 px-2.5 py-0.5 text-xs font-bold text-white">
                    {Number(m.overall_score).toFixed(0)}%
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-4">
        <Link
          href="/profile"
          className="group rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 hover:border-indigo-400 dark:hover:border-indigo-700 transition-colors flex items-center justify-between"
        >
          <div>
            <h3 className="font-semibold">Complete Your Eligibility & Profile</h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              Enter your degree, specialization, percentage/CGPA, DOB, category, and skills.
            </p>
          </div>
          <ArrowRight className="h-5 w-5 text-slate-400 group-hover:text-indigo-500" />
        </Link>

        <Link
          href="/sources"
          className="group rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 hover:border-indigo-400 dark:hover:border-indigo-700 transition-colors flex items-center justify-between"
        >
          <div>
            <h3 className="font-semibold">Run Job Discovery Sources</h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              Collect vacancies from UPSC, SSC, IBPS, SBI, UCO Bank, and Remotive API.
            </p>
          </div>
          <ArrowRight className="h-5 w-5 text-slate-400 group-hover:text-indigo-500" />
        </Link>
      </div>
    </DashboardShell>
  );
}
