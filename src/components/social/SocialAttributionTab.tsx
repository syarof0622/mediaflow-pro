import React from 'react';
import { FileSpreadsheet, Flag, Layers, Link2, Search, Upload } from 'lucide-react';
import { PageSizeOption, PaginationBar } from '../ui/PaginationBar';
import { FormatDonutChart, FormatPieSlice } from './SocialMonitoringCharts';
import { PostMetricsTable } from './PostMetricsTable';
import { FORMAT_COLORS, formatCompactNumber } from './socialMeta';
import type { SocialPostMetric } from '../../types/socialMonitoring';
import type { Project, PublicationGoal } from '../../types';

interface SocialAttributionTabProps {
  filteredCount: number;
  linkedCount: number;
  attributionCount: number;
  /** A page is being fetched from the server. */
  isPageLoading?: boolean;
  displayedMetrics: SocialPostMetric[];
  campaignMap: Map<string, Project>;
  uniqueFormats: string[];
  formatFilter: string;
  onChangeFormat: (fmt: string) => void;
  postSearch: string;
  onChangePostSearch: (q: string) => void;
  matrixFilter: 'all' | 'stars' | 'awareness' | 'gems' | 'optimize';
  onClearMatrixFilter: () => void;
  postPage: number;
  postPageSize: PageSizeOption;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: PageSizeOption) => void;
  formatPie: FormatPieSlice[];
  totalReach: number;
  engagementGoal: PublicationGoal | null;
  goalTarget: number;
  goalCurrent: number;
  goalUnit: string;
  goalProgressPct: number;
  onOpenTask: (taskId: string) => void;
  onOpenCsvModal: () => void;
}

