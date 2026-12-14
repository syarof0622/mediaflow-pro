import { CustomSelect } from '../components/ui/CustomSelect';
import { PageSizeOption, PaginationBar, slicePaginated } from '../components/ui/PaginationBar';
import { isSupabaseConfigured } from '../lib/supabase';
import { useDemoStore } from '../store/demoStore';
import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { ListRowsSkeleton, ReportsSkeleton } from '../components/layout/LoadingSkeleton';
import { PageHeader } from '../components/layout/PageShell';
import { 
  ResponsiveContainer, 
  PieChart, 
  Pie, 
  Cell, 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  Tooltip, 
  Legend, 
  AreaChart, 
  Area, 
  CartesianGrid 
} from 'recharts';
import { 
  Download, 
  Calendar, 
  BarChart2, 
  CheckCircle2, 
  Clock, 
  MessageSquare, 
  Layers, 
  AlertCircle, 
  Filter, 
  RefreshCw, 
  Loader2, 
  Info,
  Megaphone,
  AlertTriangle,
  History,
  X,
  FileText,
  FileSpreadsheet,
  TrendingUp
} from 'lucide-react';
import { CampaignBentoMetrics } from '../components/ui/CampaignBentoMetrics';
import { ReportExportModal } from '../components/reports/ReportExportModal';
import { useAuthStore } from '../store/authStore';
import { useAppStore } from '../store/appStore';
import { taskService } from '../services/taskService';
import { campaignService } from '../services/campaignService';
import { socialMonitoringService } from '../services/socialMonitoringService';
import { reportExportService, ReportExportFile } from '../services/reportExportService';
import {
  buildComprehensiveMediaReport,
  buildDirectoryMap,
  filterTasksByReportOptions,
  getDefaultReportMonth,
  MediaReportQueryOptions,
  ReportDirectoryPerson,
  ReportExportFormat,
  ReportPeriodMode,
} from '../lib/mediaReportBuilder';
import type { SocialMonitoringOverview } from '../types/socialMonitoring';
import { Project, Task } from '../types';
import { formatDate } from '../lib/utils';
import { showToast } from '../lib/toast';

const COLORS = ['#7C6AF2', '#F59E0B', '#16A34A', '#DC2626', '#A78BFA', '#666D7C', '#EC4899', '#949BA8'];

