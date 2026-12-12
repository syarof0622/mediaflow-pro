import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pencil, ArrowUpRight, MoreVertical, LucideIcon, X, Download, Eye, EyeOff, Maximize2, Check } from 'lucide-react';

export interface BentoMetricItem {
  label: string;
  value: number;
  hint?: string;
  color?: string;
}

export interface BentoMiniCard {
  title: string;
  icon: LucideIcon;
  value: number | string;
  deltaText: string;
  deltaPositive?: boolean;
  bars: number[];
  barColor: string;
  onClick?: () => void;
}

interface CampaignBentoMetricsProps {
  statusTitle: string;
  statusIcon: LucideIcon;
  statusMetrics: BentoMetricItem[];
  miniCards: [BentoMiniCard, BentoMiniCard];
  chartTitle: string;
  chartSubtitle?: string;
  chartIcon: LucideIcon;
  primarySeries?: number[];
  secondarySeries?: number[];
  seriesLabels?: string[];
  primaryLabel?: string;
  secondaryLabel?: string;
  unitSuffix?: string;
  onEditStatus?: () => void;
  onOpenStatus?: () => void;
}

const VIOLET_SPECTRUM = [
  '#6352CE', '#6B5AD9', '#7362E3', '#7C6AF2', '#8776F4', '#9282F6',
  '#9D8EF7', '#A799F8', '#B1A4F9', '#BBB0FA', '#C5BBFB', '#CFC6FC',
  '#D9D1FD', '#E2DCFD', '#EAE6FE', '#EFEBFD', '#F4F1FE', '#F7F5FF'
];

