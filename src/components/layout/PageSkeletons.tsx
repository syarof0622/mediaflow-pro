import React from 'react';
import {
  BentoMetricsSkeleton,
  CampaignsSkeleton,
  ProjectSubViewSkeleton,
  SkeletonBlock,
  TasksSkeleton,
} from './LoadingSkeleton';

function PageHeaderSkeleton({
  titleWidth = 'w-44',
  subtitleWidth = 'w-72',
  actionsCount = 2,
}: {
  titleWidth?: string;
  subtitleWidth?: string;
  actionsCount?: number;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="space-y-1.5">
        <SkeletonBlock className={`h-6 ${titleWidth} rounded-lg`} />
        <SkeletonBlock className={`h-3.5 ${subtitleWidth} max-w-full rounded`} />
      </div>
      {actionsCount > 0 && (
        <div className="flex items-center gap-2">
          {Array.from({ length: actionsCount }).map((_, i) => (
            <SkeletonBlock
              key={i}
              className={`h-9 ${i === actionsCount - 1 ? 'w-32' : i === 0 ? 'w-9' : 'w-24'} rounded-[10px]`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function DashboardRouteSkeleton() {
  return (
    <div
      className="mobile-page-canvas flex-1 flex flex-col h-full bg-[#F8F9FB] sm:bg-white dark:bg-slate-950 overflow-hidden"
      role="status"
      aria-label="Loading dashboard..."
    >
      <div className="flex-1 overflow-y-auto w-full px-4 sm:px-7 py-4 sm:py-6 space-y-4 sm:space-y-5 pb-24 sm:pb-10 overflow-x-hidden">
        {/* Greeting Header + Date Pill Skeleton */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div className="space-y-1.5">
            <SkeletonBlock className="h-6 w-56 rounded-lg" />
            <SkeletonBlock className="h-3.5 w-80 max-w-full rounded" />
          </div>
          <SkeletonBlock className="hidden sm:block h-8 w-36 rounded-lg" />
        </div>

        {/* 4 Equal KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col justify-between min-h-[100px] sm:min-h-[108px]"
            >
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

        {/* 8 + 4 Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-8 space-y-4">
            {/* My Focus Tasks Skeleton */}
            <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-4 sm:p-5">
              <div className="flex items-center justify-between mb-3.5">
                <SkeletonBlock className="h-4 w-32 rounded" />
                <SkeletonBlock className="h-3.5 w-24 rounded" />
              </div>
              <div className="space-y-2">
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
            </div>

            {/* Active Campaigns 3-Card Row Skeleton */}
            <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-4 sm:p-5">
              <div className="flex items-center justify-between mb-3.5">
                <SkeletonBlock className="h-4 w-32 rounded" />
                <SkeletonBlock className="h-3.5 w-16 rounded" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="p-3.5 rounded-xl bg-[#FAFAFB] dark:bg-slate-800/40 border border-[#EAECEF] dark:border-slate-800 flex flex-col justify-between min-h-[118px]">
                    <div>
                      <SkeletonBlock className="h-5 w-16 rounded-md" />
                      <SkeletonBlock className="h-4 w-4/5 rounded mt-2" />
                    </div>
                    <div className="mt-3 space-y-1.5">
                      <div className="flex justify-between">
                        <SkeletonBlock className="h-3 w-14 rounded" />
                        <SkeletonBlock className="h-3 w-8 rounded" />
                      </div>
                      <SkeletonBlock className="h-1.5 w-full rounded-full" />
                    </div>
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
            {Array.from({ length: 3 }).map((_, idx) => (
              <div key={idx} className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
                <div className="flex justify-between">
                  <SkeletonBlock className="h-4 w-32 rounded" />
                  <SkeletonBlock className="h-3.5 w-14 rounded" />
                </div>
                <SkeletonBlock className="h-2.5 w-full rounded-full" />
                <SkeletonBlock className="h-2.5 w-4/5 rounded-full" />
                <SkeletonBlock className="h-2.5 w-3/5 rounded-full" />
              </div>
            ))}
          </div>
        </div>
      </div>
      <span className="sr-only">Loading dashboard...</span>
    </div>
  );
}

export function CampaignsRouteSkeleton() {
  return <CampaignsSkeleton />;
}

export function ProjectDetailSkeleton() {
  return (
    <div className="mobile-page-canvas flex-1 flex flex-col h-full bg-[#F8F9FB] sm:bg-white dark:bg-slate-950 overflow-hidden" role="status" aria-label="Loading campaign board...">
      <div className="flex-1 overflow-y-auto px-4 sm:px-7 pt-4 sm:pt-6 pb-24 sm:pb-10 space-y-4 sm:space-y-5">
        {/* Header matching ProjectPage.tsx */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1.5">
            <SkeletonBlock className="h-6 w-56 rounded-lg" />
            <SkeletonBlock className="h-3.5 w-72 max-w-full rounded" />
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="flex -space-x-2 mr-1">
              {Array.from({ length: 3 }).map((_, i) => (
                <SkeletonBlock key={i} className="w-7 h-7 rounded-full border-2 border-white dark:border-slate-900" />
              ))}
            </div>
            <SkeletonBlock className="w-9 h-9 rounded-lg" />
            <SkeletonBlock className="w-9 h-9 rounded-lg" />
            <SkeletonBlock className="w-9 h-9 rounded-lg" />
          </div>
        </div>

        {/* 3-Card Bento Strip */}
        <BentoMetricsSkeleton />

        {/* View Switcher + Filter / Add Task */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <SkeletonBlock className="h-10 w-80 max-w-full rounded-xl" />
          <div className="flex items-center gap-2">
            <SkeletonBlock className="h-9 w-24 rounded-lg" />
            <SkeletonBlock className="h-9 w-20 rounded-lg" />
            <SkeletonBlock className="h-9 w-28 rounded-lg" />
          </div>
        </div>

        {/* Kanban Board Columns */}
        <ProjectSubViewSkeleton mode="board" label="Loading campaign board..." />
      </div>
    </div>
  );
}

export function MyTasksPageSkeleton() {
  return (
    <div className="mobile-page-canvas flex-1 overflow-y-auto px-4 sm:px-7 pt-4 sm:pt-6 pb-24 sm:pb-10 space-y-4 sm:space-y-5 bg-[#F8F9FB] sm:bg-white dark:bg-slate-950" role="status" aria-label="Loading My Tasks...">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1.5">
          <SkeletonBlock className="h-6 w-32 rounded-lg" />
          <SkeletonBlock className="h-3.5 w-80 max-w-full rounded" />
        </div>
        <div className="hidden sm:flex items-center gap-2">
          <SkeletonBlock className="h-8 w-24 rounded-lg" />
          <SkeletonBlock className="h-8 w-28 rounded-lg" />
        </div>
      </div>

      {/* Mobile summary strip */}
      <div className="sm:hidden grid grid-cols-3 gap-2">
        {Array.from({ length: 3 }).map((_, i) => (
          <SkeletonBlock key={i} className="h-16 rounded-xl" />
        ))}
      </div>

      {/* Segmented 3-Tab Switcher */}
      <SkeletonBlock className="h-10 w-80 max-w-full rounded-xl" />

      <TasksSkeleton />
    </div>
  );
}

export function ChatPageSkeleton() {
  return (
    <div className="flex-1 flex h-full bg-white dark:bg-slate-950 overflow-hidden" role="status" aria-label="Loading Team Chat...">
      {/* Left Channel Rail */}
      <aside className="hidden md:flex w-64 shrink-0 border-r border-[#EAECEF] dark:border-slate-800 bg-[#FAFAFB] dark:bg-slate-900 flex-col p-3.5 space-y-5">
        <div className="flex items-center justify-between">
          <SkeletonBlock className="h-5 w-28 rounded-lg" />
          <SkeletonBlock className="w-7 h-7 rounded-lg" />
        </div>
        <SkeletonBlock className="h-8 w-full rounded-lg" />
        <div className="space-y-2">
          <SkeletonBlock className="h-3 w-24 rounded" />
          {Array.from({ length: 4 }).map((_, i) => (
            <SkeletonBlock key={i} className="h-8 w-full rounded-lg" />
          ))}
        </div>
        <div className="space-y-2">
          <SkeletonBlock className="h-3 w-28 rounded" />
          {Array.from({ length: 4 }).map((_, i) => (
            <SkeletonBlock key={i} className="h-8 w-full rounded-lg" />
          ))}
        </div>
      </aside>

      {/* Main Message Thread */}
      <div className="flex-1 flex flex-col min-w-0">
        <div className="h-14 border-b border-[#EAECEF] dark:border-slate-800 px-5 flex items-center justify-between shrink-0">
          <div className="space-y-1.5">
            <SkeletonBlock className="h-4 w-36 rounded" />
            <SkeletonBlock className="h-3 w-48 rounded" />
          </div>
          <div className="flex gap-2">
            <SkeletonBlock className="w-8 h-8 rounded-lg" />
            <SkeletonBlock className="w-8 h-8 rounded-lg" />
          </div>
        </div>

        <div className="flex-1 p-5 space-y-5 overflow-hidden">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="flex items-start gap-3">
              <SkeletonBlock className="w-8 h-8 rounded-full shrink-0" />
              <div className="space-y-1.5 flex-1 max-w-xl">
                <div className="flex items-center gap-2">
                  <SkeletonBlock className="h-3.5 w-28 rounded" />
                  <SkeletonBlock className="h-3 w-12 rounded" />
                </div>
                <SkeletonBlock className="h-4 w-4/5 rounded" />
                {i % 2 === 0 && <SkeletonBlock className="h-4 w-3/5 rounded" />}
              </div>
            </div>
          ))}
        </div>

        <div className="p-4 border-t border-[#EAECEF] dark:border-slate-800 shrink-0">
          <SkeletonBlock className="h-11 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}

export function ChatMessagesSkeleton() {
  return (
    <div className="p-5 space-y-5" role="status" aria-label="Loading messages...">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="flex items-start gap-3">
          <SkeletonBlock className="w-8 h-8 rounded-full shrink-0" />
          <div className="space-y-1.5 flex-1 max-w-lg">
            <div className="flex items-center gap-2">
              <SkeletonBlock className="h-3.5 w-24 rounded" />
              <SkeletonBlock className="h-2.5 w-12 rounded" />
            </div>
            <SkeletonBlock className="h-4 w-full rounded" />
            {i % 2 === 0 && <SkeletonBlock className="h-4 w-2/3 rounded" />}
          </div>
        </div>
      ))}
    </div>
  );
}

export function AiAssistantSkeleton() {
  return (
    <div className="mobile-page-canvas flex-1 flex flex-col h-full bg-[#F8F9FB] sm:bg-white dark:bg-slate-950 overflow-hidden" role="status" aria-label="Loading AI Assistant...">
      {/* PageHeader matching AiAssistantPage.tsx */}
      <div className="px-4 sm:px-7 pt-4 sm:pt-6 pb-3.5 border-b border-[#EAECEF] dark:border-slate-800 flex flex-col xl:flex-row xl:items-center justify-between gap-3 shrink-0">
        <div className="space-y-1.5">
          <SkeletonBlock className="h-6 w-36 rounded-lg" />
          <SkeletonBlock className="h-3.5 w-96 max-w-full rounded" />
        </div>
        <SkeletonBlock className="h-9 w-80 max-w-full rounded-[9px]" />
      </div>

      {/* Chat Assistant Split Workspace (Sidebar History + Thread) */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <aside className="hidden md:flex w-[260px] shrink-0 border-r border-[#EAECEF] dark:border-slate-800 bg-[#FAFAFB] dark:bg-slate-900 p-3 flex-col gap-3">
          <SkeletonBlock className="h-9 w-full rounded-xl" />
          <div className="space-y-2 pt-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <SkeletonBlock key={i} className="h-10 w-full rounded-xl" />
            ))}
          </div>
        </aside>

        <div className="flex-1 flex flex-col min-w-0">
          <div className="h-12 border-b border-[#EAECEF] dark:border-slate-800 px-5 flex items-center justify-between shrink-0">
            <SkeletonBlock className="h-4 w-44 rounded" />
            <SkeletonBlock className="h-7 w-24 rounded-lg" />
          </div>
          <div className="flex-1 p-5 sm:p-6 space-y-4 overflow-hidden">
            <div className="flex gap-3">
              <SkeletonBlock className="w-8 h-8 rounded-full shrink-0" />
              <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-4 space-y-2 w-full max-w-xl">
                <SkeletonBlock className="h-4 w-3/4 rounded" />
                <SkeletonBlock className="h-4 w-5/6 rounded" />
                <SkeletonBlock className="h-4 w-2/3 rounded" />
              </div>
            </div>
            <div className="flex justify-end gap-3">
              <div className="bg-[#F4F1FE] dark:bg-indigo-950/30 rounded-2xl p-4 space-y-2 w-full max-w-md">
                <SkeletonBlock className="h-4 w-4/5 rounded" />
              </div>
              <SkeletonBlock className="w-8 h-8 rounded-full shrink-0" />
            </div>
          </div>
          <div className="p-4 border-t border-[#EAECEF] dark:border-slate-800 shrink-0">
            <SkeletonBlock className="h-14 w-full max-w-3xl mx-auto rounded-2xl" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function SocialMonitoringPageSkeleton() {
  return (
    <div className="mobile-page-canvas flex-1 overflow-y-auto px-4 sm:px-7 pt-4 sm:pt-5 pb-24 sm:pb-10 space-y-4 bg-[#F8F9FB] sm:bg-white dark:bg-slate-950" role="status" aria-label="Loading Social Media Monitoring...">
      <PageHeaderSkeleton titleWidth="w-56" subtitleWidth="w-80" actionsCount={3} />
      <SkeletonBlock className="h-9 w-96 max-w-full rounded-[10px]" />
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-4 min-h-[142px] flex flex-col justify-between">
            <SkeletonBlock className="h-3.5 w-32 rounded" />
            <SkeletonBlock className="h-7 w-20 rounded" />
            <SkeletonBlock className="h-3 w-40 rounded" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        <SkeletonBlock className="lg:col-span-8 h-[280px] rounded-[14px]" />
        <SkeletonBlock className="lg:col-span-4 h-[280px] rounded-[14px]" />
      </div>
    </div>
  );
}

export function GoalsSkeleton() {
  return (
    <div className="mobile-page-canvas flex-1 overflow-y-auto px-4 sm:px-7 pt-4 sm:pt-6 pb-28 sm:pb-10 space-y-5 bg-[#F8F9FB] sm:bg-white dark:bg-slate-950" role="status" aria-label="Loading Publication Goals...">
      <PageHeaderSkeleton titleWidth="w-48" subtitleWidth="w-80" actionsCount={1} />
      <BentoMetricsSkeleton />
      <div className="flex flex-wrap gap-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <SkeletonBlock key={i} className="h-8 w-28 rounded-lg" />
        ))}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex justify-between">
              <SkeletonBlock className="h-5 w-24 rounded-full" />
              <SkeletonBlock className="h-5 w-16 rounded-full" />
            </div>
            <SkeletonBlock className="h-4 w-3/4 rounded" />
            <div className="space-y-1.5">
              <div className="flex justify-between">
                <SkeletonBlock className="h-3 w-20 rounded" />
                <SkeletonBlock className="h-3 w-12 rounded" />
              </div>
              <SkeletonBlock className="h-2 w-full rounded-full" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function MediaProgramsSkeleton() {
  return (
    <div className="mobile-page-canvas flex-1 overflow-y-auto px-4 sm:px-7 pt-4 sm:pt-6 pb-28 sm:pb-10 space-y-5 bg-[#F8F9FB] sm:bg-white dark:bg-slate-950" role="status" aria-label="Loading Media Programs...">
      <PageHeaderSkeleton titleWidth="w-44" subtitleWidth="w-80" actionsCount={1} />
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex justify-between items-center">
              <SkeletonBlock className="w-9 h-9 rounded-xl" />
              <SkeletonBlock className="h-5 w-20 rounded-full" />
            </div>
            <div className="space-y-2">
              <SkeletonBlock className="h-4 w-2/3 rounded" />
              <SkeletonBlock className="h-3 w-full rounded" />
            </div>
            <SkeletonBlock className="h-2 w-full rounded-full" />
            <div className="flex justify-between pt-2 border-t border-[#EAECEF] dark:border-slate-800">
              <SkeletonBlock className="h-3 w-24 rounded" />
              <SkeletonBlock className="h-3 w-16 rounded" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function TemplatesSkeleton() {
  return (
    <div className="mobile-page-canvas flex-1 overflow-y-auto px-4 sm:px-7 pt-4 sm:pt-6 pb-28 sm:pb-10 space-y-5 bg-[#F8F9FB] sm:bg-white dark:bg-slate-950" role="status" aria-label="Loading Content Templates...">
      <PageHeaderSkeleton titleWidth="w-48" subtitleWidth="w-80" actionsCount={3} />
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {Array.from({ length: 6 }).map((_, i) => (
            <SkeletonBlock key={i} className="h-8 w-24 rounded-full" />
          ))}
        </div>
        <SkeletonBlock className="h-9 w-56 rounded-xl" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-5 space-y-3.5">
            <div className="flex justify-between">
              <SkeletonBlock className="h-5 w-24 rounded-full" />
              <SkeletonBlock className="h-5 w-16 rounded-full" />
            </div>
            <SkeletonBlock className="h-4 w-4/5 rounded" />
            <SkeletonBlock className="h-3 w-full rounded" />
            <div className="space-y-1.5 pt-2">
              <SkeletonBlock className="h-3 w-3/4 rounded" />
              <SkeletonBlock className="h-3 w-2/3 rounded" />
            </div>
            <SkeletonBlock className="h-9 w-full rounded-xl mt-2" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function CreativeRequestsSkeleton() {
  return (
    <div className="mobile-page-canvas flex-1 overflow-y-auto px-4 sm:px-7 pt-4 sm:pt-6 pb-28 sm:pb-10 space-y-4 sm:space-y-5 bg-[#F8F9FB] sm:bg-white dark:bg-slate-950" role="status" aria-label="Loading Creative Requests...">
      <PageHeaderSkeleton titleWidth="w-48" subtitleWidth="w-80" actionsCount={2} />
      {/* 6-Card Stat Strip matching CreativeRequestsPage.tsx */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <SkeletonBlock key={i} className="h-[78px] rounded-2xl" />
        ))}
      </div>
      {/* Clean Filter Toolbar Strip */}
      <SkeletonBlock className="h-[52px] w-full rounded-2xl" />
      <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-4 space-y-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex items-center justify-between gap-4 py-3 border-b last:border-none border-[#EAECEF] dark:border-slate-800">
            <div className="space-y-1.5 flex-1">
              <SkeletonBlock className="h-4 w-1/2 rounded" />
              <SkeletonBlock className="h-3 w-1/3 rounded" />
            </div>
            <SkeletonBlock className="h-6 w-20 rounded-full" />
            <SkeletonBlock className="h-6 w-20 rounded-full hidden sm:block" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function AutomationsSkeleton() {
  return (
    <div className="mobile-page-canvas flex-1 overflow-y-auto px-4 sm:px-7 pt-4 sm:pt-6 pb-28 sm:pb-10 space-y-5 bg-[#F8F9FB] sm:bg-white dark:bg-slate-950" role="status" aria-label="Loading Automations...">
      <PageHeaderSkeleton titleWidth="w-40" subtitleWidth="w-80" actionsCount={2} />
      {/* 5 Summary Stat Cards matching AutomationsPage.tsx */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <SkeletonBlock key={i} className="h-[82px] rounded-2xl" />
        ))}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <SkeletonBlock className="w-9 h-9 rounded-xl" />
              <SkeletonBlock className="w-10 h-5 rounded-full" />
            </div>
            <SkeletonBlock className="h-4 w-3/4 rounded" />
            <SkeletonBlock className="h-3 w-full rounded" />
            <div className="flex justify-between pt-2 border-t border-[#EAECEF] dark:border-slate-800">
              <SkeletonBlock className="h-5 w-20 rounded-md" />
              <SkeletonBlock className="h-7 w-16 rounded-lg" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function BrainstormingListSkeleton() {
  return (
    <div className="mobile-page-canvas flex-1 overflow-y-auto px-4 sm:px-7 pt-4 sm:pt-6 pb-28 sm:pb-10 space-y-5 bg-[#F8F9FB] sm:bg-white dark:bg-slate-950" role="status" aria-label="Loading Brainstorming...">
      <PageHeaderSkeleton titleWidth="w-44" subtitleWidth="w-72" actionsCount={2} />
      {/* 3-Card Summary KPI Strip */}
      <div className="grid grid-cols-3 gap-3 sm:gap-4">
        {Array.from({ length: 3 }).map((_, i) => (
          <SkeletonBlock key={i} className="h-[78px] rounded-2xl" />
        ))}
      </div>
      {/* Segmented Filter Tabs */}
      <SkeletonBlock className="h-10 w-80 max-w-full rounded-xl" />
      {/* 2-Column Mind Map Boards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between min-h-[175px]">
            <div className="space-y-3">
              <div className="flex justify-between">
                <SkeletonBlock className="h-5 w-24 rounded-full" />
                <SkeletonBlock className="h-5 w-16 rounded-full" />
              </div>
              <SkeletonBlock className="h-4 w-2/3 rounded" />
              <SkeletonBlock className="h-3 w-5/6 rounded" />
            </div>
            <div className="flex items-center justify-between pt-3 border-t border-[#EAECEF] dark:border-slate-800">
              <div className="flex items-center gap-2">
                <SkeletonBlock className="w-6 h-6 rounded-full" />
                <SkeletonBlock className="h-3 w-24 rounded" />
              </div>
              <SkeletonBlock className="h-3 w-16 rounded" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function TeamCapacitySkeleton() {
  return (
    <div className="mobile-page-canvas flex-1 overflow-y-auto px-4 sm:px-7 pt-4 sm:pt-6 pb-28 sm:pb-10 space-y-4 sm:space-y-5 bg-[#F8F9FB] sm:bg-white dark:bg-slate-950" role="status" aria-label="Loading Team Capacity...">
      <PageHeaderSkeleton titleWidth="w-44" subtitleWidth="w-80" actionsCount={2} />
      <SkeletonBlock className="h-10 w-96 max-w-full rounded-xl" />
      {/* 4 KPI Summary Cards matching CapacityTab */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <SkeletonBlock key={i} className="h-[88px] rounded-2xl" />
        ))}
      </div>
      <div className="flex items-center justify-between gap-3">
        <SkeletonBlock className="h-4 w-36 rounded" />
        <SkeletonBlock className="h-9 w-48 rounded-lg" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-3">
              <SkeletonBlock className="w-10 h-10 rounded-full shrink-0" />
              <div className="space-y-1.5 flex-1">
                <SkeletonBlock className="h-4 w-32 rounded" />
                <SkeletonBlock className="h-3 w-20 rounded" />
              </div>
              <SkeletonBlock className="h-5 w-16 rounded-full" />
            </div>
            <SkeletonBlock className="h-2 w-full rounded-full" />
            <div className="grid grid-cols-3 gap-2">
              <SkeletonBlock className="h-8 rounded-lg" />
              <SkeletonBlock className="h-8 rounded-lg" />
              <SkeletonBlock className="h-8 rounded-lg" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SettingsSkeleton() {
  return (
    <div className="mobile-page-canvas flex-1 flex flex-col h-full bg-[#F8F9FB] sm:bg-white dark:bg-slate-950 overflow-hidden" role="status" aria-label="Loading Settings...">
      <div className="flex-shrink-0 px-4 sm:px-7 pt-4 sm:pt-6 pb-3.5 border-b border-[#EAECEF]/70 dark:border-slate-800/70 bg-white dark:bg-slate-950 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-1.5">
          <SkeletonBlock className="h-6 w-28 rounded-lg" />
          <SkeletonBlock className="h-3.5 w-80 max-w-full rounded" />
        </div>
        <div className="flex items-center gap-2.5">
          <SkeletonBlock className="h-7 w-32 rounded-full" />
          <div className="hidden sm:flex items-center -space-x-1.5">
            {Array.from({ length: 4 }).map((_, i) => (
              <SkeletonBlock key={i} className="w-7 h-7 rounded-full border-2 border-white dark:border-slate-950" />
            ))}
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 sm:px-7 pt-3 sm:py-5 pb-24 sm:pb-10">
        <div className="grid grid-cols-1 md:grid-cols-[240px_minmax(0,1fr)] gap-4 sm:gap-5 items-start">
          <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-3 space-y-1.5">
            {Array.from({ length: 7 }).map((_, i) => (
              <SkeletonBlock key={i} className="h-9 w-full rounded-xl" />
            ))}
          </div>
          <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-xl p-5 space-y-5">
            <SkeletonBlock className="h-5 w-48 rounded" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="space-y-2">
                  <SkeletonBlock className="h-3 w-24 rounded" />
                  <SkeletonBlock className="h-10 w-full rounded-[9px]" />
                </div>
              ))}
            </div>
            <SkeletonBlock className="h-24 w-full rounded-xl" />
            <SkeletonBlock className="h-9 w-36 rounded-[8px]" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function WorkspaceAdminSkeleton() {
  return (
    <div className="mobile-page-canvas flex-1 overflow-y-auto px-4 sm:px-7 pt-4 sm:pt-6 pb-28 sm:pb-10 space-y-4 sm:space-y-5 bg-[#F8F9FB] sm:bg-white dark:bg-slate-950" role="status" aria-label="Loading Workspace Admin...">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <SkeletonBlock className="h-6 w-44 rounded-lg" />
            <SkeletonBlock className="h-5 w-20 rounded-full" />
          </div>
          <SkeletonBlock className="h-3.5 w-80 max-w-full rounded" />
        </div>
        <div className="flex items-center gap-2">
          <div className="hidden lg:flex items-center -space-x-1.5 mr-1">
            {Array.from({ length: 4 }).map((_, i) => (
              <SkeletonBlock key={i} className="w-[30px] h-[30px] rounded-full border-2 border-white dark:border-slate-950" />
            ))}
          </div>
          <SkeletonBlock className="h-[34px] w-24 rounded-[8px]" />
          <SkeletonBlock className="h-[34px] w-36 rounded-[8px]" />
        </div>
      </div>

      {/* 4 KPI Cards matching WorkspaceAdminPage.tsx */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {Array.from({ length: 4 }).map((_, i) => (
          <SkeletonBlock key={i} className="h-[90px] rounded-[12px]" />
        ))}
      </div>

      {/* Segmented Section Tabs */}
      <SkeletonBlock className="h-10 w-full max-w-2xl rounded-[9px]" />

      <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-4 space-y-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="flex items-center justify-between gap-4 py-2.5 border-b last:border-none border-[#EAECEF] dark:border-slate-800">
            <div className="flex items-center gap-3 flex-1">
              <SkeletonBlock className="w-8 h-8 rounded-full shrink-0" />
              <div className="space-y-1.5 flex-1 max-w-xs">
                <SkeletonBlock className="h-3.5 w-2/3 rounded" />
                <SkeletonBlock className="h-3 w-1/2 rounded" />
              </div>
            </div>
            <SkeletonBlock className="h-6 w-20 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function UpgradeCenterContentSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading Upgrade Center details...">
      <div className="flex items-center justify-between gap-3">
        <SkeletonBlock className="h-5 w-36 rounded" />
        <SkeletonBlock className="h-9 w-32 rounded-[10px]" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <SkeletonBlock key={i} className="h-24 rounded-2xl" />
        ))}
      </div>
      <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-5 space-y-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <SkeletonBlock key={i} className="h-14 w-full rounded-xl" />
        ))}
      </div>
    </div>
  );
}

export function UpgradeCenterSkeleton() {
  return (
    <div className="mobile-page-canvas flex-1 overflow-y-auto px-4 sm:px-7 pt-4 sm:pt-6 pb-28 sm:pb-10 space-y-6 bg-[#F8F9FB] sm:bg-white dark:bg-slate-950" role="status" aria-label="Loading Upgrade Center...">
      <PageHeaderSkeleton titleWidth="w-44" subtitleWidth="w-80" actionsCount={0} />
      <SkeletonBlock className="h-10 w-80 max-w-full rounded-xl" />
      <SkeletonBlock className="h-[92px] w-full rounded-2xl" />
      <UpgradeCenterContentSkeleton />
    </div>
  );
}

export function SupportCenterSkeleton() {
  return (
    <div className="mobile-page-canvas flex-1 overflow-y-auto px-4 sm:px-7 pt-4 sm:pt-6 pb-28 sm:pb-10 space-y-5 bg-[#F8F9FB] sm:bg-white dark:bg-slate-950" role="status" aria-label="Loading Support Center...">
      <PageHeaderSkeleton titleWidth="w-48" subtitleWidth="w-72" actionsCount={2} />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-4 space-y-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <SkeletonBlock key={i} className="h-16 w-full rounded-xl" />
          ))}
        </div>
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-6 space-y-4">
          <SkeletonBlock className="h-6 w-64 rounded" />
          <SkeletonBlock className="h-4 w-40 rounded" />
          <SkeletonBlock className="h-36 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}

export function HelpCenterSkeleton() {
  return (
    <div className="mobile-page-canvas flex-1 overflow-y-auto px-4 sm:px-7 pt-4 sm:pt-6 pb-28 sm:pb-10 space-y-5 bg-[#F8F9FB] sm:bg-white dark:bg-slate-950" role="status" aria-label="Loading Help Center...">
      <PageHeaderSkeleton titleWidth="w-40" subtitleWidth="w-72" actionsCount={2} />
      {/* Segmented 4-Tab Bar */}
      <SkeletonBlock className="h-9 w-[460px] max-w-full rounded-[9px]" />
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <SkeletonBlock key={i} className="h-36 rounded-2xl" />
        ))}
      </div>
    </div>
  );
}

export function HelpCenterTicketsSkeleton() {
  return (
    <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] divide-y divide-[#EAECEF] dark:divide-slate-800 overflow-hidden" role="status" aria-label="Loading ticket history...">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="p-4 flex items-center justify-between gap-4">
          <div className="space-y-2 flex-1">
            <SkeletonBlock className="h-4 w-56 rounded" />
            <SkeletonBlock className="h-3 w-40 rounded" />
          </div>
          <SkeletonBlock className="h-6 w-20 rounded-full shrink-0" />
        </div>
      ))}
    </div>
  );
}

