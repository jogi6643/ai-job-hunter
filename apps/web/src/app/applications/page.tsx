'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { DashboardShell } from '@/components/DashboardShell';
import { useAuth } from '@/context/AuthContext';
import { applicationsApi, ApplicationRecord } from '@/lib/api';
import { ExternalLink, Save } from 'lucide-react';

export default function ApplicationsPage() {
  const { user, loading: authLoading } = useAuth();
  const [apps, setApps] = useState<ApplicationRecord[]>([]);
  const [selected, setSelected] = useState<ApplicationRecord | null>(null);
  const [draftAnswers, setDraftAnswers] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadApps = async () => {
    try {
      const res = await applicationsApi.list();
      setApps(res.applications);
      if (res.applications.length > 0 && !selected) {
        setSelected(res.applications[0]);
        setDraftAnswers(res.applications[0].draft_answers || {});
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load applications');
    }
  };

  useEffect(() => {
    if (user) loadApps();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const res = await applicationsApi.update(selected.id, { draftAnswers });
      setSelected(res.application);
      setMessage('Application draft saved. Review it in the Approval Center when ready.');
      await loadApps();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save draft');
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardShell
      title="Application Assistant"
      subtitle="Review and edit draft answers, document checklists, and missing information"
    >
      {!authLoading && !user ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-sm">
          Please{' '}
          <Link href="/login" className="text-indigo-500 font-medium hover:underline">
            sign in
          </Link>{' '}
          to prepare applications.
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

          {apps.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
              No application drafts yet. Open a job in{' '}
              <Link href="/jobs" className="text-indigo-500 hover:underline">
                All Jobs
              </Link>{' '}
              and click <strong>Prepare Application</strong>.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="space-y-2">
                {apps.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => {
                      setSelected(a);
                      setDraftAnswers(a.draft_answers || {});
                    }}
                    className={`w-full text-left rounded-xl border p-4 transition-colors ${
                      selected?.id === a.id
                        ? 'border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/30'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                    }`}
                  >
                    <div className="text-sm font-semibold truncate">{a.job_title}</div>
                    <div className="text-xs text-slate-500 mt-1">
                      {a.organization} • <span className="uppercase">{a.status}</span>
                    </div>
                  </button>
                ))}
              </div>

              {selected && (
                <form
                  onSubmit={handleSave}
                  className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-semibold text-base">{selected.job_title}</h2>
                      <p className="text-xs text-slate-500">
                        Resume: {selected.resume_filename || 'None attached'}
                      </p>
                    </div>
                    {selected.official_application_url && (
                      <a
                        href={selected.official_application_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-indigo-500 hover:underline"
                      >
                        Official Portal <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>

                  {selected.missing_info?.length > 0 && (
                    <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-800 dark:text-amber-300">
                      Missing profile info: {selected.missing_info.join(', ')}
                    </div>
                  )}

                  <div className="space-y-3">
                    {Object.entries(draftAnswers).map(([k, v]) => (
                      <div key={k}>
                        <label className="block text-xs font-medium text-slate-500 mb-1 capitalize">
                          {k.replace(/_/g, ' ')}
                        </label>
                        <textarea
                          rows={k === 'cover_note' ? 3 : 1}
                          value={typeof v === 'string' ? v : JSON.stringify(v)}
                          onChange={(e) => setDraftAnswers((prev) => ({ ...prev, [k]: e.target.value }))}
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
                        />
                      </div>
                    ))}
                  </div>

                  {selected.document_checklist?.length > 0 && (
                    <div>
                      <h3 className="text-xs font-semibold text-slate-500 uppercase mb-2">
                        Document Checklist
                      </h3>
                      <ul className="space-y-1 text-xs">
                        {selected.document_checklist.map((doc, idx) => (
                          <li key={idx}>
                            {doc.ready ? '✅' : '⬜'} {doc.item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="flex justify-between items-center pt-2">
                    <Link href="/approvals" className="text-xs text-indigo-500 hover:underline">
                      Go to Approval Center →
                    </Link>
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                    >
                      <Save className="h-3.5 w-3.5" />
                      {saving ? 'Saving...' : 'Save Draft'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      )}
    </DashboardShell>
  );
}
