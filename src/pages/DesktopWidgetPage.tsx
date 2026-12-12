import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { format, isPast, isToday, parseISO, addDays } from 'date-fns';
import {
  Zap,
  Plus,
  Check,
  RefreshCw,
  Pin,
  ExternalLink,
  Calendar,
  Flag,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Clock,
  LogIn,
  Folder,
} from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { useDemoStore } from '../store/demoStore';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { taskService } from '../services/taskService';
import { campaignService } from '../services/campaignService';
import { Task, Project } from '../types';
import { SkeletonBlock } from '../components/layout/LoadingSkeleton';

type FilterTab = 'today' | 'open' | 'done';

const STATUS_OPTIONS = [
  'Idea',
  'Draft',
  'In Design',
  'In Review',
  'Needs Revision',
  'Approved',
  'Scheduled',
  'Published',
] as const;

const PRIORITY_OPTIONS = ['Urgent', 'High', 'Medium', 'Low'] as const;

function postNativeMessage(payload: Record<string, unknown>) {
  try {
    (window as any).webkit?.messageHandlers?.macWidget?.postMessage(payload);
  } catch {
    // Ignore outside macOS WKWebView
  }
}

export function DesktopWidgetPage() {
  const { session, profile, workspace, initialized, loading: authLoading, initialize } = useAuthStore();
  const demoStore = useDemoStore();
  const isDemo = !isSupabaseConfigured;
  const activeWorkspace = isDemo ? demoStore.currentWorkspace : workspace;
  const activeUser = isDemo ? demoStore.currentUser : profile;

  const [tasks, setTasks] = useState<Task[]>(isDemo ? demoStore.tasks : []);
  const [campaigns, setCampaigns] = useState<Project[]>(isDemo ? demoStore.projects : []);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<FilterTab>('today');
  const [error, setError] = useState<string | null>(null);

  // Quick Create Task state
  const [title, setTitle] = useState('');
  const [selectedCampaignId, setSelectedCampaignId] = useState('');
  const [priority, setPriority] = useState<(typeof PRIORITY_OPTIONS)[number]>('Medium');
  const [dueDate, setDueDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [status] = useState<string>('Draft');
  const [creating, setCreating] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Inline Login state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');

  const showQuickToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((prev) => (prev === msg ? null : prev)), 2200);
  }, []);

  const fetchWidgetData = useCallback(
    async (silent = false) => {
      if (isDemo) {
        setTasks(demoStore.tasks);
        setCampaigns(demoStore.projects);
        setLoading(false);
        return;
      }
      if (!activeWorkspace?.id) {
        setLoading(false);
        return;
      }
      if (!silent) setLoading(true);
      else setRefreshing(true);

      try {
        const [fetchedTasks, fetchedCampaigns] = await Promise.all([
          taskService.listTasks(activeWorkspace.id),
          campaignService.listCampaigns(activeWorkspace.id),
        ]);
        setTasks(fetchedTasks);
        const activeCamps = (fetchedCampaigns || []).filter(
          (c: any) => !c.archived && c.status !== 'Archived'
        );
        setCampaigns(activeCamps);
        if (!selectedCampaignId && activeCamps.length > 0) {
          setSelectedCampaignId(activeCamps[0].id);
        }
        setError(null);
      } catch (err: any) {
        setError(err?.message || 'Gagal memuat daftar tugas.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [isDemo, demoStore.tasks, demoStore.projects, activeWorkspace?.id, selectedCampaignId]
  );

  useEffect(() => {
    if (!initialized && !isDemo) return;
    fetchWidgetData(false);
  }, [initialized, isDemo, activeWorkspace?.id, fetchWidgetData]);

  useEffect(() => {
    if (isDemo || !activeWorkspace?.id || !supabase) return;

    let lastFocusRefresh = Date.now();
    const channel = supabase
      .channel(`widget-tasks-${activeWorkspace.id}-${Math.random().toString(36).slice(2, 7)}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'content_tasks',
          filter: `workspace_id=eq.${activeWorkspace.id}`,
        },
        () => {
          lastFocusRefresh = Date.now();
          fetchWidgetData(true);
        }
      )
      .subscribe();

    // Debounced focus sync only (replaces 60s fixed polling interval to conserve Supabase Egress)
    const onFocus = () => {
      if (Date.now() - lastFocusRefresh < 45_000) return;
      lastFocusRefresh = Date.now();
      fetchWidgetData(true);
    };
    window.addEventListener('focus', onFocus);

    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener('focus', onFocus);
    };
  }, [isDemo, activeWorkspace?.id, fetchWidgetData]);

  const isDone = (t: Task) => t.status === 'Published';

  const isOverdueTask = (t: Task) =>
    Boolean(t.due_date && !isDone(t) && isPast(parseISO(t.due_date)) && !isToday(parseISO(t.due_date)));

  const isDueTodayTask = (t: Task) => Boolean(t.due_date && !isDone(t) && isToday(parseISO(t.due_date)));

  const counts = useMemo(() => {
    const overdue = tasks.filter(isOverdueTask).length;
    const dueToday = tasks.filter(isDueTodayTask).length;
    const open = tasks.filter((t) => !isDone(t)).length;
    const done = tasks.filter(isDone).length;
    return { overdue, dueToday, todayTotal: overdue + dueToday, open, done };
  }, [tasks]);

  useEffect(() => {
    postNativeMessage({ action: 'setBadge', count: counts.todayTotal > 0 ? counts.todayTotal : counts.open });
  }, [counts.todayTotal, counts.open]);

  const filteredTasks = useMemo(() => {
    let list: Task[] = [];
    if (activeTab === 'today') {
      list = tasks.filter((t) => isOverdueTask(t) || isDueTodayTask(t));
      if (list.length === 0) {
        list = tasks.filter((t) => !isDone(t)).slice(0, 12);
      }
    } else if (activeTab === 'open') {
      list = tasks.filter((t) => !isDone(t));
    } else {
      list = tasks.filter(isDone);
    }

    return [...list].sort((a, b) => {
      const aOver = isOverdueTask(a) ? 0 : isDueTodayTask(a) ? 1 : 2;
      const bOver = isOverdueTask(b) ? 0 : isDueTodayTask(b) ? 1 : 2;
      if (aOver !== bOver) return aOver - bOver;
      const aDate = a.due_date ? parseISO(a.due_date).getTime() : Number.MAX_SAFE_INTEGER;
      const bDate = b.due_date ? parseISO(b.due_date).getTime() : Number.MAX_SAFE_INTEGER;
      return aDate - bDate;
    });
  }, [tasks, activeTab]);

  const handleToggleDone = async (task: Task) => {
    const nextStatus = isDone(task) ? 'In Design' : 'Published';
    setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, status: nextStatus } : t)));
    try {
      await taskService.updateTask(task.id, { status: nextStatus });
      showQuickToast(nextStatus === 'Published' ? 'Marked Published' : 'Reopened task');
    } catch {
      fetchWidgetData(true);
    }
  };

  const handleStatusChange = async (task: Task, nextStatus: string) => {
    setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, status: nextStatus as any } : t)));
    try {
      await taskService.updateTask(task.id, { status: nextStatus as any });
      showQuickToast(`Status → ${nextStatus}`);
    } catch {
      fetchWidgetData(true);
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle || !activeWorkspace?.id) return;

    const targetCampaignId = selectedCampaignId || campaigns[0]?.id;
    if (!targetCampaignId) {
      setError('Belum ada campaign aktif.');
      return;
    }

    setCreating(true);
    setError(null);

    try {
      let sectionId: string | undefined;
      if (isSupabaseConfigured && supabase) {
        const { data: sections } = await supabase
          .from('sections')
          .select('id, name')
          .eq('campaign_id', targetCampaignId)
          .order('position', { ascending: true });
        if (sections && sections.length > 0) {
          const matched = sections.find(
            (s: any) => s.name?.toLowerCase() === status.toLowerCase()
          );
          sectionId = matched?.id || sections[0].id;
        }
      }

      const created = await taskService.createTask({
        workspace_id: activeWorkspace.id,
        project_id: targetCampaignId,
        section_id: sectionId,
        title: cleanTitle,
        status: status as any,
        priority: priority as any,
        due_date: dueDate || undefined,
        assignee_id: activeUser?.id,
        creator_id: activeUser?.id,
        position: 0,
      });

      setTasks((prev) => [created, ...prev]);
      setTitle('');
      setShowOptions(false);
      showQuickToast('Task created');
    } catch (err: any) {
      setError(err?.message || 'Gagal membuat tugas.');
    } finally {
      setCreating(false);
    }
  };

  const handleWidgetLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setLoginLoading(true);
    setLoginError('');
    try {
      const { error: err } = await supabase.auth.signInWithPassword({
        email: loginEmail,
        password: loginPassword,
      });
      if (err) throw err;
      await initialize();
    } catch (err: any) {
      setLoginError(err?.message || 'Login gagal');
    } finally {
      setLoginLoading(false);
    }
  };

  const campaignNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    campaigns.forEach((c) => {
      map[c.id] = c.name;
    });
    return map;
  }, [campaigns]);

  if (!isDemo && (!initialized || authLoading)) {
    return (
      <div className="desktop-widget-root h-dvh w-full bg-[#F8F9FB] dark:bg-slate-950 flex flex-col items-center justify-center gap-2 text-[#666D7C]">
        <Loader2 size={18} className="animate-spin text-[#7C6AF2]" />
        <span className="text-[11.5px] font-medium">Loading workspace...</span>
      </div>
    );
  }

  if (!isDemo && !session) {
    return (
      <div className="desktop-widget-root h-dvh w-full bg-[#F8F9FB] dark:bg-slate-950 flex flex-col p-4 select-none">
        <div className="flex items-center justify-between pb-3 border-b border-[#EAECEF] dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-[8px] bg-gradient-to-br from-[#6366F1] via-[#EC4899] to-[#F59E0B] flex items-center justify-center text-white">
              <Zap size={13} />
            </div>
            <div>
              <h1 className="text-[13px] font-bold text-[#14151A] dark:text-white leading-tight tracking-[-0.01em]">
                Media Flow Pro
              </h1>
              <p className="text-[10.5px] text-[#949BA8] font-medium">Daily Tasks Widget</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => postNativeMessage({ action: 'openMain' })}
            className="text-[11px] font-semibold text-[#666D7C] hover:text-[#14151A] px-2.5 py-1 rounded-[7px] border border-[#EAECEF] bg-white hover:bg-[#F4F5F7] transition-colors cursor-pointer"
          >
            Open App
          </button>
        </div>

        <form onSubmit={handleWidgetLogin} className="my-auto space-y-2.5 bg-white dark:bg-slate-900 p-4 rounded-[14px] border border-[#EAECEF] dark:border-slate-800 shadow-[0_2px_8px_rgba(15,23,42,0.04)]">
          <div>
            <h2 className="text-[13.5px] font-bold text-[#14151A] dark:text-white">Sign in to Workspace</h2>
            <p className="text-[11px] text-[#666D7C] mt-0.5">
              Sync daily tasks and create tasks directly from your Mac.
            </p>
          </div>
          {loginError && (
            <div className="text-[11px] text-[#DC2626] bg-[#FEE2E2] px-2.5 py-1.5 rounded-[7px] font-medium">
              {loginError}
            </div>
          )}
          <input
            type="email"
            required
            placeholder="Email address"
            value={loginEmail}
            onChange={(e) => setLoginEmail(e.target.value)}
            className="widget-control w-full h-[34px] px-2.5 text-[12px] rounded-[8px] border border-[#EAECEF] dark:border-slate-700 bg-[#F8F9FB] dark:bg-slate-800 text-[#14151A] dark:text-white outline-none focus:border-[#7C6AF2]"
          />
          <input
            type="password"
            required
            placeholder="Password"
            value={loginPassword}
            onChange={(e) => setLoginPassword(e.target.value)}
            className="widget-control w-full h-[34px] px-2.5 text-[12px] rounded-[8px] border border-[#EAECEF] dark:border-slate-700 bg-[#F8F9FB] dark:bg-slate-800 text-[#14151A] dark:text-white outline-none focus:border-[#7C6AF2]"
          />
          <button
            type="submit"
            disabled={loginLoading}
            className="w-full h-[34px] rounded-[8px] bg-[#18181B] hover:bg-[#27272A] text-white text-[12px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {loginLoading ? <Loader2 size={13} className="animate-spin" /> : <LogIn size={13} />}
            <span>Sign In</span>
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="desktop-widget-root h-dvh w-full bg-[#F8F9FB] dark:bg-slate-950 flex flex-col overflow-hidden text-[#14151A] dark:text-slate-100">
      {/* Top Bar matching kOkZJ */}
      <header className="px-3.5 py-3 bg-white dark:bg-slate-900 border-b border-[#EAECEF] dark:border-slate-800 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-[8px] bg-gradient-to-br from-[#6366F1] via-[#EC4899] to-[#F59E0B] flex items-center justify-center text-white shrink-0">
              <Zap size={13} />
            </div>
            <div className="min-w-0">
              <h1 className="text-[13.5px] font-bold text-[#14151A] dark:text-white leading-tight tracking-[-0.015em] truncate">
                Daily Tasks
              </h1>
              <p className="text-[10.5px] font-medium text-[#949BA8] truncate">
                {format(new Date(), 'EEE, MMM d, yyyy')}
              </p>
            </div>
          </div>

          {/* kOkZJ Card Action Controls pill */}
          <div className="flex items-center gap-[2px] p-[3px] rounded-[8px] border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900 shrink-0">
            <button
              type="button"
              onClick={() => fetchWidgetData(true)}
              title="Refresh tasks"
              className="w-6 h-6 rounded-[5px] hover:bg-[#F4F5F7] dark:hover:bg-slate-800 flex items-center justify-center text-[#666D7C] hover:text-[#14151A] dark:hover:text-white transition-colors cursor-pointer"
            >
              <RefreshCw size={12} className={refreshing ? 'animate-spin text-[#7C6AF2]' : ''} />
            </button>
            <button
              type="button"
              onClick={() => postNativeMessage({ action: 'togglePin' })}
              title="Pin / Float on Desktop"
              className="w-6 h-6 rounded-[5px] hover:bg-[#F4F5F7] dark:hover:bg-slate-800 flex items-center justify-center text-[#666D7C] hover:text-[#7C6AF2] transition-colors cursor-pointer"
            >
              <Pin size={12} />
            </button>
            <button
              type="button"
              onClick={() => postNativeMessage({ action: 'openMain' })}
              title="Open Media Flow Pro"
              className="w-6 h-6 rounded-[5px] hover:bg-[#F4F5F7] dark:hover:bg-slate-800 flex items-center justify-center text-[#666D7C] hover:text-[#14151A] dark:hover:text-white transition-colors cursor-pointer"
            >
              <ExternalLink size={12} />
            </button>
          </div>
        </div>
      </header>

      {/* Main Widget Body */}
      <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3">
        {/* Bento KPI Strip matching kOkZJ */}
        <div className="grid grid-cols-3 gap-2">
          <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[12px] px-3 py-2.5 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10.5px] font-medium text-[#666D7C]">Due Today</span>
              <Calendar size={11} className="text-[#7C6AF2] shrink-0" />
            </div>
            <span className="mt-1 text-[19px] font-bold text-[#14151A] dark:text-white leading-none tabular-nums">
              {counts.dueToday}
            </span>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[12px] px-3 py-2.5 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10.5px] font-medium text-[#666D7C]">Overdue</span>
              <Clock size={11} className={counts.overdue > 0 ? 'text-[#DC2626] shrink-0' : 'text-[#949BA8] shrink-0'} />
            </div>
            <span className={`mt-1 text-[19px] font-bold leading-none tabular-nums ${counts.overdue > 0 ? 'text-[#DC2626]' : 'text-[#14151A] dark:text-white'}`}>
              {counts.overdue}
            </span>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[12px] px-3 py-2.5 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10.5px] font-medium text-[#666D7C]">Published</span>
              <CheckCircle2 size={11} className="text-[#16A34A] shrink-0" />
            </div>
            <span className="mt-1 text-[19px] font-bold text-[#14151A] dark:text-white leading-none tabular-nums">
              {counts.done}
            </span>
          </div>
        </div>

        {/* Quick Create Task Card matching kOkZJ */}
        <form
          onSubmit={handleCreateTask}
          className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[12px] p-2.5 shadow-[0_2px_8px_rgba(15,23,42,0.03)] space-y-2"
        >
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={title}
              onFocus={() => setShowOptions(true)}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="New task title..."
              className="widget-control flex-1 min-w-0 h-[32px] px-2.5 text-[12px] font-medium rounded-[8px] border border-[#EAECEF] dark:border-slate-700 bg-[#F8F9FB] dark:bg-slate-800 text-[#14151A] dark:text-white placeholder:text-[#949BA8] outline-none focus:border-[#7C6AF2]"
            />
            <button
              type="submit"
              disabled={creating || !title.trim()}
              className="h-[32px] px-3 rounded-[8px] bg-[#18181B] hover:bg-[#27272A] text-white text-[11.5px] font-semibold inline-flex items-center gap-1 disabled:opacity-40 transition-colors cursor-pointer shrink-0"
            >
              {creating ? <Loader2 size={12} className="animate-spin" /> : <Plus size={12} />}
              <span>Create</span>
            </button>
          </div>

          {(showOptions || title.trim().length > 0) && (
            <div className="space-y-1.5 pt-1 border-t border-[#F4F5F7] dark:border-slate-800">
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={selectedCampaignId}
                  onChange={(e) => setSelectedCampaignId(e.target.value)}
                  className="widget-control h-[26px] px-2 text-[11px] font-medium rounded-[7px] border border-[#EAECEF] dark:border-slate-700 bg-[#F8F9FB] dark:bg-slate-800 text-[#14151A] dark:text-slate-200 outline-none focus:border-[#7C6AF2] truncate"
                >
                  {campaigns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>

                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as any)}
                  className="widget-control h-[26px] px-2 text-[11px] font-medium rounded-[7px] border border-[#EAECEF] dark:border-slate-700 bg-[#F8F9FB] dark:bg-slate-800 text-[#14151A] dark:text-slate-200 outline-none focus:border-[#7C6AF2]"
                >
                  {PRIORITY_OPTIONS.map((p) => (
                    <option key={p} value={p}>
                      Priority: {p}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="widget-control flex-1 h-[26px] px-2 text-[11px] font-medium rounded-[7px] border border-[#EAECEF] dark:border-slate-700 bg-[#F8F9FB] dark:bg-slate-800 text-[#14151A] dark:text-slate-200 outline-none focus:border-[#7C6AF2]"
                />
                <button
                  type="button"
                  onClick={() => setDueDate(format(new Date(), 'yyyy-MM-dd'))}
                  className="h-[26px] px-2 text-[10.5px] font-semibold rounded-[6px] border border-[#EAECEF] bg-[#F8F9FB] hover:bg-[#ECEEF2] text-[#666D7C] hover:text-[#14151A] transition-colors cursor-pointer"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => setDueDate(format(addDays(new Date(), 1), 'yyyy-MM-dd'))}
                  className="h-[26px] px-2 text-[10.5px] font-semibold rounded-[6px] border border-[#EAECEF] bg-[#F8F9FB] hover:bg-[#ECEEF2] text-[#666D7C] hover:text-[#14151A] transition-colors cursor-pointer"
                >
                  Tomorrow
                </button>
              </div>
            </div>
          )}
        </form>

        {/* View Switcher Tabs matching kOkZJ (JPoRK) */}
        <div className="grid grid-cols-3 gap-[2px] p-[3px] rounded-[9px] bg-[#F4F5F7] dark:bg-slate-800/80">
          {[
            { id: 'today' as const, label: `Daily (${counts.todayTotal})` },
            { id: 'open' as const, label: `Active (${counts.open})` },
            { id: 'done' as const, label: `Done (${counts.done})` },
          ].map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`touch-hit py-2 sm:py-[5px] rounded-[7px] text-[11.5px] transition-all cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-700 text-[#14151A] dark:text-white font-semibold shadow-[0_1px_3px_rgba(15,23,42,0.05)]'
                    : 'border border-transparent text-[#666D7C] dark:text-slate-400 font-medium hover:text-[#14151A]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {error && (
          <div className="px-2.5 py-2 rounded-[8px] bg-[#FEE2E2] text-[#DC2626] text-[11px] font-medium flex items-center gap-1.5">
            <AlertCircle size={12} className="shrink-0" />
            <span className="truncate">{error}</span>
          </div>
        )}

        {/* Kanban-Style Task Cards matching kOkZJ (r9ZBt) */}
        <div className="space-y-2 pb-2">
          {loading ? (
            <div className="space-y-2 py-1" role="status" aria-label="Loading tasks...">
              {Array.from({ length: 4 }).map((_, idx) => (
                <SkeletonBlock key={idx} className="h-16 w-full rounded-[12px]" />
              ))}
            </div>
          ) : filteredTasks.length === 0 ? (
            <div className="py-10 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[12px] flex flex-col items-center justify-center text-center gap-1.5 text-[#949BA8]">
              <CheckCircle2 size={22} className="text-[#D5D9E2]" />
              <p className="text-[12px] font-semibold text-[#666D7C]">All caught up</p>
              <p className="text-[11px]">Type above to create a new task.</p>
            </div>
          ) : (
            filteredTasks.map((task) => {
              const done = isDone(task);
              const overdue = isOverdueTask(task);
              const dueToday = isDueTodayTask(task);
              const campName = campaignNameMap[task.project_id] || 'Campaign';
              const prio = task.priority || 'Medium';
              const prioStyle =
                prio === 'Urgent' || prio === 'High'
                  ? 'bg-[#FEE2E2] text-[#DC2626]'
                  : prio === 'Low'
                  ? 'bg-[#DCFCE7] text-[#16A34A]'
                  : 'bg-[#FFEDD5] text-[#EA580C]';

              return (
                <div
                  key={task.id}
                  className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[12px] p-3 shadow-[0_2px_8px_rgba(15,23,42,0.04)] hover:border-[#D5D9E2] transition-colors space-y-2.5"
                >
                  {/* Card Meta Row (r9ZBt) */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <button
                        type="button"
                        onClick={() => handleToggleDone(task)}
                        aria-label={done ? 'Reopen task' : 'Mark published'}
                        className={`touch-hit w-[15px] h-[15px] rounded-[4px] border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                          done
                            ? 'bg-[#16A34A] border-[#16A34A] text-white'
                            : 'border-[#D5D9E2] dark:border-slate-600 bg-white dark:bg-slate-800 text-transparent hover:border-[#7C6AF2]'
                        }`}
                      >
                        <Check size={10} strokeWidth={3} />
                      </button>
                      <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-[#666D7C] truncate">
                        <Folder size={10} className="text-[#949BA8] shrink-0" />
                        <span className="truncate">{campName}</span>
                      </span>
                    </div>

                    <span className={`inline-flex items-center gap-1 px-2 py-[2.5px] rounded-[6px] text-[10.5px] font-semibold shrink-0 ${prioStyle}`}>
                      <Flag size={9} />
                      {prio}
                    </span>
                  </div>

                  {/* Card Title Block (r9ZBt) */}
                  <div className="space-y-0.5">
                    <p
                      className={`text-[13px] font-semibold leading-snug ${
                        done
                          ? 'line-through text-[#949BA8]'
                          : 'text-[#14151A] dark:text-slate-100'
                      }`}
                    >
                      {task.title}
                    </p>
                    {task.channel && (
                      <p className="text-[11px] font-medium text-[#666D7C] truncate">
                        ↳ {task.channel}{task.content_type ? ` • ${task.content_type}` : ''}
                      </p>
                    )}
                  </div>

                  {/* Card Footer Row (Due Pill + Compact Status Select) */}
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    {task.due_date ? (
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-[4px] rounded-[6px] text-[10.5px] font-semibold ${
                          overdue
                            ? 'bg-[#FEE2E2] text-[#DC2626]'
                            : dueToday
                            ? 'bg-[#F4F1FE] text-[#7C6AF2]'
                            : 'bg-[#F4F5F7] dark:bg-slate-800 text-[#14151A] dark:text-slate-200'
                        }`}
                      >
                        <Calendar size={11} className={overdue ? 'text-[#DC2626]' : dueToday ? 'text-[#7C6AF2]' : 'text-[#666D7C]'} />
                        <span>Due: {dueToday ? 'Today' : format(parseISO(task.due_date), 'MMM d')}</span>
                      </span>
                    ) : (
                      <span className="text-[10.5px] text-[#949BA8] font-medium">No due date</span>
                    )}

                    <select
                      value={task.status}
                      onChange={(e) => handleStatusChange(task, e.target.value)}
                      className="widget-control h-[24px] pl-2 pr-6 text-[10.5px] font-semibold rounded-[6px] border border-[#EAECEF] dark:border-slate-700 bg-[#FAFAFB] dark:bg-slate-800 text-[#14151A] dark:text-slate-200 outline-none focus:border-[#7C6AF2] cursor-pointer"
                    >
                      {STATUS_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {toastMsg && (
        <div className="fixed bottom-3 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-full bg-[#18181B] text-white text-[11px] font-semibold shadow-lg pointer-events-none">
          {toastMsg}
        </div>
      )}
    </div>
  );
}
