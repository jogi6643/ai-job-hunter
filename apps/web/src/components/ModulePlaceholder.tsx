'use client';

import React from 'react';
import { DashboardShell } from '@/components/DashboardShell';
import { Layers } from 'lucide-react';

export function ModulePlaceholder({
  title,
  phase,
  description,
}: {
  title: string;
  phase: string;
  description: string;
}) {
  return (
    <DashboardShell title={title} subtitle={`Scheduled for ${phase}`}>
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center max-w-xl mx-auto mt-8">
        <Layers className="h-10 w-10 text-indigo-500 mx-auto" />
        <h2 className="mt-4 text-lg font-semibold">{title}</h2>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">{description}</p>
        <span className="mt-4 inline-block rounded-full bg-indigo-50 dark:bg-indigo-950/60 px-3 py-1 text-xs font-medium text-indigo-600 dark:text-indigo-300">
          {phase}
        </span>
      </div>
    </DashboardShell>
  );
}