export const SocialAttributionTab = React.memo(function SocialAttributionTab({
  filteredCount,
  linkedCount,
  attributionCount,
  isPageLoading = false,
  displayedMetrics,
  campaignMap,
  uniqueFormats,
  formatFilter,
  onChangeFormat,
  postSearch,
  onChangePostSearch,
  matrixFilter,
  onClearMatrixFilter,
  postPage,
  postPageSize,
  onPageChange,
  onPageSizeChange,
  formatPie,
  totalReach,
  engagementGoal,
  goalTarget,
  goalCurrent,
  goalUnit,
  goalProgressPct,
  onOpenTask,
  onOpenCsvModal,
}: SocialAttributionTabProps) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#666D7C] flex items-center gap-1.5">
              <Link2 size={14} /> Tracked Published Posts
            </span>
            <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-[#DCFCE7] text-[#15803D]">
              {linkedCount} linked
            </span>
          </div>
          <div className="text-2xl font-bold text-[#14151A] dark:text-white">{filteredCount} posts</div>
          <p className="text-[11px] text-[#667085]">Terhubung otomatis dengan tautan pada task campaign</p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#666D7C] flex items-center gap-1.5">
              <Layers size={14} /> Top Converting Format
            </span>
            <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-[#F4F1FE] text-[#7C6AF2]">
              {formatPie[0]?.name || '—'}
            </span>
          </div>
          <div className="text-2xl font-bold text-[#14151A] dark:text-white">
            {formatPie[0] ? formatCompactNumber(formatPie[0].value) : '0'} reach
          </div>
          <p className="text-[11px] text-[#667085]">Format konten dengan kontribusi reach tertinggi</p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#14151A] dark:text-white flex items-center gap-1.5">
              <Flag size={14} className="text-[#7C6AF2]" />
              {engagementGoal?.title || 'Goal: Engagement Target'}
            </span>
            <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-[#DCFCE7] text-[#15803D]">
              {goalProgressPct}% achieved
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-base font-bold text-[#14151A] dark:text-white">
              {formatCompactNumber(goalCurrent)} / {formatCompactNumber(goalTarget)}
            </span>
            <span className="text-[11px] text-[#666D7C]">{goalUnit}</span>
          </div>
          <div className="w-full h-2.5 rounded-full bg-[#F4F5F7] dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-[#7C6AF2] transition-all"
              style={{ width: `${goalProgressPct}%` }}
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[15px] font-bold text-[#14151A] dark:text-white">
                Published Posts &amp; Linked Media Flow Tasks
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#F4F1FE] text-[#7C6AF2]">
                {attributionCount} items
              </span>
              {matrixFilter !== 'all' && (
                <button
                  type="button"
                  onClick={onClearMatrixFilter}
                  className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#18181B] dark:bg-[#7C6AF2] text-white cursor-pointer hover:opacity-90"
                >
                  Matrix: {matrixFilter.toUpperCase()} ×
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="relative">
                <Search size={12} className="text-[#667085] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={postSearch}
                  onChange={(e) => onChangePostSearch(e.target.value)}
                  placeholder="Cari video / post..."
                  className="h-7 pl-7 pr-2.5 w-40 sm:w-48 rounded-md border border-[#EAECEF] dark:border-slate-700 bg-[#F8F9FB] dark:bg-slate-800 text-[11px] text-[#14151A] dark:text-white placeholder:text-[#667085] focus:outline-none focus:ring-1 focus:ring-[#7C6AF2]"
                />
              </div>
              {['all', ...uniqueFormats].map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => onChangeFormat(fmt)}
                  className={`h-7 px-2.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                    formatFilter === fmt
                      ? 'bg-[#F4F1FE] text-[#7C6AF2]'
                      : 'bg-[#F4F5F7] dark:bg-slate-800 text-[#666D7C]'
                  }`}
                >
                  {fmt === 'all' ? 'All Formats' : fmt}
                </button>
              ))}
            </div>
          </div>

          <div aria-busy={isPageLoading} className={`transition-opacity duration-150 ${isPageLoading ? 'opacity-60' : ''}`}>
            <PostMetricsTable rows={displayedMetrics} campaignMap={campaignMap} onOpenTask={onOpenTask} />
          </div>
          <PaginationBar
            totalItems={attributionCount}
            currentPage={postPage}
            pageSize={postPageSize}
            onPageChange={onPageChange}
            onPageSizeChange={onPageSizeChange}
            pageSizeOptions={[10, 25, 50, 'all']}
            itemLabel="konten"
          />
        </div>

        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-4 sm:p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#14151A] dark:text-white">Engagement Share by Format</h3>
            {formatPie.length === 0 ? (
              <div className="h-44 flex items-center justify-center text-xs text-[#667085]">
                Belum ada data format konten
              </div>
            ) : (
              <>
                <FormatDonutChart data={formatPie} colors={FORMAT_COLORS} />
                <div className="space-y-2">
                  {formatPie.map((f, idx) => {
                    const pct = totalReach > 0 ? Math.round((f.value / totalReach) * 100) : 0;
                    return (
                      <div key={f.name} className="flex items-center justify-between text-xs">
                        <span className="flex items-center gap-2 text-[#666D7C] dark:text-slate-300">
                          <span
                            className="w-2.5 h-2.5 rounded-xs"
                            style={{ backgroundColor: FORMAT_COLORS[idx % FORMAT_COLORS.length] }}
                          />
                          {f.name}
                        </span>
                        <span className="font-bold text-[#14151A] dark:text-white">{pct}%</span>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          <div className="bg-[#F8F9FB] dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-4 space-y-3">
            <div className="flex items-center gap-2">
              <FileSpreadsheet size={16} className="text-[#7C6AF2]" />
              <h3 className="text-sm font-bold text-[#14151A] dark:text-white">Import Meta / TikTok CSV</h3>
            </div>
            <p className="text-xs text-[#666D7C] dark:text-slate-400">
              Unggah file export CSV resmi dari Meta Business Suite atau TikTok Studio tanpa menunggu App Review OAuth.
            </p>
            <button
              type="button"
              onClick={onOpenCsvModal}
              className="w-full h-9 rounded-lg bg-white dark:bg-slate-800 border border-[#D5D9E2] dark:border-slate-700 text-xs font-semibold text-[#14151A] dark:text-white hover:bg-[#F4F5F7] flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Upload size={13} /> Upload Analytics CSV
            </button>
          </div>
        </div>
      </div>
    </div>
  );
});
