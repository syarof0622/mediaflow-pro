import React from 'react';

export function SkeletonBlock({ className = '', style }: { className?: string; style?: React.CSSProperties }) {
  return <div className={`skeleton-shimmer ${className}`} style={style} aria-hidden="true" />;
}

export function BentoMetricsSkeleton() {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between min-h-[168px]">
        <div className="flex items-center justify-between">
          <SkeletonBlock className="h-4 w-32 rounded" />
          <SkeletonBlock className="h-5 w-16 rounded-lg" />
        </div>
        <div className="grid grid-cols-3 gap-3 my-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="space-y-1.5">
              <SkeletonBlock className="h-7 w-10 rounded" />
              <SkeletonBlock className="h-3 w-16 rounded" />
            </div>
          ))}
        </div>
        <div className="flex items-center gap-1">
          {Array.from({ length: 18 }).map((_, i) => (
            <SkeletonBlock key={i} className="flex-1 h-7 rounded-[4px]" />
          ))}
        </div>
      </div>

      <div className="lg:col-span-3 grid grid-cols-2 lg:grid-cols-1 gap-3">
        {Array.from({ length: 2 }).map((_, i) => (
          <div key={i} className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-4 flex flex-col justify-between min-h-[78px]">
            <SkeletonBlock className="h-3.5 w-24 rounded" />
            <div className="flex items-end justify-between mt-2">
              <SkeletonBlock className="h-6 w-12 rounded" />
              <SkeletonBlock className="h-7 w-14 rounded" />
            </div>
          </div>
        ))}
      </div>

      <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between min-h-[168px]">
        <div className="flex items-center justify-between">
          <SkeletonBlock className="h-4 w-36 rounded" />
          <SkeletonBlock className="h-5 w-16 rounded-lg" />
        </div>
        <SkeletonBlock className="h-24 w-full rounded-xl mt-3" />
      </div>
    </div>
  );
}

