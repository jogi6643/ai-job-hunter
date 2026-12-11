'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { DashboardShell } from '@/components/DashboardShell';
import { useAuth } from '@/context/AuthContext';
import { applicationsApi, ApplicationRecord } from '@/lib/api';
import { Check, ExternalLink, X } from 'lucide-react';

export default function ApprovalsPage() {
  const { user, loading: authLoading } = useAuth();
  const [pending, setPending] = useState<ApplicationRecord[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadPending = async () => {
    try {
      const res = await applicationsApi.list('awaiting_approval,draft');
      setPending(res.applications);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load pending approvals');
    }
  };

  useEffect(() => {
    if (user) loadPending();
  }, [user]);

  const handleApprove = async (id: string) => {
    setMessage(null);
    setError(null);
    try {
      await applicationsApi.approve(id, 'Approved via Approval Center');
      setMessage('Application approved and handed off! Complete any CAPTCHA/OTP/payment on the official portal.');
      await loadPending();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Approval failed');
    }
  };

  const handleReject = async (id: string) => {
    setMessage(null);
    setError(null);
    try {
      await applicationsApi.reject(id, 'Rejected via Approval Center');
      setMessage('Application rejected.');
      await loadPending();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rejection failed');
    }
  };

  return (
    <DashboardShell
      title="Approval Center"
      subtitle="Human-in-the-loop gate: no application is submitted without your explicit approval"
    >
      {!authLoading && !user ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-sm">
          Please{' '}
          <Link href="/login" className="text-indigo-500 font-medium hover:underline">
            sign in
          </Link>{' '}
          to review pending approvals.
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

          {pending.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
              No applications awaiting approval.
            </div>
          ) : (
            <div className="space-y-4">
              {pending.map((app) => (
                <div
                  key={app.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <h2 className="text-base font-semibold">{app.job_title}</h2>
                      <p className="text-xs text-slate-500">
                        {app.organization} • Resume: {app.resume_filename || 'None'}
                      </p>
                    </div>
                    {app.official_application_url && (
                      <a
                        href={app.official_application_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-indigo-500 hover:underline"
                      >
                        Official Application URL <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>

                  <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-1">
                    {Object.entries(app.draft_answers || {}).map(([k, v]) => (
                      <div key={k}>
                        <strong className="capitalize">{k.replace(/_/g, ' ')}:</strong>{' '}
                        {typeof v === 'string' ? v : JSON.stringify(v)}
                      </div>
                    ))}
                  </div>

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => handleReject(app.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 dark:border-rose-800 px-4 py-2 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                    >
                      <X className="h-3.5 w-3.5" /> Reject
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApprove(app.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500"
                    >
                      <Check className="h-3.5 w-3.5" /> Approve & Handoff
                    </button>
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
