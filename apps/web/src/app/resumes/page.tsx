'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { DashboardShell } from '@/components/DashboardShell';
import { useAuth } from '@/context/AuthContext';
import { resumesApi, ResumeRecord } from '@/lib/api';
import { FileText, Upload, Star, Trash2, Save } from 'lucide-react';

export default function ResumesPage() {
  const { user, loading: authLoading } = useAuth();
  const [resumes, setResumes] = useState<ResumeRecord[]>([]);
  const [selected, setSelected] = useState<ResumeRecord | null>(null);
  const [skillsCsv, setSkillsCsv] = useState('');
  const [educationText, setEducationText] = useState('');
  const [projectsText, setProjectsText] = useState('');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadResumes = async () => {
    try {
      const res = await resumesApi.list();
      setResumes(res.resumes);
      if (res.resumes.length > 0 && !selected) {
        selectResume(res.resumes[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load resumes');
    }
  };

  useEffect(() => {
    if (user) {
      loadResumes();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const selectResume = (r: ResumeRecord) => {
    setSelected(r);
    setSkillsCsv((r.parsed_data?.skills || []).join(', '));
    setEducationText((r.parsed_data?.education || []).join('\n'));
    setProjectsText((r.parsed_data?.projects || []).join('\n'));
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    setMessage(null);
    try {
      const res = await resumesApi.upload(file);
      setMessage(`Uploaded "${res.resume.original_filename}" (${res.resume.parse_status}).`);
      await loadResumes();
      selectResume(res.resume);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSetPrimary = async (id: string) => {
    setError(null);
    try {
      const res = await resumesApi.update(id, { isPrimary: true });
      setMessage(`Set "${res.resume.original_filename}" as primary resume.`);
      await loadResumes();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to set primary resume');
    }
  };

  const handleSaveParsed = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const res = await resumesApi.update(selected.id, {
        parsedData: {
          ...selected.parsed_data,
          skills: skillsCsv.split(',').map((s) => s.trim()).filter(Boolean),
          education: educationText.split('\n').map((s) => s.trim()).filter(Boolean),
          projects: projectsText.split('\n').map((s) => s.trim()).filter(Boolean),
        },
      });
      setMessage('Parsed resume data updated.');
      selectResume(res.resume);
      await loadResumes();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save resume data');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setError(null);
    try {
      await resumesApi.remove(id);
      if (selected?.id === id) setSelected(null);
      setMessage('Resume deleted.');
      await loadResumes();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete resume');
    }
  };

  return (
    <DashboardShell
      title="Resume Management"
      subtitle="Upload PDF/DOCX resumes, inspect extracted data, edit fields, and choose your primary resume"
    >
      {!authLoading && !user ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <p className="text-sm">
            Please{' '}
            <Link href="/login" className="text-indigo-500 font-medium hover:underline">
              sign in
            </Link>{' '}
            to upload and manage resumes.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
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

          {/* Upload Card */}
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Upload className="h-6 w-6 text-indigo-500 shrink-0" />
              <div>
                <h2 className="font-semibold text-sm">Upload Resume (PDF or DOCX, max 10 MB)</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Stored privately in local storage and parsed for skills, experience, education, and projects.
                </p>
              </div>
            </div>
            <label className="cursor-pointer rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 shrink-0">
              {uploading ? 'Uploading...' : 'Choose File'}
              <input
                type="file"
                accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                onChange={handleUpload}
                disabled={uploading}
                className="hidden"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Resume List */}
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-500 uppercase tracking-wider">
                Uploaded Resumes ({resumes.length})
              </h3>
              {resumes.length === 0 ? (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 text-sm text-slate-500">
                  No resumes uploaded yet.
                </div>
              ) : (
                resumes.map((r) => (
                  <div
                    key={r.id}
                    onClick={() => selectResume(r)}
                    className={`cursor-pointer rounded-xl border p-4 transition-colors ${
                      selected?.id === r.id
                        ? 'border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/30'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText className="h-4 w-4 text-indigo-500 shrink-0" />
                        <span className="text-sm font-medium truncate">{r.original_filename}</span>
                      </div>
                      {r.is_primary && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-950/60 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                          <Star className="h-3 w-3" /> Primary
                        </span>
                      )}
                    </div>
                    <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                      <span>Status: {r.parse_status}</span>
                      <div className="flex items-center gap-2">
                        {!r.is_primary && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSetPrimary(r.id);
                            }}
                            className="text-indigo-500 hover:underline"
                          >
                            Set Primary
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDelete(r.id);
                          }}
                          className="text-rose-500 hover:text-rose-600"
                          aria-label="Delete resume"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Extracted & Editable Details */}
            <div className="lg:col-span-2">
              {selected ? (
                <form
                  onSubmit={handleSaveParsed}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold">Edit Parsed Information — {selected.original_filename}</h3>
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                    >
                      <Save className="h-3.5 w-3.5" />
                      {saving ? 'Saving...' : 'Save Changes'}
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">
                      Extracted Skills (comma-separated)
                    </label>
                    <textarea
                      rows={2}
                      value={skillsCsv}
                      onChange={(e) => setSkillsCsv(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">
                      Education (one per line)
                    </label>
                    <textarea
                      rows={3}
                      value={educationText}
                      onChange={(e) => setEducationText(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">
                      Projects (one per line)
                    </label>
                    <textarea
                      rows={3}
                      value={projectsText}
                      onChange={(e) => setProjectsText(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">
                      Extracted Raw Text (Read-Only Preview)
                    </label>
                    <pre className="max-h-48 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 text-xs whitespace-pre-wrap">
                      {selected.extracted_text || 'No text extracted yet.'}
                    </pre>
                  </div>
                </form>
              ) : (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
                  Select an uploaded resume to inspect and edit its extracted information.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </DashboardShell>
  );
}
