'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { DashboardShell } from '@/components/DashboardShell';
import { useAuth } from '@/context/AuthContext';
import { applicationsApi, ApplicationRecord } from '@/lib/api';
import { CheckCircle2, ExternalLink } from 'lucide-react';

export default function AppliedJobsPage() {
  const { user, loading: authLoading } = useAuth();
  const [apps, setApps] = useState<ApplicationRecord[]>([]);
  const [refMap, setRefMap] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const loadApplied = async () => {
    try {
      const res = await applicationsApi.list('manual_handoff,approved,submitted,rejected');
      setApps(res.applications);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load applied jobs');
    }
  };

  useEffect(() => {
    if (user) loadApplied();
  }, [user]);

  const handleMarkSubmitted = async (id: string) => {
    setError(null);
    try {
      await applicationsApi.markSubmitted(id, refMap[id]);
      await loadApplied();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to mark submitted');
    }
  };

  return (
    <DashboardShell
      title="Applied Jobs"
      subtitle="Track approved handoffs, submitted applications, and reference numbers"
    >
      {!authLoading && !user ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-sm">
          Please{' '}
          <Link href="/login" className="text-indigo-500 font-medium hover:underline">
            sign in
          </Link>{' '}
          to view applied jobs.
        </div>
      ) : (
        <div className="space-y-4">
          {error && (
            <div className="rounded-lg border border-rose-300 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {apps.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
              No approved or submitted applications yet.
            </div>
          ) : (
            <div className="space-y-3">
              {apps.map((app) => (
                <div
                  key={app.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div>
                    <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-[11px] font-medium uppercase">
                      {app.status}
                    </span>
                    <h2 className="mt-1.5 font-semibold text-base">{app.job_title}</h2>
                    <p className="text-xs text-slate-500">
                      {app.organization}
                      {app.submission_reference ? ` • Ref: ${app.submission_reference}` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {app.official_application_url && (
                      <a
                        href={app.official_application_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        Portal <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    {app.status === 'manual_handoff' && (
                      <>
                        <input
                          type="text"
                          placeholder="Ref # (optional)"
                          value={refMap[app.id] || ''}
                          onChange={(e) => setRefMap((prev) => ({ ...prev, [app.id]: e.target.value }))}
                          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-2.5 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => handleMarkSubmitted(app.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Mark Submitted
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </DashboardShell>
  );
}
