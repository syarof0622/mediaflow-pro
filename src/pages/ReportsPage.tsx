import { isSupabaseConfigured } from '../lib/supabase';
import { useDemoStore } from '../store/demoStore';
import React, { useState, useEffect, useMemo } from 'react';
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
  FileText
} from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { useAppStore } from '../store/appStore';
import { taskService } from '../services/taskService';
import { campaignService } from '../services/campaignService';
import { reportExportService, ReportExportFile } from '../services/reportExportService';
import { Project, Task } from '../types';
import { formatDate } from '../lib/utils';
import { showToast } from '../lib/toast';

const COLORS = ['#6366F1', '#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#EC4899', '#8B5CF6', '#64748B'];

export function ReportsPage() {
  const { workspace: authWorkspace } = useAuthStore();
  const { currentWorkspace } = useDemoStore();
  const activeWorkspace = (isSupabaseConfigured ? authWorkspace : currentWorkspace);

  // Data State
  const [campaigns, setCampaigns] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters State
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | '7days' | '30days'>('all');
  const [campaignFilter, setCampaignFilter] = useState<string>('all');
  const [channelFilter, setChannelFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Export State
  const [isExporting, setIsExporting] = useState(false);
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
      const [campaignsData, tasksData] = await Promise.all([
        campaignService.listCampaigns(activeWorkspace.id),
        taskService.listTasks(activeWorkspace.id)
      ]);
      setCampaigns(campaignsData);
      setTasks(tasksData);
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

  const handleExport = async () => {
    if (!activeWorkspace?.id || filteredTasks.length === 0) return;
    setIsExporting(true);
    try {
      const url = await reportExportService.uploadExport(activeWorkspace.id, activeWorkspace.name, filteredTasks, campaigns, {
        dateRange: dateFilter,
        campaign: campaignFilter,
        channel: channelFilter,
        status: statusFilter,
      });
      
      const link = document.createElement('a');
      link.href = url;
      link.download = `media_report_${new Date().getTime()}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      showToast.success('Report exported successfully.');
      if (isHistoryOpen) {
        loadRecentExports();
      }
    } catch (err: any) {
      console.error(err);
      showToast.error('Failed to export report.');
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

  // Filtering Logic
  const filteredTasks = useMemo(() => {
    return tasks.filter(task => {
      // Campaign Filter
      if (campaignFilter !== 'all' && task.project_id !== campaignFilter && (task as any).campaign_id !== campaignFilter) {
        return false;
      }
      // Channel Filter
      if (channelFilter !== 'all' && task.channel !== channelFilter) {
        return false;
      }
      // Status Filter
      if (statusFilter !== 'all' && task.status !== statusFilter) {
        return false;
      }
      // Date Filter
      if (task.due_date) {
        const date = new Date(task.due_date);
        const now = new Date();
        if (dateFilter === 'today') {
          if (date.toDateString() !== now.toDateString()) return false;
        } else if (dateFilter === '7days') {
          const sevenDaysAgo = new Date();
          sevenDaysAgo.setDate(now.getDate() - 7);
          if (date < sevenDaysAgo) return false;
        } else if (dateFilter === '30days') {
          const thirtyDaysAgo = new Date();
          thirtyDaysAgo.setDate(now.getDate() - 30);
          if (date < thirtyDaysAgo) return false;
        }
      } else if (dateFilter !== 'all') {
        return false; // Skip tasks without due date if a date filter is applied
      }

      return true;
    });
  }, [tasks, dateFilter, campaignFilter, channelFilter, statusFilter]);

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
    return (
      <div className="flex-1 p-6 space-y-8 bg-slate-50 dark:bg-slate-900/50 overflow-y-auto">
        {/* Shimmer header */}
        <div className="flex justify-between items-center pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="space-y-2">
            <div className="h-8 w-48 bg-slate-200 dark:bg-slate-800 animate-pulse rounded-lg"></div>
            <div className="h-4 w-64 bg-slate-200 dark:bg-slate-800 animate-pulse rounded-md"></div>
          </div>
          <div className="h-10 w-32 bg-slate-200 dark:bg-slate-800 animate-pulse rounded-xl"></div>
        </div>

        {/* Shimmer Filter Bar */}
        <div className="h-16 bg-white dark:bg-slate-800 animate-pulse rounded-2xl shadow-sm"></div>

        {/* Shimmer Cards Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="h-24 bg-white dark:bg-slate-800 animate-pulse rounded-2xl shadow-sm"></div>
          ))}
        </div>

        {/* Shimmer Charts Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-80 bg-white dark:bg-slate-800 animate-pulse rounded-2xl shadow-sm"></div>
          <div className="h-80 bg-white dark:bg-slate-800 animate-pulse rounded-2xl shadow-sm"></div>
        </div>
      </div>
    );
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
    <div className="mobile-page-canvas flex-1 flex flex-col h-full bg-slate-50 dark:bg-slate-900/40 overflow-hidden relative">
      {/* Header Panel */}
      <div className="page-command-bar flex-shrink-0 px-4 sm:px-6 py-4 sm:py-6 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 z-10 relative">
        <div className="page-command-title">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
            <div className="w-9 h-9 bg-indigo-600 rounded-xl flex items-center justify-center shadow-sm shadow-indigo-500/20">
              <BarChart2 size={18} className="text-white" />
            </div>
            Media Reports
          </h1>
          <p className="text-slate-500 text-xs mt-1.5 ml-[46px]">
            Publication performance reports, approval statuses, and creative team progress.
          </p>
        </div>
        
        {/* Export Action Buttons */}
        <div className="page-command-actions flex items-center gap-2 flex-shrink-0 w-full sm:w-auto justify-between sm:justify-start">
          <button type="button" 
            onClick={() => setIsHistoryOpen(true)}
            className="flex items-center justify-center p-2.5 bg-white dark:bg-slate-800 text-slate-500 hover:text-indigo-600 border border-slate-200 dark:border-slate-700 rounded-xl transition-colors tooltip-trigger relative group"
            aria-label="Recent Exports"
          >
            <History size={18} />
            <span className="absolute -top-10 left-1/2 -translate-x-1/2 bg-slate-900 text-white text-[10px] font-bold px-2 py-1 rounded opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none">Recent Exports</span>
          </button>
          
          <button type="button" 
            onClick={handleExport}
            disabled={isExporting || filteredTasks.length === 0}
            className="flex-1 sm:flex-none justify-center px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold flex items-center gap-2 transition-colors disabled:opacity-50"
          >
            {isExporting ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
            {isExporting ? 'Exporting...' : 'Export Report'}
          </button>
        </div>
      </div>
      
      <div className="flex-1 overflow-y-auto w-full p-4 sm:p-6 space-y-6 pb-24">
      {/* Filter Control Bar */}
      <div className="bg-white dark:bg-slate-800 border border-slate-200/60 dark:border-slate-800/80 p-4 rounded-2xl shadow-sm space-y-3">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-400 uppercase tracking-wider">
          <Filter size={12} className="text-indigo-500" /> Filter Report Data
        </div>
        
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          
          {/* Date Range Filter */}
          <div className="space-y-1">
            <label className="block text-[10px] font-bold text-slate-500 uppercase">Date Range</label>
            <select
              value={dateFilter}
              onChange={(e: any) => setDateFilter(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border rounded-lg text-sm"
            >
              <option value="all">All Time</option>
              <option value="today">Today</option>
              <option value="7days">Last 7 Days</option>
              <option value="30days">Last 30 Days</option>
            </select>
          </div>

          {/* Campaign Filter */}
          <div className="space-y-1">
            <label className="block text-[10px] font-bold text-slate-500 uppercase">Campaign / Project</label>
            <select
              value={campaignFilter}
              onChange={(e) => setCampaignFilter(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border rounded-lg text-sm"
            >
              <option value="all">All Campaigns</option>
              {campaigns.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          {/* Channel Filter */}
          <div className="space-y-1">
            <label className="block text-[10px] font-bold text-slate-500 uppercase">Media Channel</label>
            <select
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border rounded-lg text-sm"
            >
              <option value="all">All Channels</option>
              {availableChannels.map(ch => (
                <option key={ch} value={ch}>{ch}</option>
              ))}
            </select>
          </div>

          {/* Status Filter */}
          <div className="space-y-1">
            <label className="block text-[10px] font-bold text-slate-500 uppercase">Workflow Status</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border rounded-lg text-sm"
            >
              <option value="all">All Statuses</option>
              {availableStatuses.map(st => (
                <option key={st} value={st}>{st}</option>
              ))}
            </select>
          </div>

        </div>
      </div>

      {filteredTasks.length === 0 && campaigns.length === 0 ? (
        /* Empty state view */
        <div className="p-16 text-center bg-white dark:bg-slate-800 border border-dashed border-slate-200 dark:border-slate-800 rounded-3xl text-slate-400 max-w-lg mx-auto">
          <Info className="mx-auto mb-3 text-indigo-400 animate-pulse" size={40} />
          <h3 className="text-xl font-bold text-slate-800 dark:text-white mb-2">No Report Data</h3>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Your workspace does not have any active campaigns or tasks yet. Create a new campaign or task to generate reports.
          </p>
        </div>
      ) : filteredTasks.length === 0 ? (
        /* Empty Filtered State */
        <div className="p-12 text-center bg-white dark:bg-slate-800 border border-dashed border-slate-200 dark:border-slate-800 rounded-3xl text-slate-400 max-w-lg mx-auto">
          <AlertTriangle className="mx-auto mb-3 text-amber-500" size={40} />
          <h3 className="text-xl font-bold text-slate-800 dark:text-white mb-2">No Matching Results</h3>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            No tasks or campaigns fit your active filter combination.
          </p>
          <button type="button" 
            onClick={() => { setDateFilter('all'); setCampaignFilter('all'); setChannelFilter('all'); setStatusFilter('all'); }}
            className="mt-4 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
          >
            Reset All Filters
          </button>
        </div>
      ) : (
        <>
          {/* KPI Summary Cards Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            
            {/* Total Content Card */}
            <div className="bg-white dark:bg-slate-800 border border-slate-200/60 dark:border-slate-800/80 p-4 rounded-2xl shadow-sm flex items-center justify-between">
              <div className="space-y-1">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Total Content</span>
                <span className="text-2xl font-black text-slate-800 dark:text-white">{kpis.total}</span>
              </div>
              <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 flex items-center justify-center flex-shrink-0">
                <Layers size={18} />
              </div>
            </div>

            {/* Published Content Card */}
            <div className="bg-white dark:bg-slate-800 border border-slate-200/60 dark:border-slate-800/80 p-4 rounded-2xl shadow-sm flex items-center justify-between">
              <div className="space-y-1">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Published</span>
                <span className="text-2xl font-black text-emerald-600 dark:text-emerald-400">{kpis.published}</span>
              </div>
              <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 flex items-center justify-center flex-shrink-0">
                <CheckCircle2 size={18} />
              </div>
            </div>

            {/* Pending Approval Card */}
            <div className="bg-white dark:bg-slate-800 border border-slate-200/60 dark:border-slate-800/80 p-4 rounded-2xl shadow-sm flex items-center justify-between">
              <div className="space-y-1">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Pending Review</span>
                <span className="text-2xl font-black text-blue-600 dark:text-blue-400">{kpis.pending}</span>
              </div>
              <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 flex items-center justify-center flex-shrink-0">
                <MessageSquare size={18} />
              </div>
            </div>

            {/* Overdue Content Card */}
            <div className="bg-white dark:bg-slate-800 border border-slate-200/60 dark:border-slate-800/80 p-4 rounded-2xl shadow-sm flex items-center justify-between">
              <div className="space-y-1">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Overdue Content</span>
                <span className="text-2xl font-black text-rose-600 dark:text-rose-400">{kpis.overdue}</span>
              </div>
              <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 flex items-center justify-center flex-shrink-0">
                <Clock size={18} />
              </div>
            </div>

            {/* Active Campaigns Card */}
            <div className="bg-white dark:bg-slate-800 border border-slate-200/60 dark:border-slate-800/80 p-4 rounded-2xl shadow-sm flex items-center justify-between">
              <div className="space-y-1">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Active Projects</span>
                <span className="text-2xl font-black text-amber-600 dark:text-amber-400">{kpis.activeCampaigns}</span>
              </div>
              <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 flex items-center justify-center flex-shrink-0">
                <Megaphone size={18} />
              </div>
            </div>

          </div>

          {/* Visualizations Charts Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            
            {/* Chart 1: Content by Status (Pie) */}
            <div className="bg-white dark:bg-slate-800 border border-slate-200/60 dark:border-slate-800/80 p-5 rounded-2xl shadow-sm flex flex-col h-80">
              <h3 className="text-sm font-bold text-slate-700 dark:text-slate-300 mb-3 flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-indigo-500 rounded-full"></span> Content Status Distribution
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
                    <Legend layout="horizontal" align="center" verticalAlign="bottom" wrapperStyle={{ fontSize: '10px' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Chart 2: Content by Channel (Bar) */}
            <div className="bg-white dark:bg-slate-800 border border-slate-200/60 dark:border-slate-800/80 p-5 rounded-2xl shadow-sm flex flex-col h-80">
              <h3 className="text-sm font-bold text-slate-700 dark:text-slate-300 mb-3 flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-emerald-500 rounded-full"></span> Content by Media Channel
              </h3>
              <div className="flex-1 min-h-0">
                {channelChartData.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400">No channels registered.</div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 320, height: 240 }}>
                    <BarChart data={channelChartData} margin={{ bottom: 10 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                      <XAxis dataKey="name" stroke="#94a3b8" fontSize={10} tickLine={false} />
                      <YAxis stroke="#94a3b8" fontSize={10} tickLine={false} axisLine={false} />
                      <Tooltip cursor={{ fill: 'rgba(99,102,241,0.05)' }} contentStyle={{ fontSize: '11px', borderRadius: '8px' }} />
                      <Bar dataKey="tasks" fill="#3B82F6" radius={[4, 4, 0, 0]} maxBarSize={30}>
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
            <div className="bg-white dark:bg-slate-800 border border-slate-200/60 dark:border-slate-800/80 p-5 rounded-2xl shadow-sm flex flex-col h-80">
              <h3 className="text-sm font-bold text-slate-700 dark:text-slate-300 mb-3 flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-blue-500 rounded-full"></span> Content Publication Trend (Weekly)
              </h3>
              <div className="flex-1 min-h-0">
                <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 320, height: 240 }}>
                  <AreaChart data={weeklyTrendData} margin={{ left: -10, right: 10, bottom: 5 }}>
                    <defs>
                      <linearGradient id="colorPub" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#6366F1" stopOpacity={0.2}/>
                        <stop offset="95%" stopColor="#6366F1" stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                    <XAxis dataKey="name" stroke="#94a3b8" fontSize={10} tickLine={false} />
                    <YAxis stroke="#94a3b8" fontSize={10} tickLine={false} axisLine={false} />
                    <Tooltip contentStyle={{ fontSize: '11px', borderRadius: '8px' }} />
                    <Area type="monotone" dataKey="publications" stroke="#6366F1" strokeWidth={2} fillOpacity={1} fill="url(#colorPub)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Chart 4: Task by Priority (Bar) */}
            <div className="bg-white dark:bg-slate-800 border border-slate-200/60 dark:border-slate-800/80 p-5 rounded-2xl shadow-sm flex flex-col h-80">
              <h3 className="text-sm font-bold text-slate-700 dark:text-slate-300 mb-3 flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-rose-500 rounded-full"></span> Priority Distribution
              </h3>
              <div className="flex-1 min-h-0">
                <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 320, height: 240 }}>
                  <BarChart data={priorityChartData} margin={{ bottom: 10 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                    <XAxis dataKey="name" stroke="#94a3b8" fontSize={10} tickLine={false} />
                    <YAxis stroke="#94a3b8" fontSize={10} tickLine={false} axisLine={false} />
                    <Tooltip cursor={{ fill: 'rgba(99,102,241,0.05)' }} contentStyle={{ fontSize: '11px', borderRadius: '8px' }} />
                    <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={30}>
                      {priorityChartData.map((entry, index) => {
                        const colorsMap: Record<string, string> = { High: '#EF4444', Medium: '#F59E0B', Low: '#10B981' };
                        return <Cell key={`cell-${index}`} fill={colorsMap[entry.name] || '#3B82F6'} />;
                      })}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Chart 5: Active Campaign Progress list */}
            {activeCampaignsProgress.length > 0 && (
              <div className="bg-white dark:bg-slate-800 border border-slate-200/60 dark:border-slate-800/80 p-5 rounded-2xl shadow-sm flex flex-col h-80 lg:col-span-2">
                <h3 className="text-sm font-bold text-slate-700 dark:text-slate-300 mb-4 flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 bg-purple-500 rounded-full"></span> Active Project Progress (%)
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
          <div className="space-y-6">
            <h2 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
              <Layers size={18} className="text-indigo-600" /> Content Details by Category
            </h2>

            <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
              
              {/* Table 1: Recent Published */}
              <div className="bg-white dark:bg-slate-800 border border-slate-200/60 dark:border-slate-800/80 rounded-2xl shadow-sm overflow-hidden flex flex-col h-[280px]">
                <div className="bg-slate-50 dark:bg-slate-900/40 p-3 border-b border-slate-100 dark:border-slate-800/60 font-bold text-xs text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500"></span> Recently Published Content
                </div>
                <div className="flex-1 overflow-y-auto">
                  {tablesData.published.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-xs text-slate-400">No published content yet.</div>
                  ) : (
                    <table className="w-full text-left text-xs">
                      <tbody>
                        {tablesData.published.map(t => (
                          <tr key={t.id} className="border-b border-slate-50 dark:border-slate-800/20 hover:bg-slate-50/50 dark:hover:bg-slate-800/20">
                            <td className="p-3 font-semibold text-slate-800 dark:text-slate-200 truncate max-w-[150px]">{t.title}</td>
                            <td className="p-3 text-slate-400 text-[10px] uppercase font-bold tracking-wider">{t.channel || '-'}</td>
                            <td className="p-3 text-slate-500 text-right">{t.due_date ? formatDate(t.due_date) : '-'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>

              {/* Table 2: Pending Approval */}
              <div className="bg-white dark:bg-slate-800 border border-slate-200/60 dark:border-slate-800/80 rounded-2xl shadow-sm overflow-hidden flex flex-col h-[280px]">
                <div className="bg-slate-50 dark:bg-slate-900/40 p-3 border-b border-slate-100 dark:border-slate-800/60 font-bold text-xs text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-blue-500"></span> Pending Review
                </div>
                <div className="flex-1 overflow-y-auto">
                  {tablesData.pending.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-xs text-slate-400">No pending reviews.</div>
                  ) : (
                    <table className="w-full text-left text-xs">
                      <tbody>
                        {tablesData.pending.map(t => (
                          <tr key={t.id} className="border-b border-slate-50 dark:border-slate-800/20 hover:bg-slate-50/50 dark:hover:bg-slate-800/20">
                            <td className="p-3 font-semibold text-slate-800 dark:text-slate-200 truncate max-w-[150px]">{t.title}</td>
                            <td className="p-3 text-slate-400 text-[10px] uppercase font-bold tracking-wider">{t.channel || '-'}</td>
                            <td className="p-3 text-slate-500 text-right">{t.due_date ? formatDate(t.due_date) : '-'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>

              {/* Table 3: Overdue & Revisions */}
              <div className="bg-white dark:bg-slate-800 border border-slate-200/60 dark:border-slate-800/80 rounded-2xl shadow-sm overflow-hidden flex flex-col h-[280px]">
                <div className="bg-slate-50 dark:bg-slate-900/40 p-3 border-b border-slate-100 dark:border-slate-800/60 font-bold text-xs text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-rose-500"></span> Overdue / Needs Revision
                </div>
                <div className="flex-1 overflow-y-auto">
                  {tablesData.overdueRevisions.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-xs text-slate-400">No overdue or revision tasks.</div>
                  ) : (
                    <table className="w-full text-left text-xs">
                      <tbody>
                        {tablesData.overdueRevisions.map(t => (
                          <tr key={t.id} className="border-b border-slate-50 dark:border-slate-800/20 hover:bg-slate-50/50 dark:hover:bg-slate-800/20">
                            <td className="p-3 font-semibold text-slate-800 dark:text-slate-200 truncate max-w-[150px]">{t.title}</td>
                            <td className="p-3">
                              <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${
                                t.approval_status === 'Needs Revision' ? 'bg-amber-100 text-amber-700' : 'bg-rose-100 text-rose-700'
                              }`}>
                                {t.approval_status === 'Needs Revision' ? 'Revision' : 'Overdue'}
                              </span>
                            </td>
                            <td className="p-3 text-slate-500 text-right">{t.due_date ? formatDate(t.due_date) : '-'}</td>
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

      {/* ─── Export History Modal ─── */}
      {isHistoryOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-[95vw] sm:max-w-md w-full shadow-xl border border-slate-200 dark:border-slate-800 flex flex-col max-h-[85vh]">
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
                <div className="flex items-center justify-center py-12">
                  <Loader2 size={24} className="animate-spin text-indigo-500" />
                </div>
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
