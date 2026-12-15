import { netScoreLabel, SENTIMENT_LABELS, type SentimentLabel } from '../lib/sentimentAnalysis';
import ExcelJS from 'exceljs';
import type { ComprehensiveMediaReportPackage } from '../lib/mediaReportBuilder';

function safeText(val: unknown): string {
  const s = String(val ?? '');
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

function fmtDateStr(iso?: string | null): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toISOString().slice(0, 10);
}

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFEAECEF' } },
  left: { style: 'thin', color: { argb: 'FFEAECEF' } },
  bottom: { style: 'thin', color: { argb: 'FFEAECEF' } },
  right: { style: 'thin', color: { argb: 'FFEAECEF' } },
};

function styleHeaderRow(row: ExcelJS.Row, colCount: number, bgArgb = 'FF18181B') {
  row.height = 24;
  for (let c = 1; c <= colCount; c++) {
    const cell = row.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgArgb } };
    cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' }, name: 'Calibri' };
    cell.alignment = { vertical: 'middle', horizontal: cell.alignment?.horizontal || 'left', wrapText: true };
    cell.border = THIN_BORDER;
  }
}

function styleDataRow(row: ExcelJS.Row, colCount: number, isEven: boolean, numericCols: number[] = [], percentCols: number[] = []) {
  row.height = 20;
  for (let c = 1; c <= colCount; c++) {
    const cell = row.getCell(c);
    if (isEven) {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8F9FB' } };
    }
    cell.font = { size: 10, color: { argb: 'FF14151A' }, name: 'Calibri' };
    cell.border = THIN_BORDER;
    if (percentCols.includes(c)) {
      cell.numFmt = '0.00"%"';
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
    } else if (numericCols.includes(c)) {
      cell.numFmt = '#,##0';
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
    } else {
      cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    }
  }
}

function styleTotalRow(row: ExcelJS.Row, colCount: number, numericCols: number[] = [], percentCols: number[] = []) {
  row.height = 22;
  for (let c = 1; c <= colCount; c++) {
    const cell = row.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF4F1FE' } };
    cell.font = { bold: true, size: 10, color: { argb: 'FF18181B' }, name: 'Calibri' };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF7C6AF2' } },
      bottom: { style: 'medium', color: { argb: 'FF7C6AF2' } },
      left: { style: 'thin', color: { argb: 'FFEAECEF' } },
      right: { style: 'thin', color: { argb: 'FFEAECEF' } },
    };
    if (percentCols.includes(c)) {
      cell.numFmt = '0.00"%"';
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
    } else if (numericCols.includes(c)) {
      cell.numFmt = '#,##0';
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
    } else {
      cell.alignment = { vertical: 'middle', horizontal: 'left' };
    }
  }
}

function applyBadgeColor(cell: ExcelJS.Cell, value: string) {
  const lower = (value || '').toLowerCase();
  if (['published', 'approved', 'on track', 'connected', 'positive'].includes(lower)) {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } };
    cell.font = { bold: true, size: 10, color: { argb: 'FF15803D' }, name: 'Calibri' };
  } else if (['in review', 'review requested', 'needs revision', 'at risk', 'question', 'csv_only'].includes(lower)) {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
    cell.font = { bold: true, size: 10, color: { argb: 'FFB45309' }, name: 'Calibri' };
  } else if (['high', 'urgent', 'overdue', 'off track', 'error', 'needs_action', 'negative'].includes(lower)) {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
    cell.font = { bold: true, size: 10, color: { argb: 'FFDC2626' }, name: 'Calibri' };
  }
}

function autoFitColumns(sheet: ExcelJS.Worksheet, minW = 12, maxW = 46) {
  sheet.columns.forEach((col) => {
    let longest = minW;
    col.eachCell?.({ includeEmpty: false }, (cell) => {
      const val = cell.value;
      const text = typeof val === 'object' && val !== null ? JSON.stringify(val) : String(val ?? '');
      const lines = text.split('\n');
      for (const l of lines) {
        if (l.length + 3 > longest) longest = l.length + 3;
      }
    });
    col.width = Math.min(maxW, Math.max(minW, longest));
  });
}

