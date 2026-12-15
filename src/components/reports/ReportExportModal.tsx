import React, { useMemo, useState, useEffect } from 'react';
import {
  X,
  FileText,
  FileSpreadsheet,
  FileJson,
  Download,
  Loader2,
  Calendar,
  Users,
  Check,
  Search,
  Sparkles,
  SlidersHorizontal,
} from 'lucide-react';
import { CustomSelect } from '../ui/CustomSelect';
import {
  buildComprehensiveMediaReport,
  buildDirectoryMap,
  DEFAULT_REPORT_SECTIONS,
  getDefaultReportMonth,
  MediaReportQueryOptions,
  ReportDirectoryPerson,
  ReportExportFormat,
  ReportIncludeSections,
  ReportPeriodMode,
  ReportUserScopeMode,
} from '../../lib/mediaReportBuilder';
import type { Project, Task } from '../../types';
import type { SocialMonitoringOverview } from '../../types/socialMonitoring';

interface ReportExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  workspaceId: string;
  workspaceName: string;
  generatedBy: { name: string; email?: string | null };
  tasks: Task[];
  campaigns: Project[];
  availableChannels: string[];
  availableStatuses: string[];
  directoryMembers: ReportDirectoryPerson[];
  socialOverview?: SocialMonitoringOverview | null;
  initialOptions: MediaReportQueryOptions;
  initialFormat?: ReportExportFormat;
  isExporting: boolean;
  onConfirmExport: (format: ReportExportFormat, options: MediaReportQueryOptions) => Promise<void>;
}

const SECTION_ITEMS: Array<{ key: keyof ReportIncludeSections; label: string; desc: string }> = [
  { key: 'overviewCharts', label: 'KPI Summary & Visual Charts', desc: 'Kartu KPI & 4 grafik visual (PDF)' },
  { key: 'socialEngagement', label: 'Social Media & Web Engagement', desc: 'Reach, Views, Likes, Comments, Shares, Saves, ER%' },
  { key: 'teamWorkload', label: 'Performa Tim / PIC', desc: 'Breakdown tugas & tingkat penyelesaian per user' },
  { key: 'campaigns', label: 'Campaign Breakdown', desc: 'Progress %, status, health & overdue per campaign' },
  { key: 'tasksDetail', label: 'Daftar Content Deliverables', desc: 'Tabel rincian seluruh item tugas & jadwal' },
  { key: 'audienceMentions', label: 'Audience Mentions & Sentimen', desc: 'Skor bersih, distribusi, kata kunci, per konten, tren & semua komentar' },
];

function fmtCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(Math.round(n));
}