export function ReportsPage() {
  const navigate = useNavigate();
  const { workspace: authWorkspace, profile } = useAuthStore();
  const { currentWorkspace } = useDemoStore();
  const activeWorkspace = (isSupabaseConfigured ? authWorkspace : currentWorkspace);

  // Data State
  const [campaigns, setCampaigns] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [directoryMembers, setDirectoryMembers] = useState<ReportDirectoryPerson[]>([]);
  const [socialOverview, setSocialOverview] = useState<SocialMonitoringOverview | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters State
  const [dateFilter, setDateFilter] = useState<ReportPeriodMode>('all');
  const [monthFilter, setMonthFilter] = useState<string>(getDefaultReportMonth());
  const [customStart, setCustomStart] = useState<string>('');
  const [customEnd, setCustomEnd] = useState<string>('');
  const [userFilter, setUserFilter] = useState<string>('all');
  const [campaignFilter, setCampaignFilter] = useState<string>('all');
  const [channelFilter, setChannelFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Tab & Export State
  const [reportTab, setReportTab] = useState<'overview' | 'campaigns' | 'channels' | 'exports'>('overview');
  const [isExporting, setIsExporting] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [exportInitialFormat, setExportInitialFormat] = useState<ReportExportFormat>('pdf');
  const [campaignPage, setCampaignPage] = useState(1);
  const [campaignPageSize, setCampaignPageSize] = useState<PageSizeOption>(10);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [recentExports, setRecentExports] = useState<ReportExportFile[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [downloadingFile, setDownloadingFile] = useState<string | null>(null);

  const loadReportData = async () => {
    if (!activeWorkspace?.id) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const [campaignsData, tasksData, membersData, socialData] = await Promise.all([
        campaignService.listCampaigns(activeWorkspace.id),
        taskService.listTasks(activeWorkspace.id),
        reportExportService.loadDirectory(activeWorkspace.id).catch(() => []),
        socialMonitoringService.getOverview(activeWorkspace.id).catch(() => null),
      ]);
      setCampaigns(campaignsData);
      setTasks(tasksData);
      setDirectoryMembers(membersData);
      setSocialOverview(socialData);
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Failed to load report data from database.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadReportData();
  }, [activeWorkspace?.id]);

  const activeQueryOptions: MediaReportQueryOptions = useMemo(
    () => ({
      periodMode: dateFilter,
      month: monthFilter,
      customStart,
      customEnd,
      userIds: userFilter !== 'all' ? [userFilter] : [],
      userMatchMode: 'any',
      campaignId: campaignFilter,
      channel: channelFilter,
      status: statusFilter,
    }),
    [dateFilter, monthFilter, customStart, customEnd, userFilter, campaignFilter, channelFilter, statusFilter]
  );

  const openExportBuilder = (preferredFormat: ReportExportFormat = 'pdf') => {
    setExportInitialFormat(preferredFormat);
    setIsExportModalOpen(true);
  };

  const handleConfirmFormattedExport = async (
    format: ReportExportFormat,
    options: MediaReportQueryOptions
  ) => {
    if (!activeWorkspace?.id) return;
    setIsExporting(true);
    try {
      const { fileName, url } = await reportExportService.exportFormattedReport({
        workspaceId: activeWorkspace.id,
        workspaceName: activeWorkspace.name || 'Workspace',
        tasks,
        campaigns,
        socialOverview,
        format,
        options,
      });

      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      showToast.success(`Laporan ${format.toUpperCase()} berhasil dibuat & diunduh.`);
      setIsExportModalOpen(false);
      if (isHistoryOpen || reportTab === 'exports') {
        void loadRecentExports();
      }
    } catch (err: any) {
      console.error(err);
      showToast.error(err?.message || 'Gagal membuat export laporan.');
    } finally {
      setIsExporting(false);
    }
  };

  const loadRecentExports = async () => {
    if (!activeWorkspace?.id) return;
    setIsLoadingHistory(true);
    try {
      const files = await reportExportService.listRecentExports(activeWorkspace.id);
      setRecentExports(files);
    } catch (err) {
      console.error(err);
      showToast.error('Failed to load export history.');
    } finally {
      setIsLoadingHistory(false);
    }
  };

  useEffect(() => {
    if (isHistoryOpen) {
      loadRecentExports();
    }
  }, [isHistoryOpen, activeWorkspace?.id]);

  const handleDownloadExport = async (fileName: string) => {
    if (!activeWorkspace?.id) return;
    setDownloadingFile(fileName);
    try {
      const url = await reportExportService.getDownloadUrl(activeWorkspace.id, fileName);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      showToast.error('Failed to get secure download link');
    } finally {
      setDownloadingFile(null);
    }
  };

  // Extract unique channels and statuses for filter dropdowns
  const availableChannels = useMemo(() => {
    return Array.from(new Set(tasks.map(t => t.channel).filter(Boolean))) as string[];
  }, [tasks]);

  const availableStatuses = useMemo(() => {
    return Array.from(new Set(tasks.map(t => t.status).filter(Boolean))) as string[];
  }, [tasks]);

  // Filtering Logic (powered by shared mediaReportBuilder)
  const filteredTasks = useMemo(
    () => filterTasksByReportOptions(tasks, activeQueryOptions),
    [tasks, activeQueryOptions]
  );

  const reportOverviewPackage = useMemo(() => {
    const dirMap = buildDirectoryMap([], directoryMembers);
    return buildComprehensiveMediaReport({
      workspaceId: activeWorkspace?.id || '',
      workspaceName: activeWorkspace?.name || 'Workspace',
      generatedBy: {
        name: profile?.full_name || 'Workspace User',
        email: profile?.email || null,
      },
      tasks,
      campaigns,
      peopleDirectory: dirMap,
      socialOverview,
      options: activeQueryOptions,
    });
  }, [activeWorkspace?.id, activeWorkspace?.name, profile?.full_name, profile?.email, tasks, campaigns, directoryMembers, socialOverview, activeQueryOptions]);

  // ── KPI Summary Calculations ───────────────────────────────────────
  const kpis = useMemo(() => {
    const total = filteredTasks.length;
    const published = filteredTasks.filter(t => t.status === 'Published').length;
    const pending = filteredTasks.filter(t => t.approval_status === 'Review Requested' || t.status === 'In Review').length;
    
    const now = new Date();
    const overdue = filteredTasks.filter(t => 
      t.due_date && 
      new Date(t.due_date) < now && 
      t.status !== 'Published' && 
      t.status !== 'Scheduled'
    ).length;

    // Filter active campaigns matching the campaign filter
    const activeCampaignsCount = campaigns.filter(c => {
      if (campaignFilter !== 'all' && c.id !== campaignFilter) return false;
      return c.status !== 'Completed' && !c.archived;
    }).length;

    return { total, published, pending, overdue, activeCampaigns: activeCampaignsCount };
  }, [filteredTasks, campaigns, campaignFilter]);

  // ── Chart 1: Content by Status ─────────────────────────────────────
  const statusChartData = useMemo(() => {
    const counts: Record<string, number> = {};
    filteredTasks.forEach(t => {
      const status = t.status || 'Idea';
      counts[status] = (counts[status] || 0) + 1;
    });
    return Object.keys(counts).map(key => ({
      name: key,
      value: counts[key]
    }));
  }, [filteredTasks]);

  // ── Chart 2: Content by Channel ────────────────────────────────────
  const channelChartData = useMemo(() => {
    const counts: Record<string, number> = {};
    filteredTasks.forEach(t => {
      const channel = t.channel || 'Other';
      counts[channel] = (counts[channel] || 0) + 1;
    });
    return Object.keys(counts).map(key => ({
      name: key,
      tasks: counts[key]
    }));
  }, [filteredTasks]);

  // ── Chart 3: Published Trend (Weekly) ──────────────────────────────
  const weeklyTrendData = useMemo(() => {
    // Map tasks that were completed or due within the last 7 days grouped by weekday
    const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const trend = weekdays.map(day => ({ name: day, publications: 0 }));

    filteredTasks.forEach(t => {
      if (t.status === 'Published' && t.due_date) {
        const date = new Date(t.due_date);
        const dayIdx = date.getDay();
        trend[dayIdx].publications += 1;
      }
    });

    // Reorder weekdays starting from Monday
    const mondayStart = [...trend.slice(1), trend[0]];
    return mondayStart;
  }, [filteredTasks]);

  // ── Chart 4: Task by Priority ──────────────────────────────────────
  const priorityChartData = useMemo(() => {
    const counts: Record<string, number> = { High: 0, Medium: 0, Low: 0 };
    filteredTasks.forEach(t => {
      const prio = t.priority === 'Urgent' ? 'High' : (t.priority || 'Medium');
      if (counts[prio] !== undefined) {
        counts[prio] += 1;
      } else {
        counts['Medium'] += 1;
      }
    });
    return Object.keys(counts).map(key => ({
      name: key,
      count: counts[key]
    }));
  }, [filteredTasks]);

  // ── Chart 5: Active Campaigns Progress ─────────────────────────────
  const activeCampaignsProgress = useMemo(() => {
    return campaigns
      .filter(c => {
        if (campaignFilter !== 'all' && c.id !== campaignFilter) return false;
        return c.status !== 'Completed' && !c.archived;
      })
      .map(c => ({
        name: c.name,
        progress: Number(c.progress || 0)
      }))
      .slice(0, 5); // top 5 active campaigns
  }, [campaigns, campaignFilter]);

  // ── Details Tables Filters ─────────────────────────────────────────
  const tablesData = useMemo(() => {
    const published = filteredTasks.filter(t => t.status === 'Published').slice(0, 5);
    const pending = filteredTasks.filter(t => t.approval_status === 'Review Requested' || t.status === 'In Review').slice(0, 5);
    const overdueRevisions = filteredTasks.filter(t => 
      t.approval_status === 'Needs Revision' || 
      (t.due_date && new Date(t.due_date) < new Date() && t.status !== 'Published')
    ).slice(0, 5);

    return { published, pending, overdueRevisions };
  }, [filteredTasks]);

  if (isLoading) {
    return <ReportsSkeleton />;
  }

  if (error) {
    return (
      <div className="flex-1 flex items-center justify-center p-6 bg-slate-50 dark:bg-slate-900/50">
        <div className="max-w-md w-full bg-white dark:bg-slate-800 border border-rose-100 dark:border-rose-950/30 rounded-3xl p-8 text-center shadow-lg">
          <div className="w-16 h-16 mx-auto bg-rose-50 dark:bg-rose-950/20 text-rose-600 rounded-2xl flex items-center justify-center mb-6">
            <AlertCircle size={32} />
          </div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-2">An Error Occurred</h2>
          <p className="text-slate-500 dark:text-slate-400 text-sm mb-6">{error}</p>
          <button type="button" 
            onClick={loadReportData}
            className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold shadow-md flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <RefreshCw size={16} /> Try Again
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mobile-page-canvas flex-1 flex flex-col h-full bg-[#F8F9FB] sm:bg-white dark:bg-slate-950 overflow-hidden relative">
      <div className="flex-1 overflow-y-auto w-full px-4 sm:px-7 pt-4 sm:pt-6 space-y-4 sm:space-y-5 pb-28 sm:pb-10">
        <PageHeader
          breakpoint="lg"
          title="Media Reports"
          subtitle="Publication SLA velocity, approval statuses, and channel analytics."
          actionsClassName="page-command-actions flex flex-wrap items-center gap-2 flex-shrink-0 w-full lg:w-auto"
          actions={
            <>
            <div className="inline-flex items-center bg-[#F4F5F7] dark:bg-slate-800 p-1 rounded-xl overflow-x-auto no-scrollbar max-w-full">
              {(['overview', 'campaigns', 'channels', 'exports'] as const).map(tab => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => {
                    setReportTab(tab);
                    if (tab === 'exports') loadRecentExports();
                  }}
                  className={`px-3 py-1.5 rounded-lg text-[12px] font-semibold capitalize whitespace-nowrap transition-colors cursor-pointer ${
                    reportTab === tab
                      ? 'bg-white dark:bg-slate-900 text-[#14151A] dark:text-white shadow-xs'
                      : 'text-[#666D7C] dark:text-slate-400 hover:text-[#14151A]'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>

            <button type="button" 
              onClick={() => setIsHistoryOpen(true)}
              className="min-h-9 min-w-9 flex items-center justify-center bg-white dark:bg-slate-800 text-[#666D7C] hover:text-[#14151A] border border-[#EAECEF] dark:border-slate-700 rounded-xl transition-colors cursor-pointer"
              aria-label="Recent Exports"
            >
              <History size={15} />
            </button>
            
            <button type="button" 
              onClick={() => openExportBuilder('pdf')}
              disabled={isExporting}
              className="flex-1 sm:flex-none min-h-9 justify-center px-3.5 py-1.5 bg-[#18181B] hover:bg-[#27272A] dark:bg-[#7C6AF2] text-white rounded-xl text-[12.5px] font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
            >
              {isExporting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
              {isExporting ? 'Exporting...' : 'Export PDF / Excel'}
            </button>
            </>
          }
        />

        {/* Sleek Inline Filters (with Monthly + User/PIC) */}
        <div className="space-y-2">
          <div className="flex flex-nowrap overflow-x-auto md:overflow-visible md:grid md:grid-cols-3 lg:grid-cols-5 gap-2 md:gap-2.5 -mx-4 px-4 sm:mx-0 sm:px-0 max-md:[&>*]:shrink-0 max-md:[&>*]:w-[170px] pb-1 md:pb-0">
            <CustomSelect
              value={dateFilter}
              onChange={(e: any) => setDateFilter(e.target.value as ReportPeriodMode)}
              aria-label="Date Range"
              className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-lg text-[12.5px] font-medium text-[#14151A] dark:text-slate-200 outline-none focus:border-[#7C6AF2]"
            >
              <option value="all">Periode: Semua Waktu</option>
              <option value="monthly">Periode: Bulanan</option>
              <option value="today">Periode: Hari Ini</option>
              <option value="7days">Periode: 7 Hari</option>
              <option value="30days">Periode: 30 Hari</option>
              <option value="custom">Periode: Custom Range</option>
            </CustomSelect>

            <CustomSelect
              value={userFilter}
              onChange={(e) => setUserFilter(e.target.value)}
              aria-label="User or PIC"
              className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-lg text-[12.5px] font-medium text-[#14151A] dark:text-slate-200 outline-none focus:border-[#7C6AF2]"
            >
              <option value="all">User / PIC: Semua</option>
              {directoryMembers.map((member) => (
                <option key={member.id} value={member.id}>{member.name}</option>
              ))}
            </CustomSelect>

            <CustomSelect
              value={campaignFilter}
              onChange={(e) => setCampaignFilter(e.target.value)}
              aria-label="Campaign"
              className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-lg text-[12.5px] font-medium text-[#14151A] dark:text-slate-200 outline-none focus:border-[#7C6AF2]"
            >
              <option value="all">Campaign: All</option>
              {campaigns.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </CustomSelect>

            <CustomSelect
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value)}
              aria-label="Media Channel"
              className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-lg text-[12.5px] font-medium text-[#14151A] dark:text-slate-200 outline-none focus:border-[#7C6AF2]"
            >
              <option value="all">Channel: All</option>
              {availableChannels.map(ch => (
                <option key={ch} value={ch}>{ch}</option>
              ))}
            </CustomSelect>

            <CustomSelect
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Workflow Status"
              className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-lg text-[12.5px] font-medium text-[#14151A] dark:text-slate-200 outline-none focus:border-[#7C6AF2]"
            >
              <option value="all">Status: All</option>
              {availableStatuses.map(st => (
                <option key={st} value={st}>{st}</option>
              ))}
            </CustomSelect>
          </div>

          {(dateFilter === 'monthly' || dateFilter === 'custom') && (
            <div className="flex flex-wrap items-center gap-2.5 px-3 py-2 rounded-xl bg-[#F8F9FB] dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800">
              {dateFilter === 'monthly' ? (
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#14151A] dark:text-slate-200">
                  <span>Bulan Laporan:</span>
                  <input
                    type="month"
                    value={monthFilter}
                    onChange={(e) => setMonthFilter(e.target.value)}
                    className="h-8 px-2.5 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-[#14151A] dark:text-white"
                  />
                </label>
              ) : (
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#14151A] dark:text-slate-200">
                  <span>Dari:</span>
                  <input
                    type="date"
                    value={customStart}
                    onChange={(e) => setCustomStart(e.target.value)}
                    className="h-8 px-2.5 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-[#14151A] dark:text-white"
                  />
                  <span>Sampai:</span>
                  <input
                    type="date"
                    value={customEnd}
                    onChange={(e) => setCustomEnd(e.target.value)}
                    className="h-8 px-2.5 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-[#14151A] dark:text-white"
                  />
                </div>
              )}
            </div>
          )}
        </div>

      {reportTab !== 'exports' && filteredTasks.length === 0 && campaigns.length === 0 ? (
        <div className="p-14 text-center bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl text-[#666D7C] max-w-lg mx-auto">
          <Info className="mx-auto mb-3 text-[#7C6AF2]" size={32} />
          <h3 className="text-base font-bold text-[#14151A] dark:text-white mb-1.5">No Report Data</h3>
          <p className="text-xs text-[#666D7C] dark:text-slate-400">
            Your workspace does not have any active campaigns or tasks yet. Create a campaign to generate reports.
          </p>
        </div>
      ) : reportTab !== 'exports' && !(reportTab === 'campaigns' && campaigns.length > 0) && filteredTasks.length === 0 ? (
        <div className="p-12 text-center bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl text-[#666D7C] max-w-lg mx-auto">
          <AlertTriangle className="mx-auto mb-3 text-[#C2410C]" size={32} />
          <h3 className="text-base font-bold text-[#14151A] dark:text-white mb-1.5">No Matching Results</h3>
          <p className="text-xs text-[#666D7C] dark:text-slate-400">
            No tasks or campaigns fit your active filter combination.
          </p>
          <button type="button" 
            onClick={() => { setDateFilter('all'); setUserFilter('all'); setCampaignFilter('all'); setChannelFilter('all'); setStatusFilter('all'); }}
            className="mt-4 px-4 py-2 bg-[#18181B] hover:bg-[#27272A] text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer"
          >
            Reset All Filters
          </button>
        </div>
      ) : (
        <>
          {/* .pen Top Bento Analytics Strip matching I2Nvc */}
          <CampaignBentoMetrics
            statusTitle="Deliverable status"
            statusIcon={Layers}
            statusMetrics={[
              { label: 'Published', value: kpis.published },
              { label: 'In review', value: kpis.pending },
              { label: 'Overdue', value: kpis.overdue },
            ]}
            miniCards={[
              {
                title: 'On-time rate',
                icon: CheckCircle2,
                value: kpis.total > 0 ? `${Math.round(((kpis.total - kpis.overdue) / kpis.total) * 100)}%` : '100%',
                deltaText: `${kpis.published} published`,
                deltaPositive: kpis.overdue === 0,
                bars: [42, 58, 64, 52, 74, 82, 90, 88],
                barColor: '#16A34A',
              },
              {
                title: 'Pending review',
                icon: MessageSquare,
                value: kpis.pending,
                deltaText: `${kpis.activeCampaigns} active`,
                deltaPositive: true,
                bars: [28, 44, 38, 60, 52, 48, 36, 40],
                barColor: '#7C6AF2',
              },
            ]}
            chartTitle="Publication velocity"
            chartSubtitle="Mon – Sun output across active channels"
            chartIcon={TrendingUp}
            primarySeries={weeklyTrendData.map(d => d.publications)}
            secondarySeries={channelChartData.slice(0, Math.max(1, weeklyTrendData.length)).map(c => c.tasks)}
            seriesLabels={weeklyTrendData.map(d => d.name)}
            primaryLabel="Published"
            secondaryLabel="Channel Load"
            onOpenStatus={() => setReportTab('overview')}
          />

          {reportTab === 'exports' ? (
            <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl overflow-hidden">
              <div className="px-4 sm:px-5 py-4 border-b border-[#EAECEF] dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-[14px] font-bold text-[#14151A] dark:text-white">Scheduled & Manual Exports</h3>
                  <p className="text-xs text-[#666D7C] mt-0.5">
                    Pilih PDF lengkap dengan chart, Excel multi-sheet engagement, atau filter per nama user &amp; bulanan.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openExportBuilder('pdf')}
                    disabled={isExporting}
                    className="px-3 py-2 bg-[#18181B] hover:bg-[#27272A] dark:bg-[#7C6AF2] text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <FileText size={14} /> Export PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => openExportBuilder('xlsx')}
                    disabled={isExporting}
                    className="px-3 py-2 bg-[#15803D] hover:bg-[#166534] text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <FileSpreadsheet size={14} /> Export Excel
                  </button>
                </div>
              </div>
              {isLoadingHistory ? (
                <ListRowsSkeleton rows={4} label="Loading export history..." />
              ) : recentExports.length === 0 ? (
                <div className="text-center py-14 text-[#666D7C] text-sm">
                  <FileText className="mx-auto mb-2 text-[#667085]" size={28} />
                  No export files generated yet. Click Export PDF or Export Excel above to generate one.
                </div>
              ) : (
                <div className="divide-y divide-[#EAECEF] dark:divide-slate-800">
                  {recentExports.map((file) => {
                    const isXlsx = file.name.toLowerCase().endsWith('.xlsx');
                    const isPdf = file.name.toLowerCase().endsWith('.pdf');
                    return (
                    <div key={file.name} className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-[#F8F9FB] dark:hover:bg-slate-800/40">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                            isXlsx
                              ? 'bg-[#DCFCE7] text-[#15803D]'
                              : isPdf
                                ? 'bg-[#FEE2E2] text-[#B91C1C]'
                                : 'bg-[#F4F1FE] text-[#7C6AF2]'
                          }`}
                        >
                          {isXlsx ? <FileSpreadsheet size={15} /> : <FileText size={15} />}
                        </div>
                        <div className="min-w-0">
                          <p className="text-[13px] font-semibold text-[#14151A] dark:text-white truncate">{file.name}</p>
                          <p className="text-[11px] text-[#666D7C]">{new Date(file.created_at).toLocaleDateString()} • {(file.size / 1024).toFixed(1)} KB</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDownloadExport(file.name)}
                        disabled={downloadingFile === file.name}
                        className="shrink-0 px-3 py-1.5 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-[#14151A] dark:text-slate-200 hover:bg-[#F4F5F7] cursor-pointer"
                      >
                        {downloadingFile === file.name ? 'Downloading...' : 'Download'}
                      </button>
                    </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : reportTab === 'campaigns' ? (
            <div className="space-y-4">
              {activeCampaignsProgress.length > 0 && (
                <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 p-5 rounded-2xl flex flex-col">
                  <h3 className="text-[13.5px] font-semibold text-[#14151A] dark:text-slate-200 mb-4 flex items-center gap-2">
                    <span className="w-2 h-2 bg-[#7C6AF2] rounded-full"></span> Campaign Completion Progress (%)
                  </h3>
                  <div className="space-y-3.5 max-h-72 overflow-y-auto pr-1">
                    {activeCampaignsProgress.map((c) => (
                      <div key={c.name} className="space-y-1">
                        <div className="flex items-center justify-between text-xs font-semibold">
                          <span className="text-slate-800 dark:text-slate-200 truncate pr-4">{c.name}</span>
                          <span className="text-[#7C6AF2] flex-shrink-0 tabular-nums">{c.progress}%</span>
                        </div>
                        <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#7C6AF2] rounded-full transition-all duration-500"
                            style={{ width: `${c.progress}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[#EAECEF] dark:border-slate-800 flex items-center justify-between">
                  <div>
                    <h3 className="text-[14px] font-bold text-[#14151A] dark:text-white">Campaign Breakdown</h3>
                    <p className="text-[11.5px] text-[#666D7C]">Deliverable counts, publication output, and SLA health per campaign</p>
                  </div>
                  <span className="text-[11.5px] font-semibold text-[#666D7C] tabular-nums">{campaigns.length} campaigns</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#FAFAFB] dark:bg-slate-900/60 border-b border-[#EAECEF] dark:border-slate-800 text-[11px] font-semibold text-[#666D7C] uppercase tracking-wider">
                      <tr>
                        <th className="px-5 py-3">Campaign</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Health</th>
                        <th className="px-4 py-3 text-right">Deliverables</th>
                        <th className="px-4 py-3 text-right">Published</th>
                        <th className="px-4 py-3 text-right">Overdue</th>
                        <th className="px-5 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EAECEF] dark:divide-slate-800">
                      {slicePaginated(campaigns, campaignPage, campaignPageSize).map((camp) => {
                        const campTasks = filteredTasks.filter((t) => t.project_id === camp.id);
                        const campPub = campTasks.filter((t) => t.status === 'Published' || t.status === 'Approved').length;
                        const campOverdue = campTasks.filter((t) => t.due_date && new Date(t.due_date) < new Date() && t.status !== 'Published' && t.status !== 'Approved').length;
                        return (
                          <tr key={camp.id} className="hover:bg-[#FAFAFB] dark:hover:bg-slate-800/30 transition-colors">
                            <td className="px-5 py-3.5 font-semibold text-[#14151A] dark:text-white">
                              <div className="flex items-center gap-2.5">
                                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: camp.color || '#7C6AF2' }} />
                                <span className="truncate max-w-[220px]">{camp.name}</span>
                              </div>
                            </td>
                            <td className="px-4 py-3.5 text-[#666D7C]">{camp.status || 'Planning'}</td>
                            <td className="px-4 py-3.5">
                              <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${
                                camp.health === 'On track' ? 'bg-[#DCFCE7] text-[#15803D]' :
                                camp.health === 'At risk' ? 'bg-[#FFEDD5] text-[#C2410C]' :
                                'bg-[#FEE2E2] text-[#B91C1C]'
                              }`}>
                                {camp.health || 'On track'}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 text-right font-semibold tabular-nums text-[#14151A] dark:text-slate-200">{campTasks.length}</td>
                            <td className="px-4 py-3.5 text-right font-semibold tabular-nums text-[#15803D]">{campPub}</td>
                            <td className="px-4 py-3.5 text-right font-semibold tabular-nums text-[#B91C1C]">{campOverdue}</td>
                            <td className="px-5 py-3.5 text-right">
                              <button
                                type="button"
                                onClick={() => navigate(`/projects/${camp.id}`)}
                                className="px-2.5 py-1 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-[#14151A] dark:text-slate-200 hover:bg-[#F4F5F7] cursor-pointer"
                              >
                                Open
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="px-5 pb-3.5">
                  <PaginationBar
                    totalItems={campaigns.length}
                    currentPage={campaignPage}
                    pageSize={campaignPageSize}
                    onPageChange={setCampaignPage}
                    onPageSizeChange={setCampaignPageSize}
                    pageSizeOptions={[10, 25, 50, 'all']}
                    itemLabel="campaign"
                  />
                </div>
              </div>
            </div>
          ) : reportTab === 'channels' ? (
            <div className="space-y-4">
              <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 p-5 rounded-2xl flex flex-col h-80">
                <h3 className="text-[13.5px] font-semibold text-[#14151A] dark:text-slate-200 mb-3 flex items-center gap-2">
                  <span className="w-2 h-2 bg-[#16A34A] rounded-full"></span> Deliverables by Media Channel
                </h3>
                <div className="flex-1 min-h-0">
                  {channelChartData.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-xs text-[#667085]">No channels registered.</div>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 480, height: 240 }}>
                      <BarChart data={channelChartData} margin={{ bottom: 10 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EAECEF" />
                        <XAxis dataKey="name" stroke="#949BA8" fontSize={11} tickLine={false} />
                        <YAxis stroke="#949BA8" fontSize={11} tickLine={false} axisLine={false} />
                        <Tooltip cursor={{ fill: 'rgba(124,106,242,0.06)' }} contentStyle={{ fontSize: '11px', borderRadius: '8px' }} />
                        <Bar dataKey="tasks" fill="#7C6AF2" radius={[6, 6, 0, 0]} maxBarSize={36}>
                          {channelChartData.map((_, index) => (
                            <Cell key={`ch-cell-${index}`} fill={COLORS[index % COLORS.length]} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {channelChartData.map((ch, idx) => {
                  const chTasks = filteredTasks.filter((t) => (t.channel || 'Other') === ch.name);
                  const chPub = chTasks.filter((t) => t.status === 'Published' || t.status === 'Approved').length;
                  const chPending = chTasks.filter((t) => t.status === 'In Review' || t.approval_status === 'Review Requested' || t.approval_status === 'Pending Review').length;
                  const rate = chTasks.length > 0 ? Math.round((chPub / chTasks.length) * 100) : 0;
                  const accent = COLORS[idx % COLORS.length];
                  return (
                    <div
                      key={ch.name}
                      className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: accent }} />
                          <h4 className="text-[14px] font-bold text-[#14151A] dark:text-white truncate">{ch.name}</h4>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setChannelFilter(ch.name);
                            setReportTab('overview');
                          }}
                          className="text-[11px] font-semibold text-[#7C6AF2] hover:underline cursor-pointer shrink-0"
                        >
                          Filter
                        </button>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="p-2 rounded-xl bg-[#F8F9FB] dark:bg-slate-800/60">
                          <p className="text-[10px] font-semibold text-[#667085] uppercase">Total</p>
                          <p className="text-[15px] font-bold text-[#14151A] dark:text-white tabular-nums">{chTasks.length}</p>
                        </div>
                        <div className="p-2 rounded-xl bg-[#F8F9FB] dark:bg-slate-800/60">
                          <p className="text-[10px] font-semibold text-[#667085] uppercase">Published</p>
                          <p className="text-[15px] font-bold text-[#15803D] tabular-nums">{chPub}</p>
                        </div>
                        <div className="p-2 rounded-xl bg-[#F8F9FB] dark:bg-slate-800/60">
                          <p className="text-[10px] font-semibold text-[#667085] uppercase">Review</p>
                          <p className="text-[15px] font-bold text-[#F59E0B] tabular-nums">{chPending}</p>
                        </div>
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-semibold">
                          <span className="text-[#666D7C]">Publish Rate</span>
                          <span className="text-[#14151A] dark:text-white tabular-nums">{rate}%</span>
                        </div>
                        <div className="w-full h-1.5 bg-[#F4F5F7] dark:bg-slate-800 rounded-full overflow-hidden">
                          <div className="h-full rounded-full" style={{ width: `${rate}%`, backgroundColor: accent }} />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <>
          {/* Social Media & Website Engagement Strip */}
          {(reportOverviewPackage.engagementSummary.totalReach > 0 ||
            reportOverviewPackage.engagementSummary.totalAudience > 0) && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              {[
                {
                  label: 'Total Reach & Views',
                  val: reportOverviewPackage.engagementSummary.totalReach.toLocaleString('id-ID'),
                  sub: `${reportOverviewPackage.engagementSummary.postsCount} konten terukur`,
                  dot: 'bg-[#7C6AF2]',
                },
                {
                  label: 'Total Engagements',
                  val: reportOverviewPackage.engagementSummary.totalInteractions.toLocaleString('id-ID'),
                  sub: `${reportOverviewPackage.engagementSummary.totalLikes.toLocaleString('id-ID')} likes • ${reportOverviewPackage.engagementSummary.totalComments.toLocaleString('id-ID')} comm.`,
                  dot: 'bg-[#F59E0B]',
                },
                {
                  label: 'Weighted Engagement Rate',
                  val: `${reportOverviewPackage.engagementSummary.weightedErPct.toFixed(2)}%`,
                  sub: `Avg/post ${reportOverviewPackage.engagementSummary.unweightedAvgErPct.toFixed(2)}%`,
                  dot: 'bg-[#16A34A]',
                },
                {
                  label: 'Total Audience',
                  val: reportOverviewPackage.engagementSummary.totalAudience.toLocaleString('id-ID'),
                  sub: `${reportOverviewPackage.engagementSummary.platformRows.length} platform aktif`,
                  dot: 'bg-[#EC4899]',
                },
              ].map((card) => (
                <div
                  key={card.label}
                  className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-4"
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#666D7C] dark:text-slate-400">
                    <span className={`w-2 h-2 rounded-full ${card.dot}`} />
                    <span className="truncate">{card.label}</span>
                  </div>
                  <p className="text-[20px] font-bold text-[#14151A] dark:text-white mt-1.5 tabular-nums">
                    {card.val}
                  </p>
                  <p className="text-[11px] text-[#667085] mt-0.5 truncate">{card.sub}</p>
                </div>
              ))}
            </div>
          )}

          {/* Visualizations Charts Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            
            {/* Chart 1: Content by Status (Pie) */}
            <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 p-5 rounded-2xl flex flex-col h-80">
              <h3 className="text-[13.5px] font-semibold text-[#14151A] dark:text-slate-200 mb-3 flex items-center gap-2">
                <span className="w-2 h-2 bg-[#7C6AF2] rounded-full"></span> Content Status Distribution
              </h3>
              <div className="flex-1 min-h-0">
                <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 320, height: 240 }}>
                  <PieChart>
                    <Pie
                      data={statusChartData}
                      cx="50%"
                      cy="45%"
                      innerRadius={50}
                      outerRadius={75}
                      paddingAngle={3}
                      dataKey="value"
                    >
                      {statusChartData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={{ fontSize: '11px', borderRadius: '8px' }} />
                    <Legend layout="horizontal" align="center" verticalAlign="bottom" wrapperStyle={{ fontSize: '10px' }} formatter={(value) => <span className="text-[#14151A] dark:text-slate-200">{value}</span>} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Chart 2: Content by Channel (Bar) */}
            <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 p-5 rounded-2xl flex flex-col h-80">
              <h3 className="text-[13.5px] font-semibold text-[#14151A] dark:text-slate-200 mb-3 flex items-center gap-2">
                <span className="w-2 h-2 bg-[#16A34A] rounded-full"></span> Content by Media Channel
              </h3>
              <div className="flex-1 min-h-0">
                {channelChartData.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-[#667085]">No channels registered.</div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 320, height: 240 }}>
                    <BarChart data={channelChartData} margin={{ bottom: 10 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EAECEF" />
                      <XAxis dataKey="name" stroke="#949BA8" fontSize={10} tickLine={false} />
                      <YAxis stroke="#949BA8" fontSize={10} tickLine={false} axisLine={false} />
                      <Tooltip cursor={{ fill: 'rgba(124,106,242,0.06)' }} contentStyle={{ fontSize: '11px', borderRadius: '8px' }} />
                      <Bar dataKey="tasks" fill="#7C6AF2" radius={[5, 5, 0, 0]} maxBarSize={28}>
                        {channelChartData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* Chart 3: Weekly Published (Area) */}
            <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 p-5 rounded-2xl flex flex-col h-80">
              <h3 className="text-[13.5px] font-semibold text-[#14151A] dark:text-slate-200 mb-3 flex items-center gap-2">
                <span className="w-2 h-2 bg-[#7C6AF2] rounded-full"></span> Content Publication Trend (Weekly)
              </h3>
              <div className="flex-1 min-h-0">
                <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 320, height: 240 }}>
                  <AreaChart data={weeklyTrendData} margin={{ left: -10, right: 10, bottom: 5 }}>
                    <defs>
                      <linearGradient id="colorPub" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#7C6AF2" stopOpacity={0.22}/>
                        <stop offset="95%" stopColor="#7C6AF2" stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#EAECEF" vertical={false} />
                    <XAxis dataKey="name" stroke="#949BA8" fontSize={10} tickLine={false} />
                    <YAxis stroke="#949BA8" fontSize={10} tickLine={false} axisLine={false} />
                    <Tooltip contentStyle={{ fontSize: '11px', borderRadius: '8px' }} />
                    <Area type="monotone" dataKey="publications" stroke="#7C6AF2" strokeWidth={2} fillOpacity={1} fill="url(#colorPub)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Chart 4: Task by Priority (Bar) */}
            <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 p-5 rounded-2xl flex flex-col h-80">
              <h3 className="text-[13.5px] font-semibold text-[#14151A] dark:text-slate-200 mb-3 flex items-center gap-2">
                <span className="w-2 h-2 bg-[#F59E0B] rounded-full"></span> Priority Distribution
              </h3>
              <div className="flex-1 min-h-0">
                <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 320, height: 240 }}>
                  <BarChart data={priorityChartData} margin={{ bottom: 10 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EAECEF" />
                    <XAxis dataKey="name" stroke="#949BA8" fontSize={10} tickLine={false} />
                    <YAxis stroke="#949BA8" fontSize={10} tickLine={false} axisLine={false} />
                    <Tooltip cursor={{ fill: 'rgba(124,106,242,0.06)' }} contentStyle={{ fontSize: '11px', borderRadius: '8px' }} />
                    <Bar dataKey="count" radius={[5, 5, 0, 0]} maxBarSize={28}>
                      {priorityChartData.map((entry, index) => {
                        const colorsMap: Record<string, string> = { High: '#DC2626', Medium: '#F59E0B', Low: '#16A34A' };
                        return <Cell key={`cell-${index}`} fill={colorsMap[entry.name] || '#7C6AF2'} />;
                      })}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Chart 5: Active Campaign Progress list */}
            {activeCampaignsProgress.length > 0 && (
              <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 p-5 rounded-2xl flex flex-col h-80 lg:col-span-2">
                <h3 className="text-[13.5px] font-semibold text-[#14151A] dark:text-slate-200 mb-4 flex items-center gap-2">
                  <span className="w-2 h-2 bg-[#7C6AF2] rounded-full"></span> Active Project Progress (%)
                </h3>
                <div className="flex-1 space-y-4 overflow-y-auto pr-1">
                  {activeCampaignsProgress.map((c) => (
                    <div key={c.name} className="space-y-1">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span className="text-slate-800 dark:text-slate-200 truncate pr-4">{c.name}</span>
                        <span className="text-indigo-600 dark:text-indigo-400 flex-shrink-0">{c.progress}%</span>
                      </div>
                      <div className="w-full h-2 bg-slate-100 dark:bg-slate-900 rounded-full overflow-hidden shadow-inner">
                        <div 
                          className="h-full bg-indigo-600 rounded-full transition-all duration-500"
                          style={{ width: `${c.progress}%` }}
                        ></div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

          </div>

          {/* Details Tables Section */}
          <div className="space-y-4">
            <h2 className="text-[15px] font-bold text-[#14151A] dark:text-white flex items-center gap-2">
              <Layers size={16} className="text-[#7C6AF2]" /> Content Details by Category
            </h2>

            <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
              
              {/* Table 1: Recent Published */}
              <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col h-[280px]">
                <div className="bg-[#FAFAFB] dark:bg-slate-900/40 px-4 py-3 border-b border-[#EAECEF] dark:border-slate-800 font-semibold text-xs text-[#14151A] dark:text-slate-300 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#16A34A]"></span> Recently Published Content
                </div>
                <div className="flex-1 overflow-auto">
                  {tablesData.published.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-xs text-[#667085]">No published content yet.</div>
                  ) : (
                    <table className="w-full text-left text-xs min-w-[320px]">
                      <tbody>
                        {tablesData.published.map(t => (
                          <tr key={t.id} className="border-b border-[#EAECEF]/70 dark:border-slate-800/40 hover:bg-[#F8F9FB] dark:hover:bg-slate-800/20">
                            <td className="p-3 font-semibold text-[#14151A] dark:text-slate-200 truncate max-w-[150px]">{t.title}</td>
                            <td className="p-3 text-[#666D7C] text-[10px] uppercase font-bold tracking-wider">{t.channel || '-'}</td>
                            <td className="p-3 text-[#666D7C] text-right">{t.due_date ? formatDate(t.due_date) : '-'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>

              {/* Table 2: Pending Approval */}
              <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col h-[280px]">
                <div className="bg-[#FAFAFB] dark:bg-slate-900/40 px-4 py-3 border-b border-[#EAECEF] dark:border-slate-800 font-semibold text-xs text-[#14151A] dark:text-slate-300 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#7C6AF2]"></span> Pending Review
                </div>
                <div className="flex-1 overflow-auto">
                  {tablesData.pending.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-xs text-[#667085]">No pending reviews.</div>
                  ) : (
                    <table className="w-full text-left text-xs min-w-[320px]">
                      <tbody>
                        {tablesData.pending.map(t => (
                          <tr key={t.id} className="border-b border-[#EAECEF]/70 dark:border-slate-800/40 hover:bg-[#F8F9FB] dark:hover:bg-slate-800/20">
                            <td className="p-3 font-semibold text-[#14151A] dark:text-slate-200 truncate max-w-[150px]">{t.title}</td>
                            <td className="p-3 text-[#666D7C] text-[10px] uppercase font-bold tracking-wider">{t.channel || '-'}</td>
                            <td className="p-3 text-[#666D7C] text-right">{t.due_date ? formatDate(t.due_date) : '-'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>

              {/* Table 3: Overdue & Revisions */}
              <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col h-[280px]">
                <div className="bg-[#FAFAFB] dark:bg-slate-900/40 px-4 py-3 border-b border-[#EAECEF] dark:border-slate-800 font-semibold text-xs text-[#14151A] dark:text-slate-300 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#DC2626]"></span> Overdue / Needs Revision
                </div>
                <div className="flex-1 overflow-auto">
                  {tablesData.overdueRevisions.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-xs text-[#667085]">No overdue or revision tasks.</div>
                  ) : (
                    <table className="w-full text-left text-xs min-w-[320px]">
                      <tbody>
                        {tablesData.overdueRevisions.map(t => (
                          <tr key={t.id} className="border-b border-[#EAECEF]/70 dark:border-slate-800/40 hover:bg-[#F8F9FB] dark:hover:bg-slate-800/20">
                            <td className="p-3 font-semibold text-[#14151A] dark:text-slate-200 truncate max-w-[150px]">{t.title}</td>
                            <td className="p-3">
                              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                t.approval_status === 'Needs Revision' ? 'bg-[#FFEDD5] text-[#C2410C]' : 'bg-[#FEE2E2] text-[#B91C1C]'
                              }`}>
                                {t.approval_status === 'Needs Revision' ? 'Revision' : 'Overdue'}
                              </span>
                            </td>
                            <td className="p-3 text-[#666D7C] text-right">{t.due_date ? formatDate(t.due_date) : '-'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>

            </div>
          </div>
            </>
          )}
        </>
      )}

      {/* ─── Export Format & Filter Builder Modal ─── */}
      {activeWorkspace?.id && (
        <ReportExportModal
          isOpen={isExportModalOpen}
          onClose={() => setIsExportModalOpen(false)}
          workspaceId={activeWorkspace.id}
          workspaceName={activeWorkspace.name || 'Workspace'}
          generatedBy={{
            name: profile?.full_name || 'Workspace User',
            email: profile?.email || null,
          }}
          tasks={tasks}
          campaigns={campaigns}
          availableChannels={availableChannels}
          availableStatuses={availableStatuses}
          directoryMembers={directoryMembers}
          socialOverview={socialOverview}
          initialOptions={activeQueryOptions}
          initialFormat={exportInitialFormat}
          isExporting={isExporting}
          onConfirmExport={handleConfirmFormattedExport}
        />
      )}

      {/* ─── Export History Modal ─── */}
      {isHistoryOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-900 rounded-[16px] max-w-[95vw] sm:max-w-md w-full shadow-[0_12px_36px_rgba(20,21,26,0.12)] border border-[#EAECEF] dark:border-slate-800 flex flex-col max-h-[85dvh]">
            <div className="p-6 flex items-center justify-between border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <History className="text-indigo-600" size={20} /> Recent Exports
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">Your recently generated report files</p>
              </div>
              <button type="button" onClick={() => setIsHistoryOpen(false)} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
                <X size={20} />
              </button>
            </div>
            
            <div className="flex-1 overflow-y-auto p-2">
              {isLoadingHistory ? (
                <ListRowsSkeleton rows={4} label="Loading recent exports..." />
              ) : recentExports.length === 0 ? (
                <div className="text-center py-12 text-slate-500 text-sm">
                  <FileText className="mx-auto mb-2 text-slate-300 dark:text-slate-700" size={32} />
                  No recent exports found.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {recentExports.map((file) => (
                    <div key={file.name} className="p-4 hover:bg-slate-50 dark:hover:bg-slate-800/50 flex items-center justify-between group transition-colors">
                      <div className="flex items-start gap-3 overflow-hidden">
                        <div className="mt-1 w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 flex items-center justify-center shrink-0">
                          <FileText size={16} />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-800 dark:text-slate-200 truncate">{file.name}</p>
                          <div className="flex items-center gap-2 text-[10px] text-slate-500 mt-0.5 uppercase tracking-wider font-semibold">
                            <span>{new Date(file.created_at).toLocaleDateString()}</span>
                            <span>•</span>
                            <span>{(file.size / 1024).toFixed(1)} KB</span>
                          </div>
                        </div>
                      </div>
                      <button type="button"
                        onClick={() => handleDownloadExport(file.name)}
                        disabled={downloadingFile === file.name}
                        className="p-2 text-slate-400 hover:text-indigo-600 bg-white dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 border border-slate-200 dark:border-slate-700 rounded-xl shadow-sm opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-all shrink-0 ml-3 disabled:opacity-50"
                        title="Download CSV Securely"
                      >
                        {downloadingFile === file.name ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
