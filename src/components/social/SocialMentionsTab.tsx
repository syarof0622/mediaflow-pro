import React from 'react';
import { Loader2, MessageSquare, Plus } from 'lucide-react';
import { PageSizeOption, PaginationBar } from '../ui/PaginationBar';
import { formatRelativeTime, PLATFORM_META } from './socialMeta';
import type { SocialMention } from '../../types/socialMonitoring';
import { netScoreLabel, SENTIMENT_LABELS, type SentimentLabel, type SentimentSummary } from '../../lib/sentimentAnalysis';

const SENTIMENT_STYLE: Record<SentimentLabel, { badge: string; bar: string }> = {
  positive: { badge: 'bg-[#DCFCE7] text-[#15803D]', bar: 'bg-[#16A34A]' },
  neutral: { badge: 'bg-[#F4F5F7] dark:bg-slate-700 text-[#666D7C] dark:text-slate-300', bar: 'bg-[#94A3B8]' },
  negative: { badge: 'bg-[#FEE2E2] text-[#B91C1C]', bar: 'bg-[#DC2626]' },
  question: { badge: 'bg-[#FFEDD5] text-[#C2410C]', bar: 'bg-[#EA580C]' },
  spam: { badge: 'bg-[#F4F1FE] text-[#7C6AF2]', bar: 'bg-[#7C6AF2]' },
};
const SENTIMENT_ORDER: SentimentLabel[] = ['positive', 'neutral', 'question', 'negative', 'spam'];

interface SocialMentionsTabProps {
  sentimentFilter: string;
  onChangeSentiment: (val: string) => void;
  sentimentSummary: SentimentSummary;
  mentionLabels: Map<string, SentimentLabel>;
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
  sentimentSummary,
  mentionLabels,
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
          {[{ id: 'all', label: 'Semua', count: sentimentSummary.total }, ...SENTIMENT_ORDER.map((k) => ({ id: k, label: SENTIMENT_LABELS[k], count: sentimentSummary.counts[k] }))].map((s) => (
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
              {s.label} <span className="tabular-nums opacity-70">{s.count}</span>
            </button>
          ))}
        </div>
      </div>

