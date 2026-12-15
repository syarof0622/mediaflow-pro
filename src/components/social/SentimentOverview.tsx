import React, { useMemo } from 'react';
import { netScoreLabel, SENTIMENT_LABELS, type SentimentLabel, type SentimentSummary } from '../../lib/sentimentAnalysis';

export const SENTIMENT_COLOR: Record<SentimentLabel, string> = {
  positive: '#16A34A',
  neutral: '#94A3B8',
  question: '#EA580C',
  negative: '#DC2626',
  spam: '#7C6AF2',
};
const ORDER: SentimentLabel[] = ['positive', 'neutral', 'question', 'negative', 'spam'];

interface Props {
  summary: SentimentSummary;
  activeFilter: string;
  onFilter: (id: string) => void;
  /** Called with a search query when a keyword is clicked, so the comment list can show exactly those comments. */
  onKeyword?: (query: string) => void;
}

const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 100) : 0);

function Card({ title, hint, children, className = '', center = false }: { title: string; hint?: string; children: React.ReactNode; className?: string; center?: boolean }) {
  return (
    <section className={`rounded-xl border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900 p-4 min-w-0 flex flex-col ${className}`}>
      <header className="mb-3">
        <h3 className="text-[12px] font-bold text-[#14151A] dark:text-white">{title}</h3>
        {hint && <p className="text-[11px] text-[#667085] mt-0.5">{hint}</p>}
      </header>
      <div className={`flex-1 flex flex-col ${center ? 'justify-center' : ''}`}>{children}</div>
    </section>
  );
}

