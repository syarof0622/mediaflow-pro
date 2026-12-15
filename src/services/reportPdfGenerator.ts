import { netScoreLabel, SENTIMENT_LABELS, type SentimentLabel } from '../lib/sentimentAnalysis';
import { jsPDF } from 'jspdf';
import type { ComprehensiveMediaReportPackage } from '../lib/mediaReportBuilder';

const PALETTE = {
  obsidian: [24, 24, 27] as const,
  violet: [124, 106, 242] as const,
  violetSoft: [244, 241, 254] as const,
  emerald: [22, 163, 74] as const,
  emeraldSoft: [220, 252, 231] as const,
  amber: [245, 158, 11] as const,
  amberSoft: [254, 243, 199] as const,
  rose: [220, 38, 38] as const,
  roseSoft: [254, 226, 226] as const,
  muted: [102, 109, 124] as const,
  subtle: [148, 155, 168] as const,
  surface: [248, 249, 251] as const,
  surfaceAlt: [250, 250, 251] as const,
  border: [234, 236, 239] as const,
  white: [255, 255, 255] as const,
};

const CHART_HEX = ['#7C6AF2', '#16A34A', '#F59E0B', '#EC4899', '#0EA5E9', '#DC2626', '#64748B', '#8B5CF6'];
const CHART_FONT_STACK = '"Google Sans", system-ui, -apple-system, sans-serif';

interface LoadedWebFonts {
  googleSansRegular: string | null;
  googleSansBold: string | null;
  ibmPlexMonoMedium: string | null;
}

let cachedWebFontsPromise: Promise<LoadedWebFonts> | null = null;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

async function fetchFontBase64(path: string): Promise<string | null> {
  try {
    const res = await fetch(path, { cache: 'force-cache' });
    if (!res.ok) return null;
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    // Guard against SPA HTML fallback if file is missing
    if (contentType.includes('text/html')) return null;
    const buffer = await res.arrayBuffer();
    if (buffer.byteLength < 1024) return null;
    const sig = new DataView(buffer).getUint32(0, false);
    // TrueType (\x00\x01\x00\x00) or OpenType ('OTTO' 0x4F54544F)
    if (sig !== 0x00010000 && sig !== 0x4f54544f) return null;
    return arrayBufferToBase64(buffer);
  } catch {
    return null;
  }
}

async function getEmbeddedWebFonts(): Promise<LoadedWebFonts> {
  if (!cachedWebFontsPromise) {
    cachedWebFontsPromise = (async () => {
      if (typeof document !== 'undefined' && document.fonts?.ready) {
        await document.fonts.ready.catch(() => {});
      }
      const [googleSansRegular, googleSansBold, ibmPlexMonoMedium] = await Promise.all([
        fetchFontBase64('/fonts/GoogleSans-Regular.ttf'),
        fetchFontBase64('/fonts/GoogleSans-Bold.ttf'),
        fetchFontBase64('/fonts/IBMPlexMono-Medium.ttf'),
      ]);
      return { googleSansRegular, googleSansBold, ibmPlexMonoMedium };
    })();
  }
  return cachedWebFontsPromise;
}

function fmtCompact(n: number): string {
  const num = Number(n || 0);
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return String(Math.round(num));
}

function fmtInt(n: number): string {
  return Math.round(Number(n || 0)).toLocaleString('id-ID');
}

function fmtShortDate(iso?: string | null): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
}

