'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { DashboardShell } from '@/components/DashboardShell';
import { useAuth } from '@/context/AuthContext';
import { jobsApi } from '@/lib/api';
import { ExternalLink, RefreshCw, Sparkles } from 'lucide-react';

export default function MatchedJobsPage() {
  const { user, loading: authLoading } = useAuth();
  const [minScore, setMinScore] = useState(0);
  const [matches, setMatches] = useState<Awaited<ReturnType<typeof jobsApi.matches>>['matches']>([]);
  const [analyzingAll, setAnalyzingAll] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadMatches = async () => {
    if (!user) return;
    try {
      const res = await jobsApi.matches(minScore);
      setMatches(res.matches);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load matches');
    }
  };

  useEffect(() => {
    loadMatches();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, minScore]);

  const handleAnalyzeAll = async () => {
    setAnalyzingAll(true);
    setError(null);
    setMessage(null);
    try {
      const res = await jobsApi.analyzeAll();
      setMessage(`Analyzed and scored ${res.analyzed} new job(s) against your resume & profile.`);
      await loadMatches();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Batch analysis failed');
    } finally {
      setAnalyzingAll(false);
    }
  };

  return (
    <DashboardShell
      title="Matched Jobs"
      subtitle="Hybrid explainable match scores (0-100) combining skills, experience, eligibility, role, and location"
    >
      {!authLoading && !user ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-sm">
          Please{' '}
          <Link href="/login" className="text-indigo-500 font-medium hover:underline">
            sign in
          </Link>{' '}
          to view matched jobs.
        </div>
      ) : (
        <div className="space-y-4">
          {message && (
            <div className="rounded-lg border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
              {message}
            </div>
          )}
          {error && (
            <div className="rounded-lg border border-rose-300 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <div className="flex items-center gap-3">
              <label className="text-xs font-medium text-slate-500">Minimum Score:</label>
              <select
                value={minScore}
                onChange={(e) => setMinScore(Number(e.target.value))}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm"
              >
                <option value={0}>All (0+)</option>
                <option value={50}>Moderate (50+)</option>
                <option value={75}>High Match (75+)</option>
              </select>
            </div>

            <button
              type="button"
              onClick={handleAnalyzeAll}
              disabled={analyzingAll}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${analyzingAll ? 'animate-spin' : ''}`} />
              {analyzingAll ? 'Matching Jobs...' : 'Match All Discovered Jobs'}
            </button>
          </div>

          {matches.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
              No matched jobs yet. Click <strong>Match All Discovered Jobs</strong> above to score all collected jobs against your resume & profile!
            </div>
          ) : (
            <div className="space-y-4">
              {matches.map((m) => (
                <div
                  key={m.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-3 py-0.5 text-xs font-bold text-white">
                          <Sparkles className="h-3 w-3" /> {Number(m.overall_score).toFixed(1)} / 100
                        </span>
                        <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-xs font-medium">
                          {m.eligibility_status}
                        </span>
                      </div>
                      <Link
                        href={`/jobs/${m.job_id}`}
                        className="mt-2 block text-base font-semibold hover:text-indigo-500"
                      >
                        {m.title}
                      </Link>
                      <p className="text-xs text-slate-500">
                        {m.organization} {m.location ? `• ${m.location}` : ''}
                      </p>
                    </div>

                    <a
                      href={m.official_notification_url || m.source_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Official Link <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-slate-500 font-medium">Matching Skills: </span>
                      <span className="text-emerald-600 dark:text-emerald-400">
                        {m.matching_skills?.join(', ') || 'None'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 font-medium">Missing Skills: </span>
                      <span className="text-rose-600 dark:text-rose-400">
                        {m.missing_skills?.join(', ') || 'None'}
                      </span>
                    </div>
                  </div>

                  {m.llm_explanation && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-line rounded-lg bg-slate-50 dark:bg-slate-950 p-3 border border-slate-200 dark:border-slate-800">
                      {m.llm_explanation}
                    </p>
                  )}

                  {m.recommended_action && (
                    <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
                      Recommended Next Action: {m.recommended_action}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </DashboardShell>
  );
}