export function ReportExportModal({
  isOpen,
  onClose,
  workspaceId,
  workspaceName,
  generatedBy,
  tasks,
  campaigns,
  availableChannels,
  availableStatuses,
  directoryMembers,
  socialOverview,
  initialOptions,
  initialFormat = 'pdf',
  isExporting,
  onConfirmExport,
}: ReportExportModalProps) {
  const [format, setFormat] = useState<ReportExportFormat>(initialFormat);
  const [reportTitle, setReportTitle] = useState(
    initialOptions.reportTitle || 'Media Performance & Operations Report'
  );
  const [periodMode, setPeriodMode] = useState<ReportPeriodMode>(initialOptions.periodMode);
  const [month, setMonth] = useState<string>(initialOptions.month || getDefaultReportMonth());
  const [customStart, setCustomStart] = useState<string>(initialOptions.customStart || '');
  const [customEnd, setCustomEnd] = useState<string>(initialOptions.customEnd || '');
  const [userIds, setUserIds] = useState<string[]>(initialOptions.userIds || []);
  const [userMatchMode, setUserMatchMode] = useState<ReportUserScopeMode>(
    initialOptions.userMatchMode || 'any'
  );
  const [userSearch, setUserSearch] = useState('');
  const [campaignId, setCampaignId] = useState<string>(initialOptions.campaignId || 'all');
  const [channel, setChannel] = useState<string>(initialOptions.channel || 'all');
  const [status, setStatus] = useState<string>(initialOptions.status || 'all');
  const [approvalStatus, setApprovalStatus] = useState<string>(initialOptions.approvalStatus || 'all');
  const [priority, setPriority] = useState<string>(initialOptions.priority || 'all');
  const [includeSections, setIncludeSections] = useState<ReportIncludeSections>({
    ...DEFAULT_REPORT_SECTIONS,
    ...(initialOptions.includeSections || {}),
  });

  useEffect(() => {
    if (!isOpen) return;
    setFormat(initialFormat);
    setPeriodMode(initialOptions.periodMode);
    setMonth(initialOptions.month || getDefaultReportMonth());
    setCustomStart(initialOptions.customStart || '');
    setCustomEnd(initialOptions.customEnd || '');
    setUserIds(initialOptions.userIds || []);
    setUserMatchMode(initialOptions.userMatchMode || 'any');
    setCampaignId(initialOptions.campaignId || 'all');
    setChannel(initialOptions.channel || 'all');
    setStatus(initialOptions.status || 'all');
    setApprovalStatus(initialOptions.approvalStatus || 'all');
    setPriority(initialOptions.priority || 'all');
  }, [isOpen, initialFormat, initialOptions]);

  const currentOptions: MediaReportQueryOptions = useMemo(
    () => ({
      periodMode,
      month,
      customStart,
      customEnd,
      userIds,
      userMatchMode,
      campaignId,
      channel,
      status,
      approvalStatus,
      priority,
      reportTitle,
      includeSections,
    }),
    [
      periodMode,
      month,
      customStart,
      customEnd,
      userIds,
      userMatchMode,
      campaignId,
      channel,
      status,
      approvalStatus,
      priority,
      reportTitle,
      includeSections,
    ]
  );

  const previewPackage = useMemo(() => {
    const dirMap = buildDirectoryMap([], directoryMembers);
    return buildComprehensiveMediaReport({
      workspaceId,
      workspaceName,
      generatedBy,
      tasks,
      campaigns,
      peopleDirectory: dirMap,
      socialOverview,
      options: currentOptions,
    });
  }, [workspaceId, workspaceName, generatedBy, tasks, campaigns, directoryMembers, socialOverview, currentOptions]);

  const filteredDirectory = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return directoryMembers;
    return directoryMembers.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        (m.email && m.email.toLowerCase().includes(q)) ||
        (m.role && m.role.toLowerCase().includes(q))
    );
  }, [directoryMembers, userSearch]);

  if (!isOpen) return null;

  const toggleUser = (id: string) => {
    setUserIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const toggleSection = (key: keyof ReportIncludeSections) => {
    setIncludeSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[92dvh] bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#EAECEF] dark:border-slate-800 flex items-center justify-between gap-3 shrink-0 bg-[#FAFAFB] dark:bg-slate-900">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Sparkles size={15} className="text-[#7C6AF2] shrink-0" />
              <h3 className="text-[15.5px] font-bold text-[#14151A] dark:text-white truncate">
                Export Media Report
              </h3>
            </div>
            <p className="text-xs text-[#666D7C] dark:text-slate-400 mt-0.5">
              Pilih format (PDF lengkap dengan chart / Excel engagement multi-sheet), periode bulanan, &amp; filter nama user.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export modal"
            className="p-1.5 rounded-lg text-[#666D7C] hover:text-[#14151A] hover:bg-[#EAECEF]/60 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* 1. Format Picker */}
          <div className="space-y-2">
            <label className="text-[11.5px] font-bold uppercase tracking-wider text-[#666D7C] dark:text-slate-400 block">
              1. Pilih Format Dokumen
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {[
                {
                  id: 'pdf' as ReportExportFormat,
                  title: 'PDF Report (.pdf)',
                  desc: 'Laporan rapi bergaya website + 4 visual chart & tabel lengkap.',
                  icon: FileText,
                  badge: 'Direkomendasikan',
                  color: 'text-[#7C6AF2] bg-[#F4F1FE]',
                },
                {
                  id: 'xlsx' as ReportExportFormat,
                  title: 'Excel Workbook (.xlsx)',
                  desc: 'Multi-sheet rapi berisi semua engagement, reach, ER%, tim & konten.',
                  icon: FileSpreadsheet,
                  badge: 'Full Engagement',
                  color: 'text-[#15803D] bg-[#DCFCE7]',
                },
                {
                  id: 'json' as ReportExportFormat,
                  title: 'JSON Snapshot (.json)',
                  desc: 'Data terstruktur mentah untuk integrasi atau arsip sistem.',
                  icon: FileJson,
                  badge: 'Raw Data',
                  color: 'text-[#666D7C] bg-[#F4F5F7]',
                },
              ].map((item) => {
                const Icon = item.icon;
                const active = format === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setFormat(item.id)}
                    className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col gap-2 ${
                      active
                        ? 'border-[#7C6AF2] bg-[#F4F1FE]/45 dark:bg-indigo-950/30 ring-2 ring-[#7C6AF2]/15'
                        : 'border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-[#D5D9E2]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${item.color}`}>
                        <Icon size={16} />
                      </div>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#F4F5F7] dark:bg-slate-800 text-[#666D7C] dark:text-slate-300">
                        {item.badge}
                      </span>
                    </div>
                    <div>
                      <div className="text-[13px] font-bold text-[#14151A] dark:text-white">{item.title}</div>
                      <div className="text-[11px] text-[#666D7C] dark:text-slate-400 leading-snug mt-0.5">
                        {item.desc}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Title & Period */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="text-[11.5px] font-bold uppercase tracking-wider text-[#666D7C] dark:text-slate-400 block mb-1.5">
                Judul Laporan
              </label>
              <input
                type="text"
                value={reportTitle}
                onChange={(e) => setReportTitle(e.target.value)}
                placeholder="Media Performance & Operations Report"
                className="w-full h-9 px-3 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-[#F8F9FB] dark:bg-slate-800 text-[13px] font-medium text-[#14151A] dark:text-white focus:border-[#7C6AF2]"
              />
            </div>

            <div>
              <label className="text-[11.5px] font-bold uppercase tracking-wider text-[#666D7C] dark:text-slate-400 flex items-center gap-1.5 mb-1.5">
                <Calendar size={12} /> 2. Periode / Bulanan
              </label>
              <CustomSelect
                value={periodMode}
                onChange={(e) => setPeriodMode(e.target.value as ReportPeriodMode)}
                className="w-full h-9 px-3 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-[13px] font-medium text-[#14151A] dark:text-white"
              >
                <option value="all">Semua Periode (All Time)</option>
                <option value="monthly">Laporan Bulanan (Pilih Bulan)</option>
                <option value="7days">7 Hari Terakhir</option>
                <option value="30days">30 Hari Terakhir</option>
                <option value="today">Hari Ini</option>
                <option value="custom">Rentang Tanggal Custom</option>
              </CustomSelect>
            </div>

            {periodMode === 'monthly' && (
              <div>
                <label className="text-[11.5px] font-bold uppercase tracking-wider text-[#666D7C] dark:text-slate-400 block mb-1.5">
                  Pilih Bulan &amp; Tahun
                </label>
                <input
                  type="month"
                  value={month}
                  onChange={(e) => setMonth(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-[13px] font-medium text-[#14151A] dark:text-white"
                />
              </div>
            )}

            {periodMode === 'custom' && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-semibold text-[#666D7C] block mb-1">Dari Tanggal</label>
                  <input
                    type="date"
                    value={customStart}
                    onChange={(e) => setCustomStart(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-[#14151A] dark:text-white"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-[#666D7C] block mb-1">Sampai Tanggal</label>
                  <input
                    type="date"
                    value={customEnd}
                    onChange={(e) => setCustomEnd(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-[#14151A] dark:text-white"
                  />
                </div>
              </div>
            )}
          </div>

          {/* 3. User / PIC Selection */}
          <div className="rounded-xl border border-[#EAECEF] dark:border-slate-800 p-3.5 space-y-3 bg-[#FAFAFB]/60 dark:bg-slate-900/50">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-[11.5px] font-bold uppercase tracking-wider text-[#666D7C] dark:text-slate-400 flex items-center gap-1.5">
                <Users size={12} /> 3. Pilih Nama User / PIC ({userIds.length === 0 ? 'Semua Tim' : `${userIds.length} dipilih`})
              </label>
              <div className="flex items-center gap-2">
                <CustomSelect
                  value={userMatchMode}
                  onChange={(e) => setUserMatchMode(e.target.value as ReportUserScopeMode)}
                  className="h-7 px-2 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-[#14151A] dark:text-slate-200"
                >
                  <option value="any">Peran: PIC / Creator / Reviewer</option>
                  <option value="assignee">Hanya PIC / Assignee</option>
                </CustomSelect>
                {userIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setUserIds([])}
                    className="text-[11px] font-semibold text-[#7C6AF2] hover:underline cursor-pointer"
                  >
                    Semua Tim
                  </button>
                )}
              </div>
            </div>

            {directoryMembers.length > 0 && (
              <>
                <div className="relative">
                  <Search size={13} className="text-[#667085] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Cari nama user untuk difilter (kosongkan = ekspor semua)..."
                    className="w-full h-8 pl-8 pr-3 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-[#14151A] dark:text-white"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                  {filteredDirectory.map((person) => {
                    const selected = userIds.includes(person.id);
                    return (
                      <button
                        key={person.id}
                        type="button"
                        onClick={() => toggleUser(person.id)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-medium border transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#18181B] dark:bg-[#7C6AF2] text-white border-[#18181B] dark:border-[#7C6AF2]'
                            : 'bg-white dark:bg-slate-800 text-[#14151A] dark:text-slate-200 border-[#EAECEF] dark:border-slate-700 hover:border-[#7C6AF2]'
                        }`}
                      >
                        {selected && <Check size={11} />}
                        <span>{person.name}</span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* 4. Additional Dimension Filters */}
          <div className="space-y-2">
            <label className="text-[11.5px] font-bold uppercase tracking-wider text-[#666D7C] dark:text-slate-400 flex items-center gap-1.5">
              <SlidersHorizontal size={12} /> 4. Filter Lanjutan
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <CustomSelect
                value={campaignId}
                onChange={(e) => setCampaignId(e.target.value)}
                className="h-8 px-2.5 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-[#14151A] dark:text-white"
              >
                <option value="all">Campaign: Semua</option>
                {campaigns.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </CustomSelect>

              <CustomSelect
                value={channel}
                onChange={(e) => setChannel(e.target.value)}
                className="h-8 px-2.5 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-[#14151A] dark:text-white"
              >
                <option value="all">Channel: Semua</option>
                {availableChannels.map((ch) => (
                  <option key={ch} value={ch}>{ch}</option>
                ))}
              </CustomSelect>

              <CustomSelect
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="h-8 px-2.5 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-[#14151A] dark:text-white"
              >
                <option value="all">Status: Semua</option>
                {availableStatuses.map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </CustomSelect>

              <CustomSelect
                value={approvalStatus}
                onChange={(e) => setApprovalStatus(e.target.value)}
                className="h-8 px-2.5 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-[#14151A] dark:text-white"
              >
                <option value="all">Approval: Semua</option>
                <option value="Approved">Approved</option>
                <option value="Review Requested">Review Requested</option>
                <option value="Needs Revision">Needs Revision</option>
              </CustomSelect>

              <CustomSelect
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="h-8 px-2.5 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-[#14151A] dark:text-white"
              >
                <option value="all">Priority: Semua</option>
                <option value="Urgent">Urgent</option>
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </CustomSelect>
            </div>
          </div>

          {/* 5. Sections Checklist */}
          <div className="space-y-2">
            <label className="text-[11.5px] font-bold uppercase tracking-wider text-[#666D7C] dark:text-slate-400 block">
              5. Bagian Laporan yang Disertakan
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {SECTION_ITEMS.map((sec) => {
                const checked = includeSections[sec.key];
                return (
                  <button
                    key={sec.key}
                    type="button"
                    onClick={() => toggleSection(sec.key)}
                    className={`p-2.5 rounded-xl border text-left flex items-start gap-2.5 transition-colors cursor-pointer ${
                      checked
                        ? 'border-[#7C6AF2]/50 bg-[#F4F1FE]/40 dark:bg-indigo-950/25'
                        : 'border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 opacity-70'
                    }`}
                  >
                    <span
                      className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                        checked
                          ? 'bg-[#7C6AF2] border-[#7C6AF2] text-white'
                          : 'border-[#D5D9E2] dark:border-slate-600'
                      }`}
                    >
                      {checked && <Check size={11} strokeWidth={3} />}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#14151A] dark:text-white">{sec.label}</div>
                      <div className="text-[10.5px] text-[#666D7C] dark:text-slate-400">{sec.desc}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Live Data Summary & Footer */}
        <div className="px-5 py-3.5 border-t border-[#EAECEF] dark:border-slate-800 bg-[#FAFAFB] dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <div className="text-[11.5px] text-[#666D7C] dark:text-slate-400">
            <span className="font-semibold text-[#14151A] dark:text-white">Preview hasil:</span>{' '}
            {previewPackage.tasks.length} deliverables • {previewPackage.campaigns.length} campaigns •{' '}
            {previewPackage.socialPosts.length} post ({fmtCompact(previewPackage.engagementSummary.totalReach)} reach •{' '}
            {previewPackage.engagementSummary.weightedErPct.toFixed(2)}% ER) • {previewPackage.teamWorkload.length} PIC
            {previewPackage.mentions.length > 0 && (
              <>
                {' '}• {previewPackage.mentions.length} komentar (skor sentimen {previewPackage.sentimentAnalysis.netScore > 0 ? '+' : ''}
                {previewPackage.sentimentAnalysis.netScore})
              </>
            )}
          </div>
          <div className="flex items-center justify-end gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-3.5 rounded-xl border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-[#14151A] dark:text-slate-200 hover:bg-[#F4F5F7] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => void onConfirmExport(format, currentOptions)}
              className="h-9 px-4 rounded-xl bg-[#18181B] hover:bg-[#27272A] dark:bg-[#7C6AF2] text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              {isExporting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
              {isExporting ? 'Membuat Laporan...' : `Download ${format.toUpperCase()}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
