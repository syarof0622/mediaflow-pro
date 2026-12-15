import React, { useEffect, useRef, useState } from 'react';
import { formatCompactNumber, PlatformFilter } from './socialMeta';

export interface SparkBarItem {
  pct: number;
  title: string;
  valueText: string;
  searchHint?: string;
  platform?: PlatformFilter;
}

interface KpiSparkCardProps {
  title: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  val: string;
  pill: string;
  pillCls: string;
  sub: string;
  barColor: string;
  bars: SparkBarItem[];
  onSelectBar: (bar: SparkBarItem) => void;
}

/**
 * Isolated KPI card with local sparkline hover state so hovering bars
 * never triggers re-renders across the rest of SocialMonitoringPage.
 */
export const KpiSparkCard = React.memo(function KpiSparkCard({
  title,
  icon: Icon,
  val,
  pill,
  pillCls,
  sub,
  barColor,
  bars,
  onSelectBar,
}: KpiSparkCardProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const activeBar = hoveredIdx !== null ? bars[hoveredIdx] || null : null;

  return (
    <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-4 flex flex-col justify-between gap-2.5 relative">
      {/* Header Row: Single-line Title + Single-line Pill */}
      <div className="flex items-center justify-between gap-2">
        <span
          className="min-w-0 flex-1 text-[12px] font-semibold text-[#666D7C] dark:text-slate-400 flex items-center gap-1.5"
          title={title}
        >
          <Icon size={14} className="shrink-0" />
          <span className="truncate">{title}</span>
        </span>
        <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold whitespace-nowrap shrink-0 ${pillCls}`}>
          {pill}
        </span>
      </div>

      {/* Main Value + Sparkline Row */}
      <div className="flex items-end justify-between gap-3 pt-0.5">
        <div className="min-w-0 text-[22px] sm:text-2xl font-bold tracking-[-0.02em] text-[#14151A] dark:text-white leading-none tabular-nums truncate">
          {val}
        </div>
        <div
          className="relative flex items-end gap-[3px] h-[34px] shrink-0"
          onMouseLeave={() => setHoveredIdx(null)}
        >
          {activeBar && (
            <div className="absolute -top-9 right-0 z-20 px-2 py-1 rounded-md bg-[#18181B] dark:bg-slate-800 text-white text-[10.5px] font-semibold shadow-lg whitespace-nowrap pointer-events-none border border-white/10">
              {activeBar.title} — {activeBar.valueText}
            </div>
          )}
          {bars.map((bar, i) => {
            const isHovered = hoveredIdx === i;
            const isRecent = i >= Math.max(0, bars.length - 3);
            return (
              <button
                key={i}
                type="button"
                aria-label={`${bar.title}: ${bar.valueText}`}
                onMouseEnter={() => setHoveredIdx(i)}
                onFocus={() => setHoveredIdx(i)}
                onBlur={() => setHoveredIdx(null)}
                onClick={() => onSelectBar(bar)}
                className={`w-[5px] rounded-[2px] transition-all duration-150 cursor-pointer focus:outline-none ${
                  isHovered || isRecent ? '' : 'bg-[#E2E5EC] dark:bg-slate-700/80'
                }`}
                style={{
                  height: `${Math.max(7, Math.round((bar.pct / 100) * 32))}px`,
                  ...(isHovered || isRecent ? { backgroundColor: barColor } : {}),
                  opacity: hoveredIdx !== null && !isHovered ? 0.45 : isHovered ? 1 : 0.9,
                  transform: isHovered ? 'scaleY(1.08)' : 'scaleY(1)',
                  transformOrigin: 'bottom',
                }}
              />
            );
          })}
        </div>
      </div>

      {/* Full-width Footer Subtitle (never cramped beside sparkline bars) */}
      <p
        className="text-[11px] text-[#666D7C] dark:text-slate-400 pt-2 border-t border-[#EAECEF]/70 dark:border-slate-800/80 truncate"
        title={activeBar ? `${activeBar.title}: ${activeBar.valueText}` : sub}
      >
        {activeBar ? (
          <span className="text-[#14151A] dark:text-slate-200 font-semibold">
            {activeBar.title} • {activeBar.valueText}
          </span>
        ) : (
          sub
        )}
      </p>
    </div>
  );
});

export interface ChannelChartPoint {
  name: string;
  platform: string;
  Reach: number;
  Engagements: number;
}

/**
 * Zero-dependency responsive SVG grouped bar chart replacing heavy Recharts bundle.
 */
export const PlatformBarChart = React.memo(function PlatformBarChart({ data, emptyLabel = 'belum ada data' }: { data: ChannelChartPoint[]; emptyLabel?: string }) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  // Use the real width of the card so the plot fills it (a fixed viewBox left wide empty margins).
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(620);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => {
      const w = Math.floor(el.getBoundingClientRect().width);
      if (w > 0) setWidth(Math.max(300, w));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const height = 240;
  const pad = { top: 24, right: 14, bottom: 28, left: 44 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const rawMax = Math.max(10, ...data.flatMap((d) => [d.Reach, d.Engagements]));
  const stepCount = 4;
  const mag = Math.pow(10, Math.floor(Math.log10(rawMax)));
  const niceMax = Math.ceil(rawMax / (mag * 0.5)) * (mag * 0.5) || rawMax;
  const ticks = Array.from({ length: stepCount + 1 }, (_, i) => Math.round((niceMax / stepCount) * i));

  const groupW = data.length > 0 ? plotW / data.length : plotW;
  const barW = Math.min(40, Math.max(14, Math.floor(groupW * 0.22)));
  const barGap = 8;

  const activePoint = hoveredIdx !== null ? data[hoveredIdx] || null : null;

  return (
    <div ref={wrapRef} className="relative h-full w-full select-none" onMouseLeave={() => setHoveredIdx(null)}>
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        className="block overflow-visible"
        role="img"
        aria-label="Channel Reach vs. Engagement Comparison"
      >
        {ticks.map((t, idx) => {
          const y = pad.top + plotH - (t / niceMax) * plotH;
          return (
            <g key={idx}>
              <line
                x1={pad.left}
                x2={width - pad.right}
                y1={y}
                y2={y}
                className="stroke-[#EAECEF] dark:stroke-slate-800"
                strokeDasharray={idx === 0 ? undefined : '3 3'}
                strokeWidth={1}
              />
              <text
                x={pad.left - 8}
                y={y + 3.5}
                textAnchor="end"
                className="fill-[#949BA8] text-[11px]"
              >
                {formatCompactNumber(t)}
              </text>
            </g>
          );
        })}

        {data.map((d, idx) => {
          const cx = pad.left + groupW * idx + groupW / 2;
          const reachH = d.Reach > 0 ? Math.max(3, (d.Reach / niceMax) * plotH) : 0;
          const engH = d.Engagements > 0 ? Math.max(3, (d.Engagements / niceMax) * plotH) : 0;
          const reachX = cx - barW - barGap / 2;
          const engX = cx + barGap / 2;
          const reachY = pad.top + plotH - reachH;
          const engY = pad.top + plotH - engH;
          const isHovered = hoveredIdx === idx;

          return (
            <g
              key={d.platform}
              onMouseEnter={() => setHoveredIdx(idx)}
              className="cursor-pointer"
            >
              <rect
                x={pad.left + groupW * idx + 4}
                y={pad.top}
                width={Math.max(10, groupW - 8)}
                height={plotH}
                rx={8}
                fill={isHovered ? 'rgba(124, 106, 242, 0.06)' : 'transparent'}
              />

              {reachH > 0 && (
                <>
                  <rect
                    x={reachX}
                    y={reachY}
                    width={barW}
                    height={reachH}
                    rx={5}
                    fill="#7C6AF2"
                    opacity={hoveredIdx !== null && !isHovered ? 0.55 : 1}
                  />
                  <text
                    x={reachX + barW / 2}
                    y={reachY - 5}
                    textAnchor="middle"
                    className="fill-[#666D7C] dark:fill-slate-400 text-[10.5px] font-semibold"
                  >
                    {formatCompactNumber(d.Reach)}
                  </text>
                </>
              )}

              {engH > 0 && (
                <>
                  <rect
                    x={engX}
                    y={engY}
                    width={barW}
                    height={engH}
                    rx={5}
                    fill="#F59E0B"
                    opacity={hoveredIdx !== null && !isHovered ? 0.55 : 1}
                  />
                  <text
                    x={engX + barW / 2}
                    y={engY - 5}
                    textAnchor="middle"
                    className="fill-[#666D7C] dark:fill-slate-400 text-[10.5px] font-semibold"
                  >
                    {formatCompactNumber(d.Engagements)}
                  </text>
                </>
              )}

              <text
                x={cx}
                y={height - 6}
                textAnchor="middle"
                className={`text-[11.5px] font-semibold ${
                  d.Reach === 0 && d.Engagements === 0
                    ? 'fill-[#949BA8] dark:fill-slate-500'
                    : 'fill-[#14151A] dark:fill-slate-200'
                }`}
              >
                {d.name}
              </text>
              {d.Reach === 0 && d.Engagements === 0 && (
                <text x={cx} y={pad.top + plotH - 8} textAnchor="middle" className="fill-[#C2C7D0] dark:fill-slate-600 text-[10.5px]">
                  {emptyLabel}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {activePoint && hoveredIdx !== null && (
        <div
          className="pointer-events-none absolute top-2 z-20 rounded-[10px] border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 shadow-lg text-xs"
          style={{
            left: `${Math.min(72, Math.max(8, ((hoveredIdx + 0.5) / Math.max(1, data.length)) * 100))}%`,
            transform: 'translateX(-50%)',
          }}
        >
          <div className="font-bold text-[#14151A] dark:text-white mb-1">{activePoint.name}</div>
          <div className="flex items-center gap-2 text-[#7C6AF2] font-semibold">
            <span>Reach:</span>
            <span>{activePoint.Reach.toLocaleString()}</span>
          </div>
          <div className="flex items-center gap-2 text-[#B45309] font-semibold">
            <span>Engagements:</span>
            <span>{activePoint.Engagements.toLocaleString()}</span>
          </div>
        </div>
      )}
    </div>
  );
});

export interface FormatPieSlice {
  name: string;
  value: number;
}

/**
 * Zero-dependency SVG donut chart replacing Recharts PieChart.
 */
export const FormatDonutChart = React.memo(function FormatDonutChart({
  data,
  colors,
}: {
  data: FormatPieSlice[];
  colors: string[];
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const total = data.reduce((sum, d) => sum + Math.max(0, d.value), 0);

  const size = 160;
  const center = size / 2;
  const radius = 58;
  const strokeWidth = 22;
  const circumference = 2 * Math.PI * radius;
  const gapPx = data.length > 1 ? 3 : 0;

  let cumulativeOffset = 0;
  const segments = data.map((item, idx) => {
    const val = Math.max(0, item.value);
    const ratio = total > 0 ? val / total : 0;
    const arcLen = Math.max(0, ratio * circumference - gapPx);
    const dashOffset = -cumulativeOffset;
    cumulativeOffset += ratio * circumference;
    return {
      ...item,
      color: colors[idx % colors.length],
      pct: total > 0 ? Math.round(ratio * 100) : 0,
      arcLen,
      dashOffset,
    };
  });

  const hovered = hoveredIdx !== null ? segments[hoveredIdx] || null : null;

  return (
    <div
      className="relative h-44 w-full flex items-center justify-center select-none"
      onMouseLeave={() => setHoveredIdx(null)}
    >
      <svg viewBox={`0 0 ${size} ${size}`} className="w-40 h-40 -rotate-90" role="img" aria-label="Engagement Share by Format">
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          className="stroke-[#F4F5F7] dark:stroke-slate-800"
          strokeWidth={strokeWidth}
        />
        {segments.map((seg, idx) => {
          const isHovered = hoveredIdx === idx;
          return (
            <circle
              key={seg.name}
              cx={center}
              cy={center}
              r={radius}
              fill="none"
              stroke={seg.color}
              strokeWidth={isHovered ? strokeWidth + 4 : strokeWidth}
              strokeDasharray={`${seg.arcLen} ${circumference}`}
              strokeDashoffset={seg.dashOffset}
              strokeLinecap="butt"
              opacity={hoveredIdx !== null && !isHovered ? 0.55 : 1}
              className="transition-all duration-150 cursor-pointer"
              onMouseEnter={() => setHoveredIdx(idx)}
            />
          );
        })}
      </svg>

      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-4">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#667085] max-w-[78px] truncate">
          {hovered ? hovered.name : 'Total Reach'}
        </span>
        <span className="text-sm font-bold text-[#14151A] dark:text-white tabular-nums">
          {hovered ? `${hovered.pct}% (${formatCompactNumber(hovered.value)})` : formatCompactNumber(total)}
        </span>
      </div>
    </div>
  );
});