      {sentimentSummary.total > 0 && (
        <div className="rounded-xl border border-[#EAECEF] dark:border-slate-700 bg-[#F8F9FB] dark:bg-slate-800/40 p-3.5 space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[#667085]">Analisis sentimen</div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-bold tabular-nums text-[#14151A] dark:text-white">
                  {sentimentSummary.netScore > 0 ? '+' : ''}{sentimentSummary.netScore}
                </span>
                <span className="text-xs font-semibold text-[#666D7C] dark:text-slate-300">
                  {netScoreLabel(sentimentSummary.netScore, sentimentSummary.analyzed)}
                </span>
              </div>
            </div>
            <p className="text-[11px] text-[#667085] max-w-sm">
              Skor bersih = (positif − negatif) ÷ komentar yang dianalisis ({sentimentSummary.analyzed}). Spam tidak dihitung.
            </p>
          </div>

          <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[#E5E7EB] dark:bg-slate-700">
            {SENTIMENT_ORDER.filter((k) => k !== 'spam').map((k) => {
              const pct = sentimentSummary.analyzed > 0 ? (sentimentSummary.counts[k] / sentimentSummary.analyzed) * 100 : 0;
              return pct > 0 ? <div key={k} className={SENTIMENT_STYLE[k].bar} style={{ width: `${pct}%` }} title={`${SENTIMENT_LABELS[k]} ${pct.toFixed(0)}%`} /> : null;
            })}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#666D7C] dark:text-slate-300">
            {SENTIMENT_ORDER.map((k) => (
              <span key={k} className="flex items-center gap-1.5">
                <span className={`h-2 w-2 rounded-full ${SENTIMENT_STYLE[k].bar}`} />
                {SENTIMENT_LABELS[k]} <b className="tabular-nums text-[#14151A] dark:text-white">{sentimentSummary.counts[k]}</b>
                {k !== 'spam' && sentimentSummary.analyzed > 0 && (
                  <span className="tabular-nums">({Math.round((sentimentSummary.counts[k] / sentimentSummary.analyzed) * 100)}%)</span>
                )}
              </span>
            ))}
          </div>

          {(sentimentSummary.topPositive.length > 0 || sentimentSummary.topNegative.length > 0) && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <div className="text-[11px] font-semibold text-[#15803D] mb-1">Kata positif terbanyak</div>
                <div className="flex flex-wrap gap-1">
                  {sentimentSummary.topPositive.length === 0 && <span className="text-[11px] text-[#667085]">—</span>}
                  {sentimentSummary.topPositive.map((w) => (
                    <span key={w.word} className="px-2 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D] text-[10.5px] font-semibold">{w.word} · {w.count}</span>
                  ))}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-[#B91C1C] mb-1">Keluhan / kata negatif terbanyak</div>
                <div className="flex flex-wrap gap-1">
                  {sentimentSummary.topNegative.length === 0 && <span className="text-[11px] text-[#667085]">—</span>}
                  {sentimentSummary.topNegative.map((w) => (
                    <span key={w.word} className="px-2 py-0.5 rounded-full bg-[#FEE2E2] text-[#B91C1C] text-[10.5px] font-semibold">{w.word} · {w.count}</span>
                  ))}
                </div>
              </div>
            </div>
          )}

          {sentimentSummary.byPost.length > 0 && (
            <div className="space-y-1">
              <div className="text-[11px] font-semibold text-[#666D7C] dark:text-slate-300">Sentimen per konten (paling banyak dikomentari)</div>
              {sentimentSummary.byPost.map((p) => (
                <div key={p.title} className="flex items-center justify-between gap-3 text-[11.5px]">
                  <span className="truncate text-[#14151A] dark:text-slate-200">{p.title}</span>
                  <span className="shrink-0 tabular-nums text-[#667085]">
                    {p.total} komentar · <b className={p.net > 0 ? 'text-[#15803D]' : p.net < 0 ? 'text-[#B91C1C]' : 'text-[#666D7C]'}>{p.net > 0 ? '+' : ''}{p.net}</b>
                  </span>
                </div>
              ))}
            </div>
          )}

          <p className="text-[10.5px] text-[#667085]">
            Dihitung otomatis dari kamus kata Indonesia &amp; Inggris (negasi, emoji, deteksi spam) pada {sentimentSummary.total} komentar terbaru.
            Sarkasme belum terbaca — cek komentar bertanda Negatif secara manual.
          </p>
        </div>
      )}

      {filteredMentionsCount === 0 ? (
        <div className="py-14 text-center space-y-2 text-[#666D7C]">
          <MessageSquare size={26} className="mx-auto text-[#667085]" />
          <p className="text-sm font-semibold text-[#14151A] dark:text-white">Belum ada komentar atau mention</p>
          <p className="text-xs max-w-md mx-auto">
            Hubungkan YouTube Data API v3 atau Instagram Graph API lalu klik Sync now untuk menarik komentar audiens terbaru.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {displayedMentions.map((m) => {
            const meta = PLATFORM_META[m.platform] || PLATFORM_META.instagram;
            const sentLabelKey: SentimentLabel = mentionLabels.get(m.id) ?? 'neutral';
            const sentBadge = SENTIMENT_STYLE[sentLabelKey].badge;
            const sentLabel = SENTIMENT_LABELS[sentLabelKey];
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
                    <span className="text-[11px] text-[#667085]">{formatRelativeTime(m.commented_at)}</span>
                  </div>
                  <p className="text-xs text-[#14151A] dark:text-slate-200">{m.comment_text}</p>
                  {m.post_title && (
                    <p className="text-[11px] text-[#667085] truncate">Pada konten: {m.post_title}</p>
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
