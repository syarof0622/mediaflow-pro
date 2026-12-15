import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, Loader2, MessageSquare, Plus, Search, X } from 'lucide-react';
import { highlightParts } from '../../lib/mentionSearch';
import { PageSizeOption, PaginationBar } from '../ui/PaginationBar';
import { formatRelativeTime, getSafeExternalUrl, PLATFORM_META } from './socialMeta';
import type { SocialMention } from '../../types/socialMonitoring';
import { SentimentOverview } from './SentimentOverview';
import { analyzeSentiment, SENTIMENT_LABELS, type SentimentLabel, type SentimentSummary } from '../../lib/sentimentAnalysis';

const SENTIMENT_STYLE: Record<SentimentLabel, { badge: string; bar: string }> = {
  positive: { badge: 'bg-[#DCFCE7] text-[#15803D]', bar: 'bg-[#16A34A]' },
  neutral: { badge: 'bg-[#F4F5F7] dark:bg-slate-700 text-[#666D7C] dark:text-slate-300', bar: 'bg-[#94A3B8]' },
  negative: { badge: 'bg-[#FEE2E2] text-[#B91C1C]', bar: 'bg-[#DC2626]' },
  question: { badge: 'bg-[#FFEDD5] text-[#C2410C]', bar: 'bg-[#EA580C]' },
  spam: { badge: 'bg-[#F4F1FE] text-[#7C6AF2]', bar: 'bg-[#7C6AF2]' },
};
const SEARCH_DEBOUNCE_MS = 400;
const SENTIMENT_ORDER: SentimentLabel[] = ['positive', 'neutral', 'question', 'negative', 'spam'];

