'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { DashboardShell } from '@/components/DashboardShell';
import { useAuth } from '@/context/AuthContext';
import { sourcesApi, JobSourceRecord } from '@/lib/api';
import { ExternalLink, Play, RefreshCw } from 'lucide-react';

export default function JobSourcesPage() {
  const { user, loading: authLoading } = useAuth();
  const [sources, setSources] = useState<JobSourceRecord[]>([]);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [runningAll, setRunningAll] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadSources = async () => {
    try {
      const res = await sourcesApi.list();
      setSources(res.sources);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load sources');
    }
  };

  useEffect(() => {
    if (user) loadSources();
  }, [user]);

  const handleToggle = async (s: JobSourceRecord) => {
    setError(null);
    try {
      await sourcesApi.toggle(s.id, !s.is_enabled);
      await loadSources();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update source');
    }
  };

  const handleRun = async (s: JobSourceRecord) => {
    setRunningId(s.id);
    setError(null);
    setMessage(null);
    try {
      const res = await sourcesApi.run(s.id);
      const r = res.result as { status?: string; jobsNew?: number; jobsFound?: number; error?: string };
      setMessage(
        `${s.name}: ${r.status} (${r.jobsNew ?? 0} new / ${r.jobsFound ?? 0} found)${r.error ? ` — ${r.error}` : ''}`,
      );
      await loadSources();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Source run failed');
    } finally {
      setRunningId(null);
    }
  };

  const handleRunAll = async () => {
    setRunningAll(true);
    setError(null);
    setMessage(null);
    try {
      const res = await sourcesApi.runAll();
      setMessage(`Completed collection across ${res.results.length} enabled sources.`);
      await loadSources();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Run all failed');
    } finally {
      setRunningAll(false);
    }
  };

  return (
    <DashboardShell
      title="Job Source Management"
      subtitle="Manage official Government, Banking, and Private/MNC connectors"
    >
      {!authLoading && !user ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-sm">
          Please{' '}
          <Link href="/login" className="text-indigo-500 font-medium hover:underline">
            sign in
          </Link>{' '}
          to manage job sources.
        </div>
      ) : (
        <div className="space-y-4">
          {message && (
            <div className="rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
              {message}
            </div>
          )}
          {error && (
            <div className="rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleRunAll}
              disabled={runningAll}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${runningAll ? 'animate-spin' : ''}`} />
              {runningAll ? 'Collecting All...' : 'Run All Enabled Sources'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {sources.map((s) => (
              <div
                key={s.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold">{s.name}</span>
                      <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] uppercase">
                        {s.source_type} • {s.connector_type}
                      </span>
                    </div>
                    <a
                      href={s.feed_url || s.base_url}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 inline-flex items-center gap-1 text-xs text-indigo-500 hover:underline"
                    >
                      {s.base_url} <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleToggle(s)}
                    className={`rounded-full px-3 py-1 text-xs font-medium ${
                      s.is_enabled
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {s.is_enabled ? 'Enabled' : 'Disabled'}
                  </button>
                </div>

                <div className="text-xs text-slate-500 dark:text-slate-400 space-y-1">
                  <div>
                    Status: <strong>{s.last_status}</strong>
                    {s.last_checked_at && ` • Last checked: ${new Date(s.last_checked_at).toLocaleString()}`}
                  </div>
                  {s.latest_run && (
                    <div>
                      Last run: {s.latest_run.jobs_found} found, {s.latest_run.jobs_new} new,{' '}
                      {s.latest_run.jobs_duplicate} duplicate
                    </div>
                  )}
                  {s.last_error && <div className="text-rose-500">{s.last_error}</div>}
                </div>

                <div className="pt-1 flex justify-end">
                  {s.requires_manual_import ? (
                    <Link
                      href="/jobs"
                      className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Manual Import Only
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleRun(s)}
                      disabled={runningId === s.id}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                    >
                      <Play className="h-3 w-3" />
                      {runningId === s.id ? 'Running...' : 'Run Now'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </DashboardShell>
  );
}