export function PublicProjectSkeleton() {
  return (
    <div className="min-h-screen flex flex-col bg-[#F8F9FB] dark:bg-slate-950" role="status" aria-label="Loading shared campaign...">
      <div className="h-16 bg-white dark:bg-slate-900 border-b border-[#EAECEF] dark:border-slate-800 px-4 sm:px-8 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <SkeletonBlock className="w-8 h-8 rounded-[9px]" />
          <SkeletonBlock className="h-5 w-48 rounded-lg" />
          <SkeletonBlock className="h-5 w-36 rounded-[6px] hidden sm:block" />
        </div>
        <div className="flex items-center gap-2.5">
          <SkeletonBlock className="h-9 w-56 max-w-[40vw] rounded-[9px]" />
          <SkeletonBlock className="h-[34px] w-28 rounded-[8px] hidden sm:block" />
        </div>
      </div>
      <div className="flex-1 p-6 grid grid-cols-1 md:grid-cols-3 gap-4 max-w-6xl w-full mx-auto">
        {Array.from({ length: 6 }).map((_, i) => (
          <SkeletonBlock key={i} className="h-44 rounded-2xl" />
        ))}
      </div>
    </div>
  );
}

export function DesktopWidgetSkeleton() {
  return (
    <div className="h-screen w-full bg-[#F8F9FB] dark:bg-slate-950 p-4 space-y-3" role="status" aria-label="Loading desktop widget...">
      <div className="flex items-center justify-between">
        <SkeletonBlock className="h-5 w-32 rounded" />
        <SkeletonBlock className="h-6 w-20 rounded-full" />
      </div>
      <SkeletonBlock className="h-10 w-full rounded-xl" />
      <div className="space-y-2 pt-1">
        {Array.from({ length: 5 }).map((_, i) => (
          <SkeletonBlock key={i} className="h-16 w-full rounded-[12px]" />
        ))}
      </div>
    </div>
  );
}