function MiniCardActions({
  onEdit,
  onOpen,
  menuItems,
  editTitle = 'Customize widget',
  openTitle = 'Expand view',
}: {
  onEdit?: () => void;
  onOpen?: () => void;
  menuItems?: Array<{ label: string; active?: boolean; icon?: React.ReactNode; onClick: () => void }>;
  editTitle?: string;
  openTitle?: string;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [menuOpen]);

  return (
    <div
      ref={menuRef}
      className="relative inline-flex items-center rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-[#FAFAFB] dark:bg-slate-800/70 p-0.5 text-[#949BA8] shrink-0"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onEdit?.();
        }}
        title={editTitle}
        className="w-8 h-8 sm:w-5 sm:h-5 flex items-center justify-center rounded hover:bg-white dark:hover:bg-slate-700 hover:text-[#14151A] dark:hover:text-white transition-colors cursor-pointer"
        aria-label={editTitle}
      >
        <Pencil size={10} />
      </button>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onOpen?.();
        }}
        title={openTitle}
        className="w-8 h-8 sm:w-5 sm:h-5 flex items-center justify-center rounded hover:bg-white dark:hover:bg-slate-700 hover:text-[#14151A] dark:hover:text-white transition-colors cursor-pointer"
        aria-label={openTitle}
      >
        <ArrowUpRight size={10} />
      </button>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setMenuOpen((prev) => !prev);
        }}
        title="More options"
        className={`w-8 h-8 sm:w-5 sm:h-5 flex items-center justify-center rounded hover:bg-white dark:hover:bg-slate-700 hover:text-[#14151A] dark:hover:text-white transition-colors cursor-pointer ${
          menuOpen ? 'bg-white dark:bg-slate-700 text-[#14151A] dark:text-white' : ''
        }`}
        aria-label="Widget options"
      >
        <MoreVertical size={10} />
      </button>

      {menuOpen && menuItems && menuItems.length > 0 && (
        <div className="absolute right-0 top-full mt-1.5 w-44 rounded-xl border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1 z-30">
          {menuItems.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => {
                item.onClick();
                setMenuOpen(false);
              }}
              className="w-full px-3 py-1.5 text-left text-[11.5px] font-medium text-[#14151A] dark:text-slate-200 hover:bg-[#F4F5F7] dark:hover:bg-slate-800 flex items-center justify-between gap-2 cursor-pointer"
            >
              <span className="flex items-center gap-2 truncate">
                {item.icon}
                <span className="truncate">{item.label}</span>
              </span>
              {item.active && <Check size={12} className="text-[#7C6AF2] shrink-0" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Shared 3-card .pen bento strip (Status Spectrum + Dual Mini Sparkline Cards + Interactive Stepped Velocity/Burndown Chart).
 */
export function CampaignBentoMetrics({
  statusTitle,
  statusIcon: StatusIcon,
  statusMetrics,
  miniCards,
  chartTitle,
  chartSubtitle,
  chartIcon: ChartIcon,
  primarySeries,
  secondarySeries,
  seriesLabels,
  primaryLabel = 'Actual',
  secondaryLabel = 'Ideal',
  unitSuffix = '',
  onEditStatus,
  onOpenStatus,
}: CampaignBentoMetricsProps) {
  const [showSecondaryLine, setShowSecondaryLine] = useState(true);
  const [steppedMode, setSteppedMode] = useState(true);
  const [rangeWindow, setRangeWindow] = useState<'all' | 'recent'>('all');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [hoveredBarIdx, setHoveredBarIdx] = useState<number | null>(null);
  const [spectrumCompact, setSpectrumCompact] = useState(false);
  const [expandedPanel, setExpandedPanel] = useState<'chart' | 'status' | null>(null);

  const rawPrimary = useMemo(() => {
    if (primarySeries && primarySeries.length > 0) return primarySeries;
    const total = statusMetrics.reduce((acc, m) => acc + Math.max(0, m.value), 0);
    if (total === 0) return [0, 0, 0, 0, 0, 0, 0];
    const done = Math.max(0, statusMetrics[2]?.value || 0);
    const remainingNow = Math.max(0, total - done);
    return Array.from({ length: 7 }, (_, idx) => {
      const progress = idx / 6;
      return Math.round(total - (total - remainingNow) * Math.pow(progress, 0.85));
    });
  }, [primarySeries, statusMetrics]);

  const rawSecondary = useMemo(() => {
    if (secondarySeries && secondarySeries.length > 0) return secondarySeries;
    const startVal = rawPrimary[0] ?? 0;
    const len = Math.max(2, rawPrimary.length);
    return Array.from({ length: len }, (_, idx) => Math.round(startVal * (1 - idx / (len - 1))));
  }, [secondarySeries, rawPrimary]);

  const displayedCount = rangeWindow === 'recent' && rawPrimary.length > 4 ? 4 : rawPrimary.length;
  const startSlice = rawPrimary.length - displayedCount;
  const activePrimary = rawPrimary.slice(startSlice);
  const activeSecondary = rawSecondary.slice(Math.max(0, rawSecondary.length - displayedCount));
  const activeLabels = useMemo(() => {
    const base =
      seriesLabels && seriesLabels.length >= rawPrimary.length
        ? seriesLabels
        : rawPrimary.map((_, idx) => `D${idx + 1}`);
    return base.slice(startSlice);
  }, [seriesLabels, rawPrimary, startSlice]);

  const maxY = useMemo(() => {
    const allValues = [
      ...activePrimary,
      ...(showSecondaryLine ? activeSecondary : []),
    ].map((v) => (Number.isFinite(v) ? v : 0));
    const peak = Math.max(0, ...allValues);
    if (peak === 0) return 4;
    if (peak <= 4) return 4;
    if (peak <= 10) return Math.ceil(peak / 2) * 2;
    if (peak <= 100) return Math.ceil(peak / 20) * 20;
    return Math.ceil(peak / 25) * 25;
  }, [activePrimary, activeSecondary, showSecondaryLine]);

  const yTicks = useMemo(
    () => [maxY, Math.round(maxY * 0.75), Math.round(maxY * 0.5), Math.round(maxY * 0.25)],
    [maxY]
  );

  const buildPlotPoints = (values: number[], width: number, height: number) => {
    const padTop = 8;
    const padBottom = 6;
    const usableH = height - padTop - padBottom;
    const denom = Math.max(1, values.length - 1);
    const coords = values.map((v, idx) => {
      const clamped = Math.max(0, Math.min(maxY, Number.isFinite(v) ? v : 0));
      const x = values.length === 1 ? width / 2 : (idx / denom) * width;
      const y = padTop + usableH - (clamped / Math.max(1, maxY)) * usableH;
      return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), value: clamped };
    });

    const polylinePoints: string[] = [];
    coords.forEach((pt, idx) => {
      if (idx > 0 && steppedMode) {
        polylinePoints.push(`${pt.x},${coords[idx - 1].y}`);
      }
      polylinePoints.push(`${pt.x},${pt.y}`);
    });
    return { coords, polyline: polylinePoints.join(' ') };
  };

  const primaryPlot = useMemo(() => buildPlotPoints(activePrimary, 260, 92), [activePrimary, maxY, steppedMode]);
  const secondaryPlot = useMemo(() => buildPlotPoints(activeSecondary, 260, 92), [activeSecondary, maxY, steppedMode]);

  const visibleMetrics = useMemo(() => statusMetrics.slice(0, 4), [statusMetrics]);

  const totalStatus = useMemo(
    () => visibleMetrics.reduce((acc, m) => acc + Math.max(0, m.value), 0),
    [visibleMetrics]
  );

  const spectrumBars = useMemo(() => {
    const barCount = spectrumCompact ? 12 : 18;
    if (totalStatus === 0 || visibleMetrics.length === 0) {
      return Array.from({ length: barCount }, (_, i) => ({
        color: '#EAECEF',
        label: 'No activity yet',
        count: 0,
        idx: i,
      }));
    }

    const bars: Array<{ color: string; label: string; count: number; idx: number }> = [];
    const nonZero = visibleMetrics.filter((m) => m.value > 0);
    let allocated = 0;
    nonZero.forEach((metric, mIdx) => {
      const isLast = mIdx === nonZero.length - 1;
      const countForMetric = isLast
        ? Math.max(0, barCount - allocated)
        : Math.max(1, Math.round((metric.value / totalStatus) * barCount));
      const clampedCount = Math.min(countForMetric, barCount - allocated);
      const baseSpectrumIdx = Math.min(17, mIdx * 5);
      for (let j = 0; j < clampedCount; j++) {
        bars.push({
          color: metric.color || VIOLET_SPECTRUM[Math.min(17, baseSpectrumIdx + j)],
          label: metric.label,
          count: metric.value,
          idx: bars.length,
        });
      }
      allocated += clampedCount;
    });
    while (bars.length < barCount) {
      const last = nonZero[nonZero.length - 1];
      bars.push({
        color: last?.color || VIOLET_SPECTRUM[0],
        label: last?.label || 'Tasks',
        count: last?.value || 0,
        idx: bars.length,
      });
    }
    return bars;
  }, [visibleMetrics, totalStatus, spectrumCompact]);

  const handleExportCsv = () => {
    const rows = [
      ['Period', primaryLabel, secondaryLabel],
      ...activeLabels.map((label, i) => [
        label,
        String(activePrimary[i] ?? 0),
        String(activeSecondary[i] ?? 0),
      ]),
    ];
    const csv = rows.map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${chartTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 sm:gap-4">
        {/* Left 5 Cols: Status Numbers + Interactive Spectrum */}
        <div className="mobile-section-card lg:col-span-5 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3.5">
              <div className="flex items-center gap-2 min-w-0">
                <StatusIcon size={14} className="text-[#666D7C] shrink-0" />
                <span className="text-[13px] font-semibold text-[#14151A] dark:text-white truncate">{statusTitle}</span>
              </div>
              <MiniCardActions
                onEdit={() => (onEditStatus ? onEditStatus() : setSpectrumCompact((v) => !v))}
                onOpen={() => (onOpenStatus ? onOpenStatus() : setExpandedPanel('status'))}
                editTitle={onEditStatus ? 'Edit status settings' : 'Toggle bar density'}
                openTitle="Open status breakdown"
                menuItems={[
                  {
                    label: spectrumCompact ? 'Detailed spectrum (18)' : 'Compact spectrum (12)',
                    active: spectrumCompact,
                    onClick: () => setSpectrumCompact((v) => !v),
                  },
                  {
                    label: 'Expand breakdown',
                    icon: <Maximize2 size={11} />,
                    onClick: () => setExpandedPanel('status'),
                  },
                ]}
              />
            </div>

            <div className={`grid gap-3 mb-4 ${
              visibleMetrics.length === 4 ? 'grid-cols-2 sm:grid-cols-4' : visibleMetrics.length === 2 ? 'grid-cols-2' : 'grid-cols-3'
            }`}>
              {visibleMetrics.map((metric) => {
                const share = totalStatus > 0 ? Math.round((metric.value / totalStatus) * 100) : 0;
                return (
                  <div key={metric.label} className="min-w-0">
                    <p className="text-[22px] sm:text-[24px] font-bold text-[#14151A] dark:text-white tracking-tight tabular-nums leading-none">
                      {metric.value}
                    </p>
                    <p
                      className="text-[11px] font-medium text-[#666D7C] dark:text-slate-400 mt-1.5 flex items-center gap-1.5 truncate"
                      title={metric.hint || `${metric.label}: ${metric.value} (${share}% of total)`}
                    >
                      {metric.color && (
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: metric.color }} />
                      )}
                      <span className="truncate">{metric.label}</span>
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <div className="flex items-center gap-1 relative">
              {spectrumBars.map((bar) => (
                <span
                  key={bar.idx}
                  onMouseEnter={() => setHoveredBarIdx(bar.idx)}
                  onMouseLeave={() => setHoveredBarIdx(null)}
                  title={`${bar.label}: ${bar.count}`}
                  className={`flex-1 h-7 rounded-[4px] transition-all cursor-pointer ${
                    hoveredBarIdx === bar.idx ? 'scale-y-110 ring-1 ring-[#7C6AF2]/50' : 'hover:opacity-85'
                  }`}
                  style={{ backgroundColor: bar.color }}
                />
              ))}
            </div>
            <div className="flex items-center justify-between text-[10px] font-medium text-[#949BA8] mt-1.5">
              <span>
                {hoveredBarIdx !== null && spectrumBars[hoveredBarIdx]
                  ? `${spectrumBars[hoveredBarIdx].label}: ${spectrumBars[hoveredBarIdx].count}`
                  : statusMetrics[0]?.label || 'Start'}
              </span>
              <span>
                {totalStatus > 0
                  ? `${totalStatus} total`
                  : '0 items'}
              </span>
            </div>
          </div>
        </div>

        {/* Middle 3 Cols: 2 Stacked Mini Trend Cards */}
        <div className="lg:col-span-3 grid grid-cols-2 lg:grid-cols-1 gap-3">
          {miniCards.map((card) => {
            const Icon = card.icon;
            const maxBar = Math.max(1, ...card.bars);
            return (
              <div
                key={card.title}
                onClick={card.onClick}
                className="mobile-stat-card bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-3.5 sm:p-4 flex flex-col justify-between cursor-pointer hover:border-[#D5D9E2] transition-colors"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Icon size={13} className="text-[#666D7C] shrink-0" />
                    <span className="text-[12.5px] font-semibold text-[#14151A] dark:text-white truncate">{card.title}</span>
                  </div>
                  <div className="hidden sm:block shrink-0">
                    <MiniCardActions
                      onEdit={() => setExpandedPanel('status')}
                      onOpen={() => (card.onClick ? card.onClick() : setExpandedPanel('chart'))}
                      editTitle="Inspect metrics"
                      openTitle={`Open ${card.title}`}
                      menuItems={[
                        {
                          label: `Open ${card.title}`,
                          icon: <ArrowUpRight size={11} />,
                          onClick: () => (card.onClick ? card.onClick() : setExpandedPanel('chart')),
                        },
                        {
                          label: 'View breakdown',
                          icon: <Maximize2 size={11} />,
                          onClick: () => setExpandedPanel('status'),
                        },
                      ]}
                    />
                  </div>
                </div>

                <div className="flex items-end justify-between gap-1.5 mt-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="text-[20px] sm:text-[22px] font-bold text-[#14151A] dark:text-white tabular-nums leading-none">
                      {card.value}
                    </p>
                    <p className={`text-[10px] sm:text-[10.5px] font-semibold mt-1 line-clamp-2 sm:truncate ${card.deltaPositive === false ? 'text-[#DC2626]' : 'text-[#16A34A]'}`}>
                      {card.deltaText}
                    </p>
                  </div>

                  <div className="hidden xs:flex sm:flex items-end gap-0.5 sm:gap-1 h-7 sm:h-8 shrink-0">
                    {card.bars.slice(0, 6).map((val, idx) => (
                      <span
                        key={idx}
                        title={`${card.title} #${idx + 1}: ${val}`}
                        className="w-1 sm:w-1.5 rounded-t-[2px] transition-opacity hover:opacity-80"
                        style={{
                          height: `${Math.max(20, Math.round((val / maxBar) * 100))}%`,
                          backgroundColor: idx >= 4 ? card.barColor : `${card.barColor}66`,
                        }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Right 4 Cols: Interactive Stepped / Smooth Dual-Line Chart (Burndown / Velocity) */}
        <div className="mobile-section-card lg:col-span-4 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col justify-between">
          <div className="mb-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <ChartIcon size={14} className="text-[#666D7C] shrink-0" />
                <span className="text-[13px] font-semibold text-[#14151A] dark:text-white truncate">{chartTitle}</span>
              </div>
              <MiniCardActions
                onEdit={() => setSteppedMode((m) => !m)}
                onOpen={() => setExpandedPanel('chart')}
                editTitle={steppedMode ? 'Switch to smooth line' : 'Switch to stepped line'}
                openTitle="Expand chart"
                menuItems={[
                  {
                    label: showSecondaryLine ? `Hide ${secondaryLabel}` : `Show ${secondaryLabel}`,
                    icon: showSecondaryLine ? <EyeOff size={11} /> : <Eye size={11} />,
                    active: showSecondaryLine,
                    onClick: () => setShowSecondaryLine((v) => !v),
                  },
                  {
                    label: steppedMode ? 'Stepped line' : 'Smooth line',
                    active: steppedMode,
                    onClick: () => setSteppedMode((v) => !v),
                  },
                  {
                    label: rangeWindow === 'all' ? 'Zoom recent points' : 'Show full range',
                    active: rangeWindow === 'recent',
                    onClick: () => setRangeWindow((w) => (w === 'all' ? 'recent' : 'all')),
                  },
                  {
                    label: 'Expand chart',
                    icon: <Maximize2 size={11} />,
                    onClick: () => setExpandedPanel('chart'),
                  },
                  {
                    label: 'Export CSV',
                    icon: <Download size={11} />,
                    onClick: handleExportCsv,
                  },
                ]}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 mt-0.5 pl-5">
              {chartSubtitle ? (
                <p className="text-[11px] font-medium text-[#949BA8] min-w-0">
                  {chartSubtitle}
                </p>
              ) : <span />}
              <div className="flex items-center gap-2.5 text-[10px] font-semibold text-[#666D7C] shrink-0">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-0.5 bg-[#7C6AF2] rounded-full" /> {primaryLabel}
                </span>
                {showSecondaryLine && (
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-0.5 bg-[#F59E0B] rounded-full" /> {secondaryLabel}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div
            className="relative h-[96px] sm:h-[104px] w-full flex items-stretch gap-2"
            onMouseLeave={() => setHoveredIdx(null)}
          >
            <div className="flex flex-col justify-between text-[9.5px] font-medium text-[#949BA8] py-0.5 select-none tabular-nums min-w-[22px] text-right">
              {yTicks.map((t, idx) => (
                <span key={idx}>{t}{unitSuffix}</span>
              ))}
            </div>
            <div className="flex-1 relative">
              <svg viewBox="0 0 260 92" className="w-full h-full overflow-visible" preserveAspectRatio="none">
                {[8, 34, 60, 86].map((y) => (
                  <line key={y} x1="0" y1={y} x2="260" y2={y} stroke="#EAECEF" strokeWidth="1" />
                ))}
                {showSecondaryLine && (
                  <polyline
                    fill="none"
                    stroke="#F59E0B"
                    strokeWidth="1.75"
                    strokeDasharray="3 2"
                    strokeLinejoin="round"
                    points={secondaryPlot.polyline}
                  />
                )}
                <polyline
                  fill="none"
                  stroke="#7C6AF2"
                  strokeWidth="2"
                  strokeLinejoin="round"
                  points={primaryPlot.polyline}
                />
                {hoveredIdx !== null && primaryPlot.coords[hoveredIdx] && (
                  <>
                    <line
                      x1={primaryPlot.coords[hoveredIdx].x}
                      y1={4}
                      x2={primaryPlot.coords[hoveredIdx].x}
                      y2={88}
                      stroke="#CBD5E1"
                      strokeWidth="1"
                      strokeDasharray="2 2"
                    />
                    {showSecondaryLine && secondaryPlot.coords[hoveredIdx] && (
                      <circle
                        cx={secondaryPlot.coords[hoveredIdx].x}
                        cy={secondaryPlot.coords[hoveredIdx].y}
                        r="3.2"
                        fill="#FFFFFF"
                        stroke="#F59E0B"
                        strokeWidth="1.8"
                      />
                    )}
                    <circle
                      cx={primaryPlot.coords[hoveredIdx].x}
                      cy={primaryPlot.coords[hoveredIdx].y}
                      r="3.6"
                      fill="#FFFFFF"
                      stroke="#7C6AF2"
                      strokeWidth="2"
                    />
                  </>
                )}
              </svg>

              {/* Interactive transparent hit columns for smooth hover */}
              <div className="absolute inset-0 flex">
                {activePrimary.map((_, idx) => (
                  <div
                    key={idx}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onClick={() => setHoveredIdx(idx)}
                    className="flex-1 h-full cursor-crosshair"
                  />
                ))}
              </div>

              {hoveredIdx !== null && primaryPlot.coords[hoveredIdx] && (
                <div
                  className="pointer-events-none absolute -top-1 z-20 px-2.5 py-1.5 rounded-lg bg-[#14151A] text-white text-[10.5px] shadow-md max-w-[180px] sm:max-w-none sm:whitespace-nowrap"
                  style={{
                    left: hoveredIdx > activePrimary.length / 2 ? 'auto' : `${Math.min(55, (hoveredIdx / Math.max(1, activePrimary.length - 1)) * 100)}%`,
                    right: hoveredIdx > activePrimary.length / 2 ? `${Math.min(55, ((activePrimary.length - 1 - hoveredIdx) / Math.max(1, activePrimary.length - 1)) * 100)}%` : 'auto',
                  }}
                >
                  <div className="font-semibold text-[#E2E8F0] mb-0.5">{activeLabels[hoveredIdx]}</div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                    <span className="text-[#C4B5FD]">{primaryLabel}: {activePrimary[hoveredIdx]}{unitSuffix}</span>
                    {showSecondaryLine && (
                      <span className="text-[#FCD34D]">{secondaryLabel}: {activeSecondary[hoveredIdx] ?? 0}{unitSuffix}</span>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Expanded Chart / Status Breakdown Modal */}
      {expandedPanel && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
          onClick={() => setExpandedPanel(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[16px] w-full max-w-2xl max-h-[90dvh] flex flex-col overflow-hidden shadow-[0_12px_36px_rgba(20,21,26,0.12)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#EAECEF] dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
              <div>
                <h3 className="text-[16px] font-bold text-[#14151A] dark:text-white">
                  {expandedPanel === 'chart' ? chartTitle : statusTitle}
                </h3>
                <p className="text-[12px] text-[#666D7C] mt-0.5">
                  {expandedPanel === 'chart'
                    ? (chartSubtitle || `${primaryLabel} vs ${secondaryLabel}`)
                    : `${totalStatus} total tracked items`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {expandedPanel === 'chart' && (
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="h-8 px-3 rounded-lg border border-[#EAECEF] dark:border-slate-700 text-[12px] font-semibold text-[#14151A] dark:text-white hover:bg-[#F4F5F7] dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download size={13} /> CSV
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setExpandedPanel(null)}
                  className="p-1.5 rounded-lg text-[#666D7C] hover:bg-[#F4F5F7] dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto flex-1 min-h-0">
              {expandedPanel === 'chart' ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-3 text-[12px] font-semibold text-[#666D7C]">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-3 h-0.5 bg-[#7C6AF2]" /> {primaryLabel}
                      </span>
                      {showSecondaryLine && (
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-3 h-0.5 bg-[#F59E0B]" /> {secondaryLabel}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSteppedMode((m) => !m)}
                        className="px-2.5 py-1 rounded-lg border border-[#EAECEF] dark:border-slate-700 text-[11.5px] font-semibold text-[#14151A] dark:text-slate-200 hover:bg-[#F4F5F7] dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {steppedMode ? 'Stepped' : 'Smooth'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowSecondaryLine((v) => !v)}
                        className="px-2.5 py-1 rounded-lg border border-[#EAECEF] dark:border-slate-700 text-[11.5px] font-semibold text-[#14151A] dark:text-slate-200 hover:bg-[#F4F5F7] dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {showSecondaryLine ? `Hide ${secondaryLabel}` : `Show ${secondaryLabel}`}
                      </button>
                    </div>
                  </div>

                  <div className="border border-[#EAECEF] dark:border-slate-800 rounded-xl p-4 bg-[#FAFAFB] dark:bg-slate-950/60">
                    <svg viewBox="0 0 260 110" className="w-full h-44 overflow-visible" preserveAspectRatio="none">
                      {[8, 34, 60, 86].map((y) => (
                        <line key={y} x1="0" y1={y} x2="260" y2={y} stroke="#EAECEF" strokeWidth="1" />
                      ))}
                      {showSecondaryLine && (
                        <polyline
                          fill="none"
                          stroke="#F59E0B"
                          strokeWidth="2"
                          strokeDasharray="3 2"
                          strokeLinejoin="round"
                          points={secondaryPlot.polyline}
                        />
                      )}
                      <polyline
                        fill="none"
                        stroke="#7C6AF2"
                        strokeWidth="2.2"
                        strokeLinejoin="round"
                        points={primaryPlot.polyline}
                      />
                      {primaryPlot.coords.map((pt, idx) => (
                        <circle key={idx} cx={pt.x} cy={pt.y} r="3" fill="#7C6AF2" />
                      ))}
                    </svg>
                    <div className="flex items-center justify-between text-[10.5px] text-[#949BA8] mt-1">
                      {activeLabels.map((lbl, idx) => (
                        <span key={idx}>{lbl}</span>
                      ))}
                    </div>
                  </div>

                  <div className="border border-[#EAECEF] dark:border-slate-800 rounded-xl overflow-hidden">
                    <table className="w-full text-left text-[12px]">
                      <thead className="bg-[#FAFAFB] dark:bg-slate-800/60 border-b border-[#EAECEF] dark:border-slate-800 text-[#666D7C] font-semibold">
                        <tr>
                          <th className="py-2 px-3">Period</th>
                          <th className="py-2 px-3 text-right">{primaryLabel}</th>
                          <th className="py-2 px-3 text-right">{secondaryLabel}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EAECEF] dark:divide-slate-800">
                        {activeLabels.map((lbl, idx) => (
                          <tr key={idx}>
                            <td className="py-2 px-3 font-medium text-[#14151A] dark:text-white">{lbl}</td>
                            <td className="py-2 px-3 text-right tabular-nums text-[#7C6AF2] font-semibold">{activePrimary[idx]}{unitSuffix}</td>
                            <td className="py-2 px-3 text-right tabular-nums text-[#D97706] font-semibold">{activeSecondary[idx] ?? 0}{unitSuffix}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : (
                <div className="space-y-3">
                  {statusMetrics.map((metric) => {
                    const pct = totalStatus > 0 ? Math.round((metric.value / totalStatus) * 100) : 0;
                    return (
                      <div key={metric.label} className="space-y-1">
                        <div className="flex items-center justify-between text-[13px]">
                          <span className="font-semibold text-[#14151A] dark:text-white flex items-center gap-2">
                            {metric.color && (
                              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: metric.color }} />
                            )}
                            {metric.label}
                          </span>
                          <span className="text-[#666D7C] tabular-nums font-medium">{metric.value} ({pct}%)</span>
                        </div>
                        <div className="h-2 rounded-full bg-[#F4F5F7] dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${pct}%`, backgroundColor: metric.color || '#7C6AF2' }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
