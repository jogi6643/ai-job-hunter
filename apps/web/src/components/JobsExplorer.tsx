'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { DashboardShell } from '@/components/DashboardShell';
import { useAuth } from '@/context/AuthContext';
import { jobsApi, JobRecord } from '@/lib/api';
import { ExternalLink, Plus, Search, X } from 'lucide-react';

export function JobsExplorer({
  title,
  subtitle,
  defaultCategory = '',
}: {
  title: string;
  subtitle: string;
  defaultCategory?: string;
}) {
  const { user, loading: authLoading } = useAuth();
  const [jobs, setJobs] = useState<JobRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [location, setLocation] = useState('');
  const [category, setCategory] = useState(defaultCategory);
  const [sort, setSort] = useState('discovered_at');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Manual Import modal state
  const [showImport, setShowImport] = useState(false);
  const [importTitle, setImportTitle] = useState('');
  const [importOrg, setImportOrg] = useState('');
  const [importCategory, setImportCategory] = useState('government');
  const [importLocation, setImportLocation] = useState('');
  const [importClosing, setImportClosing] = useState('');
  const [importUrl, setImportUrl] = useState('');
  const [importText, setImportText] = useState('');
  const [importing, setImporting] = useState(false);

  const loadJobs = async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const res = await jobsApi.list({ q, location, category, sort, page, limit: 20 });
      setJobs(res.jobs);
      setTotal(res.pagination.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load jobs');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) loadJobs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, page, sort, category]);

  const handleManualImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setImporting(true);
    setError(null);
    try {
      await jobsApi.manualImport({
        title: importTitle,
        organization: importOrg,
        jobCategory: importCategory,
        location: importLocation || null,
        closingDate: importClosing || null,
        sourceUrl: importUrl,
        rawText: importText,
      });
      setShowImport(false);
      setImportTitle('');
      setImportOrg('');
      setImportUrl('');
      setImportText('');
      await loadJobs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Manual import failed');
    } finally {
      setImporting(false);
    }
  };

  return (
    <DashboardShell title={title} subtitle={subtitle}>
      {!authLoading && !user ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-sm">
          Please{' '}
          <Link href="/login" className="text-indigo-500 font-medium hover:underline">
            sign in
          </Link>{' '}
          to browse and import jobs.
        </div>
      ) : (
        <div className="space-y-4">
          {error && (
            <div className="rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {/* Filters Bar */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col lg:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Search title, organization, or keywords..."
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && loadJobs()}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent pl-9 pr-3 py-2 text-sm"
              />
            </div>
            <input
              type="text"
              placeholder="Location (e.g. Delhi, Remote)"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
            />
            {!defaultCategory && (
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
              >
                <option value="">All Categories</option>
                <option value="government">Government</option>
                <option value="banking">Banking</option>
                <option value="psu">PSU</option>
                <option value="state_govt">State Govt</option>
                <option value="private">Private</option>
                <option value="mnc">MNC</option>
              </select>
            )}
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
            >
              <option value="discovered_at">Newest Discovered</option>
              <option value="closing_date">Upcoming Deadline</option>
              <option value="title">Title (A-Z)</option>
            </select>
            <button
              type="button"
              onClick={loadJobs}
              className="rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-4 py-2 text-sm font-medium"
            >
              Search
            </button>
            <button
              type="button"
              onClick={() => setShowImport(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500"
            >
              <Plus className="h-4 w-4" />
              Manual Import
            </button>
          </div>

          {/* Jobs List */}
          <div className="text-xs text-slate-500">Showing {jobs.length} of {total} active jobs</div>
          {loading ? (
            <div className="text-sm text-slate-500">Loading jobs...</div>
          ) : jobs.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
              No jobs found yet. Go to{' '}
              <Link href="/sources" className="text-indigo-500 hover:underline">
                Job Source Management
              </Link>{' '}
              to run collectors or use <strong>Manual Import</strong>.
            </div>
          ) : (
            <div className="space-y-3">
              {jobs.map((job) => (
                <div
                  key={job.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-indigo-50 dark:bg-indigo-950/60 px-2.5 py-0.5 text-[11px] font-medium text-indigo-600 dark:text-indigo-300 uppercase">
                        {job.job_category}
                      </span>
                      {job.is_remote && (
                        <span className="rounded-full bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-300">
                          Remote
                        </span>
                      )}
                      {job.closing_date && (
                        <span className="text-xs text-amber-600 dark:text-amber-400">
                          Deadline: {job.closing_date.slice(0, 10)}
                        </span>
                      )}
                    </div>
                    <Link
                      href={`/jobs/${job.id}`}
                      className="mt-1.5 block text-base font-semibold hover:text-indigo-500 truncate"
                    >
                      {job.title}
                    </Link>
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      {job.organization} {job.location ? `• ${job.location}` : ''}
                      {job.salary_display ? ` • ${job.salary_display}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Link
                      href={`/jobs/${job.id}`}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Details
                    </Link>
                    <a
                      href={job.official_notification_url || job.source_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
                    >
                      Official Link <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Pagination */}
          {total > 20 && (
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1 text-xs disabled:opacity-40"
              >
                Previous
              </button>
              <span className="text-xs text-slate-500">Page {page}</span>
              <button
                type="button"
                disabled={page * 20 >= total}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1 text-xs disabled:opacity-40"
              >
                Next
              </button>
            </div>
          )}

          {/* Manual Import Modal */}
          {showImport && (
            <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
              <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold text-base">Manual Job / Notification Import</h2>
                  <button type="button" onClick={() => setShowImport(false)}>
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <form onSubmit={handleManualImport} className="space-y-3">
                  <input
                    required
                    placeholder="Job Title"
                    value={importTitle}
                    onChange={(e) => setImportTitle(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
                  />
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      required
                      placeholder="Organization"
                      value={importOrg}
                      onChange={(e) => setImportOrg(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
                    />
                    <select
                      value={importCategory}
                      onChange={(e) => setImportCategory(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                    >
                      <option value="government">Government</option>
                      <option value="banking">Banking</option>
                      <option value="psu">PSU</option>
                      <option value="state_govt">State Govt</option>
                      <option value="private">Private</option>
                      <option value="mnc">MNC</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      placeholder="Location"
                      value={importLocation}
                      onChange={(e) => setImportLocation(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
                    />
                    <input
                      type="date"
                      value={importClosing}
                      onChange={(e) => setImportClosing(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
                    />
                  </div>
                  <input
                    required
                    type="url"
                    placeholder="Official Notification or Job URL"
                    value={importUrl}
                    onChange={(e) => setImportUrl(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
                  />
                  <textarea
                    required
                    rows={4}
                    placeholder="Paste job description or official notification text..."
                    value={importText}
                    onChange={(e) => setImportText(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowImport(false)}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={importing}
                      className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                    >
                      {importing ? 'Importing...' : 'Import Job'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}
    </DashboardShell>
  );
}
