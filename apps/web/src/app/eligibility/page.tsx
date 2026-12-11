'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { DashboardShell } from '@/components/DashboardShell';
import { useAuth } from '@/context/AuthContext';
import { eligibilityApi } from '@/lib/api';
import { ExternalLink } from 'lucide-react';

export default function EligibilityPage() {
  const { user, loading: authLoading } = useAuth();
  const [statusFilter, setStatusFilter] = useState('');
  const [items, setItems] = useState<Awaited<ReturnType<typeof eligibilityApi.list>>['items']>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    eligibilityApi
      .list(statusFilter)
      .then((res) => setItems(res.items))
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load eligibility items'));
  }, [user, statusFilter]);

  return (
    <DashboardShell
      title="Eligibility Analysis"
      subtitle="Official qualification, age, experience, and notification verification results"
    >
      {!authLoading && !user ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-sm">
          Please{' '}
          <Link href="/login" className="text-indigo-500 font-medium hover:underline">
            sign in
          </Link>{' '}
          to view eligibility analysis.
        </div>
      ) : (
        <div className="space-y-4">
          {error && (
            <div className="rounded-lg border border-rose-300 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {[
              { value: '', label: 'All' },
              { value: 'ELIGIBLE', label: 'Eligible' },
              { value: 'NOT_ELIGIBLE', label: 'Not Eligible' },
              { value: 'NEEDS_MANUAL_VERIFICATION', label: 'Needs Verification' },
            ].map((tab) => (
              <button
                key={tab.label}
                type="button"
                onClick={() => setStatusFilter(tab.value)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium border ${
                  statusFilter === tab.value
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {items.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
              No jobs analyzed yet. Open any job in{' '}
              <Link href="/jobs" className="text-indigo-500 hover:underline">
                All Jobs
              </Link>{' '}
              and click <strong>Parse & Check Eligibility</strong>.
            </div>
          ) : (
            <div className="space-y-3">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <Link href={`/jobs/${item.job_id}`} className="font-semibold hover:text-indigo-500">
                        {item.title}
                      </Link>
                      <p className="text-xs text-slate-500">{item.organization}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${
                          item.eligibility_status === 'ELIGIBLE'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : item.eligibility_status === 'NOT_ELIGIBLE'
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                              : 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                        }`}
                      >
                        {item.eligibility_status}
                      </span>
                      <a
                        href={item.official_notification_url || item.source_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-indigo-500 hover:underline"
                      >
                        Notice <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </div>

                  <div className="space-y-1">
                    {(item.eligibility_reasons || []).map((r, idx) => (
                      <div key={idx} className="text-xs text-slate-600 dark:text-slate-300">
                        <strong>{r.criterion}:</strong> {r.detail}
                      </div>
                    ))}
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