function createHiDpiCanvas(w: number, h: number, scale = 3): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = w * scale;
  canvas.height = h * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  return { canvas, ctx };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function renderReachComparisonChart(pkg: ComprehensiveMediaReportPackage): string {
  const w = 520;
  const h = 250;
  const { canvas, ctx } = createHiDpiCanvas(w, h);

  const items = pkg.engagementSummary.platformRows.length > 0
    ? pkg.engagementSummary.platformRows.map((p) => ({
        label: p.label.replace(' Tracker', ''),
        reach: p.reach,
        interactions: p.totalInteractions,
      }))
    : pkg.workflowSummary.byChannel.slice(0, 5).map((c) => ({
        label: c.label,
        reach: c.count,
        interactions: 0,
      }));

  // Legend
  ctx.font = `600 11px ${CHART_FONT_STACK}`;
  ctx.fillStyle = '#7C6AF2';
  drawRoundedRect(ctx, 26, 12, 10, 10, 3);
  ctx.fill();
  ctx.fillStyle = '#475569';
  ctx.fillText(
    pkg.engagementSummary.platformRows.length > 0 ? 'Reach / Views' : 'Deliverables',
    42,
    21
  );

  if (pkg.engagementSummary.platformRows.length > 0) {
    ctx.fillStyle = '#F59E0B';
    drawRoundedRect(ctx, 145, 12, 10, 10, 3);
    ctx.fill();
    ctx.fillStyle = '#475569';
    ctx.fillText('Engagements', 161, 21);
  }

  const padL = 50;
  const padR = 20;
  const padT = 38;
  const padB = 34;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const maxVal = Math.max(1, ...items.map((i) => Math.max(i.reach, i.interactions)));

  // Horizontal dashed gridlines
  ctx.font = `500 10px ${CHART_FONT_STACK}`;
  ctx.textAlign = 'right';
  for (let step = 0; step <= 4; step++) {
    const gy = padT + plotH - (step / 4) * plotH;
    const val = (maxVal * step) / 4;
    ctx.strokeStyle = '#EAECEF';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.setLineDash(step === 0 ? [] : [4, 4]);
    ctx.moveTo(padL, gy);
    ctx.lineTo(w - padR, gy);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#94A3B8';
    ctx.fillText(fmtCompact(val), padL - 8, gy + 3);
  }

  if (items.length === 0) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#94A3B8';
    ctx.font = `500 12px ${CHART_FONT_STACK}`;
    ctx.fillText('Belum ada data metrik sosial atau channel', w / 2, h / 2);
    return canvas.toDataURL('image/png');
  }

  const slotW = plotW / items.length;
  const barW = Math.min(26, slotW * 0.28);

  items.forEach((item, idx) => {
    const center = padL + idx * slotW + slotW / 2;
    const reachH = Math.max(item.reach > 0 ? 4 : 0, (item.reach / maxVal) * plotH);
    const interH = Math.max(item.interactions > 0 ? 4 : 0, (item.interactions / maxVal) * plotH);

    // Reach bar
    const rx = pkg.engagementSummary.platformRows.length > 0 ? center - barW - 3 : center - barW / 2;
    if (reachH > 0) {
      ctx.fillStyle = '#7C6AF2';
      drawRoundedRect(ctx, rx, padT + plotH - reachH, barW, reachH, 4);
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#475569';
      ctx.font = `600 9.5px ${CHART_FONT_STACK}`;
      ctx.fillText(fmtCompact(item.reach), rx + barW / 2, padT + plotH - reachH - 5);
    }

    // Engagements bar
    if (pkg.engagementSummary.platformRows.length > 0 && interH > 0) {
      const ix = center + 3;
      ctx.fillStyle = '#F59E0B';
      drawRoundedRect(ctx, ix, padT + plotH - interH, barW, interH, 4);
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#B45309';
      ctx.font = `600 9.5px ${CHART_FONT_STACK}`;
      ctx.fillText(fmtCompact(item.interactions), ix + barW / 2, padT + plotH - interH - 5);
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = '#334155';
    ctx.font = `600 10.5px ${CHART_FONT_STACK}`;
    ctx.fillText(item.label.slice(0, 12), center, padT + plotH + 18);
  });

  return canvas.toDataURL('image/png');
}

function renderStatusDonutChart(pkg: ComprehensiveMediaReportPackage): string {
  const w = 520;
  const h = 250;
  const { canvas, ctx } = createHiDpiCanvas(w, h);
  const items = pkg.workflowSummary.byStatus.slice(0, 7);
  const total = items.reduce((s, i) => s + i.count, 0);

  if (total === 0) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#94A3B8';
    ctx.font = `500 12px ${CHART_FONT_STACK}`;
    ctx.fillText('Belum ada data status konten pada periode ini', w / 2, h / 2);
    return canvas.toDataURL('image/png');
  }

  const cx = 130;
  const cy = 128;
  const outerR = 78;
  const innerR = 48;
  let angle = -Math.PI / 2;

  items.forEach((item, idx) => {
    const slice = (item.count / total) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + outerR * Math.cos(angle), cy + outerR * Math.sin(angle));
    ctx.arc(cx, cy, outerR, angle, angle + slice);
    ctx.arc(cx, cy, innerR, angle + slice, angle, true);
    ctx.closePath();
    ctx.fillStyle = CHART_HEX[idx % CHART_HEX.length];
    ctx.fill();
    angle += slice;
  });

  // Donut center metric
  ctx.textAlign = 'center';
  ctx.fillStyle = '#18181B';
  ctx.font = `700 22px ${CHART_FONT_STACK}`;
  ctx.fillText(String(total), cx, cy + 4);
  ctx.fillStyle = '#64748B';
  ctx.font = `600 10px ${CHART_FONT_STACK}`;
  ctx.fillText('TOTAL ITEMS', cx, cy + 20);

  // Legend on right
  ctx.textAlign = 'left';
  let ly = 44;
  items.forEach((item, idx) => {
    const pct = Math.round((item.count / total) * 100);
    ctx.fillStyle = CHART_HEX[idx % CHART_HEX.length];
    drawRoundedRect(ctx, 250, ly - 9, 11, 11, 3);
    ctx.fill();

    ctx.fillStyle = '#18181B';
    ctx.font = `600 11.5px ${CHART_FONT_STACK}`;
    ctx.fillText(item.label, 270, ly);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#475569';
    ctx.font = `700 11.5px ${CHART_FONT_STACK}`;
    ctx.fillText(`${item.count} (${pct}%)`, 495, ly);
    ctx.textAlign = 'left';
    ly += 27;
  });

  return canvas.toDataURL('image/png');
}