/** Donut of the label distribution; the centre shows the number of comments. */
function Donut({ summary, activeFilter, onFilter }: Props) {
  const R = 42;
  const C = 2 * Math.PI * R;
  let offset = 0;
  const total = summary.total;
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="relative w-36 h-36 shrink-0">
        <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90" role="img" aria-label="Distribusi sentimen komentar">
          <circle cx="50" cy="50" r={R} fill="none" stroke="#E5E7EB" strokeWidth="13" className="dark:stroke-slate-700" />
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
                  strokeWidth={activeFilter === k ? 16 : 13}
                  strokeDasharray={`${Math.max(len - (total > n ? 1 : 0), 0.5)} ${C}`}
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
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <span className="text-xl font-bold tabular-nums text-[#14151A] dark:text-white leading-none">{total}</span>
          <span className="text-[10px] text-[#667085] mt-1">komentar</span>
        </div>
      </div>

      <ul className="w-full max-w-[260px] min-w-0 space-y-0.5">
        {ORDER.map((k) => {
          const n = summary.counts[k];
          const active = activeFilter === k;
          return (
            <li key={k}>
              <button
                type="button"
                onClick={() => onFilter(active ? 'all' : k)}
                aria-pressed={active}
                className={`w-full flex items-center gap-2 rounded-lg px-2 py-1 text-[11.5px] cursor-pointer transition-colors ${
                  active ? 'bg-[#F4F1FE] dark:bg-slate-800' : 'hover:bg-[#F4F5F7] dark:hover:bg-slate-800'
                }`}
              >
                <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: SENTIMENT_COLOR[k] }} />
                <span className="text-[#475467] dark:text-slate-300 truncate">{SENTIMENT_LABELS[k]}</span>
                <span className="ml-auto tabular-nums font-bold text-[#14151A] dark:text-white">{n}</span>
                <span className="w-9 text-right tabular-nums text-[#667085]">{pct(n, total)}%</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Half-circle gauge for the net score (−100 … +100). */
function Gauge({ net, analyzed }: { net: number; analyzed: number }) {
  const cx = 100;
  const cy = 100;
  const r = 80;
  const point = (score: number, radius = r) => {
    const a = Math.PI * (1 - (score + 100) / 200); // −100 → π (left), +100 → 0 (right)
    return { x: cx + radius * Math.cos(a), y: cy - radius * Math.sin(a) };
  };
  const arc = (from: number, to: number) => {
    const a = point(from);
    const b = point(to);
    return `M ${a.x.toFixed(2)} ${a.y.toFixed(2)} A ${r} ${r} 0 0 1 ${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
  };
  const tip = point(net, r - 14);
  const color = net >= 15 ? '#16A34A' : net <= -15 ? '#DC2626' : '#64748B';
  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 200 118" className="w-full max-w-[260px]" role="img" aria-label={`Skor sentimen bersih ${net}`}>
        <path d={arc(-100, -33)} stroke="#FCA5A5" strokeWidth="14" fill="none" strokeLinecap="butt" />
        <path d={arc(-33, 33)} stroke="#CBD5E1" strokeWidth="14" fill="none" />
        <path d={arc(33, 100)} stroke="#86EFAC" strokeWidth="14" fill="none" />
        {analyzed > 0 && (
          <>
            <line x1={cx} y1={cy} x2={tip.x} y2={tip.y} stroke={color} strokeWidth="3.5" strokeLinecap="round" />
            <circle cx={cx} cy={cy} r="6" fill={color} />
          </>
        )}
        <text x="14" y="116" fontSize="9" fill="#667085">-100</text>
        <text x="100" y="22" fontSize="9" fill="#667085" textAnchor="middle">0</text>
        <text x="186" y="116" fontSize="9" fill="#667085" textAnchor="end">+100</text>
      </svg>
      <div className="-mt-1 text-center">
        <div className="text-3xl font-bold tabular-nums leading-none" style={{ color: analyzed > 0 ? color : '#667085' }}>
          {net > 0 ? '+' : ''}{net}
        </div>
        <div className="mt-1 text-[12px] font-semibold text-[#475467] dark:text-slate-300">{netScoreLabel(net, analyzed)}</div>
      </div>
    </div>
  );
}

function formatBucket(start: string) {
  const d = new Date(`${start}T12:00:00`);
  return `${d.getDate()}/${d.getMonth() + 1}`;
}

/** Stacked columns of comments per period. */
function Trend({ summary }: { summary: SentimentSummary }) {
  const max = useMemo(() => Math.max(1, ...summary.trend.map((b) => b.total)), [summary.trend]);
  if (summary.trend.length === 0) {
    return <p className="text-[11.5px] text-[#667085] py-6 text-center">Tanggal komentar belum tersedia.</p>;
  }
  return (
    <div>
      <div className="flex h-44 items-end justify-center gap-1 sm:gap-1.5" role="img" aria-label="Tren sentimen komentar per periode">
        {summary.trend.map((b) => (
          <div
            key={b.start}
            className="flex-1 min-w-0 max-w-[48px] h-full flex flex-col justify-end"
            title={`${formatBucket(b.start)}${summary.trendUnit === 'week' ? ' (minggu)' : ''}: ${b.total} komentar`}
          >
            {b.total === 0 ? (
              <div className="h-px w-full bg-[#E5E7EB] dark:bg-slate-700" />
            ) : (
              <div className="flex flex-col-reverse rounded-t-[4px] overflow-hidden" style={{ height: `${(b.total / max) * 100}%` }}>
                {ORDER.map((k) =>
                  b.counts[k] > 0 ? (
                    <div key={k} style={{ height: `${(b.counts[k] / b.total) * 100}%`, backgroundColor: SENTIMENT_COLOR[k] }} />
                  ) : null,
                )}
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex justify-center gap-1 sm:gap-1.5 text-[9.5px] text-[#667085]">
        {summary.trend.map((b, i) => (
          <div key={b.start} className={`flex-1 min-w-0 max-w-[48px] text-center truncate ${i % 2 === 1 ? 'hidden sm:block' : ''}`}>
            {formatBucket(b.start)}
          </div>
        ))}
      </div>
      <p className="mt-2 text-[10.5px] text-[#667085]">
        {summary.trendUnit === 'day' ? 'Per hari' : 'Per minggu (mulai Senin)'} · tinggi kolom = jumlah komentar, warna = sentimen.
      </p>
    </div>
  );
}

function Keywords({ words, tone, onKeyword }: { words: Array<{ word: string; count: number }>; tone: 'pos' | 'neg'; onKeyword?: (query: string) => void }) {
  if (words.length === 0) return <p className="text-[11.5px] text-[#667085]">Belum ada kata yang terdeteksi.</p>;
  const max = Math.max(...words.map((w) => w.count));
  const bar = tone === 'pos' ? 'bg-[#16A34A]' : 'bg-[#DC2626]';
  return (
    <ul className="space-y-1.5">
      {words.map((w) => (
        <li key={w.word} className="flex items-center gap-2 text-[11.5px]">
          {onKeyword ? (
            <button
              type="button"
              onClick={() => onKeyword(/\s/.test(w.word) ? `"${w.word}"` : w.word)}
              title={`Cari komentar dengan "${w.word}"`}
              className="w-20 sm:w-24 shrink-0 truncate text-left text-[#14151A] dark:text-slate-200 hover:text-[#7C6AF2] hover:underline cursor-pointer"
            >
              {w.word}
            </button>
          ) : (
            <span className="w-20 sm:w-24 shrink-0 truncate text-[#14151A] dark:text-slate-200">{w.word}</span>
          )}
          <span className="flex-1 h-2 rounded-full bg-[#F0F1F4] dark:bg-slate-700 overflow-hidden">
            <span className={`block h-full rounded-full ${bar}`} style={{ width: `${(w.count / max) * 100}%` }} />
          </span>
          <span className="w-6 text-right tabular-nums text-[#667085]">{w.count}</span>
        </li>
      ))}
    </ul>
  );
}

function ByPost({ summary }: { summary: SentimentSummary }) {
  if (summary.byPost.length === 0) return <p className="text-[11.5px] text-[#667085]">Belum ada komentar per konten.</p>;
  return (
    <ul className="divide-y divide-[#EAECEF] dark:divide-slate-700">
      {summary.byPost.map((p) => {
        const netColor = p.net > 0 ? 'text-[#15803D]' : p.net < 0 ? 'text-[#B91C1C]' : 'text-[#667085]';
        return (
          <li key={p.title} className="py-2.5 first:pt-0 last:pb-0">
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0 text-[12px] leading-snug text-[#14151A] dark:text-slate-200 line-clamp-2 break-words">{p.title}</p>
              <div className="shrink-0 text-right leading-tight">
                <div className={`text-[13px] font-bold tabular-nums ${netColor}`}>{p.net > 0 ? '+' : ''}{p.net}</div>
                <div className="text-[10.5px] text-[#667085] tabular-nums">{p.total} komentar</div>
              </div>
            </div>
            <div className="mt-2 flex h-2 w-full overflow-hidden rounded-full bg-[#E5E7EB] dark:bg-slate-700">
              {ORDER.filter((k) => k !== 'spam').map((k) =>
                p.counts[k] > 0 ? (
                  <div key={k} style={{ width: `${(p.counts[k] / p.total) * 100}%`, backgroundColor: SENTIMENT_COLOR[k] }} title={`${SENTIMENT_LABELS[k]} ${p.counts[k]}`} />
                ) : null,
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function SentimentOverview({ summary, activeFilter, onFilter, onKeyword }: Props) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#667085]">Analisis sentimen</div>
          <p className="text-[11.5px] text-[#667085]">
            Dari {summary.total} komentar. Klik warna/legenda untuk memfilter, atau klik kata kunci untuk mencari komentarnya.
          </p>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[1.1fr_0.8fr_1.2fr]">
        <Card title="Distribusi sentimen" center>
          <Donut summary={summary} activeFilter={activeFilter} onFilter={onFilter} />
        </Card>
        <Card title="Skor bersih" hint="(positif − negatif) ÷ dianalisis. Spam tidak dihitung." center>
          <Gauge net={summary.netScore} analyzed={summary.analyzed} />
        </Card>
        <Card title="Tren komentar" className="md:col-span-2 xl:col-span-1" center>
          <Trend summary={summary} />
        </Card>
      </div>

      <div className="grid gap-3 lg:grid-cols-2 items-start">
        <Card title="Kata kunci pendorong sentimen" hint="Kata yang paling sering memicu skor positif / negatif">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <div className="mb-2 text-[11px] font-semibold text-[#15803D]">Positif</div>
              <Keywords words={summary.topPositive} tone="pos" onKeyword={onKeyword} />
            </div>
            <div>
              <div className="mb-2 text-[11px] font-semibold text-[#B91C1C]">Keluhan / negatif</div>
              <Keywords words={summary.topNegative} tone="neg" onKeyword={onKeyword} />
            </div>
          </div>
        </Card>
        <Card title="Sentimen per konten" hint="Konten paling banyak dikomentari">
          <ByPost summary={summary} />
        </Card>
      </div>

      <p className="text-[10.5px] text-[#667085]">
        Dihitung otomatis dari kamus kata Indonesia &amp; Inggris (negasi, emoji, deteksi spam). Sarkasme belum terbaca — cek komentar bertanda Negatif secara manual.
      </p>
    </div>
  );
}