export function AppShellSkeleton({ label = 'Loading workspace...' }: { label?: string }) {
  return (
    <div
      className="h-[100dvh] w-full flex flex-col bg-[#F8F9FB] sm:bg-white dark:bg-slate-950 overflow-hidden"
      role="status"
      aria-live="polite"
      aria-label={label}
    >
      {/* Top slim preload bar */}
      <div className="h-[3px] w-full preload-progress-bar shrink-0" />

      <div className="flex-1 flex min-h-0">
        {/* Sidebar skeleton matching 240px categorized rail (sm+) */}
        <aside className="hidden sm:flex w-[240px] shrink-0 flex-col justify-between border-r border-[#EAECEF] dark:border-slate-800 bg-[#F8F9FB] dark:bg-slate-900 p-3.5">
          <div className="space-y-4 overflow-hidden">
            {/* Workspace brand row */}
            <div className="flex items-center justify-between px-1 py-1">
              <div className="flex items-center gap-2.5 min-w-0">
                <SkeletonBlock className="w-7 h-7 rounded-lg shrink-0" />
                <div className="space-y-1.5 min-w-0">
                  <SkeletonBlock className="h-3.5 w-28 rounded" />
                  <SkeletonBlock className="h-2.5 w-20 rounded" />
                </div>
              </div>
              <SkeletonBlock className="w-5 h-5 rounded" />
            </div>

            {/* 4 Sidebar Navigation Groups: Overview, Communication, Creative Tools, Workspace */}
            {[
              { headerW: 'w-16', items: [72, 62, 76, 68] },
              { headerW: 'w-24', items: [66, 74] },
              { headerW: 'w-20', items: [70, 78, 64] },
              { headerW: 'w-18', items: [60, 72] },
            ].map((group, gIdx) => (
              <div
                key={gIdx}
                className={gIdx === 0 ? 'space-y-1' : 'pt-2.5 border-t border-[#EAECEF] dark:border-slate-800 space-y-1'}
              >
                <SkeletonBlock className={`h-2.5 ${group.headerW} rounded ml-2 mb-1.5`} />
                {group.items.map((widthPct, idx) => (
                  <div key={idx} className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg">
                    <SkeletonBlock className="w-4 h-4 rounded shrink-0" />
                    <SkeletonBlock className="h-3.5 rounded" style={{ width: `${widthPct}%` }} />
                  </div>
                ))}
              </div>
            ))}
          </div>

          <div className="space-y-2 pt-3 border-t border-[#EAECEF] dark:border-slate-800">
            <div className="flex items-center gap-2.5 px-2 py-1">
              <SkeletonBlock className="w-4 h-4 rounded shrink-0" />
              <SkeletonBlock className="h-3 w-28 rounded" />
            </div>
            <div className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg bg-white/70 dark:bg-slate-800/60">
              <SkeletonBlock className="w-7 h-7 rounded-full shrink-0" />
              <div className="space-y-1 flex-1">
                <SkeletonBlock className="h-3 w-24 rounded" />
                <SkeletonBlock className="h-2.5 w-16 rounded" />
              </div>
            </div>
          </div>
        </aside>

        {/* Main Content Area */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Topbar skeleton matching 56px Topbar */}
          <header className="h-[56px] shrink-0 border-b border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 px-4 sm:px-6 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <SkeletonBlock className="sm:hidden w-8 h-8 rounded-[10px]" />
              <SkeletonBlock className="h-4 w-32 sm:w-48 rounded" />
            </div>
            <div className="flex items-center gap-2.5">
              <SkeletonBlock className="hidden sm:block h-[34px] w-52 rounded-lg" />
              <SkeletonBlock className="w-8 h-8 rounded-lg" />
              <SkeletonBlock className="hidden sm:block w-16 h-8 rounded-lg" />
              <SkeletonBlock className="hidden sm:block h-[34px] w-24 rounded-lg" />
            </div>
          </header>

          {/* Dashboard Greeting + 4 KPI + 8/4 Body Silhouette */}
          <div className="flex-1 px-4 sm:px-7 py-4 sm:py-6 space-y-5 overflow-hidden pb-24 sm:pb-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1.5">
                <SkeletonBlock className="h-6 w-52 rounded-lg" />
                <SkeletonBlock className="h-3.5 w-72 max-w-full rounded" />
              </div>
              <SkeletonBlock className="hidden sm:block h-8 w-36 rounded-lg" />
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col justify-between min-h-[100px] sm:min-h-[108px]">
                  <div className="flex items-center justify-between gap-2">
                    <SkeletonBlock className="h-3.5 w-24 rounded" />
                    <SkeletonBlock className="w-4 h-4 rounded" />
                  </div>
                  <div className="flex items-baseline justify-between mt-3">
                    <SkeletonBlock className="h-7 w-10 rounded" />
                    <SkeletonBlock className="h-3 w-20 rounded" />
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-8 space-y-4">
                <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-2.5">
                  <div className="flex items-center justify-between mb-1">
                    <SkeletonBlock className="h-4 w-32 rounded" />
                    <SkeletonBlock className="h-3.5 w-24 rounded" />
                  </div>
                  {Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="px-3.5 py-2.5 rounded-xl bg-[#FAFAFB] dark:bg-slate-800/40 border border-[#EAECEF] dark:border-slate-800 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 flex-1 min-w-0">
                        <SkeletonBlock className="w-[18px] h-[18px] rounded-[5px] shrink-0" />
                        <div className="space-y-1.5 flex-1 min-w-0">
                          <SkeletonBlock className="h-3.5 w-36 sm:w-52 max-w-full rounded" />
                          <SkeletonBlock className="h-3 w-28 sm:w-36 max-w-full rounded" />
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <SkeletonBlock className="h-5 w-12 rounded-md" />
                        <SkeletonBlock className="h-5 w-14 rounded-md" />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <SkeletonBlock className="h-4 w-32 rounded" />
                    <SkeletonBlock className="h-3.5 w-16 rounded" />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {Array.from({ length: 3 }).map((_, i) => (
                      <div key={i} className="p-3.5 rounded-xl bg-[#FAFAFB] dark:bg-slate-800/40 border border-[#EAECEF] dark:border-slate-800 min-h-[112px] flex flex-col justify-between">
                        <SkeletonBlock className="h-5 w-16 rounded-md" />
                        <SkeletonBlock className="h-4 w-4/5 rounded" />
                        <SkeletonBlock className="h-1.5 w-full rounded-full" />
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="lg:col-span-4 space-y-4">
                <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-4 sm:p-5">
                  <SkeletonBlock className="h-4 w-40 rounded mb-1.5" />
                  <SkeletonBlock className="h-3 w-48 rounded mb-4" />
                  <div className="h-[164px] flex items-end justify-between gap-2 pt-4">
                    {[38, 68, 46, 86, 74, 34, 48].map((h, i) => (
                      <SkeletonBlock key={i} className="flex-1 rounded-t-md" style={{ height: `${h}%` }} />
                    ))}
                  </div>
                </div>
                {Array.from({ length: 2 }).map((_, idx) => (
                  <div key={idx} className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
                    <div className="flex justify-between">
                      <SkeletonBlock className="h-4 w-32 rounded" />
                      <SkeletonBlock className="h-3.5 w-14 rounded" />
                    </div>
                    <SkeletonBlock className="h-2.5 w-full rounded-full" />
                    <SkeletonBlock className="h-2.5 w-4/5 rounded-full" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Capsule Dock Skeleton */}
      <div className="sm:hidden fixed bottom-3 inset-x-4 h-[58px] rounded-[28px] bg-white/95 dark:bg-slate-900/95 border border-[#EAECEF] dark:border-slate-800 px-5 flex items-center justify-between z-40">
        <SkeletonBlock className="w-9 h-7 rounded-xl" />
        <SkeletonBlock className="w-9 h-7 rounded-xl" />
        <SkeletonBlock className="w-11 h-11 rounded-full" />
        <SkeletonBlock className="w-9 h-7 rounded-xl" />
        <SkeletonBlock className="w-9 h-7 rounded-xl" />
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function AuthPreloadSkeleton() {
  return (
    <div
      className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-2 bg-[#F8F9FB] dark:bg-slate-950"
      role="status"
      aria-live="polite"
      aria-label="Checking session..."
    >
      <div className="hidden lg:flex flex-col justify-between p-12 bg-[#14151A] border-r border-[#262933]">
        <div className="flex items-center gap-2.5">
          <SkeletonBlock className="w-9 h-9 rounded-xl opacity-25" />
          <SkeletonBlock className="h-5 w-32 rounded opacity-25" />
        </div>
        <div className="space-y-4 max-w-md">
          <SkeletonBlock className="h-3 w-36 rounded opacity-20" />
          <SkeletonBlock className="h-9 w-full rounded-lg opacity-20" />
          <SkeletonBlock className="h-9 w-4/5 rounded-lg opacity-20" />
        </div>
        <SkeletonBlock className="h-3.5 w-32 rounded opacity-20" />
      </div>

      <div className="flex flex-col">
        <div className="h-[3px] w-full preload-progress-bar shrink-0" />
        <div className="flex-1 flex items-center justify-center p-6 bg-white dark:bg-slate-900">
          <div className="w-full max-w-md p-2 space-y-6">
            <div className="space-y-2">
              <SkeletonBlock className="h-7 w-52 rounded-lg" />
              <SkeletonBlock className="h-4 w-64 rounded" />
            </div>
            <div className="space-y-4">
              <div className="space-y-2">
                <SkeletonBlock className="h-3.5 w-24 rounded" />
                <SkeletonBlock className="h-11 w-full rounded-[10px]" />
              </div>
              <div className="space-y-2">
                <SkeletonBlock className="h-3.5 w-20 rounded" />
                <SkeletonBlock className="h-11 w-full rounded-[10px]" />
              </div>
              <SkeletonBlock className="h-11 w-full rounded-[10px]" />
            </div>
          </div>
        </div>
      </div>
      <span className="sr-only">Checking session...</span>
    </div>
  );
}

export function CampaignsSkeleton() {
  return (
    <div
      className="mobile-page-canvas flex-1 flex flex-col h-full bg-[#F8F9FB] sm:bg-white dark:bg-slate-950 overflow-hidden"
      role="status"
      aria-label="Loading campaigns..."
    >
      <div className="flex-1 overflow-y-auto px-4 sm:px-7 pt-4 sm:pt-6 pb-28 sm:pb-10 space-y-4 sm:space-y-5">
        {/* Header + Avatar Stack Skeleton */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1.5">
            <SkeletonBlock className="h-6 w-36 rounded-lg" />
            <SkeletonBlock className="h-3.5 w-80 max-w-full rounded" />
          </div>
          <div className="flex items-center justify-between sm:justify-end gap-2">
            <div className="flex items-center -space-x-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <SkeletonBlock key={i} className="w-7 h-7 rounded-full border-2 border-white dark:border-slate-900" />
              ))}
            </div>
            <SkeletonBlock className="sm:hidden h-10 w-20 rounded-[10px]" />
          </div>
        </div>

        {/* 3-Card Bento Skeleton */}
        <BentoMetricsSkeleton />

        {/* Segmented Switcher + Filter / CTA Skeleton */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <SkeletonBlock className="h-10 w-80 max-w-full rounded-xl" />
          <div className="flex items-center gap-2">
            <SkeletonBlock className="h-9 w-24 rounded-lg" />
            <SkeletonBlock className="h-9 w-24 rounded-lg" />
            <SkeletonBlock className="h-9 w-32 rounded-lg hidden sm:block" />
          </div>
        </div>

        {/* Campaign Cards Grid Skeleton */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-5 bg-white dark:bg-slate-900 h-52 flex flex-col justify-between"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <SkeletonBlock className="w-8 h-8 rounded-lg shrink-0" />
                  <SkeletonBlock className="h-3 w-14 rounded" />
                </div>
                <SkeletonBlock className="w-16 h-5 rounded-md" />
              </div>
              <div className="space-y-2">
                <SkeletonBlock className="h-4 w-3/4 rounded" />
                <SkeletonBlock className="h-3 w-5/6 rounded" />
              </div>
              <div className="pt-3 border-t border-[#EAECEF] dark:border-slate-800 space-y-2">
                <SkeletonBlock className="w-full h-1.5 rounded-full" />
                <div className="flex items-center justify-between">
                  <SkeletonBlock className="h-5 w-10 rounded-full" />
                  <SkeletonBlock className="h-3 w-20 rounded" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
      <span className="sr-only">Loading campaigns...</span>
    </div>
  );
}

export function TasksSkeleton() {
  return (
    <div
      className="border border-[#EAECEF] dark:border-slate-800 rounded-2xl bg-white dark:bg-slate-900 overflow-hidden"
      role="status"
      aria-label="Loading tasks..."
    >
      <div className="hidden sm:flex items-center justify-between px-4 py-2.5 bg-[#FAFAFB] dark:bg-slate-800/40 border-b border-[#EAECEF] dark:border-slate-800">
        <SkeletonBlock className="h-3 w-28 rounded" />
        <SkeletonBlock className="h-3 w-36 rounded" />
      </div>
      <div className="divide-y divide-[#EAECEF] dark:divide-slate-800">
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="flex items-center justify-between gap-4 px-4 py-3.5"
          >
            <div className="flex items-center gap-3 flex-1 min-w-0">
              <SkeletonBlock className="w-5 h-5 rounded-full shrink-0" />
              <div className="space-y-2 flex-1 max-w-md">
                <SkeletonBlock className="h-4 w-3/4 rounded" />
                <div className="flex gap-2">
                  <SkeletonBlock className="h-3.5 w-20 rounded-full" />
                  <SkeletonBlock className="h-3.5 w-24 rounded-full" />
                </div>
              </div>
            </div>
            <div className="hidden sm:flex items-center gap-3 shrink-0">
              <SkeletonBlock className="h-5 w-16 rounded-md" />
              <SkeletonBlock className="h-5 w-16 rounded-md" />
              <SkeletonBlock className="h-3.5 w-16 rounded" />
            </div>
          </div>
        ))}
      </div>
      <span className="sr-only">Loading tasks...</span>
    </div>
  );
}

export function InboxSkeleton() {
  return (
    <div
      className="mobile-page-canvas flex-1 flex flex-col h-full bg-[#F8F9FB] sm:bg-white dark:bg-slate-950 overflow-hidden"
      role="status"
      aria-label="Loading inbox..."
    >
      <div className="flex-1 overflow-y-auto px-4 sm:px-7 pt-4 sm:pt-6 pb-28 sm:pb-10 space-y-4 sm:space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1.5">
            <SkeletonBlock className="h-6 w-32 rounded-lg" />
            <SkeletonBlock className="h-3.5 w-80 max-w-full rounded" />
          </div>
          <div className="hidden sm:flex items-center gap-2.5">
            <SkeletonBlock className="h-9 w-64 rounded-[9px]" />
            <SkeletonBlock className="h-9 w-28 rounded-[9px]" />
          </div>
        </div>

        {/* Mobile filter pills */}
        <div className="flex sm:hidden items-center gap-2 overflow-hidden">
          <SkeletonBlock className="h-8 w-24 rounded-full" />
          <SkeletonBlock className="h-8 w-24 rounded-full" />
          <SkeletonBlock className="h-8 w-20 rounded-full" />
        </div>

        <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl divide-y divide-[#EAECEF] dark:divide-slate-800 overflow-hidden">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex items-center justify-between gap-4 px-5 py-4">
              <div className="flex items-center gap-3.5 flex-1 min-w-0">
                <SkeletonBlock className="w-2 h-2 rounded-full shrink-0" />
                <SkeletonBlock className="w-9 h-9 rounded-full shrink-0" />
                <div className="space-y-2 flex-1 max-w-lg">
                  <SkeletonBlock className="h-4 w-3/5 rounded" />
                  <SkeletonBlock className="h-3 w-44 rounded" />
                </div>
              </div>
              <SkeletonBlock className="h-4 w-16 rounded shrink-0" />
            </div>
          ))}
        </div>
      </div>
      <span className="sr-only">Loading inbox...</span>
    </div>
  );
}

export function ReportsSkeleton() {
  return (
    <div
      className="mobile-page-canvas flex-1 flex flex-col h-full bg-[#F8F9FB] sm:bg-white dark:bg-slate-950 overflow-hidden"
      role="status"
      aria-label="Loading reports..."
    >
      <div className="flex-1 overflow-y-auto px-4 sm:px-7 pt-4 sm:pt-6 pb-28 sm:pb-10 space-y-4 sm:space-y-5">
        {/* Header with 4-tab segmented switcher + History icon + Export CTA */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1.5">
            <SkeletonBlock className="h-6 w-40 rounded-lg" />
            <SkeletonBlock className="h-3.5 w-80 max-w-full rounded" />
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <SkeletonBlock className="h-9 w-72 max-w-full rounded-xl" />
            <SkeletonBlock className="w-9 h-9 rounded-xl shrink-0" />
            <SkeletonBlock className="h-9 w-36 rounded-xl" />
          </div>
        </div>

        {/* 5-Select Inline Filters */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {Array.from({ length: 5 }).map((_, i) => (
            <SkeletonBlock key={i} className="h-9 rounded-lg" />
          ))}
        </div>

        {/* Bento Strip */}
        <BentoMetricsSkeleton />

        {/* Charts Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between h-72">
            <SkeletonBlock className="h-5 w-40 rounded" />
            <div className="flex-1 flex items-center justify-center">
              <SkeletonBlock className="w-36 h-36 rounded-full" />
            </div>
          </div>
          <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between h-72">
            <SkeletonBlock className="h-5 w-44 rounded" />
            <div className="flex-1 flex items-end justify-between gap-3 pt-6">
              {[45, 72, 58, 90, 65, 80, 52].map((h, i) => (
                <SkeletonBlock key={i} className="flex-1 rounded-t-md" style={{ height: `${h}%` }} />
              ))}
            </div>
          </div>
        </div>
      </div>
      <span className="sr-only">Loading reports...</span>
    </div>
  );
}

export function PageGridSkeleton({
  cards = 6,
  showFilters = false,
  label = 'Loading content...'
}: {
  cards?: number;
  showFilters?: boolean;
  label?: string;
}) {
  return (
    <div
      className="flex-1 flex flex-col overflow-y-auto bg-[#F8F9FB] sm:bg-white dark:bg-slate-950 min-h-full"
      role="status"
      aria-label={label}
    >
      <div className="px-4 sm:px-7 pt-4 sm:pt-6 pb-8 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1.5">
            <SkeletonBlock className="h-6 w-48 rounded-lg" />
            <SkeletonBlock className="h-3.5 w-64 max-w-full rounded" />
          </div>
          <div className="flex gap-2">
            <SkeletonBlock className="h-9 w-9 rounded-[10px]" />
            <SkeletonBlock className="h-9 w-32 rounded-[10px]" />
          </div>
        </div>

        {showFilters && (
          <div className="flex flex-wrap gap-2.5">
            <SkeletonBlock className="h-9 w-56 rounded-[10px]" />
            <SkeletonBlock className="h-9 w-28 rounded-[10px]" />
            <SkeletonBlock className="h-9 w-28 rounded-[10px]" />
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: cards }).map((_, i) => (
            <div
              key={i}
              className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-5 space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <SkeletonBlock className="w-10 h-10 rounded-xl shrink-0" />
                <SkeletonBlock className="h-5 w-16 rounded-full" />
              </div>
              <div className="space-y-2">
                <SkeletonBlock className="h-4 w-3/4 rounded" />
                <SkeletonBlock className="h-3 w-full rounded" />
                <SkeletonBlock className="h-3 w-2/3 rounded" />
              </div>
              <div className="pt-3 border-t border-[#EAECEF] dark:border-slate-800 flex items-center justify-between">
                <SkeletonBlock className="h-3 w-20 rounded" />
                <SkeletonBlock className="h-5 w-16 rounded-lg" />
              </div>
            </div>
          ))}
        </div>
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function BoardCanvasSkeleton() {
  return (
    <div
      className="flex flex-col h-full min-h-[100dvh] sm:min-h-0 w-full relative overflow-hidden bg-[#FAFAFB] dark:bg-slate-950"
      role="status"
      aria-label="Loading brainstorming board..."
    >
      <div className="h-[3px] w-full preload-progress-bar z-50 shrink-0" />

      {/* Top bar skeleton matching compact 4 icon actions (Export, Rapikan, AI Studio, Share) */}
      <div className="h-[58px] bg-white dark:bg-slate-900 border-b border-[#EAECEF] dark:border-slate-800 flex items-center justify-between px-4 sm:px-6 z-30 shrink-0">
        <div className="flex items-center gap-2.5">
          <SkeletonBlock className="w-8 h-8 rounded-lg" />
          <SkeletonBlock className="h-4 w-24 rounded hidden md:block" />
          <SkeletonBlock className="h-4 w-36 rounded" />
          <SkeletonBlock className="h-5 w-16 rounded-full hidden sm:block" />
        </div>
        <div className="flex items-center gap-2">
          <SkeletonBlock className="w-7 h-7 rounded-full hidden sm:block" />
          <div className="hidden sm:block w-px h-4 bg-[#EAECEF] dark:bg-slate-700 mx-0.5" />
          <SkeletonBlock className="w-[34px] h-[34px] rounded-lg" />
          <SkeletonBlock className="w-[34px] h-[34px] rounded-lg" />
          <SkeletonBlock className="w-[34px] h-[34px] rounded-lg" />
          <SkeletonBlock className="w-[34px] h-[34px] rounded-lg" />
        </div>
      </div>

      {/* Dotted canvas backdrop + node silhouettes */}
      <div className="flex-1 flex min-h-0 relative">
        <div className="flex-1 relative">
          <div
            className="absolute inset-0 pointer-events-none opacity-65 dark:opacity-25"
            style={{
              backgroundImage: 'radial-gradient(circle, rgba(148, 163, 184, 0.36) 1px, transparent 1px)',
              backgroundSize: '24px 24px'
            }}
          />

          {/* Left tool rail skeleton (4 tool buttons + color swatches) */}
          <div className="hidden sm:flex flex-col gap-2 items-center absolute left-5 top-5 z-20 w-[54px] bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] py-3 px-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <SkeletonBlock key={i} className="w-9 h-9 rounded-[9px]" />
            ))}
            <div className="w-7 h-px bg-[#EAECEF] dark:bg-slate-700/60 my-0.5" />
            {Array.from({ length: 6 }).map((_, i) => (
              <SkeletonBlock key={`note-${i}`} className="w-[26px] h-[26px] rounded-[7px]" />
            ))}
          </div>

          {/* Center mindmap preview skeleton */}
          <div className="absolute inset-0 flex items-center justify-center p-6 pointer-events-none">
            <div className="flex flex-col items-center gap-8">
              <div className="w-64 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-xl p-3.5 space-y-2">
                <SkeletonBlock className="h-3 w-20 rounded" />
                <SkeletonBlock className="h-4 w-44 rounded" />
                <SkeletonBlock className="h-3 w-36 rounded" />
              </div>

              <div className="flex flex-col sm:flex-row gap-6">
                {Array.from({ length: 2 }).map((_, i) => (
                  <div
                    key={i}
                    className="w-56 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-xl p-3.5 space-y-2"
                  >
                    <SkeletonBlock className="h-3 w-16 rounded" />
                    <SkeletonBlock className="h-4 w-36 rounded" />
                    <SkeletonBlock className="h-3 w-28 rounded" />
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Bottom Undo/Redo & Zoom dock skeleton */}
          <div className="hidden sm:flex absolute bottom-5 left-1/2 -translate-x-1/2 z-20 bg-white dark:bg-slate-900 px-2 py-1.5 rounded-[11px] border border-[#EAECEF] dark:border-slate-800 items-center gap-1.5">
            <SkeletonBlock className="w-7 h-7 rounded-lg" />
            <SkeletonBlock className="w-7 h-7 rounded-lg" />
            <SkeletonBlock className="w-7 h-7 rounded-lg" />
            <SkeletonBlock className="w-12 h-6 rounded-lg" />
            <SkeletonBlock className="w-7 h-7 rounded-lg" />
            <SkeletonBlock className="w-7 h-7 rounded-lg" />
          </div>
        </div>
      </div>
      <span className="sr-only">Loading brainstorming board...</span>
    </div>
  );
}

export function ListRowsSkeleton({ rows = 5, label = 'Loading items...' }: { rows?: number; label?: string }) {
  return (
    <div className="divide-y divide-[#EAECEF] dark:divide-slate-800" role="status" aria-label={label}>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <SkeletonBlock className="w-8 h-8 rounded-lg shrink-0" />
            <div className="space-y-1.5 flex-1 max-w-md">
              <SkeletonBlock className="h-3.5 w-3/4 rounded" />
              <SkeletonBlock className="h-3 w-1/2 rounded" />
            </div>
          </div>
          <SkeletonBlock className="h-7 w-20 rounded-lg shrink-0" />
        </div>
      ))}
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function ProjectSubViewSkeleton({
  mode = 'board',
  label = 'Loading campaign view...'
}: {
  mode?: 'board' | 'list' | 'overview' | 'calendar' | 'timeline';
  label?: string;
}) {
  if (mode === 'board') {
    return (
      <div className="flex gap-4 overflow-x-auto pb-4" role="status" aria-label={label}>
        {Array.from({ length: 4 }).map((_, colIdx) => (
          <div key={colIdx} className="w-[290px] bg-[#F8F9FB] dark:bg-slate-900/70 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-3 space-y-3 shrink-0">
            <div className="flex items-center justify-between px-1">
              <SkeletonBlock className="h-4 w-24 rounded" />
              <SkeletonBlock className="h-5 w-7 rounded-full" />
            </div>
            {Array.from({ length: 3 - (colIdx % 2) }).map((_, cardIdx) => (
              <div key={cardIdx} className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-xl p-3.5 space-y-2.5">
                <div className="flex justify-between">
                  <SkeletonBlock className="h-4 w-16 rounded-full" />
                  <SkeletonBlock className="h-4 w-12 rounded-md" />
                </div>
                <SkeletonBlock className="h-4 w-5/6 rounded" />
                <SkeletonBlock className="h-3 w-2/3 rounded" />
                <div className="flex items-center justify-between pt-1">
                  <SkeletonBlock className="w-6 h-6 rounded-full" />
                  <SkeletonBlock className="h-3.5 w-16 rounded" />
                </div>
              </div>
            ))}
          </div>
        ))}
        <span className="sr-only">{label}</span>
      </div>
    );
  }

  if (mode === 'list') {
    return <TasksSkeleton />;
  }

  if (mode === 'calendar') {
    return (
      <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-4 space-y-4" role="status" aria-label={label}>
        <div className="flex items-center justify-between">
          <SkeletonBlock className="h-5 w-36 rounded" />
          <div className="flex gap-2">
            <SkeletonBlock className="w-8 h-8 rounded-lg" />
            <SkeletonBlock className="w-20 h-8 rounded-lg" />
            <SkeletonBlock className="w-8 h-8 rounded-lg" />
          </div>
        </div>
        <div className="grid grid-cols-7 gap-2">
          {Array.from({ length: 21 }).map((_, i) => (
            <SkeletonBlock key={i} className="h-20 rounded-xl" />
          ))}
        </div>
        <span className="sr-only">{label}</span>
      </div>
    );
  }

  if (mode === 'timeline') {
    return (
      <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-4 space-y-3" role="status" aria-label={label}>
        <div className="flex items-center justify-between">
          <SkeletonBlock className="h-4 w-40 rounded" />
          <SkeletonBlock className="h-8 w-28 rounded-lg" />
        </div>
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="grid grid-cols-12 gap-3 items-center py-2 border-t border-[#EAECEF] dark:border-slate-800">
            <SkeletonBlock className="col-span-4 h-4 rounded" />
            <div className="col-span-8">
              <SkeletonBlock
                className="h-6 rounded-full"
                style={{ width: `${35 + ((i * 19) % 45)}%`, marginLeft: `${(i * 11) % 35}%` }}
              />
            </div>
          </div>
        ))}
        <span className="sr-only">{label}</span>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4" role="status" aria-label={label}>
      <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-5 space-y-3">
        <SkeletonBlock className="h-5 w-40 rounded" />
        <SkeletonBlock className="h-3.5 w-full rounded" />
        <SkeletonBlock className="h-3.5 w-5/6 rounded" />
        <SkeletonBlock className="h-36 w-full rounded-xl mt-2" />
      </div>
      <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-5 space-y-3">
        <SkeletonBlock className="h-5 w-32 rounded" />
        <ListRowsSkeleton rows={3} label={label} />
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function SocialMonitoringSkeleton({
  activeTab = 'overview',
}: {
  activeTab?: 'overview' | 'attribution' | 'mentions' | 'connections';
}) {
  return (
    <div className="space-y-3.5" role="status" aria-live="polite" aria-label="Loading Social Media Monitoring...">
      {activeTab === 'overview' && (
        <>
          {/* 4 Bento KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-4 min-h-[142px] flex flex-col justify-between gap-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <SkeletonBlock className="h-3.5 w-32 rounded" />
                  <SkeletonBlock className="h-5 w-16 rounded-full" />
                </div>
                <div className="flex items-end justify-between gap-2">
                  <div className="space-y-2 flex-1 min-w-0">
                    <SkeletonBlock className="h-7 w-20 rounded" />
                    <SkeletonBlock className="h-3 w-36 max-w-full rounded" />
                  </div>
                  <div className="flex items-end gap-[3px] h-[42px] shrink-0">
                    {[35, 55, 42, 70, 50, 82, 48, 66, 90, 60, 78, 86].map((h, bIdx) => (
                      <SkeletonBlock key={bIdx} className="w-[6px] rounded-[2px]" style={{ height: `${Math.round((h / 100) * 38)}px` }} />
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Chart + Connected Channels Split */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
            <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-[18px] space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="space-y-1.5">
                  <SkeletonBlock className="h-4 w-56 rounded" />
                  <SkeletonBlock className="h-3 w-72 max-w-full rounded" />
                </div>
                <div className="flex items-center gap-3">
                  <SkeletonBlock className="h-3 w-16 rounded" />
                  <SkeletonBlock className="h-3 w-16 rounded" />
                </div>
              </div>
              <div className="h-[235px] flex items-end justify-around gap-6 pt-6 px-4">
                {[65, 42, 88, 35, 55].map((h, i) => (
                  <div key={i} className="flex-1 flex items-end justify-center gap-2 h-full">
                    <SkeletonBlock className="w-7 rounded-t-md" style={{ height: `${h}%` }} />
                    <SkeletonBlock className="w-7 rounded-t-md" style={{ height: `${Math.max(18, Math.round(h * 0.45))}%` }} />
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-[15px] space-y-2.5">
              <div className="flex items-center justify-between mb-1">
                <SkeletonBlock className="h-4 w-36 rounded" />
                <SkeletonBlock className="h-3.5 w-14 rounded" />
              </div>
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="rounded-[10px] bg-[#F8F9FB] dark:bg-slate-800/60 border border-[#EAECEF] dark:border-slate-700 px-3 py-2.5 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5">
                    <SkeletonBlock className="w-8 h-8 rounded-lg shrink-0" />
                    <div className="space-y-1.5">
                      <SkeletonBlock className="h-3.5 w-24 rounded" />
                      <SkeletonBlock className="h-2.5 w-28 rounded" />
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <SkeletonBlock className="h-4 w-16 rounded-full" />
                    <SkeletonBlock className="h-2.5 w-12 rounded" />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Performance Matrix + Quadrant Matrix */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
            <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="space-y-1.5">
                  <SkeletonBlock className="h-4 w-48 rounded" />
                  <SkeletonBlock className="h-3 w-72 max-w-full rounded" />
                </div>
                <SkeletonBlock className="h-5 w-16 rounded-full" />
              </div>
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="grid grid-cols-6 gap-3 py-2.5 border-t border-[#EAECEF] dark:border-slate-800">
                  <SkeletonBlock className="h-5 w-16 rounded-full" />
                  <SkeletonBlock className="h-4 w-8 rounded ml-auto" />
                  <SkeletonBlock className="h-4 w-14 rounded ml-auto" />
                  <SkeletonBlock className="h-4 w-12 rounded ml-auto" />
                  <SkeletonBlock className="h-4 w-12 rounded ml-auto" />
                  <SkeletonBlock className="h-4 w-12 rounded ml-auto" />
                </div>
              ))}
            </div>

            <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-4 space-y-3">
              <div className="space-y-1.5">
                <SkeletonBlock className="h-4 w-44 rounded" />
                <SkeletonBlock className="h-3 w-64 max-w-full rounded" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="rounded-xl border border-[#EAECEF] dark:border-slate-800 p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <SkeletonBlock className="h-4 w-20 rounded-full" />
                      <SkeletonBlock className="h-4 w-6 rounded" />
                    </div>
                    <SkeletonBlock className="h-3 w-full rounded" />
                    <SkeletonBlock className="h-3 w-24 rounded" />
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Top Performing Content Table */}
          <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <SkeletonBlock className="h-4 w-64 rounded" />
              <SkeletonBlock className="h-3.5 w-24 rounded" />
            </div>
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="grid grid-cols-6 gap-3 py-2.5 border-t border-[#EAECEF] dark:border-slate-800 items-center">
                <div className="col-span-2 space-y-1.5">
                  <SkeletonBlock className="h-3.5 w-4/5 rounded" />
                  <SkeletonBlock className="h-2.5 w-32 rounded" />
                </div>
                <SkeletonBlock className="h-5 w-16 rounded-full" />
                <SkeletonBlock className="h-4 w-12 rounded" />
                <SkeletonBlock className="h-4 w-20 rounded" />
                <SkeletonBlock className="h-5 w-20 rounded-full" />
              </div>
            ))}
          </div>
        </>
      )}

      {activeTab === 'attribution' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <SkeletonBlock className="h-3.5 w-36 rounded" />
                  <SkeletonBlock className="h-5 w-16 rounded-full" />
                </div>
                <SkeletonBlock className="h-7 w-24 rounded" />
                <SkeletonBlock className="h-3 w-48 max-w-full rounded" />
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <SkeletonBlock className="h-4 w-56 rounded" />
                  <SkeletonBlock className="h-5 w-16 rounded-full" />
                </div>
                <div className="flex items-center gap-1.5">
                  <SkeletonBlock className="h-7 w-40 rounded-md" />
                  <SkeletonBlock className="h-7 w-20 rounded-md" />
                  <SkeletonBlock className="h-7 w-16 rounded-md" />
                </div>
              </div>
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="grid grid-cols-6 gap-3 py-2.5 border-t border-[#EAECEF] dark:border-slate-800 items-center">
                  <div className="col-span-2 space-y-1.5">
                    <SkeletonBlock className="h-3.5 w-4/5 rounded" />
                    <SkeletonBlock className="h-2.5 w-28 rounded" />
                  </div>
                  <SkeletonBlock className="h-5 w-16 rounded-full" />
                  <SkeletonBlock className="h-4 w-12 rounded" />
                  <SkeletonBlock className="h-4 w-20 rounded" />
                  <SkeletonBlock className="h-5 w-20 rounded-full" />
                </div>
              ))}
            </div>

            <div className="lg:col-span-4 space-y-4">
              <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-4 sm:p-5 space-y-4">
                <SkeletonBlock className="h-4 w-44 rounded" />
                <div className="h-40 flex items-center justify-center">
                  <SkeletonBlock className="w-36 h-36 rounded-full" />
                </div>
                <div className="space-y-2">
                  <SkeletonBlock className="h-3.5 w-full rounded" />
                  <SkeletonBlock className="h-3.5 w-full rounded" />
                </div>
              </div>
              <div className="bg-[#F8F9FB] dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-4 space-y-3">
                <SkeletonBlock className="h-4 w-40 rounded" />
                <SkeletonBlock className="h-3 w-full rounded" />
                <SkeletonBlock className="h-9 w-full rounded-lg" />
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'mentions' && (
        <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-1.5">
              <SkeletonBlock className="h-4 w-64 rounded" />
              <SkeletonBlock className="h-3 w-80 max-w-full rounded" />
            </div>
            <div className="flex items-center gap-1.5">
              {Array.from({ length: 4 }).map((_, i) => (
                <SkeletonBlock key={i} className="h-7 w-20 rounded-full" />
              ))}
            </div>
          </div>
          <div className="space-y-2.5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div
                key={i}
                className="rounded-xl bg-[#F8F9FB] dark:bg-slate-800/50 border border-[#EAECEF] dark:border-slate-700 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-2 flex-1">
                  <div className="flex items-center gap-2">
                    <SkeletonBlock className="h-3.5 w-28 rounded" />
                    <SkeletonBlock className="h-4 w-16 rounded-full" />
                    <SkeletonBlock className="h-4 w-16 rounded-full" />
                  </div>
                  <SkeletonBlock className="h-3.5 w-5/6 rounded" />
                  <SkeletonBlock className="h-2.5 w-48 rounded" />
                </div>
                <SkeletonBlock className="h-8 w-24 rounded-lg shrink-0" />
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'connections' && (
        <div className="space-y-4">
          <div className="rounded-xl bg-[#F8F9FB] dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 px-4 py-3 flex items-center justify-between gap-2">
            <SkeletonBlock className="h-4 w-72 max-w-full rounded" />
            <SkeletonBlock className="h-7 w-24 rounded-lg shrink-0" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-5 space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <SkeletonBlock className="w-9 h-9 rounded-xl shrink-0" />
                    <div className="space-y-1.5">
                      <SkeletonBlock className="h-4 w-40 rounded" />
                      <SkeletonBlock className="h-3 w-24 rounded" />
                    </div>
                  </div>
                  <SkeletonBlock className="h-5 w-20 rounded-full" />
                </div>
                <SkeletonBlock className="h-3.5 w-full rounded" />
                <div className="flex items-center justify-between pt-2 border-t border-[#EAECEF] dark:border-slate-800">
                  <SkeletonBlock className="h-3 w-36 rounded" />
                  <div className="flex items-center gap-2">
                    <SkeletonBlock className="h-8 w-14 rounded-lg" />
                    <SkeletonBlock className="h-8 w-20 rounded-lg" />
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <SkeletonBlock className="h-4 w-44 rounded" />
              <SkeletonBlock className="h-3 w-28 rounded" />
            </div>
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="rounded-lg bg-[#F8F9FB] dark:bg-slate-800/50 px-3 py-2.5 flex items-center justify-between gap-3">
                <SkeletonBlock className="h-3.5 w-64 max-w-full rounded" />
                <SkeletonBlock className="h-3 w-20 rounded shrink-0" />
              </div>
            ))}
          </div>
        </div>
      )}

      <span className="sr-only">Memuat Social Media Monitoring...</span>
    </div>
  );
}