function renderVelocityChart(pkg: ComprehensiveMediaReportPackage): string {
  const w = 520;
  const h = 230;
  const { canvas, ctx } = createHiDpiCanvas(w, h);
  const items = pkg.workflowSummary.weeklyVelocity;
  const maxVal = Math.max(1, ...items.map((i) => Math.max(i.total, i.published)));

  ctx.font = `600 11px ${CHART_FONT_STACK}`;
  ctx.fillStyle = '#16A34A';
  drawRoundedRect(ctx, 26, 12, 10, 10, 3);
  ctx.fill();
  ctx.fillStyle = '#475569';
  ctx.fillText('Published', 42, 21);

  ctx.fillStyle = '#CBD5E1';
  drawRoundedRect(ctx, 120, 12, 10, 10, 3);
  ctx.fill();
  ctx.fillStyle = '#475569';
  ctx.fillText('Total Deliverables', 136, 21);

  const padL = 42;
  const padR = 20;
  const padT = 36;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  for (let step = 0; step <= 4; step++) {
    const gy = padT + plotH - (step / 4) * plotH;
    ctx.strokeStyle = '#EAECEF';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.setLineDash(step === 0 ? [] : [4, 4]);
    ctx.moveTo(padL, gy);
    ctx.lineTo(w - padR, gy);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#94A3B8';
    ctx.font = `500 10px ${CHART_FONT_STACK}`;
    ctx.fillText(String(Math.round((maxVal * step) / 4)), padL - 8, gy + 3);
  }

  const slotW = plotW / items.length;
  const barW = 16;

  items.forEach((item, idx) => {
    const cx = padL + idx * slotW + slotW / 2;
    const totalH = item.total > 0 ? Math.max(4, (item.total / maxVal) * plotH) : 0;
    const pubH = item.published > 0 ? Math.max(4, (item.published / maxVal) * plotH) : 0;

    if (totalH > 0) {
      ctx.fillStyle = '#CBD5E1';
      drawRoundedRect(ctx, cx - barW - 2, padT + plotH - totalH, barW, totalH, 3);
      ctx.fill();
    }
    if (pubH > 0) {
      ctx.fillStyle = '#16A34A';
      drawRoundedRect(ctx, cx + 2, padT + plotH - pubH, barW, pubH, 3);
      ctx.fill();
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = '#334155';
    ctx.font = `600 10.5px ${CHART_FONT_STACK}`;
    ctx.fillText(item.label, cx, padT + plotH + 17);
  });

  return canvas.toDataURL('image/png');
}

function renderCampaignProgressChart(pkg: ComprehensiveMediaReportPackage): string {
  const w = 520;
  const h = 230;
  const { canvas, ctx } = createHiDpiCanvas(w, h);
  const items = pkg.campaigns.slice(0, 5);

  if (items.length === 0) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#94A3B8';
    ctx.font = `500 12px ${CHART_FONT_STACK}`;
    ctx.fillText('Belum ada campaign untuk filter ini', w / 2, h / 2);
    return canvas.toDataURL('image/png');
  }

  let y = 26;
  items.forEach((camp, idx) => {
    const pct = Math.max(0, Math.min(100, camp.progress));
    ctx.textAlign = 'left';
    ctx.fillStyle = '#18181B';
    ctx.font = `600 11.5px ${CHART_FONT_STACK}`;
    const title = camp.name.length > 42 ? `${camp.name.slice(0, 40)}…` : camp.name;
    ctx.fillText(title, 22, y);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#7C6AF2';
    ctx.font = `700 11.5px ${CHART_FONT_STACK}`;
    ctx.fillText(`${pct}% (${camp.publishedCount}/${camp.deliverablesCount})`, w - 22, y);

    // Track
    ctx.fillStyle = '#F1F5F9';
    drawRoundedRect(ctx, 22, y + 7, w - 44, 10, 5);
    ctx.fill();

    // Fill
    if (pct > 0) {
      ctx.fillStyle = CHART_HEX[idx % CHART_HEX.length];
      drawRoundedRect(ctx, 22, y + 7, Math.max(10, ((w - 44) * pct) / 100), 10, 5);
      ctx.fill();
    }

    y += 40;
  });

  return canvas.toDataURL('image/png');
}

