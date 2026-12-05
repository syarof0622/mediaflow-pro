import React from 'react';
import { Loader2, MessageSquare, Plus } from 'lucide-react';
import { PageSizeOption, PaginationBar } from '../ui/PaginationBar';
import { formatRelativeTime, PLATFORM_META } from './socialMeta';
import type { SocialMention } from '../../types/socialMonitoring';

interface SocialMentionsTabProps {
  sentimentFilter: string;
  onChangeSentiment: (val: string) => void;
  filteredMentionsCount: number;
  displayedMentions: SocialMention[];
  creatingTaskId: string | null;
  onCreateTaskFromMention: (mention: SocialMention) => void;
  onOpenTask: (taskId: string) => void;
  mentionsPage: number;
  mentionsPageSize: PageSizeOption;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: PageSizeOption) => void;
}

export const SocialMentionsTab = React.memo(function SocialMentionsTab({
  sentimentFilter,
  onChangeSentiment,
  filteredMentionsCount,
  displayedMentions,
  creatingTaskId,
  onCreateTaskFromMention,
  onOpenTask,
  mentionsPage,
  mentionsPageSize,
  onPageChange,
  onPageSizeChange,
}: SocialMentionsTabProps) {
  return (
    <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-bold text-[#14151A] dark:text-white">
            Recent Audience Comments &amp; Brand Mentions
          </h2>
          <p className="text-xs text-[#666D7C]">
            Komentar dari YouTube Data API &amp; Meta Graph API bisa langsung diubah menjadi Task tindak lanjut.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all', label: 'All' },
            { id: 'question', label: 'Questions' },
            { id: 'needs_action', label: 'Needs Action' },
            { id: 'positive', label: 'Positive' },
          ].map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => onChangeSentiment(s.id)}
              className={`h-7 px-2.5 rounded-full text-[11px] font-semibold cursor-pointer ${
                sentimentFilter === s.id
                  ? 'bg-[#18181B] text-white'
                  : 'bg-[#F4F5F7] dark:bg-slate-800 text-[#666D7C]'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {filteredMentionsCount === 0 ? (
        <div className="py-14 text-center space-y-2 text-[#666D7C]">
          <MessageSquare size={26} className="mx-auto text-[#949BA8]" />
          <p className="text-sm font-semibold text-[#14151A] dark:text-white">Belum ada komentar atau mention</p>
          <p className="text-xs max-w-md mx-auto">
            Hubungkan YouTube Data API v3 atau Instagram Graph API lalu klik Sync now untuk menarik komentar audiens terbaru.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {displayedMentions.map((m) => {
            const meta = PLATFORM_META[m.platform] || PLATFORM_META.instagram;
            const sentBadge =
              m.sentiment === 'needs_action'
                ? 'bg-[#FEE2E2] text-[#DC2626]'
                : m.sentiment === 'question'
                  ? 'bg-[#FFEDD5] text-[#EA580C]'
                  : 'bg-[#DCFCE7] text-[#16A34A]';
            const sentLabel =
              m.sentiment === 'needs_action'
                ? 'Needs Action'
                : m.sentiment === 'question'
                  ? 'Question'
                  : 'Positive';
            return (
              <div
                key={m.id}
                className="rounded-xl bg-[#F8F9FB] dark:bg-slate-800/50 border border-[#EAECEF] dark:border-slate-700 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-bold text-[#14151A] dark:text-white">{m.author_handle}</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${meta.badgeBg} ${meta.badgeFg}`}>
                      {meta.label}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${sentBadge}`}>
                      {sentLabel}
                    </span>
                    <span className="text-[11px] text-[#949BA8]">{formatRelativeTime(m.commented_at)}</span>
                  </div>
                  <p className="text-xs text-[#14151A] dark:text-slate-200">{m.comment_text}</p>
                  {m.post_title && (
                    <p className="text-[11px] text-[#949BA8] truncate">Pada konten: {m.post_title}</p>
                  )}
                </div>

                <div className="shrink-0 flex items-center gap-2">
                  {m.linked_task_id ? (
                    <button
                      type="button"
                      onClick={() => onOpenTask(m.linked_task_id!)}
                      className="h-8 px-3 rounded-lg bg-[#DCFCE7] text-[#15803D] text-xs font-semibold cursor-pointer"
                    >
                      Lihat Task
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onCreateTaskFromMention(m)}
                      disabled={creatingTaskId === m.id}
                      className="h-8 px-3 rounded-lg bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-700 text-xs font-semibold text-[#14151A] dark:text-white hover:border-[#7C6AF2] flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {creatingTaskId === m.id ? <Loader2 size={12} className="animate-spin" /> : <Plus size={12} className="text-[#7C6AF2]" />}
                      Create task
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          <PaginationBar
            totalItems={filteredMentionsCount}
            currentPage={mentionsPage}
            pageSize={mentionsPageSize}
            onPageChange={onPageChange}
            onPageSizeChange={onPageSizeChange}
            pageSizeOptions={[10, 25, 50, 'all']}
            itemLabel="komentar"
          />
        </div>
      )}
    </div>
  );
});
