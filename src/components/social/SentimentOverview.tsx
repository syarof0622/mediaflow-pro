import React, { useMemo, useRef, useState } from 'react';
import { Activity, MessageSquare, ThumbsDown, ThumbsUp } from 'lucide-react';
import { netScoreLabel, SENTIMENT_LABELS, type SentimentLabel, type SentimentSummary } from '../../lib/sentimentAnalysis';

/** Muted fills that sit well next to the app's accent (#7C6AF2) and its pastel badges. */
export const SENTIMENT_COLOR: Record<SentimentLabel, string> = {
  positive: '#10B981',
  neutral: '#D5D9E2',
  question: '#F6A94B',
  negative: '#F26D6D',
  spam: '#A78BFA',
};
const ORDER: SentimentLabel[] = ['positive', 'neutral', 'question', 'negative', 'spam'];
const POS_PILL = 'bg-[#DCFCE7] text-[#15803D] dark:bg-emerald-950/50 dark:text-emerald-300';
const NEG_PILL = 'bg-[#FEE2E2] text-[#B91C1C] dark:bg-red-950/50 dark:text-red-300';
const NEUTRAL_PILL = 'bg-[#F4F5F7] text-[#666D7C] dark:bg-slate-800 dark:text-slate-300';

interface Props {
  summary: SentimentSummary;
  activeFilter: string;
  onFilter: (id: string) => void;
  /** Called with a search query when a keyword is clicked, so the comment list can show exactly those comments. */
  onKeyword?: (query: string) => void;
}

const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 100) : 0);