export async function generateMediaReportPdfBlob(pkg: ComprehensiveMediaReportPackage): Promise<Blob> {
  const fonts = await getEmbeddedWebFonts();
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });

  let bodyFont = 'helvetica';
  if (fonts.googleSansRegular) {
    doc.addFileToVFS('GoogleSans-Regular.ttf', fonts.googleSansRegular);
    doc.addFont('GoogleSans-Regular.ttf', 'GoogleSans', 'normal');
    bodyFont = 'GoogleSans';
    if (fonts.googleSansBold) {
      doc.addFileToVFS('GoogleSans-Bold.ttf', fonts.googleSansBold);
      doc.addFont('GoogleSans-Bold.ttf', 'GoogleSans', 'bold');
    } else {
      doc.addFont('GoogleSans-Regular.ttf', 'GoogleSans', 'bold');
    }
  }

  let monoFont = bodyFont;
  if (fonts.ibmPlexMonoMedium) {
    doc.addFileToVFS('IBMPlexMono-Medium.ttf', fonts.ibmPlexMonoMedium);
    doc.addFont('IBMPlexMono-Medium.ttf', 'IBMPlexMono', 'normal');
    monoFont = 'IBMPlexMono';
  }

  doc.setFont(bodyFont, 'normal');

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentW = pageW - margin * 2;
  let y = 14;

  const setFill = (rgb: readonly [number, number, number]) => doc.setFillColor(rgb[0], rgb[1], rgb[2]);
  const setDraw = (rgb: readonly [number, number, number]) => doc.setDrawColor(rgb[0], rgb[1], rgb[2]);
  const setText = (rgb: readonly [number, number, number]) => doc.setTextColor(rgb[0], rgb[1], rgb[2]);
  const setBodyFont = (style: 'normal' | 'bold' = 'normal') => doc.setFont(bodyFont, style);
  const setMonoFont = () => doc.setFont(monoFont, 'normal');

  const drawRunningHeader = () => {
    setFill(PALETTE.white);
    doc.rect(0, 0, pageW, 13, 'F');
    setDraw(PALETTE.border);
    doc.setLineWidth(0.2);
    doc.line(margin, 12.5, pageW - margin, 12.5);

    setBodyFont('bold');
    doc.setFontSize(8.5);
    setText(PALETTE.obsidian);
    doc.text(`${pkg.workspace.name} — ${pkg.reportTitle}`, margin, 8.5);

    setBodyFont('normal');
    doc.setFontSize(8);
    setText(PALETTE.muted);
    doc.text(`${pkg.periodLabel} • ${pkg.selectedUsersLabel}`, pageW - margin, 8.5, { align: 'right' });
  };

  const ensureSpace = (neededMm: number): boolean => {
    if (y + neededMm <= pageH - 16) return false;
    doc.addPage();
    drawRunningHeader();
    y = 18;
    return true;
  };

  const drawSectionTitle = (title: string, subtitle?: string, minFollowingHeightMm = 26) => {
    ensureSpace(minFollowingHeightMm);
    setFill(PALETTE.violet);
    doc.roundedRect(margin, y + 0.5, 2.2, 4.5, 0.8, 0.8, 'F');
    setBodyFont('bold');
    doc.setFontSize(11);
    setText(PALETTE.obsidian);
    doc.text(title, margin + 4.5, y + 4);
    if (subtitle) {
      setBodyFont('normal');
      doc.setFontSize(8);
      setText(PALETTE.muted);
      doc.text(subtitle, pageW - margin, y + 4, { align: 'right' });
    }
    y += 7.5;
  };

  const drawTable = (
    headers: Array<{ label: string; width: number; align?: 'left' | 'right' | 'center' }>,
    rows: Array<string[]>,
    emptyMessage: string
  ) => {
    if (rows.length === 0) {
      ensureSpace(12);
      setFill(PALETTE.surface);
      setDraw(PALETTE.border);
      doc.roundedRect(margin, y, contentW, 10, 2, 2, 'FD');
      setBodyFont('normal');
      doc.setFontSize(8.5);
      setText(PALETTE.subtle);
      doc.text(emptyMessage, pageW / 2, y + 6.2, { align: 'center' });
      y += 13;
      return;
    }

    const drawHeaderRow = () => {
      setFill(PALETTE.obsidian);
      doc.roundedRect(margin, y, contentW, 7.2, 1.5, 1.5, 'F');
      setBodyFont('bold');
      doc.setFontSize(7.4);
      setText(PALETTE.white);
      let x = margin + 2;
      for (const h of headers) {
        const tx = h.align === 'right' ? x + h.width - 2.5 : h.align === 'center' ? x + h.width / 2 : x;
        doc.text(h.label, tx, y + 4.8, { align: h.align || 'left' });
        x += h.width;
      }
      y += 7.4;
    };

    ensureSpace(16);
    drawHeaderRow();

    rows.forEach((row, rIdx) => {
      setBodyFont('normal');
      doc.setFontSize(7.6);
      const wrappedCells = row.map((val, cIdx) =>
        doc.splitTextToSize(String(val ?? '-'), Math.max(8, headers[cIdx].width - 3))
      );
      const maxLines = Math.max(1, ...wrappedCells.map((lines) => lines.length));
      const rowH = Math.max(6.2, maxLines * 3.6 + 2.4);

      if (ensureSpace(rowH + 2)) {
        drawHeaderRow();
      }

      if (rIdx % 2 === 1) {
        setFill(PALETTE.surfaceAlt);
        doc.rect(margin, y, contentW, rowH, 'F');
      }
      setDraw(PALETTE.border);
      doc.setLineWidth(0.15);
      doc.line(margin, y + rowH, pageW - margin, y + rowH);

      setBodyFont('normal');
      doc.setFontSize(7.6);
      setText(PALETTE.obsidian);

      let x = margin + 2;
      wrappedCells.forEach((lines, cIdx) => {
        const col = headers[cIdx];
        const tx = col.align === 'right' ? x + col.width - 2.5 : col.align === 'center' ? x + col.width / 2 : x;
        doc.text(lines, tx, y + 4.1, { align: col.align || 'left' });
        x += col.width;
      });

      y += rowH;
    });

    y += 5;
  };

  // ── PAGE 1: WEBSITE-STYLE EXECUTIVE HEADER BANNER ────────────────────────────
  setFill(PALETTE.surface);
  setDraw(PALETTE.border);
  doc.setLineWidth(0.35);
  doc.roundedRect(margin, y, contentW, 28, 3, 3, 'FD');

  // Accent bar left edge
  setFill(PALETTE.violet);
  doc.roundedRect(margin, y, 2.5, 28, 1.2, 1.2, 'F');

  // Workspace pill
  setFill(PALETTE.violetSoft);
  doc.roundedRect(margin + 6.5, y + 4.5, 42, 5.2, 2, 2, 'F');
  setBodyFont('bold');
  doc.setFontSize(6.8);
  setText(PALETTE.violet);
  doc.text('MEDIAFLOW PRO REPORT', margin + 8.5, y + 8);

  setBodyFont('bold');
  doc.setFontSize(14.5);
  setText(PALETTE.obsidian);
  doc.text(pkg.reportTitle, margin + 6.5, y + 15.2);

  setBodyFont('normal');
  doc.setFontSize(8.2);
  setText(PALETTE.muted);
  const metaLine = `${pkg.workspace.name}  •  Periode: ${pkg.periodLabel}  •  User/PIC: ${pkg.selectedUsersLabel}`;
  doc.text(doc.splitTextToSize(metaLine, contentW - 48), margin + 6.5, y + 20.5);

  doc.setFontSize(7.5);
  setText(PALETTE.subtle);
  doc.text(`Dibuat oleh ${pkg.generatedBy.name} • ${fmtShortDate(pkg.generatedAt)}`, pageW - margin - 4, y + 7.9, {
    align: 'right',
  });

  y += 33;

  // ── EXECUTIVE BENTO KPI CARDS (2 ROWS x 4 CARDS) ─────────────────────────────
  const drawKpiRow = (
    cards: Array<{ title: string; value: string; sub: string; accent: readonly [number, number, number] }>
  ) => {
    const gap = 3;
    const cardW = (contentW - gap * 3) / 4;
    const cardH = 19;
    ensureSpace(cardH + 3);

    cards.forEach((c, idx) => {
      const cx = margin + idx * (cardW + gap);
      setFill(PALETTE.white);
      setDraw(PALETTE.border);
      doc.setLineWidth(0.25);
      doc.roundedRect(cx, y, cardW, cardH, 2.5, 2.5, 'FD');

      setFill(c.accent);
      doc.circle(cx + 4.2, y + 4.8, 1.1, 'F');

      setBodyFont('bold');
      doc.setFontSize(7);
      setText(PALETTE.muted);
      doc.text(c.title.toUpperCase(), cx + 6.8, y + 5.6);

      setBodyFont('bold');
      doc.setFontSize(13.5);
      setText(PALETTE.obsidian);
      doc.text(c.value, cx + 4, y + 12.2);

      setBodyFont('normal');
      doc.setFontSize(7);
      setText(PALETTE.subtle);
      const subLines = doc.splitTextToSize(c.sub, cardW - 8);
      doc.text(subLines[0] || '', cx + 4, y + 16.5);
    });

    y += cardH + 3.5;
  };

  const wf = pkg.workflowSummary;
  const eng = pkg.engagementSummary;

  drawKpiRow([
    {
      title: 'Deliverables',
      value: fmtInt(wf.totalTasks),
      sub: `${wf.publishedTasks} published • ${wf.inProgressTasks} active`,
      accent: PALETTE.violet,
    },
    {
      title: 'On-Time SLA',
      value: `${wf.onTimeRatePct}%`,
      sub: `${wf.overdueTasks} overdue • ${wf.pendingReviewTasks} review`,
      accent: wf.overdueTasks === 0 ? PALETTE.emerald : PALETTE.rose,
    },
    {
      title: 'Reach & Views',
      value: fmtCompact(eng.totalReach),
      sub: `${fmtCompact(eng.totalViews)} views • ${eng.postsCount} posts`,
      accent: PALETTE.violet,
    },
    {
      title: 'Engagement Rate',
      value: `${eng.weightedErPct.toFixed(2)}%`,
      sub: `${fmtCompact(eng.totalInteractions)} inter. • ${fmtCompact(eng.totalAudience)} aud.`,
      accent: PALETTE.emerald,
    },
  ]);

  if (pkg.includeSections.socialEngagement) {
    drawKpiRow([
      {
        title: 'Total Likes',
        value: fmtCompact(eng.totalLikes),
        sub: `${fmtInt(eng.totalLikes)} likes`,
        accent: PALETTE.rose,
      },
      {
        title: 'Comments',
        value: fmtCompact(eng.totalComments),
        sub: `${eng.sentimentSummary.positive} positive sentiment`,
        accent: PALETTE.amber,
      },
      {
        title: 'Shares & Saves',
        value: fmtCompact(eng.totalShares + eng.totalSaves),
        sub: `${fmtCompact(eng.totalShares)} shares • ${fmtCompact(eng.totalSaves)} saves`,
        accent: PALETTE.violet,
      },
      {
        title: 'Link Clicks',
        value: fmtCompact(eng.totalClicks),
        sub: eng.websiteLive ? `${eng.websiteLive.totalPageviews} web views` : `${wf.activeCampaignsCount} active campaigns`,
        accent: PALETTE.emerald,
      },
    ]);
  }

  y += 2;

  // ── 2x2 VISUAL CHARTS GRID ───────────────────────────────────────────────────
  if (pkg.includeSections.overviewCharts) {
    drawSectionTitle('Visual Analytics & Performance Charts', pkg.periodLabel, 60);

    const chartW = (contentW - 4) / 2;
    const chartH = 44;

    const renderChartCard = (
      x: number,
      topY: number,
      title: string,
      imgData: string
    ) => {
      setFill(PALETTE.white);
      setDraw(PALETTE.border);
      doc.setLineWidth(0.25);
      doc.roundedRect(x, topY, chartW, chartH + 8, 2.5, 2.5, 'FD');

      setBodyFont('bold');
      doc.setFontSize(8.2);
      setText(PALETTE.obsidian);
      doc.text(title, x + 3.5, topY + 5);
      doc.addImage(imgData, 'PNG', x + 1.5, topY + 6.5, chartW - 3, chartH);
    };

    ensureSpace(chartH + 12);
    const reachImg = renderReachComparisonChart(pkg);
    const donutImg = renderStatusDonutChart(pkg);
    renderChartCard(margin, y, 'Channel Reach vs. Engagements', reachImg);
    renderChartCard(margin + chartW + 4, y, 'Content Status Distribution', donutImg);
    y += chartH + 11;

    ensureSpace(chartH + 12);
    const velImg = renderVelocityChart(pkg);
    const campImg = renderCampaignProgressChart(pkg);
    renderChartCard(margin, y, 'Publication Velocity (Mon – Sun)', velImg);
    renderChartCard(margin + chartW + 4, y, 'Campaign Completion Progress (%)', campImg);
    y += chartH + 12;
  }

  // ── SOCIAL MEDIA & WEBSITE ENGAGEMENT BREAKDOWN ──────────────────────────────
  if (pkg.includeSections.socialEngagement) {
    drawSectionTitle('Social Media & Website Engagement Summary', `${eng.postsCount} synced posts`);
    drawTable(
      [
        { label: 'Platform', width: 25 },
        { label: 'Account', width: 32 },
        { label: 'Followers', width: 17, align: 'right' },
        { label: 'Posts', width: 12, align: 'right' },
        { label: 'Reach', width: 18, align: 'right' },
        { label: 'Likes', width: 16, align: 'right' },
        { label: 'Comm.', width: 15, align: 'right' },
        { label: 'Shr/Sv', width: 17, align: 'right' },
        { label: 'Clicks', width: 14, align: 'right' },
        { label: 'ER %', width: 16, align: 'right' },
      ],
      eng.platformRows.map((p) => [
        p.label,
        p.handle !== '-' ? `${p.accountName} (${p.handle})` : p.accountName,
        fmtCompact(p.followers),
        fmtInt(p.postsCount),
        fmtCompact(p.reach),
        fmtCompact(p.likes),
        fmtCompact(p.comments),
        fmtCompact(p.shares + p.saves),
        fmtCompact(p.clicks),
        `${p.weightedErPct.toFixed(2)}%`,
      ]),
      'Belum ada koneksi atau metrik sosial media pada filter ini.'
    );

    if (eng.websiteLive) {
      const trackerHeading = `Built-in Website Tracker (${eng.websiteLive.url || 'Connected'})`;
      const trackerMetrics = `Active Visitors: ${eng.websiteLive.activeVisitors}  •  Unique Visitors: ${fmtInt(eng.websiteLive.uniqueVisitors)}  •  Total Pageviews: ${fmtInt(eng.websiteLive.totalPageviews)}  •  Status: ${eng.websiteLive.status}${typeof eng.websiteLive.latencyMs === 'number' ? ` (${eng.websiteLive.latencyMs}ms)` : ''}`;
      setBodyFont('normal');
      doc.setFontSize(7.8);
      const wrappedTracker = doc.splitTextToSize(trackerMetrics, contentW - 8);
      const boxH = 10.5 + (wrappedTracker.length - 1) * 3.8;

      ensureSpace(boxH + 4);
      setFill(PALETTE.surface);
      setDraw(PALETTE.border);
      doc.roundedRect(margin, y, contentW, boxH, 2, 2, 'FD');

      setBodyFont('bold');
      doc.setFontSize(8);
      setText(PALETTE.obsidian);
      doc.text(trackerHeading, margin + 4, y + 5.2);

      setBodyFont('normal');
      doc.setFontSize(7.6);
      setText(PALETTE.muted);
      doc.text(wrappedTracker, margin + 4, y + 9.2);
      y += boxH + 4.5;
    }

    if (pkg.socialPosts.length > 0) {
      drawSectionTitle('Top Content & Engagement Performance', `Showing top ${Math.min(20, pkg.socialPosts.length)} posts`);
      drawTable(
        [
          { label: 'Content Title', width: 58 },
          { label: 'Platform', width: 22 },
          { label: 'Format', width: 18 },
          { label: 'Views', width: 18, align: 'right' },
          { label: 'Reach', width: 18, align: 'right' },
          { label: 'Likes', width: 16, align: 'right' },
          { label: 'Comm.', width: 16, align: 'right' },
          { label: 'ER %', width: 16, align: 'right' },
        ],
        pkg.socialPosts.slice(0, 20).map((p) => [
          p.title,
          p.platformLabel,
          p.format,
          fmtCompact(p.views),
          fmtCompact(p.reach),
          fmtCompact(p.likes),
          fmtCompact(p.comments),
          `${p.engagementRatePct.toFixed(2)}%`,
        ]),
        'Belum ada postingan metrik sosial.'
      );
    }
  }

  // ── TEAM / PIC WORKLOAD TABLE ────────────────────────────────────────────────
  if (pkg.includeSections.teamWorkload) {
    drawSectionTitle('Team & PIC Workload Performance', pkg.selectedUsersLabel);
    drawTable(
      [
        { label: 'Nama / PIC', width: 46 },
        { label: 'Role', width: 26 },
        { label: 'Total Tasks', width: 22, align: 'right' },
        { label: 'Published', width: 22, align: 'right' },
        { label: 'In Progress', width: 22, align: 'right' },
        { label: 'Overdue', width: 20, align: 'right' },
        { label: 'Completion', width: 24, align: 'right' },
      ],
      pkg.teamWorkload.map((m) => [
        m.personName,
        m.personRole || 'member',
        fmtInt(m.totalTasks),
        fmtInt(m.publishedTasks),
        fmtInt(m.inProgressTasks),
        fmtInt(m.overdueTasks),
        `${m.completionRatePct}%`,
      ]),
      'Tidak ada data beban kerja tim pada filter ini.'
    );
  }

  // ── CAMPAIGNS BREAKDOWN ──────────────────────────────────────────────────────
  if (pkg.includeSections.campaigns) {
    drawSectionTitle('Campaign Performance Breakdown', `${pkg.campaigns.length} campaigns`);
    drawTable(
      [
        { label: 'Campaign Name', width: 60 },
        { label: 'Status', width: 26 },
        { label: 'Health', width: 24 },
        { label: 'Progress', width: 20, align: 'right' },
        { label: 'Tasks', width: 18, align: 'right' },
        { label: 'Published', width: 18, align: 'right' },
        { label: 'Overdue', width: 16, align: 'right' },
      ],
      pkg.campaigns.map((c) => [
        c.name,
        c.status,
        c.health,
        `${c.progress}%`,
        fmtInt(c.deliverablesCount),
        fmtInt(c.publishedCount),
        fmtInt(c.overdueCount),
      ]),
      'Tidak ada campaign yang cocok dengan filter.'
    );
  }

  // ── DETAILED TASK DELIVERABLES REGISTER ──────────────────────────────────────
  if (pkg.includeSections.tasksDetail) {
    drawSectionTitle('Detailed Deliverables & Content Schedule', `${pkg.tasks.length} items`);
    drawTable(
      [
        { label: 'Deliverable Title', width: 48 },
        { label: 'Campaign', width: 32 },
        { label: 'PIC / Owner', width: 26 },
        { label: 'Channel', width: 20 },
        { label: 'Status', width: 20 },
        { label: 'Priority', width: 16 },
        { label: 'Due Date', width: 20, align: 'right' },
      ],
      pkg.tasks.map((t) => [
        t.taskName,
        t.campaignName,
        t.workOwner,
        t.channel,
        t.status,
        t.priority,
        fmtShortDate(t.dueDate),
      ]),
      'Tidak ada deliverable yang cocok dengan filter.'
    );
  }

  // ── SENTIMENT ANALYSIS (same numbers as the Audience & Mentions panel) ───────
  if (pkg.includeSections.audienceMentions && pkg.mentions.length > 0) {
    const sa = pkg.sentimentAnalysis;
    const order: SentimentLabel[] = ['positive', 'neutral', 'question', 'negative', 'spam'];
    const pctOf = (n: number, d: number) => (d > 0 ? `${((n / d) * 100).toFixed(1)}%` : '0%');
    drawSectionTitle(
      'Sentiment Analysis',
      `${sa.total} komentar • skor bersih ${sa.netScore > 0 ? '+' : ''}${sa.netScore} (${netScoreLabel(sa.netScore, sa.analyzed)})`
    );
    drawTable(
      [
        { label: 'Sentimen', width: 102 },
        { label: 'Jumlah', width: 40, align: 'right' },
        { label: '% komentar', width: 40, align: 'right' },
      ],
      order.map((k) => [SENTIMENT_LABELS[k], String(sa.counts[k]), pctOf(sa.counts[k], sa.total)]),
      'Belum ada komentar.'
    );

    const kwRows = Math.max(sa.topPositive.length, sa.topNegative.length);
    if (kwRows > 0) {
      drawSectionTitle('Kata Kunci Pendorong Sentimen', 'Kata yang paling sering memicu skor positif / negatif', 18);
      drawTable(
        [
          { label: 'Kata positif', width: 62 },
          { label: 'Muncul', width: 29, align: 'right' },
          { label: 'Kata keluhan / negatif', width: 62 },
          { label: 'Muncul', width: 29, align: 'right' },
        ],
        Array.from({ length: kwRows }, (_, i) => [
          sa.topPositive[i]?.word ?? '',
          sa.topPositive[i] ? String(sa.topPositive[i].count) : '',
          sa.topNegative[i]?.word ?? '',
          sa.topNegative[i] ? String(sa.topNegative[i].count) : '',
        ]),
        ''
      );
    }

    if (sa.byPost.length > 0) {
      drawSectionTitle('Sentimen per Konten', 'Konten paling banyak dikomentari', 18);
      drawTable(
        [
          { label: 'Konten', width: 78 },
          { label: 'Komentar', width: 20, align: 'right' },
          { label: 'Positif', width: 18, align: 'right' },
          { label: 'Netral', width: 18, align: 'right' },
          { label: 'Tanya', width: 18, align: 'right' },
          { label: 'Negatif', width: 16, align: 'right' },
          { label: 'Net', width: 14, align: 'right' },
        ],
        sa.byPost.map((p) => [
          p.title,
          String(p.total),
          String(p.counts.positive),
          String(p.counts.neutral),
          String(p.counts.question),
          String(p.counts.negative),
          `${p.net > 0 ? '+' : ''}${p.net}`,
        ]),
        ''
      );
    }

    if (sa.trend.length > 0) {
      drawSectionTitle('Tren Komentar', sa.trendUnit === 'day' ? 'Per hari' : 'Per minggu (mulai Senin)', 18);
      drawTable(
        [
          { label: 'Periode mulai', width: 46 },
          { label: 'Komentar', width: 24, align: 'right' },
          { label: 'Positif', width: 22, align: 'right' },
          { label: 'Netral', width: 22, align: 'right' },
          { label: 'Tanya', width: 22, align: 'right' },
          { label: 'Negatif', width: 22, align: 'right' },
          { label: 'Spam', width: 24, align: 'right' },
        ],
        sa.trend.map((b) => [
          fmtShortDate(b.start),
          String(b.total),
          String(b.counts.positive),
          String(b.counts.neutral),
          String(b.counts.question),
          String(b.counts.negative),
          String(b.counts.spam),
        ]),
        ''
      );
    }

    if (pkg.syncCoverage.length > 0) {
      drawSectionTitle('Kelengkapan Data Sinkronisasi', 'Seluruh postingan, komentar & balasan dibaca bertahap', 18);
      drawTable(
        [
          { label: 'Platform', width: 34 },
          { label: 'Postingan', width: 26, align: 'right' },
          { label: 'Di akun', width: 24, align: 'right' },
          { label: 'Komentar', width: 28, align: 'right' },
          { label: 'Menunggu', width: 26, align: 'right' },
          { label: 'Status', width: 44 },
        ],
        pkg.syncCoverage.map((c) => [
          c.label,
          String(c.postsStored),
          c.postsOnAccount === null ? '-' : String(c.postsOnAccount),
          String(c.commentsStored),
          String(c.commentsPending),
          c.complete ? 'Lengkap' : 'Masih berjalan',
        ]),
        ''
      );
    }

    const shown = Math.min(30, pkg.mentions.length);
    drawSectionTitle(
      'Audience Mentions & Comments',
      pkg.mentions.length > shown
        ? `Menampilkan ${shown} dari ${pkg.mentions.length} komentar (daftar lengkap ada di export Excel / JSON)`
        : `${pkg.mentions.length} komentar`
    );
    drawTable(
      [
        { label: 'Platform', width: 22 },
        { label: 'Author', width: 28 },
        { label: 'Comment', width: 84 },
        { label: 'Sentiment', width: 24 },
        { label: 'Date', width: 24, align: 'right' },
      ],
      pkg.mentions.slice(0, shown).map((m, i) => [
        m.platform,
        m.author_handle,
        m.comment_text,
        SENTIMENT_LABELS[pkg.mentionAnalysis[i].label],
        fmtShortDate(m.commented_at),
      ]),
      'Belum ada komentar audiens.'
    );
  }

  // ── FOOTER ON ALL PAGES ──────────────────────────────────────────────────────
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    setDraw(PALETTE.border);
    doc.setLineWidth(0.2);
    doc.line(margin, pageH - 11.5, pageW - margin, pageH - 11.5);

    setMonoFont();
    doc.setFontSize(7.2);
    setText(PALETTE.subtle);
    const footerFilterLines = doc.splitTextToSize(pkg.appliedFiltersSummary, contentW - 26);
    doc.text(footerFilterLines[0] || '', margin, pageH - 6.8);
    setBodyFont('normal');
    doc.setFontSize(7.5);
    doc.text(`Page ${p} of ${totalPages}`, pageW - margin, pageH - 6.8, { align: 'right' });
  }

  return doc.output('blob');
}
