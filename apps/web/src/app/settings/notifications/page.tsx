'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { DashboardShell } from '@/components/DashboardShell';
import { useAuth } from '@/context/AuthContext';
import { notificationsApi, NotificationSettings } from '@/lib/api';
import { Bell, Save, Send } from 'lucide-react';

const DEFAULT_SETTINGS: NotificationSettings = {
  telegram_enabled: false,
  email_enabled: false,
  min_match_score: 70,
  preferred_categories: [],
  daily_frequency: 'once',
  quiet_hours_start: '22:00',
  quiet_hours_end: '08:00',
};

export default function NotificationSettingsPage() {
  const { user, loading: authLoading } = useAuth();
  const [settings, setSettings] = useState<NotificationSettings>(DEFAULT_SETTINGS);
  const [configured, setConfigured] = useState({ telegram: false, email: false });
  const [history, setHistory] = useState<Awaited<ReturnType<typeof notificationsApi.list>>['notifications']>([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = async () => {
    try {
      const [sRes, lRes] = await Promise.all([
        notificationsApi.getSettings(),
        notificationsApi.list(),
      ]);
      if (sRes.settings && sRes.settings.daily_frequency) {
        setSettings(sRes.settings);
      }
      setConfigured(sRes.channelsConfigured);
      setHistory(lRes.notifications);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load notification settings');
    }
  };

  useEffect(() => {
    if (user) loadAll();
  }, [user]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      await notificationsApi.updateSettings(settings);
      setMessage('Notification preferences saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save preferences');
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async (channel: 'telegram' | 'email') => {
    setMessage(null);
    setError(null);
    try {
      const res = await notificationsApi.sendTest(channel);
      setMessage(`Test ${channel}: ${res.result.status}${res.result.reason ? ` (${res.result.reason})` : ''}`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Test failed');
    }
  };

  return (
    <DashboardShell
      title="Notification Settings"
      subtitle="Configure Telegram Bot, Email SMTP, minimum match score, frequency, and quiet hours"
    >
      {!authLoading && !user ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-sm">
          Please{' '}
          <Link href="/login" className="text-indigo-500 font-medium hover:underline">
            sign in
          </Link>{' '}
          to configure notifications.
        </div>
      ) : (
        <div className="space-y-6 max-w-4xl">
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

          <form onSubmit={handleSave} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-slate-800 p-4">
                <div>
                  <span className="font-medium text-sm block">Telegram Alerts</span>
                  <span className="text-xs text-slate-500">
                    Env: {configured.telegram ? 'Configured' : 'Not configured in .env'}
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={settings.telegram_enabled}
                  onChange={(e) => setSettings((s) => ({ ...s, telegram_enabled: e.target.checked }))}
                  className="h-4 w-4"
                />
              </label>

              <label className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-slate-800 p-4">
                <div>
                  <span className="font-medium text-sm block">Email SMTP Alerts</span>
                  <span className="text-xs text-slate-500">
                    Env: {configured.email ? 'Configured' : 'Not configured in .env'}
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={settings.email_enabled}
                  onChange={(e) => setSettings((s) => ({ ...s, email_enabled: e.target.checked }))}
                  className="h-4 w-4"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Min Match Score</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={settings.min_match_score}
                  onChange={(e) => setSettings((s) => ({ ...s, min_match_score: Number(e.target.value) }))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Frequency</label>
                <select
                  value={settings.daily_frequency}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      daily_frequency: e.target.value as NotificationSettings['daily_frequency'],
                    }))
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                >
                  <option value="immediate">Immediate</option>
                  <option value="once">Daily Summary (Once)</option>
                  <option value="twice">Twice Daily</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Quiet Hours Start</label>
                <input
                  type="time"
                  value={settings.quiet_hours_start}
                  onChange={(e) => setSettings((s) => ({ ...s, quiet_hours_start: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Quiet Hours End</label>
                <input
                  type="time"
                  value={settings.quiet_hours_end}
                  onChange={(e) => setSettings((s) => ({ ...s, quiet_hours_end: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => handleTest('telegram')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Send className="h-3.5 w-3.5" /> Test Telegram
                </button>
                <button
                  type="button"
                  onClick={() => handleTest('email')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Send className="h-3.5 w-3.5" /> Test Email
                </button>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Saving...' : 'Save Settings'}
              </button>
            </div>
          </form>

          {/* Delivery History */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
            <h2 className="text-base font-semibold flex items-center gap-2">
              <Bell className="h-4 w-4 text-indigo-500" /> Recent Notification History ({history.length})
            </h2>
            {history.length === 0 ? (
              <p className="text-xs text-slate-500">No notifications dispatched yet.</p>
            ) : (
              <div className="space-y-2 text-xs">
                {history.map((n) => (
                  <div
                    key={n.id}
                    className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2"
                  >
                    <div>
                      <strong className="uppercase text-indigo-500">[{n.channel}]</strong> {n.title}
                      {n.error_message && <span className="text-slate-500 ml-2">({n.error_message})</span>}
                    </div>
                    <span className="font-medium">{n.status}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </DashboardShell>
  );
}