export function InviteAcceptSkeleton() {
  return (
    <div className="min-h-screen bg-[#F8F9FB] dark:bg-slate-950 flex items-center justify-center p-4" role="status" aria-label="Checking invite link...">
      <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[16px] max-w-md w-full p-7 space-y-5">
        <SkeletonBlock className="w-12 h-12 rounded-xl mx-auto" />
        <div className="space-y-2 text-center">
          <SkeletonBlock className="h-5 w-48 rounded mx-auto" />
          <SkeletonBlock className="h-3.5 w-64 rounded mx-auto" />
        </div>
        <SkeletonBlock className="h-10 w-full rounded-[10px]" />
      </div>
    </div>
  );
}

export function AuthCardSkeleton() {
  return (
    <div className="min-h-screen bg-[#F8F9FB] dark:bg-slate-950 flex items-center justify-center p-4" role="status" aria-label="Loading view...">
      <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[16px] max-w-md w-full p-7 space-y-4">
        <SkeletonBlock className="w-11 h-11 rounded-xl" />
        <SkeletonBlock className="h-6 w-48 rounded-lg" />
        <SkeletonBlock className="h-4 w-64 rounded" />
        <SkeletonBlock className="h-10 w-full rounded-[10px]" />
        <SkeletonBlock className="h-10 w-full rounded-[10px]" />
      </div>
    </div>
  );
}

