import React from 'react';

export function CampaignsSkeleton() {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 p-6 animate-pulse">
      {Array.from({ length: 6 }).map((_, i) => (
        <div 
          key={i} 
          className="border border-slate-200 dark:border-slate-800 rounded-2xl p-6 bg-white dark:bg-slate-900 h-64 flex flex-col justify-between"
        >
          <div className="flex items-start justify-between mb-4">
            <div className="w-12 h-12 rounded-xl bg-slate-200 dark:bg-slate-800 shrink-0"></div>
            <div className="flex gap-1">
              <div className="w-7 h-7 rounded-lg bg-slate-200 dark:bg-slate-800"></div>
              <div className="w-7 h-7 rounded-lg bg-slate-200 dark:bg-slate-800"></div>
            </div>
          </div>
          <div className="space-y-2">
            <div className="h-5 w-3/4 bg-slate-200 dark:bg-slate-800 rounded-lg"></div>
            <div className="h-3.5 w-1/2 bg-slate-200 dark:bg-slate-800 rounded-lg"></div>
          </div>
          <div className="mt-auto pt-4 space-y-3">
            <div className="flex gap-2">
              <div className="w-16 h-5 rounded bg-slate-200 dark:bg-slate-800"></div>
              <div className="w-12 h-5 rounded bg-slate-200 dark:bg-slate-800"></div>
            </div>
            <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-1.5"></div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function TasksSkeleton() {
  return (
    <div className="space-y-3 p-6 max-w-4xl mx-auto animate-pulse">
      {Array.from({ length: 5 }).map((_, i) => (
        <div 
          key={i} 
          className="flex items-center justify-between p-4 rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900"
        >
          <div className="flex items-center gap-3">
            <div className="w-5 h-5 rounded-full bg-slate-200 dark:bg-slate-800"></div>
            <div className="space-y-1.5">
              <div className="h-4 w-48 bg-slate-200 dark:bg-slate-800 rounded"></div>
              <div className="h-3 w-16 bg-slate-200 dark:bg-slate-800 rounded"></div>
            </div>
          </div>
          <div className="flex items-center gap-6">
            <div className="h-3.5 w-20 bg-slate-200 dark:bg-slate-800 rounded"></div>
            <div className="h-6 w-20 bg-slate-200 dark:bg-slate-800 rounded-full"></div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function InboxSkeleton() {
  return (
    <div className="space-y-3 p-6 max-w-4xl mx-auto animate-pulse">
      {Array.from({ length: 4 }).map((_, i) => (
        <div 
          key={i} 
          className="flex items-center justify-between p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-850 h-24"
        >
          <div className="flex items-start gap-4">
            <div className="w-2.5 h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 mt-1.5"></div>
            <div className="space-y-2">
              <div className="h-4 w-60 bg-slate-200 dark:bg-slate-800 rounded"></div>
              <div className="h-3.5 w-24 bg-slate-200 dark:bg-slate-800 rounded"></div>
            </div>
          </div>
          <div className="h-7 w-28 bg-slate-200 dark:bg-slate-800 rounded-lg"></div>
        </div>
      ))}
    </div>
  );
}

export function ReportsSkeleton() {
  return (
    <div className="p-6 space-y-8 animate-pulse">
      {/* Title block */}
      <div className="space-y-2">
        <div className="h-8 w-64 bg-slate-200 dark:bg-slate-800 rounded-lg"></div>
        <div className="h-4 w-96 bg-slate-200 dark:bg-slate-800 rounded-lg"></div>
      </div>

      {/* Filters bar */}
      <div className="h-28 bg-slate-100 dark:bg-slate-800 rounded-2xl"></div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-24 bg-slate-100 dark:bg-slate-800 rounded-2xl"></div>
        ))}
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 h-80 bg-slate-100 dark:bg-slate-800 rounded-3xl"></div>
        <div className="lg:col-span-8 h-80 bg-slate-100 dark:bg-slate-800 rounded-3xl"></div>
      </div>
    </div>
  );
}