function addSheetTitleBanner(
  sheet: ExcelJS.Worksheet,
  title: string,
  subtitle: string,
  colSpan: number
) {
  const titleRow = sheet.addRow([safeText(title)]);
  titleRow.height = 28;
  sheet.mergeCells(1, 1, 1, Math.max(colSpan, 4));
  const titleCell = titleRow.getCell(1);
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF7C6AF2' } };
  titleCell.font = { bold: true, size: 14, color: { argb: 'FFFFFFFF' }, name: 'Calibri' };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  const subRow = sheet.addRow([safeText(subtitle)]);
  subRow.height = 20;
  sheet.mergeCells(2, 1, 2, Math.max(colSpan, 4));
  const subCell = subRow.getCell(1);
  subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF4F1FE' } };
  subCell.font = { size: 10, color: { argb: 'FF475569' }, name: 'Calibri' };
  subCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  sheet.addRow([]);
}

export async function generateMediaReportExcelBlob(pkg: ComprehensiveMediaReportPackage): Promise<Blob> {
  const wb = new ExcelJS.Workbook();
  wb.creator = pkg.generatedBy.name || 'MediaFlow Pro';
  wb.created = new Date(pkg.generatedAt);

  const wf = pkg.workflowSummary;
  const eng = pkg.engagementSummary;

  // ── SHEET 1: EXECUTIVE SUMMARY ───────────────────────────────────────────────
  const summarySheet = wb.addWorksheet('Executive Summary');
  addSheetTitleBanner(
    summarySheet,
    `${pkg.workspace.name} — ${pkg.reportTitle}`,
    `Periode: ${pkg.periodLabel} | User/PIC: ${pkg.selectedUsersLabel} | Dibuat: ${fmtDateStr(pkg.generatedAt)} oleh ${pkg.generatedBy.name}`,
    5
  );

  // Workflow & Engagement Summary Table
  const kpiHeader = summarySheet.addRow(['Kategori', 'Metrik Utama', 'Nilai', 'Satuan / Keterangan', 'Catatan']);
  styleHeaderRow(kpiHeader, 5);

  const kpiRows: Array<[string, string, number | string, string, string, 'int' | 'pct' | 'text']> = [
    ['Workflow', 'Total Deliverables', wf.totalTasks, 'tasks', `${wf.inProgressTasks} sedang berjalan`, 'int'],
    ['Workflow', 'Published Deliverables', wf.publishedTasks, 'tasks', `${wf.completionRatePct}% completion rate`, 'int'],
    ['Workflow', 'Pending Review', wf.pendingReviewTasks, 'tasks', 'Menunggu persetujuan', 'int'],
    ['Workflow', 'Overdue Tasks', wf.overdueTasks, 'tasks', `On-Time SLA: ${wf.onTimeRatePct}%`, 'int'],
    ['Workflow', 'On-Time SLA Rate', wf.onTimeRatePct, '%', 'Target >= 90%', 'pct'],
    ['Workflow', 'Active Campaigns', wf.activeCampaignsCount, 'campaigns', `Total ${pkg.campaigns.length} campaign`, 'int'],
    ['Engagement', 'Total Audience / Followers', eng.totalAudience, 'followers', 'Gabungan channel aktif', 'int'],
    ['Engagement', 'Total Reach', eng.totalReach, 'reach', `${eng.postsCount} konten terukur`, 'int'],
    ['Engagement', 'Total Views', eng.totalViews, 'views', 'Video & postingan', 'int'],
    ['Engagement', 'Total Interactions', eng.totalInteractions, 'interactions', 'Likes + Comments + Shares + Saves', 'int'],
    ['Engagement', 'Likes', eng.totalLikes, 'likes', '', 'int'],
    ['Engagement', 'Comments', eng.totalComments, 'comments', `${eng.sentimentSummary.positive} positif`, 'int'],
    ['Engagement', 'Shares', eng.totalShares, 'shares', '', 'int'],
    ['Engagement', 'Saves / Bookmarks', eng.totalSaves, 'saves', '', 'int'],
    ['Engagement', 'Link Clicks', eng.totalClicks, 'clicks', '', 'int'],
    ['Engagement', 'Weighted Engagement Rate', eng.weightedErPct, '%', `Unweighted avg: ${eng.unweightedAvgErPct.toFixed(2)}%`, 'pct'],
  ];

  if (eng.websiteLive) {
    kpiRows.push(
      ['Website Tracker', 'Active Visitors (Live)', eng.websiteLive.activeVisitors, 'visitors', eng.websiteLive.url || '', 'int'],
      ['Website Tracker', 'Unique Visitors', eng.websiteLive.uniqueVisitors, 'visitors', `Status: ${eng.websiteLive.status}`, 'int'],
      ['Website Tracker', 'Total Pageviews', eng.websiteLive.totalPageviews, 'views', eng.websiteLive.latencyMs !== null ? `Latency ${eng.websiteLive.latencyMs}ms` : '', 'int']
    );
  }

  kpiRows.forEach((item, idx) => {
    const r = summarySheet.addRow([item[0], item[1], item[2], item[3], safeText(item[4])]);
    styleDataRow(r, 5, idx % 2 === 1, item[5] === 'int' ? [3] : [], item[5] === 'pct' ? [3] : []);
  });

  summarySheet.addRow([]);
  const distHeader = summarySheet.addRow(['Distribusi Konten', 'Label', 'Jumlah', 'Persentase (%)', '']);
  styleHeaderRow(distHeader, 4, 'FF7C6AF2');

  const distRows: Array<[string, string, number, number]> = [
    ...wf.byStatus.map((s) => ['Status', s.label, s.count, wf.totalTasks > 0 ? Number(((s.count / wf.totalTasks) * 100).toFixed(2)) : 0] as [string, string, number, number]),
    ...wf.byChannel.map((c) => ['Channel', c.label, c.count, wf.totalTasks > 0 ? Number(((c.count / wf.totalTasks) * 100).toFixed(2)) : 0] as [string, string, number, number]),
    ...wf.byPriority.map((p) => ['Priority', p.label, p.count, wf.totalTasks > 0 ? Number(((p.count / wf.totalTasks) * 100).toFixed(2)) : 0] as [string, string, number, number]),
  ];

  distRows.forEach((d, idx) => {
    const r = summarySheet.addRow(d);
    styleDataRow(r, 4, idx % 2 === 1, [3], [4]);
  });

  summarySheet.views = [{ state: 'frozen', ySplit: 4 }];
  autoFitColumns(summarySheet);

  // ── SHEET 2: SOCIAL ENGAGEMENT BY PLATFORM ───────────────────────────────────
  if (pkg.includeSections.socialEngagement) {
    const socialSheet = wb.addWorksheet('Social Engagement');
    addSheetTitleBanner(
      socialSheet,
      'Social Media & Platform Engagement Summary',
      `Periode: ${pkg.periodLabel} | Filter Channel: ${pkg.appliedFiltersSummary}`,
      13
    );

    const hRow = socialSheet.addRow([
      'Platform',
      'Account Name',
      'Handle',
      'Status',
      'Followers',
      'Posts',
      'Views',
      'Reach',
      'Likes',
      'Comments',
      'Shares',
      'Saves',
      'Clicks',
      'Total Interactions',
      'Weighted ER (%)',
    ]);
    styleHeaderRow(hRow, 15);

    eng.platformRows.forEach((p, idx) => {
      const r = socialSheet.addRow([
        p.label,
        safeText(p.accountName),
        safeText(p.handle),
        p.status,
        p.followers,
        p.postsCount,
        p.views,
        p.reach,
        p.likes,
        p.comments,
        p.shares,
        p.saves,
        p.clicks,
        p.totalInteractions,
        p.weightedErPct,
      ]);
      styleDataRow(r, 15, idx % 2 === 1, [5, 6, 7, 8, 9, 10, 11, 12, 13, 14], [15]);
      applyBadgeColor(r.getCell(4), p.status);
    });

    const totalRow = socialSheet.addRow([
      'TOTAL',
      `${eng.platformRows.length} platforms`,
      '-',
      '-',
      eng.totalAudience,
      eng.postsCount,
      eng.totalViews,
      eng.totalReach,
      eng.totalLikes,
      eng.totalComments,
      eng.totalShares,
      eng.totalSaves,
      eng.totalClicks,
      eng.totalInteractions,
      eng.weightedErPct,
    ]);
    styleTotalRow(totalRow, 15, [5, 6, 7, 8, 9, 10, 11, 12, 13, 14], [15]);
    socialSheet.views = [{ state: 'frozen', ySplit: 4 }];
    autoFitColumns(socialSheet);

    // ── SHEET 3: CONTENT METRICS (POSTS) ───────────────────────────────────────
    const postsSheet = wb.addWorksheet('Content Metrics');
    addSheetTitleBanner(
      postsSheet,
      'Per-Post Social Media Engagement Detail',
      `Menampilkan ${pkg.socialPosts.length} postingan terukur pada periode ${pkg.periodLabel}`,
      14
    );

    const pHead = postsSheet.addRow([
      'No',
      'Judul Konten',
      'Platform',
      'Format',
      'Campaign',
      'Tanggal Publish',
      'Views',
      'Reach',
      'Likes',
      'Comments',
      'Shares',
      'Saves',
      'Total Interactions',
      'Clicks',
      'ER (%)',
      'Source',
      'Post URL',
    ]);
    styleHeaderRow(pHead, 17);

    pkg.socialPosts.forEach((p, idx) => {
      const r = postsSheet.addRow([
        idx + 1,
        safeText(p.title),
        p.platformLabel,
        safeText(p.format),
        safeText(p.campaignName || '-'),
        fmtDateStr(p.publishedAt),
        p.views,
        p.reach,
        p.likes,
        p.comments,
        p.shares,
        p.saves,
        p.totalInteractions,
        p.clicks,
        p.engagementRatePct,
        p.source,
        safeText(p.postUrl || '-'),
      ]);
      styleDataRow(r, 17, idx % 2 === 1, [1, 7, 8, 9, 10, 11, 12, 13, 14], [15]);
    });

    if (pkg.socialPosts.length > 0) {
      postsSheet.autoFilter = { from: 'A4', to: `Q${4 + pkg.socialPosts.length}` };
    }
    postsSheet.views = [{ state: 'frozen', ySplit: 4 }];
    autoFitColumns(postsSheet);
  }

  // ── SHEET 4: CAMPAIGNS ───────────────────────────────────────────────────────
  if (pkg.includeSections.campaigns) {
    const campSheet = wb.addWorksheet('Campaigns');
    addSheetTitleBanner(
      campSheet,
      'Campaign Performance Breakdown',
      `Total ${pkg.campaigns.length} campaign pada filter aktif`,
      11
    );

    const cHead = campSheet.addRow([
      'No',
      'Campaign Name',
      'Type',
      'Status',
      'Health',
      'Progress (%)',
      'Start Date',
      'Due Date',
      'Deliverables',
      'Published',
      'Pending Review',
      'Overdue',
    ]);
    styleHeaderRow(cHead, 12);

    pkg.campaigns.forEach((c, idx) => {
      const r = campSheet.addRow([
        idx + 1,
        safeText(c.name),
        safeText(c.campaignType),
        safeText(c.status),
        safeText(c.health),
        c.progress,
        fmtDateStr(c.startDate),
        fmtDateStr(c.dueDate),
        c.deliverablesCount,
        c.publishedCount,
        c.pendingReviewCount,
        c.overdueCount,
      ]);
      styleDataRow(r, 12, idx % 2 === 1, [1, 9, 10, 11, 12], [6]);
      applyBadgeColor(r.getCell(5), c.health);
    });

    if (pkg.campaigns.length > 0) {
      campSheet.autoFilter = { from: 'A4', to: `L${4 + pkg.campaigns.length}` };
    }
    campSheet.views = [{ state: 'frozen', ySplit: 4 }];
    autoFitColumns(campSheet);
  }

  // ── SHEET 5: TEAM PERFORMANCE ────────────────────────────────────────────────
  if (pkg.includeSections.teamWorkload) {
    const teamSheet = wb.addWorksheet('Team Performance');
    addSheetTitleBanner(
      teamSheet,
      'Laporan Kinerja & Beban Kerja Tim / PIC',
      `Filter User: ${pkg.selectedUsersLabel} | Periode: ${pkg.periodLabel}`,
      9
    );

    const tHead = teamSheet.addRow([
      'No',
      'Nama Anggota / PIC',
      'Email',
      'Role',
      'Total Tasks',
      'Published',
      'In Progress',
      'Pending Review',
      'Overdue',
      'Completion Rate (%)',
    ]);
    styleHeaderRow(tHead, 10);

    pkg.teamWorkload.forEach((m, idx) => {
      const r = teamSheet.addRow([
        idx + 1,
        safeText(m.personName),
        safeText(m.personEmail || '-'),
        safeText(m.personRole || 'member'),
        m.totalTasks,
        m.publishedTasks,
        m.inProgressTasks,
        m.pendingReviewTasks,
        m.overdueTasks,
        m.completionRatePct,
      ]);
      styleDataRow(r, 10, idx % 2 === 1, [1, 5, 6, 7, 8, 9], [10]);
      if (m.overdueTasks > 0) applyBadgeColor(r.getCell(9), 'overdue');
    });

    const teamTotal = teamSheet.addRow([
      '',
      'TOTAL TIM',
      '-',
      '-',
      wf.totalTasks,
      wf.publishedTasks,
      wf.inProgressTasks,
      wf.pendingReviewTasks,
      wf.overdueTasks,
      wf.completionRatePct,
    ]);
    styleTotalRow(teamTotal, 10, [5, 6, 7, 8, 9], [10]);
    teamSheet.views = [{ state: 'frozen', ySplit: 4 }];
    autoFitColumns(teamSheet);
  }

  // ── SHEET 6: TASK DELIVERABLES ───────────────────────────────────────────────
  if (pkg.includeSections.tasksDetail) {
    const taskSheet = wb.addWorksheet('Deliverables');
    addSheetTitleBanner(
      taskSheet,
      'Daftar Lengkap Content Deliverables',
      `${pkg.tasks.length} deliverables • Periode: ${pkg.periodLabel} • User: ${pkg.selectedUsersLabel}`,
      11
    );

    const dHead = taskSheet.addRow([
      'No',
      'Task / Deliverable Title',
      'Campaign',
      'PIC / Assignee',
      'Created By',
      'Reviewer',
      'Channel',
      'Status',
      'Approval Status',
      'Priority',
      'Due Date',
      'Created Date',
    ]);
    styleHeaderRow(dHead, 12);

    pkg.tasks.forEach((t, idx) => {
      const r = taskSheet.addRow([
        idx + 1,
        safeText(t.taskName),
        safeText(t.campaignName),
        safeText(t.workOwner),
        safeText(t.createdBy),
        safeText(t.reviewedBy),
        safeText(t.channel),
        safeText(t.status),
        safeText(t.approvalStatus),
        safeText(t.priority),
        fmtDateStr(t.dueDate),
        fmtDateStr(t.createdAt),
      ]);
      styleDataRow(r, 12, idx % 2 === 1, [1]);
      applyBadgeColor(r.getCell(8), t.status);
      applyBadgeColor(r.getCell(9), t.approvalStatus);
      applyBadgeColor(r.getCell(10), t.priority);
    });

    if (pkg.tasks.length > 0) {
      taskSheet.autoFilter = { from: 'A4', to: `L${4 + pkg.tasks.length}` };
    }
    taskSheet.views = [{ state: 'frozen', ySplit: 4 }];
    autoFitColumns(taskSheet);
  }

  // ── SHEET 7: SENTIMENT ANALYSIS (same numbers as the Audience & Mentions panel) ──
  if (pkg.includeSections.audienceMentions && pkg.mentions.length > 0) {
    const sa = pkg.sentimentAnalysis;
    const order: SentimentLabel[] = ['positive', 'neutral', 'question', 'negative', 'spam'];
    const sentSheet = wb.addWorksheet('Analisis Sentimen');
    addSheetTitleBanner(
      sentSheet,
      'Analisis Sentimen Audiens',
      `${sa.total} komentar pada periode ${pkg.periodLabel} • skor bersih ${sa.netScore > 0 ? '+' : ''}${sa.netScore} (${netScoreLabel(sa.netScore, sa.analyzed)})`,
      9
    );
    const section = (title: string) => {
      sentSheet.addRow([]);
      const t = sentSheet.addRow([title]);
      t.getCell(1).font = { bold: true, size: 12, color: { argb: 'FF14151A' }, name: 'Calibri' };
    };

    section('Distribusi sentimen');
    styleHeaderRow(sentSheet.addRow(['Sentimen', 'Jumlah', '% dari komentar']), 3);
    order.forEach((k, i) => {
      const r = sentSheet.addRow([SENTIMENT_LABELS[k], sa.counts[k], sa.total > 0 ? Number(((sa.counts[k] / sa.total) * 100).toFixed(1)) : 0]);
      styleDataRow(r, 3, i % 2 === 1, [2], [3]);
      applyBadgeColor(r.getCell(1), k);
    });
    const net = sentSheet.addRow(['Skor bersih (positif − negatif) ÷ dianalisis', sa.netScore, netScoreLabel(sa.netScore, sa.analyzed)]);
    styleTotalRow(net, 3, [2]);

    section('Kata kunci pendorong sentimen');
    styleHeaderRow(sentSheet.addRow(['Kata positif', 'Muncul', '', 'Kata keluhan / negatif', 'Muncul']), 5);
    const kwRows = Math.max(sa.topPositive.length, sa.topNegative.length);
    for (let i = 0; i < kwRows; i++) {
      const r = sentSheet.addRow([
        sa.topPositive[i]?.word ?? '', sa.topPositive[i]?.count ?? '', '',
        sa.topNegative[i]?.word ?? '', sa.topNegative[i]?.count ?? '',
      ]);
      styleDataRow(r, 5, i % 2 === 1, [2, 5]);
    }

    section('Sentimen per konten');
    styleHeaderRow(sentSheet.addRow(['Konten', 'Komentar', 'Positif', 'Netral', 'Pertanyaan', 'Negatif', 'Spam', 'Skor bersih']), 8);
    sa.byPost.forEach((p, i) => {
      const r = sentSheet.addRow([safeText(p.title), p.total, p.counts.positive, p.counts.neutral, p.counts.question, p.counts.negative, p.counts.spam, p.net]);
      styleDataRow(r, 8, i % 2 === 1, [2, 3, 4, 5, 6, 7, 8]);
    });

    section(`Tren komentar (${sa.trendUnit === 'day' ? 'per hari' : 'per minggu, mulai Senin'})`);
    styleHeaderRow(sentSheet.addRow(['Periode mulai', 'Komentar', 'Positif', 'Netral', 'Pertanyaan', 'Negatif', 'Spam']), 7);
    sa.trend.forEach((b, i) => {
      const r = sentSheet.addRow([fmtDateStr(b.start), b.total, b.counts.positive, b.counts.neutral, b.counts.question, b.counts.negative, b.counts.spam]);
      styleDataRow(r, 7, i % 2 === 1, [2, 3, 4, 5, 6, 7]);
    });

    if (pkg.syncCoverage.length > 0) {
      section('Kelengkapan data sinkronisasi');
      styleHeaderRow(sentSheet.addRow(['Platform', 'Postingan tersimpan', 'Postingan di akun', 'Komentar tersimpan', 'Postingan menunggu komentar', 'Status', 'Sync terakhir']), 7);
      pkg.syncCoverage.forEach((c, i) => {
        const r = sentSheet.addRow([
          c.label, c.postsStored, c.postsOnAccount ?? '-', c.commentsStored, c.commentsPending,
          c.complete ? 'Lengkap' : 'Masih berjalan', fmtDateStr(c.lastSyncedAt),
        ]);
        styleDataRow(r, 7, i % 2 === 1, [2, 3, 4, 5]);
      });
    }
    sentSheet.getColumn(1).width = 46;
    for (let c = 2; c <= 9; c++) sentSheet.getColumn(c).width = 16;
    sentSheet.getColumn(4).width = 22;
  }

  // ── SHEET 8: AUDIENCE MENTIONS (every comment and reply of the period) ──────
  if (pkg.includeSections.audienceMentions && pkg.mentions.length > 0) {
    const mentionSheet = wb.addWorksheet('Audience Mentions');
    addSheetTitleBanner(
      mentionSheet,
      'Audience Mentions & Comments Sentiment',
      `${pkg.mentions.length} komentar audiens pada periode ${pkg.periodLabel} (semua komentar & balasan)`,
      9
    );

    const mHead = mentionSheet.addRow(['No', 'Platform', 'Author Handle', 'Post Title', 'Comment', 'Sentiment', 'Skor', 'Kata pemicu', 'Date']);
    styleHeaderRow(mHead, 9);

    pkg.mentions.forEach((m, idx) => {
      const res = pkg.mentionAnalysis[idx];
      const r = mentionSheet.addRow([
        idx + 1,
        safeText(m.platform),
        safeText(m.author_handle),
        safeText(m.post_title || '-'),
        safeText(m.comment_text),
        SENTIMENT_LABELS[res.label],
        Number(res.score.toFixed(2)),
        [...res.positiveHits, ...res.negativeHits].join(', '),
        fmtDateStr(m.commented_at),
      ]);
      styleDataRow(r, 9, idx % 2 === 1, [1]);
      applyBadgeColor(r.getCell(6), res.label);
    });

    mentionSheet.autoFilter = { from: 'A4', to: `I${4 + pkg.mentions.length}` };
    mentionSheet.views = [{ state: 'frozen', ySplit: 4 }];
    autoFitColumns(mentionSheet);
  }

  const buffer = await wb.xlsx.writeBuffer();
  return new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}
