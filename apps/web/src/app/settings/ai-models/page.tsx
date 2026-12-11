'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { DashboardShell } from '@/components/DashboardShell';
import { useAuth } from '@/context/AuthContext';
import { aiSettingsApi, AiPreferences } from '@/lib/api';
import { Save } from 'lucide-react';

const DEFAULT_PREFS: AiPreferences = {
  provider: 'ollama',
  model: 'llama3.2:3b',
  temperature: 0.2,
  max_tokens: 2048,
  scoring_weights: {
    skills: 30,
    experience: 20,
    qualification: 20,
    role_similarity: 15,
    location: 10,
    other: 5,
  },
};

export default function AiModelSettingsPage() {
  const { user, loading: authLoading } = useAuth();
  const [prefs, setPrefs] = useState<AiPreferences>(DEFAULT_PREFS);
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    aiSettingsApi
      .get()
      .then((res) => {
        if (res.aiPreferences && res.aiPreferences.provider) {
          setPrefs(res.aiPreferences);
        }
        setGeminiConfigured(res.geminiConfigured);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load AI settings'));
  }, [user]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const res = await aiSettingsApi.update(prefs);
      setPrefs(res.aiPreferences);
      setMessage('AI model settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save AI settings');
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardShell
      title="AI Model Settings"
      subtitle="Switch between Google Gemini API and local Llama (Ollama) and tune matching weights"
    >
      {!authLoading && !user ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-sm">
          Please{' '}
          <Link href="/login" className="text-indigo-500 font-medium hover:underline">
            sign in
          </Link>{' '}
          to configure AI models.
        </div>
      ) : (
        <form onSubmit={handleSave} className="space-y-6 max-w-3xl">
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

          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Active Model Provider</h2>
              <span className="text-xs text-slate-500">
                Gemini API Key in .env: {geminiConfigured ? 'Configured' : 'Not set (uses fallback)'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Provider</label>
                <select
                  value={prefs.provider}
                  onChange={(e) => {
                    const provider = e.target.value as 'ollama' | 'gemini';
                    setPrefs((p) => ({
                      ...p,
                      provider,
                      model: provider === 'gemini' ? 'gemini-2.5-flash' : 'llama3.2:3b',
                    }));
                  }}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                >
                  <option value="ollama">Ollama (Local Llama — 16GB RAM Safe)</option>
                  <option value="gemini">Google Gemini API</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Model Name</label>
                <input
                  type="text"
                  value={prefs.model}
                  onChange={(e) => setPrefs((p) => ({ ...p, model: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Temperature (0 - 1)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="1"
                  value={prefs.temperature}
                  onChange={(e) => setPrefs((p) => ({ ...p, temperature: Number(e.target.value) }))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Max Tokens</label>
                <input
                  type="number"
                  min="64"
                  max="8192"
                  value={prefs.max_tokens}
                  onChange={(e) => setPrefs((p) => ({ ...p, max_tokens: Number(e.target.value) }))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
                />
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h2 className="text-base font-semibold">Hybrid Scoring Weights (%)</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              {Object.entries(prefs.scoring_weights).map(([key, val]) => (
                <div key={key}>
                  <label className="block text-xs font-medium text-slate-500 mb-1 capitalize">
                    {key.replace('_', ' ')}
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={val}
                    onChange={(e) =>
                      setPrefs((p) => ({
                        ...p,
                        scoring_weights: { ...p.scoring_weights, [key]: Number(e.target.value) },
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
                  />
                </div>
              ))}
            </div>
          </section>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Saving...' : 'Save AI Settings'}
            </button>
          </div>
        </form>
      )}
    </DashboardShell>
  );
}
