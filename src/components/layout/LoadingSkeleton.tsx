import React from 'react';

export function SkeletonBlock({ className = '', style }: { className?: string; style?: React.CSSProperties }) {
  return <div className={`skeleton-shimmer ${className}`} style={style} aria-hidden="true" />;
}

export function AppShellSkeleton({ label = 'Loading workspace...' }: { label?: string }) {
  return (
    <div
      className="h-screen w-full flex flex-col bg-[#f4f7fb] dark:bg-[#0b1220] overflow-hidden"
      role="status"
      aria-live="polite"
      aria-label={label}
    >
      {/* Top slim preload bar */}
      <div className="h-[3px] w-full preload-progress-bar shrink-0" />

      <div className="flex-1 flex min-h-0">
        {/* Sidebar skeleton (desktop) */}
        <aside className="hidden lg:flex w-64 shrink-0 flex-col justify-between border-r border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="space-y-6">
            <div className="flex items-center gap-3 px-2 py-1">
              <SkeletonBlock className="w-8 h-8 rounded-lg shrink-0" />
              <div className="space-y-1.5 flex-1">
                <SkeletonBlock className="h-3.5 w-28 rounded" />
                <SkeletonBlock className="h-2.5 w-16 rounded" />
              </div>
            </div>

            <div className="space-y-2">
              {[72, 60, 80, 68, 64, 76].map((widthPct, idx) => (
                <div key={idx} className="flex items-center gap-3 px-2.5 py-2 rounded-lg">
                  <SkeletonBlock className="w-4 h-4 rounded shrink-0" />
                  <SkeletonBlock className="h-3.5 rounded" style={{ width: `${widthPct}%` }} />
                </div>
              ))}
            </div>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <SkeletonBlock className="h-2.5 w-20 rounded ml-2" />
              {[68, 84, 58].map((w, idx) => (
                <div key={idx} className="flex items-center gap-2.5 px-2.5 py-1.5">
                  <SkeletonBlock className="w-2.5 h-2.5 rounded-full shrink-0" />
                  <div className="skeleton-shimmer h-3 rounded" style={{ width: `${w}%` }} />
                </div>
              ))}
            </div>
          </div>

          <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex items-center gap-3">
            <SkeletonBlock className="w-8 h-8 rounded-full shrink-0" />
            <div className="space-y-1.5 flex-1">
              <SkeletonBlock className="h-3 w-24 rounded" />
              <SkeletonBlock className="h-2.5 w-16 rounded" />
            </div>
          </div>
        </aside>

        {/* Main Content Area */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Topbar skeleton */}
          <header className="h-16 shrink-0 border-b border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 px-4 sm:px-6 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <SkeletonBlock className="w-8 h-8 rounded-lg lg:hidden" />
              <SkeletonBlock className="h-9 w-48 sm:w-72 rounded-xl" />
            </div>
            <div className="flex items-center gap-2.5">
              <SkeletonBlock className="w-9 h-9 rounded-xl" />
              <SkeletonBlock className="w-9 h-9 rounded-xl" />
              <SkeletonBlock className="w-9 h-9 rounded-full" />
            </div>
          </header>

          {/* Body skeleton */}
          <div className="flex-1 p-4 sm:p-6 space-y-6 overflow-hidden">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-2">
                <SkeletonBlock className="h-7 w-48 rounded-lg" />
                <SkeletonBlock className="h-4 w-64 max-w-full rounded" />
              </div>
              <SkeletonBlock className="h-10 w-36 rounded-xl" />
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <SkeletonBlock className="w-9 h-9 rounded-xl" />
                    <SkeletonBlock className="w-12 h-4 rounded-full" />
                  </div>
                  <div className="space-y-2">
                    <SkeletonBlock className="h-6 w-16 rounded" />
                    <SkeletonBlock className="h-3 w-24 rounded" />
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 space-y-4">
                <SkeletonBlock className="h-5 w-40 rounded" />
                <div className="space-y-3">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between p-3 rounded-xl border border-slate-100 dark:border-slate-800/80"
                    >
                      <div className="flex items-center gap-3 flex-1">
                        <SkeletonBlock className="w-5 h-5 rounded-full shrink-0" />
                        <div className="space-y-1.5 flex-1 max-w-xs">
                          <SkeletonBlock className="h-3.5 w-3/4 rounded" />
                          <SkeletonBlock className="h-2.5 w-1/2 rounded" />
                        </div>
                      </div>
                      <SkeletonBlock className="h-6 w-20 rounded-full" />
                    </div>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 space-y-4">
                <SkeletonBlock className="h-5 w-36 rounded" />
                <div className="h-44 flex items-end justify-between gap-2.5 pt-4">
                  {[42, 68, 54, 86, 62, 75, 48].map((h, i) => (
                    <div
                      key={i}
                      className="skeleton-shimmer flex-1 rounded-t-lg"
                      style={{ height: `${h}%` }}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function AuthPreloadSkeleton() {
  return (
    <div
      className="min-h-screen w-full flex flex-col bg-[#FAF9F6] dark:bg-slate-950"
      role="status"
      aria-live="polite"
      aria-label="Checking session..."
    >
      <div className="h-[3px] w-full preload-progress-bar shrink-0" />
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 space-y-6 shadow-sm">
          <div className="space-y-2">
            <SkeletonBlock className="h-7 w-48 rounded-lg" />
            <SkeletonBlock className="h-4 w-64 rounded" />
          </div>
          <div className="space-y-4">
            <div className="space-y-2">
              <SkeletonBlock className="h-3.5 w-24 rounded" />
              <SkeletonBlock className="h-11 w-full rounded-lg" />
            </div>
            <div className="space-y-2">
              <SkeletonBlock className="h-3.5 w-20 rounded" />
              <SkeletonBlock className="h-11 w-full rounded-lg" />
            </div>
            <SkeletonBlock className="h-11 w-full rounded-lg" />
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
      className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 p-4 sm:p-6"
      role="status"
      aria-label="Loading campaigns..."
    >
      {Array.from({ length: 6 }).map((_, i) => (
        <div
          key={i}
          className="border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 bg-white dark:bg-slate-900 h-60 flex flex-col justify-between"
        >
          <div className="flex items-start justify-between">
            <SkeletonBlock className="w-11 h-11 rounded-xl shrink-0" />
            <SkeletonBlock className="w-16 h-6 rounded-full" />
          </div>
          <div className="space-y-2.5">
            <SkeletonBlock className="h-5 w-3/4 rounded-lg" />
            <SkeletonBlock className="h-3.5 w-1/2 rounded" />
          </div>
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between">
              <SkeletonBlock className="h-3 w-20 rounded" />
              <SkeletonBlock className="h-3 w-10 rounded" />
            </div>
            <SkeletonBlock className="w-full h-1.5 rounded-full" />
          </div>
        </div>
      ))}
      <span className="sr-only">Loading campaigns...</span>
    </div>
  );
}

export function TasksSkeleton() {
  return (
    <div
      className="space-y-3 p-4 sm:p-6 max-w-5xl mx-auto"
      role="status"
      aria-label="Loading tasks..."
    >
      <div className="flex items-center justify-between pb-3">
        <SkeletonBlock className="h-6 w-36 rounded-lg" />
        <SkeletonBlock className="h-8 w-28 rounded-xl" />
      </div>
      {Array.from({ length: 6 }).map((_, i) => (
        <div
          key={i}
          className="flex items-center justify-between gap-4 p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900"
        >
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <SkeletonBlock className="w-5 h-5 rounded-full shrink-0" />
            <div className="space-y-2 flex-1 max-w-md">
              <SkeletonBlock className="h-4 w-3/4 rounded" />
              <SkeletonBlock className="h-3 w-1/3 rounded" />
            </div>
          </div>
          <div className="hidden sm:flex items-center gap-4 shrink-0">
            <SkeletonBlock className="h-3.5 w-20 rounded" />
            <SkeletonBlock className="h-6 w-24 rounded-full" />
          </div>
        </div>
      ))}
      <span className="sr-only">Loading tasks...</span>
    </div>
  );
}

export function InboxSkeleton() {
  return (
    <div
      className="space-y-3 p-4 sm:p-6 max-w-4xl mx-auto"
      role="status"
      aria-label="Loading inbox..."
    >
      {Array.from({ length: 5 }).map((_, i) => (
        <div
          key={i}
          className="flex items-center justify-between gap-4 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900"
        >
          <div className="flex items-start gap-3.5 flex-1 min-w-0">
            <SkeletonBlock className="w-2.5 h-2.5 rounded-full mt-1.5 shrink-0" />
            <div className="space-y-2 flex-1 max-w-lg">
              <SkeletonBlock className="h-4 w-4/5 rounded" />
              <SkeletonBlock className="h-3 w-28 rounded" />
            </div>
          </div>
          <SkeletonBlock className="h-8 w-24 rounded-xl shrink-0" />
        </div>
      ))}
      <span className="sr-only">Loading inbox...</span>
    </div>
  );
}

export function ReportsSkeleton() {
  return (
    <div
      className="flex-1 p-4 sm:p-6 space-y-6 bg-[#f4f7fb] dark:bg-slate-950 overflow-y-auto"
      role="status"
      aria-label="Loading reports..."
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-2">
          <SkeletonBlock className="h-8 w-52 rounded-lg" />
          <SkeletonBlock className="h-4 w-72 max-w-full rounded" />
        </div>
        <div className="flex gap-2">
          <SkeletonBlock className="h-10 w-28 rounded-xl" />
          <SkeletonBlock className="h-10 w-32 rounded-xl" />
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 flex flex-wrap gap-3">
        <SkeletonBlock className="h-9 w-44 rounded-xl" />
        <SkeletonBlock className="h-9 w-36 rounded-xl" />
        <SkeletonBlock className="h-9 w-36 rounded-xl" />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {Array.from({ length: 5 }).map((_, i) => (
          <div
            key={i}
            className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 space-y-3"
          >
            <SkeletonBlock className="h-3.5 w-20 rounded" />
            <SkeletonBlock className="h-7 w-14 rounded-lg" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 flex flex-col justify-between h-80">
          <SkeletonBlock className="h-5 w-40 rounded" />
          <div className="flex-1 flex items-center justify-center">
            <SkeletonBlock className="w-44 h-44 rounded-full" />
          </div>
        </div>
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 flex flex-col justify-between h-80">
          <SkeletonBlock className="h-5 w-44 rounded" />
          <div className="flex-1 flex items-end justify-between gap-3 pt-6">
            {[45, 72, 58, 90, 65, 80, 52].map((h, i) => (
              <div
                key={i}
                className="skeleton-shimmer flex-1 rounded-t-lg"
                style={{ height: `${h}%` }}
              />
            ))}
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
      className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6 bg-[#f4f7fb] dark:bg-slate-950 min-h-full"
      role="status"
      aria-label={label}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-3">
          <SkeletonBlock className="w-10 h-10 rounded-xl shrink-0" />
          <div className="space-y-2">
            <SkeletonBlock className="h-6 w-48 rounded-lg" />
            <SkeletonBlock className="h-3.5 w-64 max-w-full rounded" />
          </div>
        </div>
        <div className="flex gap-2">
          <SkeletonBlock className="h-10 w-10 rounded-xl" />
          <SkeletonBlock className="h-10 w-32 rounded-xl" />
        </div>
      </div>

      {showFilters && (
        <div className="flex flex-wrap gap-2.5">
          <SkeletonBlock className="h-9 w-56 rounded-xl" />
          <SkeletonBlock className="h-9 w-28 rounded-xl" />
          <SkeletonBlock className="h-9 w-28 rounded-xl" />
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {Array.from({ length: cards }).map((_, i) => (
          <div
            key={i}
            className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <SkeletonBlock className="w-10 h-10 rounded-xl shrink-0" />
              <SkeletonBlock className="h-5 w-16 rounded-full" />
            </div>
            <div className="space-y-2">
              <SkeletonBlock className="h-5 w-3/4 rounded" />
              <SkeletonBlock className="h-3.5 w-full rounded" />
              <SkeletonBlock className="h-3.5 w-2/3 rounded" />
            </div>
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <SkeletonBlock className="h-3 w-20 rounded" />
              <SkeletonBlock className="h-6 w-16 rounded-lg" />
            </div>
          </div>
        ))}
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function BoardCanvasSkeleton() {
  return (
    <div
      className="flex flex-col h-screen w-full relative overflow-hidden bg-[#f8fafc] dark:bg-slate-950"
      role="status"
      aria-label="Loading brainstorming board..."
    >
      <div className="h-[3px] w-full preload-progress-bar z-50 shrink-0" />

      {/* Top bar skeleton */}
      <div className="h-16 bg-white/90 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between px-6 z-30">
        <div className="flex items-center gap-4">
          <SkeletonBlock className="w-9 h-9 rounded-xl" />
          <SkeletonBlock className="h-5 w-44 rounded-lg" />
        </div>
        <div className="flex items-center gap-2.5">
          <SkeletonBlock className="w-8 h-8 rounded-full hidden sm:block" />
          <SkeletonBlock className="h-9 w-24 rounded-xl" />
          <SkeletonBlock className="h-9 w-24 rounded-xl" />
        </div>
      </div>

      {/* Dotted canvas backdrop + node silhouettes */}
      <div className="flex-1 relative">
        <div
          className="absolute inset-0 pointer-events-none opacity-[0.25] dark:opacity-[0.15]"
          style={{
            backgroundImage: 'radial-gradient(circle at 2px 2px, #64748b 2px, transparent 0)',
            backgroundSize: '32px 32px'
          }}
        />

        {/* Left tool rail skeleton */}
        <div className="hidden sm:flex flex-col gap-2 absolute left-4 top-6 z-20 bg-white/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 rounded-2xl p-2 shadow-sm">
          {Array.from({ length: 5 }).map((_, i) => (
            <SkeletonBlock key={i} className="w-9 h-9 rounded-xl" />
          ))}
        </div>

        {/* Center mindmap preview skeleton */}
        <div className="absolute inset-0 flex items-center justify-center p-6 pointer-events-none">
          <div className="flex flex-col sm:flex-row items-center gap-8 sm:gap-12">
            <div className="w-52 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm space-y-2.5">
              <SkeletonBlock className="h-3 w-16 rounded-full" />
              <SkeletonBlock className="h-5 w-36 rounded" />
              <SkeletonBlock className="h-3 w-28 rounded" />
            </div>

            <div className="flex flex-col gap-4">
              {Array.from({ length: 2 }).map((_, i) => (
                <div
                  key={i}
                  className="w-48 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm space-y-2"
                >
                  <SkeletonBlock className="h-4 w-32 rounded" />
                  <SkeletonBlock className="h-3 w-24 rounded" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      <span className="sr-only">Loading brainstorming board...</span>
    </div>
  );
}