export function LandingPageSkeleton() {
  return (
    <div className="min-h-screen bg-white dark:bg-slate-950 flex flex-col" role="status" aria-label="Loading MediaFlow Pro...">
      <div className="h-[68px] border-b border-[#EAECEF] dark:border-slate-800 px-6 sm:px-14 flex items-center justify-between">
        <SkeletonBlock className="h-7 w-36 rounded-lg" />
        <div className="flex gap-3">
          <SkeletonBlock className="h-9 w-20 rounded-lg" />
          <SkeletonBlock className="h-9 w-28 rounded-lg" />
        </div>
      </div>
      <div className="max-w-5xl w-full mx-auto px-6 py-16 space-y-6 text-center">
        <SkeletonBlock className="h-6 w-44 rounded-full mx-auto" />
        <SkeletonBlock className="h-12 w-3/4 rounded-xl mx-auto" />
        <SkeletonBlock className="h-5 w-2/3 rounded mx-auto" />
        <SkeletonBlock className="h-80 w-full rounded-2xl mt-8" />
      </div>
    </div>
  );
}

export function LegalDocumentSkeleton() {
  return (
    <div className="min-h-screen bg-[#F8F9FB] dark:bg-slate-950 px-6 py-12" role="status" aria-label="Loading document...">
      <div className="max-w-3xl mx-auto bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-8 space-y-4">
        <SkeletonBlock className="h-7 w-56 rounded-lg" />
        <SkeletonBlock className="h-4 w-40 rounded" />
        <div className="space-y-2.5 pt-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <SkeletonBlock key={i} className={`h-3.5 ${i % 3 === 2 ? 'w-4/5' : 'w-full'} rounded`} />
          ))}
        </div>
      </div>
    </div>
  );
}