interface SocialMentionsTabProps {
  sentimentFilter: string;
  onChangeSentiment: (val: string) => void;
  searchQuery: string;
  onSearchChange: (val: string) => void;
  searchTerms: string[];
  totalMentionsCount: number;
  /** Period the comments are limited to, e.g. "30 hari terakhir" ("semua waktu" = no limit). */
  rangeLabel: string;
  /** Comments of the selected channel that fall outside the period. */
  outsideRangeCount: number;
  onShowAllTime: () => void;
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
  searchQuery,
  onSearchChange,
  searchTerms,
  totalMentionsCount,
  rangeLabel,
  outsideRangeCount,
  onShowAllTime,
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
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // The input keeps its own draft; the (heavier) filtering, charts and list only update once typing pauses,
  // on Enter, or when the box is cleared.
  const [draft, setDraft] = useState(searchQuery);
  const lastApplied = useRef(searchQuery);
  useEffect(() => {
    // The query can also change from outside (clicking a keyword chip).
    if (searchQuery !== lastApplied.current) {
      lastApplied.current = searchQuery;
      setDraft(searchQuery);
    }
  }, [searchQuery]);
  useEffect(() => {
    if (draft === lastApplied.current) return;
    const timer = window.setTimeout(() => {
      lastApplied.current = draft;
      onSearchChange(draft);
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [draft, onSearchChange]);
  const applyNow = (value: string) => {
    lastApplied.current = value;
    setDraft(value);
    onSearchChange(value);
  };
  const isPending = draft !== searchQuery;
  const selected = useMemo(() => displayedMentions.find((m) => m.id === selectedId) ?? null, [displayedMentions, selectedId]);
  const selectedAnalysis = useMemo(() => (selected ? analyzeSentiment(selected.comment_text) : null), [selected]);

  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected]);

  return (
    <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-4 sm:p-5 space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <h2 className="text-[15px] font-bold text-[#14151A] dark:text-white">
            Recent Audience Comments &amp; Brand Mentions
          </h2>
          <p className="text-xs text-[#666D7C]">
            Komentar dari YouTube Data API &amp; Meta Graph API bisa langsung diubah menjadi Task tindak lanjut.
          </p>
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-1 px-1 pb-0.5 lg:flex-wrap lg:overflow-visible lg:mx-0 lg:px-0">
          {[{ id: 'all', label: 'Semua', count: sentimentSummary.total }, ...SENTIMENT_ORDER.map((k) => ({ id: k, label: SENTIMENT_LABELS[k], count: sentimentSummary.counts[k] }))].map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => onChangeSentiment(s.id)}
              className={`h-8 px-3 rounded-full text-[11px] font-semibold cursor-pointer shrink-0 whitespace-nowrap ${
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

      <div className="space-y-1.5">
        <div className="relative">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#667085] pointer-events-none" />
          <input
            type="search"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                applyNow(draft);
              }
            }}
            placeholder='Cari komentar: kata kunci, @akun, atau judul konten. Contoh: link daftar "uji keterbacaan"'
            aria-label="Cari komentar berdasarkan kata kunci"
            className="w-full h-10 pl-9 pr-9 rounded-xl border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900 text-[13px] text-[#14151A] dark:text-white placeholder:text-[#98A2B3] focus:outline-none focus:border-[#7C6AF2] focus:ring-2 focus:ring-[#7C6AF2]/20 [&::-webkit-search-cancel-button]:hidden"
          />
          {draft && (
            <button
              type="button"
              onClick={() => applyNow('')}
              aria-label="Hapus pencarian"
              className="absolute right-2 top-1/2 -translate-y-1/2 h-6 w-6 rounded-full flex items-center justify-center text-[#667085] hover:bg-[#F4F5F7] dark:hover:bg-slate-800 cursor-pointer"
            >
              <X size={14} />
            </button>
          )}
        </div>
        {isPending && (
          <p className="text-[11.5px] text-[#667085] flex items-center gap-1.5" role="status">
            <Loader2 size={12} className="animate-spin" /> Mencari…
          </p>
        )}
        <p className="text-[11.5px] text-[#667085] flex flex-wrap items-center gap-x-1.5" role="status">
          Periode: <b className="text-[#14151A] dark:text-white">{rangeLabel}</b> • {totalMentionsCount} komentar
          {outsideRangeCount > 0 && (
            <>
              {' '}•{' '}
              <button type="button" onClick={onShowAllTime} className="font-semibold text-[#7C6AF2] hover:underline cursor-pointer">
                tampilkan semua waktu (+{outsideRangeCount} komentar lebih lama)
              </button>
            </>
          )}
        </p>
        {!isPending && searchTerms.length > 0 && (
          <p className="text-[11.5px] text-[#667085]" role="status">
            Menampilkan <b className="text-[#14151A] dark:text-white tabular-nums">{sentimentSummary.total}</b> dari {totalMentionsCount} komentar
            yang memuat{' '}
            {searchTerms.map((t, i) => (
              <React.Fragment key={t}>
                {i > 0 && ' dan '}
                <mark className="rounded bg-[#FEF08A] px-1 text-[#14151A]">{t}</mark>
              </React.Fragment>
            ))}
            . Diagram sentimen mengikuti hasil pencarian.
          </p>
        )}
      </div>

      {sentimentSummary.total > 0 && (
        <SentimentOverview summary={sentimentSummary} activeFilter={sentimentFilter} onFilter={onChangeSentiment} onKeyword={onSearchChange} />
      )}

      {filteredMentionsCount === 0 ? (
        <div className="py-14 text-center space-y-2 text-[#666D7C]">
          <MessageSquare size={26} className="mx-auto text-[#667085]" />
          {searchTerms.length > 0 ? (
            <>
              <p className="text-sm font-semibold text-[#14151A] dark:text-white">Tidak ada komentar yang cocok</p>
              <p className="text-xs max-w-md mx-auto">Coba kata kunci lain atau kurangi jumlah kata. Semua kata harus ada di komentar.</p>
              <button type="button" onClick={() => applyNow('')} className="h-8 px-3 rounded-lg border border-[#EAECEF] dark:border-slate-700 text-xs font-semibold text-[#14151A] dark:text-white cursor-pointer">
                Hapus pencarian
              </button>
            </>
          ) : (
            <>
              <p className="text-sm font-semibold text-[#14151A] dark:text-white">
                {outsideRangeCount > 0 ? `Belum ada komentar dalam ${rangeLabel}` : 'Belum ada komentar atau mention'}
              </p>
              <p className="text-xs max-w-md mx-auto">
                {outsideRangeCount > 0
                  ? `Ada ${outsideRangeCount} komentar yang lebih lama. Perluas periode untuk melihatnya.`
                  : 'Hubungkan YouTube Data API v3 atau Instagram Graph API lalu klik Sync now untuk menarik komentar audiens terbaru.'}
              </p>
              {outsideRangeCount > 0 && (
                <button type="button" onClick={onShowAllTime} className="h-8 px-3 rounded-lg border border-[#EAECEF] dark:border-slate-700 text-xs font-semibold text-[#14151A] dark:text-white cursor-pointer">
                  Tampilkan semua waktu
                </button>
              )}
            </>
          )}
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
                role="button"
                tabIndex={0}
                onClick={() => setSelectedId(m.id)}
                onKeyDown={(e) => {
                  if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    setSelectedId(m.id);
                  }
                }}
                className="rounded-xl bg-[#F8F9FB] dark:bg-slate-800/50 border border-[#EAECEF] dark:border-slate-700 hover:border-[#7C6AF2]/50 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer transition-colors"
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
                  <p className="text-xs text-[#14151A] dark:text-slate-200 line-clamp-3 break-words">
                    {highlightParts(m.comment_text, searchTerms).map((part, i) =>
                      part.hit ? <mark key={i} className="rounded bg-[#FEF08A] px-0.5 text-[#14151A]">{part.text}</mark> : <React.Fragment key={i}>{part.text}</React.Fragment>,
                    )}
                  </p>
                  {m.post_title && (
                    <p className="text-[11px] text-[#667085] truncate">Pada konten: {m.post_title}</p>
                  )}
                </div>

                <div className="shrink-0 flex items-center gap-2 self-start sm:self-center" onClick={(e) => e.stopPropagation()}>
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

      {selected && selectedAnalysis && (() => {
        const meta = PLATFORM_META[selected.platform] || PLATFORM_META.instagram;
        const postUrl = getSafeExternalUrl(selected.post_url);
        const style = SENTIMENT_STYLE[selectedAnalysis.label];
        const when = new Date(selected.commented_at);
        const whenText = Number.isNaN(when.getTime())
          ? '-'
          : when.toLocaleString('id-ID', { dateStyle: 'long', timeStyle: 'short' });
        return (
          <div
            className="fixed inset-0 z-[110] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
            onClick={() => setSelectedId(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Detail komentar"
              className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-lg max-h-[92dvh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 border-b border-[#EAECEF] dark:border-slate-800 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-[#14151A] dark:text-white truncate">{selected.author_handle}</h3>
                    <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${meta.badgeBg} ${meta.badgeFg}`}>{meta.label}</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${style.badge}`}>{SENTIMENT_LABELS[selectedAnalysis.label]}</span>
                  </div>
                  <p className="text-xs text-[#666D7C] dark:text-slate-400 mt-0.5">{whenText}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  aria-label="Tutup"
                  className="p-1.5 rounded-lg text-[#666D7C] hover:bg-[#F4F5F7] dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="p-5 space-y-4">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[#667085] mb-1">Komentar</div>
                  <p className="text-sm text-[#14151A] dark:text-slate-100 whitespace-pre-wrap break-words">{selected.comment_text}</p>
                </div>

                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[#667085] mb-1">Hasil analisis</div>
                  <div className="flex items-center gap-2">
                    <div className="relative h-2 flex-1 rounded-full bg-[#E5E7EB] dark:bg-slate-700 overflow-hidden">
                      <div className="absolute inset-y-0 left-1/2 w-px bg-white/80" />
                      <div
                        className={`absolute inset-y-0 ${selectedAnalysis.score >= 0 ? 'left-1/2' : 'right-1/2'} ${selectedAnalysis.score >= 0 ? 'bg-[#16A34A]' : 'bg-[#DC2626]'}`}
                        style={{ width: `${Math.abs(selectedAnalysis.score) * 50}%` }}
                      />
                    </div>
                    <span className="text-xs font-semibold tabular-nums text-[#14151A] dark:text-white w-12 text-right">
                      {selectedAnalysis.score > 0 ? '+' : ''}{selectedAnalysis.score.toFixed(2)}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {selectedAnalysis.positiveHits.map((w, i) => (
                      <span key={`p${i}`} className="px-2 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D] text-[10.5px] font-semibold">{w}</span>
                    ))}
                    {selectedAnalysis.negativeHits.map((w, i) => (
                      <span key={`n${i}`} className="px-2 py-0.5 rounded-full bg-[#FEE2E2] text-[#B91C1C] text-[10.5px] font-semibold">{w}</span>
                    ))}
                    {selectedAnalysis.positiveHits.length + selectedAnalysis.negativeHits.length === 0 && (
                      <span className="text-[11px] text-[#667085]">
                        {selectedAnalysis.label === 'spam' ? 'Terdeteksi sebagai spam / promosi.' : selectedAnalysis.label === 'question' ? 'Berupa pertanyaan.' : 'Tidak ada kata bernuansa emosi.'}
                      </span>
                    )}
                  </div>
                </div>

                <div className="rounded-xl bg-[#F8F9FB] dark:bg-slate-800/50 border border-[#EAECEF] dark:border-slate-700 p-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[#667085] mb-0.5">Pada konten</div>
                  <p className="text-xs text-[#14151A] dark:text-slate-200 break-words">{selected.post_title || 'Tanpa judul'}</p>
                </div>
              </div>

              <div className="px-5 py-4 border-t border-[#EAECEF] dark:border-slate-800 flex flex-wrap items-center justify-end gap-2">
                {postUrl && (
                  <a
                    href={postUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-9 px-3 rounded-lg border border-[#D5D9E2] dark:border-slate-600 bg-white dark:bg-slate-800 text-xs font-semibold text-[#14151A] dark:text-white inline-flex items-center gap-1.5 hover:border-[#7C6AF2]"
                  >
                    <ExternalLink size={13} /> Buka di {meta.label}
                  </a>
                )}
                {selected.linked_task_id ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedId(null);
                      onOpenTask(selected.linked_task_id!);
                    }}
                    className="h-9 px-3 rounded-lg bg-[#DCFCE7] text-[#15803D] text-xs font-semibold cursor-pointer"
                  >
                    Lihat Task
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedId(null);
                      onCreateTaskFromMention(selected);
                    }}
                    disabled={creatingTaskId === selected.id}
                    className="h-9 px-3 rounded-lg bg-[#18181B] dark:bg-[#7C6AF2] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {creatingTaskId === selected.id ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
                    Create task
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
});
