import React from 'react';
import { Bookmark, ExternalLink, Eye, Heart, MessageSquare, Share2 } from 'lucide-react';
import { formatCompactNumber, getSafeExternalUrl, PLATFORM_META } from './socialMeta';
import type { SocialPostMetric } from '../../types/socialMonitoring';
import type { Project } from '../../types';

interface PostMetricsTableProps {
  rows: SocialPostMetric[];
  campaignMap: Map<string, Project>;
  onOpenTask: (taskId: string) => void;
}

export const PostMetricsTable = React.memo(function PostMetricsTable({
  rows,
  campaignMap,
  onOpenTask,
}: PostMetricsTableProps) {
  if (rows.length === 0) {
    return (
      <div className="py-10 text-center text-xs text-[#667085]">
        Belum ada metrik postingan untuk filter ini.
      </div>
    );
  }

  return (
    <>
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-[#F4F5F7] dark:bg-slate-800 text-[11px] font-semibold text-[#666D7C] dark:text-slate-300">
              <th className="py-2 px-3 rounded-l-lg whitespace-nowrap">Content &amp; Linked Campaign</th>
              <th className="py-2 px-3 whitespace-nowrap">Channel</th>
              <th className="py-2 px-3 whitespace-nowrap">Reach / Views</th>
              <th className="py-2 px-3 whitespace-nowrap">Likes &amp; Saves</th>
              <th className="py-2 px-3 whitespace-nowrap">ER %</th>
              <th className="py-2 px-3 rounded-r-lg whitespace-nowrap">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EAECEF] dark:divide-slate-800 text-xs">
            {rows.map((r) => {
              const meta = PLATFORM_META[r.platform] || PLATFORM_META.instagram;
              const camp = r.campaign_id ? campaignMap.get(r.campaign_id) : undefined;
              const safeUrl = getSafeExternalUrl(r.post_url);
              const erNum = Number(r.engagement_rate || 0);
              const statusPill =
                erNum >= 7
                  ? { label: 'Top Performer', cls: 'bg-[#DCFCE7] text-[#15803D]' }
                  : (r.reach || r.views) >= 50000
                    ? { label: 'Viral Spike', cls: 'bg-[#F4F1FE] text-[#7C6AF2]' }
                    : (r.reach || r.views) > 0
                      ? { label: 'Goal Met', cls: 'bg-[#DCFCE7] text-[#15803D]' }
                      : { label: 'Reach belum ada', cls: 'bg-[#F4F5F7] text-[#666D7C] dark:bg-slate-700 dark:text-slate-300' };
              return (
                <tr key={r.id} className="hover:bg-[#F8F9FB] dark:hover:bg-slate-800/40">
                  <td className="py-2.5 px-3 max-w-[230px] lg:max-w-[270px]">
                    <div className="font-semibold text-[#14151A] dark:text-white truncate">{r.title}</div>
                    <div className="text-[11px] text-[#667085] truncate">
                      {camp ? `Campaign: ${camp.name}` : `Format: ${r.format} • ${r.source.toUpperCase()}`}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <span className={`inline-flex items-center whitespace-nowrap px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold ${meta.badgeBg} ${meta.badgeFg}`}>
                      {meta.label}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 font-bold text-[#14151A] dark:text-white tabular-nums whitespace-nowrap">
                    {formatCompactNumber(r.reach || r.views)}
                  </td>
                  <td className="py-2.5 px-3 font-medium text-[#666D7C] dark:text-slate-300 tabular-nums whitespace-nowrap">
                    <div className="inline-flex items-center gap-2.5">
                      <span className="inline-flex items-center gap-1" title="Likes">
                        <Heart size={12} className="text-[#667085] shrink-0" />
                        {r.likes.toLocaleString()}
                      </span>
                      {r.saves > 0 && (
                        <span className="inline-flex items-center gap-1" title="Saves">
                          <Bookmark size={12} className="text-[#667085] shrink-0" />
                          {r.saves.toLocaleString()}
                        </span>
                      )}
                      {r.shares > 0 && (
                        <span className="inline-flex items-center gap-1" title="Shares">
                          <Share2 size={12} className="text-[#667085] shrink-0" />
                          {r.shares.toLocaleString()}
                        </span>
                      )}
                      {r.comments > 0 && (
                        <span className="inline-flex items-center gap-1" title="Comments">
                          <MessageSquare size={12} className="text-[#667085] shrink-0" />
                          {r.comments.toLocaleString()}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 font-bold text-[#15803D] tabular-nums whitespace-nowrap">
                    {erNum.toFixed(2)}%
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <div className="flex items-center justify-between gap-2 min-w-[140px]">
                      <span className={`inline-flex items-center whitespace-nowrap px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold shrink-0 ${statusPill.cls}`}>
                        {statusPill.label}
                      </span>
                      <div className="flex items-center gap-1 ml-auto shrink-0">
                        {r.task_id && (
                          <button
                            type="button"
                            onClick={() => onOpenTask(r.task_id!)}
                            className="h-6 px-2 rounded bg-[#F4F5F7] dark:bg-slate-800 text-[10.5px] font-semibold text-[#14151A] dark:text-white hover:bg-[#ECEEF2] cursor-pointer whitespace-nowrap"
                          >
                            Task
                          </button>
                        )}
                        {safeUrl && (
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-6 h-6 inline-flex items-center justify-center rounded-md text-[#666D7C] hover:text-[#7C6AF2] hover:bg-[#F4F5F7] dark:hover:bg-slate-800 transition-colors"
                            title="Buka postingan asli"
                          >
                            <ExternalLink size={12} />
                          </a>
                        )}
                      </div>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden space-y-2.5">
        {rows.map((r) => {
          const meta = PLATFORM_META[r.platform] || PLATFORM_META.instagram;
          const camp = r.campaign_id ? campaignMap.get(r.campaign_id) : undefined;
          return (
            <div
              key={r.id}
              className="rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-[#F8F9FB] dark:bg-slate-800/40 p-3 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${meta.badgeBg} ${meta.badgeFg}`}>
                  {meta.label}
                </span>
                <span className="text-xs font-bold text-[#15803D]">{Number(r.engagement_rate || 0).toFixed(2)}% ER</span>
              </div>
              <div className="text-xs font-semibold text-[#14151A] dark:text-white">{r.title}</div>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-[#666D7C] tabular-nums">
                <span className="inline-flex items-center gap-1" title="Reach / Views">
                  <Eye size={11} className="text-[#667085] shrink-0" />
                  {formatCompactNumber(r.reach || r.views)}
                </span>
                <span className="inline-flex items-center gap-1" title="Likes">
                  <Heart size={11} className="text-[#667085] shrink-0" />
                  {r.likes.toLocaleString()}
                </span>
                {r.saves > 0 && (
                  <span className="inline-flex items-center gap-1" title="Saves">
                    <Bookmark size={11} className="text-[#667085] shrink-0" />
                    {r.saves.toLocaleString()}
                  </span>
                )}
                {r.comments > 0 && (
                  <span className="inline-flex items-center gap-1" title="Comments">
                    <MessageSquare size={11} className="text-[#667085] shrink-0" />
                    {r.comments.toLocaleString()}
                  </span>
                )}
                {camp && <span className="truncate">• {camp.name}</span>}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
});