function Card({ title, hint, right, children, className = '' }: { title: string; hint?: string; right?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-[14px] border border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 p-4 min-w-0 flex flex-col ${className}`}>
      <header className="mb-3 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-[12px] font-semibold text-[#666D7C] dark:text-slate-400">{title}</h3>
          {hint && <p className="mt-0.5 text-[11px] text-[#667085] dark:text-slate-500">{hint}</p>}
        </div>
        {right}
      </header>
      <div className="flex-1 min-w-0">{children}</div>
    </section>
  );
}

interface TileProps {
  icon: React.ComponentType<{ size?: number; className?: string }>;
  title: string;
  value: string;
  pill?: string;
  pillCls?: string;
  footer: React.ReactNode;
  onClick?: () => void;
  active?: boolean;
}

/** Same anatomy as the KPI cards on the rest of the page: label + pill, big value, footer line. */
function Tile({ icon: Icon, title, value, pill, pillCls = NEUTRAL_PILL, footer, onClick, active }: TileProps) {
  const body = (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
        <span className="flex items-center gap-1.5 whitespace-nowrap text-[12px] font-semibold text-[#666D7C] dark:text-slate-400">
          <Icon size={14} className="shrink-0" />
          {title}
        </span>
        {pill && <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold whitespace-nowrap shrink-0 ${pillCls}`}>{pill}</span>}
      </div>
      <div className="my-2.5 text-[22px] sm:text-2xl font-bold tracking-[-0.02em] text-[#14151A] dark:text-white leading-none tabular-nums">{value}</div>
      <div className="mt-auto pt-2 border-t border-[#EAECEF]/70 dark:border-slate-800/80 text-[11px] text-[#666D7C] dark:text-slate-400 min-w-0">{footer}</div>
    </>
  );
  const cls = `rounded-[14px] border bg-white dark:bg-slate-900 p-4 min-w-0 flex flex-col justify-start text-left ${
    active ? 'border-[#7C6AF2] ring-1 ring-[#7C6AF2]/30' : 'border-[#EAECEF] dark:border-slate-800'
  }`;
  return onClick ? (
    <button type="button" onClick={onClick} aria-pressed={active} className={`${cls} cursor-pointer hover:border-[#C9C1F8] transition-colors`}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/** Slim −100 … +100 track with a marker for the net score. */
function ScoreTrack({ net, analyzed }: { net: number; analyzed: number }) {
  const left = ((Math.max(-100, Math.min(100, net)) + 100) / 200) * 100;
  return (
    <div role="img" aria-label={`Skor sentimen bersih ${net} dari -100 sampai 100`}>
      <div className="relative h-1.5 rounded-full bg-gradient-to-r from-[#FCA5A5] via-[#E5E7EB] to-[#6EE7B7]">
        {analyzed > 0 && (
          <span
            className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[#14151A] shadow dark:border-slate-900 dark:bg-white"
            style={{ left: `${left}%` }}
          />
        )}
      </div>
      <div className="mt-1.5 flex justify-between text-[10px] text-[#667085] tabular-nums">
        <span>-100</span>
        <span>0</span>
        <span>+100</span>
      </div>
    </div>
  );
}

/** Donut of the label distribution next to its legend; the centre shows the number of comments. */
function Distribution({ summary, activeFilter, onFilter }: Pick<Props, 'summary' | 'activeFilter' | 'onFilter'>) {
  const R = 40;
  const C = 2 * Math.PI * R;
  let offset = 0;
  const total = summary.total;
  const [hover, setHover] = useState<SentimentLabel | null>(null);
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
      <div className="relative h-32 w-32 shrink-0">
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" role="img" aria-label="Distribusi sentimen komentar">
          <circle cx="50" cy="50" r={R} fill="none" stroke="#F0F1F4" strokeWidth="11" className="dark:stroke-slate-800" />
          {total > 0 &&
            ORDER.map((k) => {
              const n = summary.counts[k];
              if (!n) return null;
              const len = (n / total) * C;
              const el = (
                <circle
                  key={k}
                  cx="50"
                  cy="50"
                  r={R}
                  fill="none"
                  stroke={SENTIMENT_COLOR[k]}
                  strokeWidth={activeFilter === k || hover === k ? 14 : 11}
                  opacity={hover && hover !== k ? 0.4 : 1}
                  onMouseEnter={() => setHover(k)}
                  onMouseLeave={() => setHover(null)}
                  strokeDasharray={`${Math.max(len - (total > n ? 1.2 : 0), 0.5)} ${C}`}
                  strokeDashoffset={-offset}
                  className="cursor-pointer transition-all"
                  onClick={() => onFilter(activeFilter === k ? 'all' : k)}
                >
                  <title>{`${SENTIMENT_LABELS[k]}: ${n} (${pct(n, total)}%)`}</title>
                </circle>
              );
              offset += len;
              return el;
            })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[22px] font-bold leading-none tabular-nums text-[#14151A] dark:text-white">{hover ? summary.counts[hover] : total}</span>
          <span className="mt-1 text-[10.5px] text-[#667085]">{hover ? `${SENTIMENT_LABELS[hover]} · ${pct(summary.counts[hover], total)}%` : 'komentar'}</span>
        </div>
      </div>

      <ul className="w-full min-w-0 flex-1 space-y-0.5">
        {ORDER.map((k) => {
          const n = summary.counts[k];
          const active = activeFilter === k;
          return (
            <li key={k}>
              <button
                type="button"
                onClick={() => onFilter(active ? 'all' : k)}
                onMouseEnter={() => setHover(k)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(k)}
                onBlur={() => setHover(null)}
                aria-pressed={active}
                className={`flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-[12px] transition-colors ${
                  active ? 'bg-[#F4F1FE] dark:bg-slate-800' : 'hover:bg-[#F8F9FB] dark:hover:bg-slate-800/60'
                }`}
              >
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: SENTIMENT_COLOR[k] }} />
                <span className="truncate text-[#14151A] dark:text-slate-200">{SENTIMENT_LABELS[k]}</span>
                <span className="ml-auto font-semibold tabular-nums text-[#14151A] dark:text-white">{n}</span>
                <span className="w-9 text-right tabular-nums text-[#667085]">{pct(n, total)}%</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function formatBucket(start: string) {
  const d = new Date(`${start}T12:00:00`);
  return `${d.getDate()}/${d.getMonth() + 1}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
function longDate(start: string, days = 0) {
  const d = new Date(`${start}T12:00:00`);
  d.setDate(d.getDate() + days);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() !== new Date().getFullYear() ? ` ${d.getFullYear()}` : ''}`;
}

/** Stacked columns of comments per period, drawn over light gridlines. Hover/tap a column for the breakdown. */
function Trend({ summary, onFilter }: { summary: SentimentSummary; onFilter: (id: string) => void }) {
  const max = useMemo(() => Math.max(1, ...summary.trend.map((b) => b.total)), [summary.trend]);
  const [hover, setHover] = useState<number | null>(null);
  const plotRef = useRef<HTMLDivElement>(null);
  if (summary.trend.length === 0) {
    return <p className="py-6 text-center text-[11.5px] text-[#667085]">Tanggal komentar belum tersedia.</p>;
  }
  const n = summary.trend.length;
  const active = hover !== null ? summary.trend[hover] : null;
  const label = (b: SentimentSummary['trend'][number]) =>
    summary.trendUnit === 'week' ? `${longDate(b.start)} – ${longDate(b.start, 6)}` : longDate(b.start);
  // Place the tooltip beside the column (so it never hides it) when there is room, else above it.
  const tip = (() => {
    if (hover === null || !active) return { style: {}, above: true };
    const W = plotRef.current?.clientWidth ?? 0;
    const x = ((hover + 0.5) / n) * W;
    const half = Math.min(18, W / n / 2);
    if (x + half + 204 <= W) return { style: { top: 0, left: x + half + 8 }, above: false };
    if (x - half - 204 >= 0) return { style: { top: 0, right: W - x + half + 8 }, above: false };
    // Narrow screens: keep it inside the plot, on the side with more room (it may cover neighbouring columns).
    const left = Math.max(0, Math.min(W - 196, x < W / 2 ? x + half + 6 : x - half - 6 - 196));
    return { style: { top: 0, left }, above: false };
  })();
  return (
    <div>
      <div className="flex gap-2">
        <div className="flex h-36 w-6 shrink-0 flex-col justify-between text-right text-[10px] tabular-nums text-[#667085]">
          <span>{max}</span>
          <span>{Math.round(max / 2)}</span>
          <span>0</span>
        </div>
        <div ref={plotRef} className="relative h-36 min-w-0 flex-1" onMouseLeave={() => setHover(null)}>
          {[0, 50, 100].map((p) => (
            <div key={p} className="absolute inset-x-0 border-t border-dashed border-[#EAECEF] dark:border-slate-800" style={{ top: `${p}%` }} />
          ))}
          {active && (
            <div
              className="pointer-events-none absolute z-20 w-[196px] max-w-full rounded-lg border border-white/10 bg-[#18181B] px-3 py-2 text-white shadow-lg dark:bg-slate-800"
              style={tip.style}
              role="tooltip"
            >
              <div className="text-[11px] font-semibold">{label(active)}</div>
              <div className="mb-1.5 text-[10.5px] text-white/60">{active.total} komentar</div>
              <ul className="space-y-0.5">
                {ORDER.filter((k) => active.counts[k] > 0).map((k) => (
                  <li key={k} className="flex items-center gap-1.5 text-[11px]">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: SENTIMENT_COLOR[k] }} />
                    <span className="truncate">{SENTIMENT_LABELS[k]}</span>
                    <span className="ml-auto font-semibold tabular-nums">{active.counts[k]}</span>
                    <span className="w-8 text-right tabular-nums text-white/60">{pct(active.counts[k], active.total)}%</span>
                  </li>
                ))}
                {active.total === 0 && <li className="text-[11px] text-white/60">Tidak ada komentar</li>}
              </ul>
            </div>
          )}
          <div className="relative flex h-full items-end justify-center gap-1 sm:gap-1.5" role="group" aria-label="Tren sentimen komentar per periode">
            {summary.trend.map((b, i) => (
              <button
                type="button"
                key={b.start}
                aria-label={`${label(b)}: ${b.total} komentar`}
                onMouseEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                onClick={() => setHover(hover === i ? null : i)}
                className={`flex h-full min-w-0 max-w-[36px] flex-1 cursor-pointer flex-col justify-end rounded-t-[4px] outline-none transition-opacity ${
                  hover !== null && hover !== i ? 'opacity-45' : ''
                } ${hover === i ? 'bg-[#F4F1FE] dark:bg-slate-800' : ''}`}
              >
                {b.total > 0 && (
                  <div className="flex flex-col-reverse gap-px overflow-hidden rounded-t-[4px]" style={{ height: `${(b.total / max) * 100}%` }}>
                    {ORDER.map((k) =>
                      b.counts[k] > 0 ? (
                        <div
                          key={k}
                          role="presentation"
                          onClick={(e) => {
                            if (hover === i) {
                              e.stopPropagation();
                              onFilter(k);
                            }
                          }}
                          style={{ height: `${(b.counts[k] / b.total) * 100}%`, backgroundColor: SENTIMENT_COLOR[k] }}
                        />
                      ) : null,
                    )}
                  </div>
                )}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-1.5 flex gap-2 text-[10px] text-[#667085]">
        <div className="w-6 shrink-0" />
        <div className="flex min-w-0 flex-1 justify-center gap-1 sm:gap-1.5">
          {summary.trend.map((b, i) => (
            <div key={b.start} className={`min-w-0 max-w-[36px] flex-1 truncate text-center ${hover === i ? 'font-semibold text-[#14151A] dark:text-white' : ''} ${i % 2 === 1 ? 'hidden sm:block' : ''}`}>
              {formatBucket(b.start)}
            </div>
          ))}
        </div>
      </div>
      <p className="mt-2 text-[10.5px] text-[#667085]">Arahkan kursor (atau ketuk) kolom untuk rincian; ketuk warna pada kolom terpilih untuk memfilter komentar.</p>
    </div>
  );
}

function Keywords({ words, tone, onKeyword }: { words: Array<{ word: string; count: number }>; tone: 'pos' | 'neg'; onKeyword?: (query: string) => void }) {
  if (words.length === 0) return <p className="text-[11.5px] text-[#667085]">Belum ada kata yang terdeteksi.</p>;
  const max = Math.max(...words.map((w) => w.count));
  const bar = tone === 'pos' ? 'bg-[#10B981]' : 'bg-[#F26D6D]';
  return (
    <ul className="space-y-2">
      {words.map((w) => (
        <li key={w.word} className="flex items-center gap-2 text-[12px]">
          {onKeyword ? (
            <button
              type="button"
              onClick={() => onKeyword(/\s/.test(w.word) ? `"${w.word}"` : w.word)}
              title={`Cari komentar dengan "${w.word}"`}
              className="w-28 shrink-0 cursor-pointer truncate text-left text-[#14151A] hover:text-[#7C6AF2] hover:underline dark:text-slate-200 sm:w-24"
            >
              {w.word}
            </button>
          ) : (
            <span className="w-28 shrink-0 truncate text-[#14151A] dark:text-slate-200 sm:w-24">{w.word}</span>
          )}
          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#F0F1F4] dark:bg-slate-800">
            <span className={`block h-full rounded-full ${bar}`} style={{ width: `${(w.count / max) * 100}%` }} />
          </span>
          <span className="w-6 text-right tabular-nums text-[#667085]">{w.count}</span>
        </li>
      ))}
    </ul>
  );
}

function ByPost({ summary, onFilter }: { summary: SentimentSummary; onFilter: (id: string) => void }) {
  const [hover, setHover] = useState<{ title: string; k: SentimentLabel } | null>(null);
  if (summary.byPost.length === 0) return <p className="text-[11.5px] text-[#667085]">Belum ada komentar per konten.</p>;
  return (
    <ul className="divide-y divide-[#EAECEF] dark:divide-slate-800">
      {summary.byPost.map((p) => {
        const pill = p.net > 0 ? POS_PILL : p.net < 0 ? NEG_PILL : NEUTRAL_PILL;
        return (
          <li key={p.title} className="py-3 first:pt-0 last:pb-0">
            <div className="flex items-start justify-between gap-3">
              <p className="line-clamp-2 min-w-0 break-words text-[12px] leading-snug text-[#14151A] dark:text-slate-200">{p.title}</p>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold tabular-nums ${pill}`}>
                {p.net > 0 ? '+' : ''}{p.net}
              </span>
            </div>
            <div className="mt-2 flex items-center gap-2">
              <div className="flex h-2 min-w-0 flex-1 gap-px overflow-hidden rounded-full bg-[#F0F1F4] dark:bg-slate-800" onMouseLeave={() => setHover(null)}>
                {ORDER.filter((k) => k !== 'spam').map((k) =>
                  p.counts[k] > 0 ? (
                    <button
                      type="button"
                      key={k}
                      aria-label={`${SENTIMENT_LABELS[k]} ${p.counts[k]} dari ${p.total}`}
                      onMouseEnter={() => setHover({ title: p.title, k })}
                      onFocus={() => setHover({ title: p.title, k })}
                      onBlur={() => setHover(null)}
                      onClick={() => onFilter(k)}
                      className={`h-full cursor-pointer outline-none transition-opacity ${hover && hover.title === p.title && hover.k !== k ? 'opacity-40' : ''}`}
                      style={{ width: `${(p.counts[k] / p.total) * 100}%`, backgroundColor: SENTIMENT_COLOR[k] }}
                    />
                  ) : null,
                )}
              </div>
              <span className="shrink-0 text-[10.5px] tabular-nums text-[#667085]">
                {hover && hover.title === p.title ? (
                  <span className="font-semibold text-[#14151A] dark:text-white">
                    {SENTIMENT_LABELS[hover.k]} {p.counts[hover.k]} ({pct(p.counts[hover.k], p.total)}%)
                  </span>
                ) : (
                  `${p.total} komentar`
                )}
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function SentimentOverview({ summary, activeFilter, onFilter, onKeyword }: Props) {
  const { counts, total, analyzed, netScore } = summary;
  const negPct = pct(counts.negative, total);
  const netPill = netScore >= 15 ? POS_PILL : netScore <= -15 ? NEG_PILL : NEUTRAL_PILL;
  const toggle = (k: SentimentLabel) => onFilter(activeFilter === k ? 'all' : k);
  return (
    <div className="space-y-3">
      <div>
        <div className="text-[11px] font-semibold uppercase tracking-wide text-[#667085]">Analisis sentimen</div>
        <p className="text-[11.5px] text-[#667085]">Klik kartu, warna atau legenda untuk memfilter; klik kata kunci untuk mencari komentarnya.</p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile
          icon={MessageSquare}
          title="Komentar"
          value={String(total)}
          pill={counts.spam > 0 ? `${counts.spam} spam` : undefined}
          footer={<span className="block">{analyzed} dianalisis</span>}
        />
        <Tile
          icon={Activity}
          title="Skor bersih"
          value={`${netScore > 0 ? '+' : ''}${netScore}`}
          pill={netScoreLabel(netScore, analyzed)}
          pillCls={netPill}
          footer={<ScoreTrack net={netScore} analyzed={analyzed} />}
        />
        <Tile
          icon={ThumbsUp}
          title="Positif"
          value={String(counts.positive)}
          pill={`${pct(counts.positive, total)}%`}
          pillCls={POS_PILL}
          footer={<span className="block">Klik untuk melihat komentarnya</span>}
          onClick={() => toggle('positive')}
          active={activeFilter === 'positive'}
        />
        <Tile
          icon={ThumbsDown}
          title="Negatif"
          value={String(counts.negative)}
          pill={`${negPct}%`}
          pillCls={counts.negative > 0 ? NEG_PILL : NEUTRAL_PILL}
          footer={<span className="block">{counts.question > 0 ? `+ ${counts.question} pertanyaan menunggu` : 'Klik untuk melihat komentarnya'}</span>}
          onClick={() => toggle('negative')}
          active={activeFilter === 'negative'}
        />
      </div>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <Card title="Distribusi sentimen">
          <Distribution summary={summary} activeFilter={activeFilter} onFilter={onFilter} />
        </Card>
        <Card
          title="Tren komentar"
          right={<span className="shrink-0 rounded-full bg-[#F4F5F7] px-2 py-0.5 text-[10.5px] font-semibold text-[#666D7C] dark:bg-slate-800 dark:text-slate-300">{summary.trendUnit === 'day' ? 'Per hari' : 'Per minggu'}</span>}
        >
          <Trend summary={summary} onFilter={onFilter} />
        </Card>
      </div>

      <div className="grid items-start gap-3 lg:grid-cols-2">
        <Card title="Kata kunci pendorong sentimen" hint="Kata yang paling sering memicu skor positif / negatif">
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <span className={`mb-3 inline-block rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${POS_PILL}`}>Positif</span>
              <Keywords words={summary.topPositive} tone="pos" onKeyword={onKeyword} />
            </div>
            <div>
              <span className={`mb-3 inline-block rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${NEG_PILL}`}>Keluhan / negatif</span>
              <Keywords words={summary.topNegative} tone="neg" onKeyword={onKeyword} />
            </div>
          </div>
        </Card>
        <Card title="Sentimen per konten" hint="Konten paling banyak dikomentari">
          <ByPost summary={summary} onFilter={onFilter} />
        </Card>
      </div>

      <p className="text-[10.5px] text-[#667085]">
        Dihitung otomatis dari kamus kata Indonesia &amp; Inggris (negasi, emoji, deteksi spam). Sarkasme belum terbaca — cek komentar bertanda Negatif secara manual.
      </p>
    </div>
  );
}
