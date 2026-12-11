'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { DashboardShell } from '@/components/DashboardShell';
import { useAuth } from '@/context/AuthContext';
import { jobsApi, agentApi, applicationsApi, JobRecord } from '@/lib/api';
import { ArrowLeft, ExternalLink, FileCheck2, Play, ShieldCheck } from 'lucide-react';

export default function JobDetailsPage() {
  const params = useParams<{ id: string }>();
  const { user } = useAuth();
  const [job, setJob] = useState<JobRecord | null>(null);
  const [requirements, setRequirements] = useState<Record<string, unknown> | null>(null);
  const [skills, setSkills] = useState<Array<{ skill_name: string; requirement_type: string }>>([]);
  const [match, setMatch] = useState<Record<string, unknown> | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [runningAgent, setRunningAgent] = useState(false);
  const [preparingApp, setPreparingApp] = useState(false);
  const [agentMsg, setAgentMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadJob = async () => {
    if (!user || !params?.id) return;
    try {
      const res = await jobsApi.get(params.id);
      setJob(res.job);
      setRequirements(res.requirements);
      setSkills(res.skills);
      setMatch(res.match);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load job');
    }
  };

  useEffect(() => {
    loadJob();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, params?.id]);

  const handleAnalyze = async () => {
    if (!params?.id) return;
    setAnalyzing(true);
    setError(null);
    try {
      await jobsApi.analyze(params.id);
      await loadJob();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analysis failed');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleRunAgent = async () => {
    if (!params?.id) return;
    setRunningAgent(true);
    setError(null);
    setAgentMsg(null);
    try {
      const res = await agentApi.run(params.id);
      setAgentMsg(
        `LangGraph workflow ${res.workflow.status} at node "${res.workflow.current_node}".`,
      );
      await loadJob();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Agent workflow failed');
    } finally {
      setRunningAgent(false);
    }
  };

  const handlePrepareApp = async () => {
    if (!params?.id) return;
    setPreparingApp(true);
    setError(null);
    setAgentMsg(null);
    try {
      await applicationsApi.prepare(params.id);
      setAgentMsg('Application draft prepared! Review it in Application Assistant or Approval Center.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to prepare application');
    } finally {
      setPreparingApp(false);
    }
  };

  const eligStatus = (match?.eligibility_status as string) || null;
  const eligReasons = (match?.eligibility_reasons as Array<{
    criterion: string;
    status: string;
    detail: string;
    reference: string;
  }>) || [];

  return (
    <DashboardShell title={job?.title || 'Job Details'} subtitle={job?.organization || ''}>
      <div className="mb-4 flex items-center justify-between">
        <Link href="/jobs" className="inline-flex items-center gap-1.5 text-sm text-indigo-500 hover:underline">
          <ArrowLeft className="h-4 w-4" /> Back to Jobs
        </Link>
        {job && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleAnalyze}
              disabled={analyzing}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              <ShieldCheck className="h-4 w-4" />
              {analyzing ? 'Analyzing...' : 'Parse & Check Eligibility'}
            </button>
            <button
              type="button"
              onClick={handleRunAgent}
              disabled={runningAgent}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              <Play className="h-4 w-4" />
              {runningAgent ? 'Running Agent...' : 'Run LangGraph Agent'}
            </button>
            <button
              type="button"
              onClick={handlePrepareApp}
              disabled={preparingApp}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              <FileCheck2 className="h-4 w-4" />
              {preparingApp ? 'Preparing...' : 'Prepare Application'}
            </button>
          </div>
        )}
      </div>

      {agentMsg && (
        <div className="mb-4 rounded-lg border border-indigo-300 bg-indigo-50 dark:bg-indigo-950/40 px-4 py-3 text-sm text-indigo-700 dark:text-indigo-300">
          {agentMsg}
        </div>
      )}

      {error && (
        <div className="mb-4 rounded-lg border border-rose-300 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {job && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <span className="rounded-full bg-indigo-50 dark:bg-indigo-950/60 px-2.5 py-0.5 text-xs font-medium text-indigo-600 dark:text-indigo-300 uppercase">
                  {job.job_category}
                </span>
                <h2 className="mt-2 text-xl font-bold">{job.title}</h2>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {job.organization} {job.location ? `• ${job.location}` : ''}
                  {job.closing_date ? ` • Closing: ${job.closing_date.slice(0, 10)}` : ''}
                </p>
              </div>
              <div className="flex gap-2">
                {job.official_notification_url && (
                  <a
                    href={job.official_notification_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Official Notice <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
                <a
                  href={job.application_url || job.source_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500"
                >
                  Apply / Source <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>

            {skills.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {skills.map((s) => (
                  <span
                    key={`${s.requirement_type}-${s.skill_name}`}
                    className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-xs"
                  >
                    {s.skill_name}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Eligibility & Parsed Requirements */}
          {(eligStatus || requirements) && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold">Eligibility & Official Requirements</h3>
                {eligStatus && (
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${
                      eligStatus === 'ELIGIBLE'
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : eligStatus === 'NOT_ELIGIBLE'
                          ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                          : 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                    }`}
                  >
                    {eligStatus}
                  </span>
                )}
              </div>

              {requirements && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                    <span className="text-slate-500 block">Qualification</span>
                    <strong className="mt-1 block">
                      {(requirements.educational_qualification as string) || 'Not specified'}
                    </strong>
                  </div>
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                    <span className="text-slate-500 block">Min % / CGPA</span>
                    <strong className="mt-1 block">
                      {(requirements.min_percentage_or_cgpa as string) || 'Not specified'}
                    </strong>
                  </div>
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                    <span className="text-slate-500 block">Age Limit</span>
                    <strong className="mt-1 block">
                      {requirements.min_age || requirements.max_age
                        ? `${requirements.min_age ?? 'N/A'} - ${requirements.max_age ?? 'N/A'} yrs`
                        : 'Not specified'}
                    </strong>
                  </div>
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                    <span className="text-slate-500 block">Needs Manual Check</span>
                    <strong className="mt-1 block">
                      {requirements.needs_manual_verification ? 'Yes' : 'No'}
                    </strong>
                  </div>
                </div>
              )}

              {eligReasons.length > 0 && (
                <div className="space-y-2">
                  {eligReasons.map((r, i) => (
                    <div
                      key={i}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div>
                        <span className="font-semibold">{r.criterion}:</span> {r.detail}
                      </div>
                      <span className="text-[11px] font-medium text-slate-500 shrink-0">{r.status}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <h3 className="text-sm font-semibold mb-2">Extracted Description / Notice Content</h3>
            <pre className="whitespace-pre-wrap rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 text-xs max-h-96 overflow-y-auto">
              {job.raw_text || 'No raw text available.'}
            </pre>
          </div>
        </div>
      )}
    </DashboardShell>
  );
}
