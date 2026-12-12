import { CustomSelect } from '../components/ui/CustomSelect';
import { PageSizeOption, PaginationBar, slicePaginated } from '../components/ui/PaginationBar';
import { isSupabaseConfigured } from '../lib/supabase';
import { useDemoStore } from '../store/demoStore';
import React, { useState, useEffect, useMemo } from 'react';
import { useAuthStore } from '../store/authStore';
import { useAppStore } from '../store/appStore';
import { 
  Plus, Target, Calendar, Users, 
  Trash2, Edit2, Loader2, X, AlertCircle, RefreshCw,
  TrendingUp, CheckCircle2, Clock, XCircle,
  Compass, ChevronRight, Minus, BarChart3, Zap,
  FileText, BookOpen, Activity
} from 'lucide-react';
import { goalService, GOAL_TYPES, GOAL_STATUSES } from '../services/goalService';
import { campaignService } from '../services/campaignService';
import { profileService } from '../services/profileService';
import { PublicationGoal, Project, UserProfile } from '../types';
import { showToast } from '../lib/toast';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { GoalsSkeleton } from '../components/layout/PageSkeletons';
import { CampaignBentoMetrics } from '../components/ui/CampaignBentoMetrics';
import { PageHeader, PAGE_HEADER_BADGE_CLASS } from '../components/layout/PageShell';

// ---------- status color helpers ----------
const statusConfig: Record<string, { bg: string; text: string; border: string; dot: string }> = {
  'Not Started': { bg: 'bg-slate-50 dark:bg-slate-800', text: 'text-slate-600 dark:text-slate-400', border: 'border-slate-200 dark:border-slate-700', dot: 'bg-slate-400' },
  'On Track':    { bg: 'bg-emerald-50 dark:bg-emerald-950/20', text: 'text-emerald-700 dark:text-emerald-400', border: 'border-emerald-200 dark:border-emerald-800', dot: 'bg-emerald-500' },
  'At Risk':     { bg: 'bg-[#FFEDD5] dark:bg-amber-950/20', text: 'text-[#EA580C] dark:text-amber-400', border: 'border-[#FED7AA] dark:border-amber-800', dot: 'bg-[#F59E0B]' },
  'Completed':   { bg: 'bg-[#F4F1FE] dark:bg-indigo-950/20', text: 'text-[#7C6AF2] dark:text-[#7C6AF2]', border: 'border-[#E5DEFC] dark:border-indigo-800', dot: 'bg-[#7C6AF2]' },
  'Missed':      { bg: 'bg-rose-50 dark:bg-rose-950/20', text: 'text-rose-700 dark:text-rose-400', border: 'border-rose-200 dark:border-rose-800', dot: 'bg-rose-500' },
};

const goalTypeIcons: Record<string, React.ReactNode> = {
  'Content Output': <FileText size={14} />,
  'Campaign Progress': <BarChart3 size={14} />,
  'Approval Speed': <Zap size={14} />,
  'Publishing Consistency': <Activity size={14} />,
  'Engagement Target': <TrendingUp size={14} />,
  'Documentation Target': <BookOpen size={14} />,
  'Report Completion': <CheckCircle2 size={14} />,
};

const progressBarColor = (pct: number, status: string) => {
  if (status === 'Completed') return 'bg-emerald-500';
  if (status === 'Missed') return 'bg-rose-500';
  if (pct >= 75) return 'bg-emerald-500';
  if (pct >= 40) return 'bg-[#F59E0B]';
  return 'bg-[#7C6AF2]';
};

export function GoalsPage() {
  const { workspace: authWorkspace, initialized } = useAuthStore();
  const { currentWorkspace } = useDemoStore();
  const activeWorkspace = (isSupabaseConfigured ? authWorkspace : currentWorkspace);

  const [goals, setGoals] = useState<PublicationGoal[]>([]);
  const [campaigns, setCampaigns] = useState<Project[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Form State
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<PublicationGoal | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Detail Drawer
  const [selectedGoal, setSelectedGoal] = useState<PublicationGoal | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  
  // Confirm Dialog State
  const [confirmState, setConfirmState] = useState<{ isOpen: boolean; idToDelete: string | null }>({ isOpen: false, idToDelete: null });

  // Inline progress editing
  const [editingProgressId, setEditingProgressId] = useState<string | null>(null);
  const [editProgressValue, setEditProgressValue] = useState(0);
  const [viewMode, setViewMode] = useState<'board' | 'list' | 'scorecard'>('board');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [goalsPage, setGoalsPage] = useState(1);
  const [goalsPageSize, setGoalsPageSize] = useState<PageSizeOption>(10);

  // Form Fields
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [campaignId, setCampaignId] = useState('');
  const [ownerId, setOwnerId] = useState('');
  const [goalType, setGoalType] = useState<string>(GOAL_TYPES[0]);
  const [targetValue, setTargetValue] = useState(10);
  const [currentValue, setCurrentValue] = useState(0);
  const [unit, setUnit] = useState('contents');
  const [status, setStatus] = useState<string>(GOAL_STATUSES[0]);
  const [startDate, setStartDate] = useState('');
  const [dueDate, setDueDate] = useState('');

  // ---------- Data Loading ----------
  const loadData = async () => {
    if (!activeWorkspace?.id) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const [goalsData, campsData, usersData] = await Promise.all([
        goalService.listGoals(activeWorkspace.id),
        campaignService.listCampaigns(activeWorkspace.id),
        profileService.getProfiles()
      ]);

      const safeGoals = Array.isArray(goalsData) ? goalsData : [];
      const safeCamps = Array.isArray(campsData) ? campsData : [];
      const safeUsersList = Array.isArray(usersData) ? usersData : [];

      setCampaigns(safeCamps);
      setUsers(safeUsersList);

      // Auto-calculate progress for Content Output goals linked to campaigns
      const updatedGoals = await Promise.all(
        safeGoals.map(async (g) => {
          if (g.campaign_id && g.goal_type === 'Content Output') {
            try {
              const calculatedValue = await goalService.autoCalculateGoalProgress(g);
              if (calculatedValue !== g.current_value) {
                await goalService.updateGoal(g.id, { current_value: calculatedValue }, activeWorkspace.id);
                return { ...g, current_value: calculatedValue };
              }
            } catch {
              // Ignore auto-calc failures silently
            }
          }
          return g;
        })
      );

      setGoals(updatedGoals);
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Failed to load Publication Goals.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (initialized) {
      if (activeWorkspace?.id) {
        loadData();
      } else {
        setIsLoading(false);
      }
    }
  }, [activeWorkspace?.id, initialized]);

  // ---------- Summary Cards ----------
  const summaryCards = useMemo(() => {
    const safe = Array.isArray(goals) ? goals : [];
    return {
      total: safe.length,
      onTrack: safe.filter(g => g.status === 'On Track').length,
      atRisk: safe.filter(g => g.status === 'At Risk').length,
      completed: safe.filter(g => g.status === 'Completed').length,
    };
  }, [goals]);

  // ---------- Helpers ----------
  const getOwnerName = (id?: string) => {
    if (!id) return 'Unassigned';
    const safeUsers = Array.isArray(users) ? users : [];
    return safeUsers.find(u => u.id === id)?.full_name || 'Unknown';
  };

  const getCampaignName = (id?: string) => {
    if (!id) return 'No campaign linked';
    const safeCampaigns = Array.isArray(campaigns) ? campaigns : [];
    return safeCampaigns.find(c => c.id === id)?.name || 'Campaign not found';
  };

  const getProgress = (goal: PublicationGoal) => goalService.calculateGoalProgress(goal);

  // ---------- Form Handlers ----------
  const handleOpenCreate = () => {
    setEditingGoal(null);
    setTitle('');
    setDescription('');
    setCampaignId('');
    setOwnerId(users[0]?.id || '');
    setGoalType(GOAL_TYPES[0]);
    setTargetValue(10);
    setCurrentValue(0);
    setUnit('contents');
    setStatus(GOAL_STATUSES[0]);
    setStartDate('');
    setDueDate('');
    setIsFormOpen(true);
  };

  const handleOpenEdit = (goal: PublicationGoal) => {
    setEditingGoal(goal);
    setTitle(goal.title);
    setDescription(goal.description || '');
    setCampaignId(goal.campaign_id || '');
    setOwnerId(goal.owner_id || '');
    setGoalType(goal.goal_type || GOAL_TYPES[0]);
    setTargetValue(goal.target_value);
    setCurrentValue(goal.current_value);
    setUnit(goal.unit || 'contents');
    setStatus(goal.status || GOAL_STATUSES[0]);
    setStartDate(goal.start_date || '');
    setDueDate(goal.due_date || '');
    setIsFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !activeWorkspace?.id) return;

    setIsSaving(true);
    const payload = {
      workspace_id: activeWorkspace.id,
      campaign_id: campaignId || null,
      owner_id: ownerId || null,
      title,
      description,
      goal_type: goalType,
      target_value: Number(targetValue),
      current_value: Number(currentValue),
      unit,
      status,
      start_date: startDate || null,
      due_date: dueDate || null,
    } as any;

    try {
      if (editingGoal) {
        await goalService.updateGoal(editingGoal.id, payload, activeWorkspace.id);
        showToast.success('Goal updated successfully.');
      } else {
        await goalService.createGoal(payload);
        showToast.success('Goal created successfully.');
      }
      setIsFormOpen(false);
      loadData();
    } catch (err: any) {
      console.error(err);
      showToast.error(err.message || 'Failed to save goal.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteClick = (id: string) => {
    setConfirmState({ isOpen: true, idToDelete: id });
  };

  const confirmDelete = async () => {
    const id = confirmState.idToDelete;
    if (!id || !activeWorkspace?.id) return;
    try {
      await goalService.deleteGoal(id, activeWorkspace.id);
      showToast.success('Goal deleted successfully.');
      if (selectedGoal?.id === id) {
        setIsDetailOpen(false);
        setSelectedGoal(null);
      }
      loadData();
    } catch (err: any) {
      console.error(err);
      showToast.error(err.message || 'Failed to delete goal.');
    } finally {
      setConfirmState({ isOpen: false, idToDelete: null });
    }
  };

  // ---------- Manual Progress Update ----------
  const handleStartProgressEdit = (goal: PublicationGoal) => {
    setEditingProgressId(goal.id);
    setEditProgressValue(goal.current_value || 0);
  };

  const handleSaveProgress = async (goal: PublicationGoal) => {
    if (!activeWorkspace?.id) return;
    try {
      await goalService.updateGoal(goal.id, { current_value: Number(editProgressValue) }, activeWorkspace.id);
      showToast.success('Progress updated.');
      setEditingProgressId(null);
      loadData();
    } catch (err: any) {
      console.error(err);
      showToast.error('Failed to update progress.');
    }
  };

  // ---------- Auto Recalculate ----------
  const handleAutoRecalculate = async (goal: PublicationGoal) => {
    if (!activeWorkspace?.id) return;
    try {
      const calculatedValue = await goalService.autoCalculateGoalProgress(goal);
      await goalService.updateGoal(goal.id, { current_value: calculatedValue }, activeWorkspace.id);
      showToast.success('Progress synced from published tasks.');
      loadData();
    } catch {
      showToast.error('Failed to sync progress.');
    }
  };

  // ---------- Detail Drawer ----------
  const handleOpenDetail = (goal: PublicationGoal) => {
    setSelectedGoal(goal);
    setIsDetailOpen(true);
  };

  // ---------- Render ----------
  if (isLoading) {
    return <GoalsSkeleton />;
  }

  if (error) {
    return (
      <div className="h-full flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-900/50 p-6 text-center">
        <AlertCircle className="w-12 h-12 text-rose-500 mb-4" />
        <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-2">Error Loading Data</h3>
        <p className="text-slate-500 max-w-sm mb-6">{error}</p>
        <button type="button" onClick={loadData} className="px-5 py-2.5 bg-[#18181B] hover:bg-[#27272A] text-white rounded-xl font-semibold transition-colors">
          Retry
        </button>
      </div>
    );
  }

  const safeGoals = Array.isArray(goals) ? goals : [];

  return (
    <div className="mobile-page-canvas flex-1 flex flex-col h-full bg-[#F8F9FB] sm:bg-white dark:bg-slate-950 overflow-hidden relative">
      {/* Crisp .pen Header */}
      <div className="page-command-bar flex-shrink-0 px-4 sm:px-7 pt-4 sm:pt-6 pb-3 z-10 relative">
        <PageHeader
          title="Publication Goals"
          badge={<span className={PAGE_HEADER_BADGE_CLASS}>{summaryCards.total}</span>}
          subtitle="Track measurable content output, campaign velocity, and team KPIs."
          actionsClassName="page-command-actions flex items-center gap-2 flex-shrink-0 w-full sm:w-auto"
          actions={
            <button type="button" 
              onClick={handleOpenCreate}
              className="flex-1 sm:flex-none min-h-11 sm:min-h-9 justify-center px-4 py-2 bg-[#18181B] hover:bg-[#27272A] dark:bg-[#7C6AF2] text-white rounded-[10px] text-[13px] font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <Plus size={15} /> New Goal
            </button>
          }
        />
      </div>

      {/* Goals Body matching p3Tcmn */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-7 pt-2 sm:pt-3 space-y-4 sm:space-y-5 pb-28 sm:pb-10">
        {/* .pen Top Bento Analytics Strip */}
        <CampaignBentoMetrics
          statusTitle="Goal status"
          statusIcon={Target}
          statusMetrics={[
            { label: 'On track', value: summaryCards.onTrack },
            { label: 'At risk', value: summaryCards.atRisk },
            { label: 'Completed', value: summaryCards.completed },
          ]}
          miniCards={[
            {
              title: 'Avg progress',
              icon: TrendingUp,
              value: safeGoals.length > 0 ? `${Math.round(safeGoals.reduce((sum, g) => sum + getProgress(g), 0) / safeGoals.length)}%` : '0%',
              deltaText: `${summaryCards.onTrack} on track`,
              deltaPositive: true,
              bars: [35, 48, 55, 62, 68, 72, 75, 78],
              barColor: '#16A34A',
            },
            {
              title: 'Active OKRs',
              icon: Activity,
              value: summaryCards.total,
              deltaText: `${summaryCards.completed} achieved`,
              deltaPositive: true,
              bars: [30, 50, 42, 65, 58, 72, 68, 80],
              barColor: '#7C6AF2',
            },
          ]}
          chartTitle="Goal velocity"
          chartSubtitle="Quarterly target attainment pace"
          chartIcon={BarChart3}
          primarySeries={safeGoals.slice(0, 7).map(g => getProgress(g))}
          secondarySeries={safeGoals.slice(0, 7).map(() => 100)}
          seriesLabels={safeGoals.slice(0, 7).map((g, i) => g.title.slice(0, 10) || `G${i + 1}`)}
          primaryLabel="Progress"
          secondaryLabel="Target"
          unitSuffix="%"
          onEditStatus={handleOpenCreate}
          onOpenStatus={() => setViewMode('scorecard')}
        />

        {/* View Switcher & Status Filter Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center bg-[#F4F5F7] dark:bg-slate-800 p-1 rounded-xl">
            {([
              { id: 'list', label: 'List' },
              { id: 'board', label: 'Board' },
              { id: 'scorecard', label: 'Scorecard' },
            ] as const).map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setViewMode(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-[12px] font-semibold transition-colors cursor-pointer ${
                  viewMode === tab.id
                    ? 'bg-white dark:bg-slate-900 text-[#14151A] dark:text-white shadow-xs'
                    : 'text-[#666D7C] dark:text-slate-400 hover:text-[#14151A]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <CustomSelect
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="min-h-9 px-3 py-1.5 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-xl text-[12.5px] font-medium text-[#14151A] dark:text-slate-200 outline-none"
          >
            <option value="all">All Statuses</option>
            {GOAL_STATUSES.map(st => (
              <option key={st} value={st}>{st}</option>
            ))}
          </CustomSelect>
        </div>

        {safeGoals.length === 0 ? (
          <div className="flex items-center justify-center py-12 px-4">
            <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-8 sm:p-10 text-center">
              <div className="w-16 h-16 bg-[#F4F1FE] dark:bg-indigo-950/40 text-[#7C6AF2] rounded-2xl flex items-center justify-center mx-auto mb-5">
                <Target size={30} />
              </div>
              <h3 className="text-lg font-bold mb-1.5 text-[#14151A] dark:text-white">No Publication Goals Yet</h3>
              <p className="text-[#666D7C] text-[13px] mb-6 leading-relaxed">
                Define measurable targets like content output, campaign completion, or approval speed to track your media team&apos;s performance.
              </p>
              <button type="button" 
                onClick={handleOpenCreate} 
                className="px-5 py-2.5 bg-[#18181B] hover:bg-[#27272A] text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Create First Goal
              </button>
            </div>
          </div>
        ) : viewMode === 'board' ? (
          /* 4-Column Board matching p3Tcmn */
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
            {[
              { id: 'Not Started', label: 'Needs Review', dot: 'bg-[#949BA8]' },
              { id: 'On Track', label: 'On Track', dot: 'bg-[#7C6AF2]' },
              { id: 'At Risk', label: 'At Risk', dot: 'bg-[#F59E0B]' },
              { id: 'Completed', label: 'Completed', dot: 'bg-[#16A34A]' },
            ].map(col => {
              const colGoals = safeGoals.filter(g => {
                if (statusFilter !== 'all' && g.status !== statusFilter) return false;
                if (col.id === 'At Risk') return g.status === 'At Risk' || g.status === 'Missed';
                return g.status === col.id;
              });
              return (
                <div key={col.id} className="bg-[#F8F9FB] dark:bg-slate-900/60 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-3 space-y-2.5">
                  <div className="flex items-center justify-between px-1.5 py-1">
                    <div className="flex items-center gap-2 text-[12.5px] font-bold text-[#14151A] dark:text-white">
                      <span className={`w-2 h-2 rounded-full ${col.dot}`} />
                      <span>{col.label}</span>
                      <span className="text-[11px] font-semibold text-[#666D7C] bg-white dark:bg-slate-800 px-1.5 py-0.5 rounded-full border border-[#EAECEF] dark:border-slate-700 tabular-nums">
                        {colGoals.length}
                      </span>
                    </div>
                  </div>
                  <div className="space-y-2.5">
                    {colGoals.length === 0 ? (
                      <div className="py-8 text-center text-[11px] text-[#949BA8] bg-white/60 dark:bg-slate-900 rounded-xl border border-dashed border-[#EAECEF]">
                        No goals in {col.label}
                      </div>
                    ) : colGoals.map(goal => {
                      const pct = getProgress(goal);
                      return (
                        <div
                          key={goal.id}
                          onClick={() => handleOpenDetail(goal)}
                          className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-xl p-3.5 cursor-pointer hover:border-[#D4D6DC] transition-colors group"
                        >
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <span className="text-[10.5px] font-semibold text-[#666D7C] uppercase tracking-wider truncate">
                              {goal.goal_type || 'OKR'}
                            </span>
                            <span className={`text-[10.5px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                              goal.status === 'Completed' ? 'bg-[#DCFCE7] text-[#16A34A]' :
                              goal.status === 'At Risk' ? 'bg-[#FFEDD5] text-[#EA580C]' :
                              goal.status === 'Missed' ? 'bg-[#FEE2E2] text-[#DC2626]' :
                              'bg-[#F4F1FE] text-[#7C6AF2]'
                            }`}>{pct}%</span>
                          </div>
                          <h4 className="text-[13.5px] font-bold text-[#14151A] dark:text-white line-clamp-2 mb-1">{goal.title}</h4>
                          <p className="text-[11px] text-[#666D7C] truncate mb-2.5">
                            {goal.current_value ?? 0} / {goal.target_value ?? 0} {goal.unit || 'items'} • {getCampaignName(goal.campaign_id)}
                          </p>
                          <div className="w-full h-1.5 bg-[#F4F5F7] dark:bg-slate-800 rounded-full overflow-hidden">
                            <div className={`h-full rounded-full ${progressBarColor(pct, goal.status)}`} style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        ) : viewMode === 'list' ? (
          /* Structured Compact List Table View */
          <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAFAFB] dark:bg-slate-900/60 border-b border-[#EAECEF] dark:border-slate-800 text-[11px] font-semibold text-[#666D7C] uppercase tracking-wider">
                  <tr>
                    <th className="px-4 sm:px-5 py-3">Goal</th>
                    <th className="px-3 py-3">Campaign</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-3 py-3">Progress</th>
                    <th className="px-3 py-3">Owner</th>
                    <th className="px-3 py-3">Due Date</th>
                    <th className="px-4 sm:px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAECEF] dark:divide-slate-800">
                  {slicePaginated(
                    safeGoals.filter(g => statusFilter === 'all' || g.status === statusFilter),
                    goalsPage,
                    goalsPageSize,
                  ).map((goal) => {
                    const pct = getProgress(goal);
                    const sc = statusConfig[goal.status] || statusConfig['Not Started'];
                    return (
                      <tr
                        key={goal.id}
                        onClick={() => handleOpenDetail(goal)}
                        className="hover:bg-[#FAFAFB] dark:hover:bg-slate-800/30 cursor-pointer transition-colors"
                      >
                        <td className="px-4 sm:px-5 py-3.5 max-w-[260px]">
                          <p className="text-[13px] font-semibold text-[#14151A] dark:text-white truncate">{goal.title}</p>
                          <p className="text-[10.5px] font-semibold text-[#949BA8] uppercase tracking-wider mt-0.5 flex items-center gap-1">
                            {goalTypeIcons[goal.goal_type] || <Target size={11} />}
                            <span>{goal.goal_type || 'General'}</span>
                          </p>
                        </td>
                        <td className="px-3 py-3.5 text-[#7C6AF2] font-medium truncate max-w-[160px]">
                          {getCampaignName(goal.campaign_id)}
                        </td>
                        <td className="px-3 py-3.5 whitespace-nowrap">
                          <span className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${sc.bg} ${sc.text}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${sc.dot}`} />
                            {goal.status}
                          </span>
                        </td>
                        <td className="px-3 py-3.5 min-w-[160px]">
                          <div className="flex items-center justify-between text-[11px] font-semibold mb-1 tabular-nums">
                            <span className="text-[#666D7C]">{goal.current_value ?? 0} / {goal.target_value ?? 0} {goal.unit || ''}</span>
                            <span className="text-[#14151A] dark:text-white">{pct}%</span>
                          </div>
                          <div className="w-full h-1.5 bg-[#F4F5F7] dark:bg-slate-800 rounded-full overflow-hidden">
                            <div className={`h-full rounded-full ${progressBarColor(pct, goal.status)}`} style={{ width: `${pct}%` }} />
                          </div>
                        </td>
                        <td className="px-3 py-3.5 text-[#666D7C] whitespace-nowrap">{getOwnerName(goal.owner_id)}</td>
                        <td className="px-3 py-3.5 text-[#666D7C] whitespace-nowrap tabular-nums">{goal.due_date || '—'}</td>
                        <td className="px-4 sm:px-5 py-3.5 text-right whitespace-nowrap" onClick={e => e.stopPropagation()}>
                          <div className="inline-flex items-center gap-1">
                            {((goal.campaign_id && goal.goal_type === 'Content Output') || goal.goal_type === 'Engagement Target') && (
                              <button
                                type="button"
                                onClick={() => handleAutoRecalculate(goal)}
                                title={goal.goal_type === 'Engagement Target' ? 'Sync Reach from Social Monitoring' : 'Sync from published tasks'}
                                className="p-1.5 hover:bg-[#F4F5F7] dark:hover:bg-slate-800 rounded-lg text-[#666D7C] hover:text-[#7C6AF2] cursor-pointer"
                              >
                                <RefreshCw size={13} />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(goal)}
                              title="Edit goal"
                              className="p-1.5 hover:bg-[#F4F5F7] dark:hover:bg-slate-800 rounded-lg text-[#666D7C] hover:text-[#14151A] cursor-pointer"
                            >
                              <Edit2 size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteClick(goal.id)}
                              title="Delete goal"
                              className="p-1.5 hover:bg-[#FEE2E2] rounded-lg text-[#666D7C] hover:text-[#DC2626] cursor-pointer"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="px-4 sm:px-5 pb-3.5">
              <PaginationBar
                totalItems={safeGoals.filter(g => statusFilter === 'all' || g.status === statusFilter).length}
                currentPage={goalsPage}
                pageSize={goalsPageSize}
                onPageChange={setGoalsPage}
                onPageSizeChange={setGoalsPageSize}
                pageSizeOptions={[10, 25, 50, 'all']}
                itemLabel="goal"
              />
            </div>
          </div>
        ) : (
          /* Scorecard Grid View */
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {safeGoals.filter(g => statusFilter === 'all' || g.status === statusFilter).map((goal) => {
              const pct = getProgress(goal);
              const sc = statusConfig[goal.status] || statusConfig['Not Started'];
              const isEditingProgress = editingProgressId === goal.id;

              return (
                <div 
                  key={goal.id}
                  className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl hover:border-[#D4D6DC] transition-colors relative overflow-hidden group cursor-pointer"
                  onClick={() => handleOpenDetail(goal)}
                >
                  <div className="p-5">
                    {/* Header Row */}
                    <div className="flex items-center justify-between mb-3">
                      <span className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${sc.bg} ${sc.text}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${sc.dot}`} />
                        {goal.status}
                      </span>
                      <div className="flex items-center gap-1 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity" onClick={e => e.stopPropagation()}>
                        {goal.campaign_id && goal.goal_type === 'Content Output' && (
                          <button type="button" 
                            onClick={() => handleAutoRecalculate(goal)}
                            title="Sync from published tasks"
                            className="p-1.5 hover:bg-[#F4F5F7] rounded-lg text-[#666D7C] hover:text-[#7C6AF2] transition-colors cursor-pointer"
                          >
                            <RefreshCw size={13} />
                          </button>
                        )}
                        <button type="button" 
                          onClick={() => handleOpenEdit(goal)}
                          className="p-1.5 hover:bg-[#F4F5F7] rounded-lg text-[#666D7C] hover:text-[#14151A] transition-colors cursor-pointer"
                        >
                          <Edit2 size={13} />
                        </button>
                        <button type="button" 
                          onClick={() => handleDeleteClick(goal.id)}
                          className="p-1.5 hover:bg-[#FEE2E2] rounded-lg text-[#666D7C] hover:text-[#DC2626] transition-colors cursor-pointer"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>

                    {/* Goal Type Badge */}
                    <div className="flex items-center gap-1.5 text-[10.5px] font-bold text-[#949BA8] uppercase tracking-wider mb-1.5">
                      {goalTypeIcons[goal.goal_type] || <Target size={13} />}
                      <span>{goal.goal_type || 'General'}</span>
                    </div>

                    {/* Title */}
                    <h3 className="text-[15.5px] font-bold text-[#14151A] dark:text-white line-clamp-2 mb-1.5 leading-snug">
                      {goal.title}
                    </h3>

                    {/* Campaign Link */}
                    <div className="flex items-center gap-1.5 text-xs text-[#7C6AF2] font-medium mb-4">
                      <Compass size={12} />
                      <span className="truncate">{getCampaignName(goal.campaign_id)}</span>
                    </div>

                    {/* Metrics Row */}
                    <div className="grid grid-cols-3 gap-2 mb-4" onClick={e => e.stopPropagation()}>
                      <div className="bg-[#F8F9FB] dark:bg-slate-800/60 p-2.5 rounded-xl text-center border border-[#EAECEF] dark:border-slate-700/40">
                        <p className="text-[9.5px] font-bold text-[#949BA8] uppercase tracking-wider mb-0.5">Current</p>
                        {isEditingProgress ? (
                          <input 
                            type="number"
                            value={editProgressValue}
                            onChange={e => setEditProgressValue(Number(e.target.value))}
                            className="w-full text-center text-sm font-bold bg-white dark:bg-slate-800 border border-[#7C6AF2] rounded-lg py-0.5 text-[#7C6AF2] outline-none"
                            autoFocus
                            onKeyDown={e => { if (e.key === 'Enter') handleSaveProgress(goal); if (e.key === 'Escape') setEditingProgressId(null); }}
                          />
                        ) : (
                          <p 
                            className="text-sm font-bold text-[#14151A] dark:text-white cursor-pointer hover:text-[#7C6AF2] transition-colors tabular-nums"
                            onClick={() => handleStartProgressEdit(goal)}
                            title="Click to update progress"
                          >
                            {goal.current_value ?? 0}
                          </p>
                        )}
                      </div>
                      <div className="bg-[#F8F9FB] dark:bg-slate-800/60 p-2.5 rounded-xl text-center border border-[#EAECEF] dark:border-slate-700/40">
                        <p className="text-[9.5px] font-bold text-[#949BA8] uppercase tracking-wider mb-0.5">Target</p>
                        <p className="text-sm font-bold text-[#14151A] dark:text-white tabular-nums">{goal.target_value ?? 0}</p>
                      </div>
                      <div className="bg-[#F8F9FB] dark:bg-slate-800/60 p-2.5 rounded-xl text-center border border-[#EAECEF] dark:border-slate-700/40">
                        <p className="text-[9.5px] font-bold text-[#949BA8] uppercase tracking-wider mb-0.5">Unit</p>
                        <p className="text-xs font-semibold text-[#666D7C] truncate pt-0.5">{goal.unit || '—'}</p>
                      </div>
                    </div>

                    {/* Save Progress Button (inline edit mode) */}
                    {isEditingProgress && (
                      <div className="flex gap-2 mb-3" onClick={e => e.stopPropagation()}>
                        <button type="button" 
                          onClick={() => handleSaveProgress(goal)}
                          className="flex-1 py-1.5 bg-[#18181B] hover:bg-[#27272A] text-white rounded-lg text-xs font-semibold transition-colors"
                        >
                          Save Progress
                        </button>
                        <button type="button" 
                          onClick={() => setEditingProgressId(null)}
                          className="px-3 py-1.5 bg-[#F4F5F7] text-[#666D7C] rounded-lg text-xs font-semibold transition-colors"
                        >
                          Cancel
                        </button>
                      </div>
                    )}

                    {/* Progress Bar */}
                    <div className="space-y-1.5 mb-4">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span className="text-[#666D7C]">Progress</span>
                        <span className="text-[#14151A] dark:text-slate-300 tabular-nums">{pct}%</span>
                      </div>
                      <div className="w-full h-1.5 bg-[#F4F5F7] dark:bg-slate-800 rounded-full overflow-hidden">
                        <div 
                          className={`h-full transition-all duration-500 rounded-full ${progressBarColor(pct, goal.status)}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    {/* Footer */}
                    <div className="flex items-center justify-between text-[11px] font-medium text-[#949BA8] pt-3 border-t border-[#EAECEF] dark:border-slate-800">
                      <span className="flex items-center gap-1">
                        <Calendar size={11} />
                        {goal.due_date || 'No due date'}
                      </span>
                      <span className="flex items-center gap-1">
                        <Users size={11} />
                        {getOwnerName(goal.owner_id)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ========== Create / Edit Modal ========== */}
      {isFormOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-800 rounded-2xl max-w-[95vw] sm:max-w-lg w-full shadow-2xl border border-slate-100 dark:border-slate-700 relative max-h-[90dvh] overflow-y-auto">
            <div className="sticky top-0 bg-white dark:bg-slate-800 px-6 pt-5 pb-3 border-b border-slate-100 dark:border-slate-700 z-10">
              <button type="button" 
                onClick={() => setIsFormOpen(false)}
                className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X size={20} />
              </button>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {editingGoal ? 'Edit Publication Goal' : 'Create Publication Goal'}
              </h3>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4 text-sm font-medium">
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Title</label>
                <input 
                  type="text" 
                  value={title} 
                  onChange={e => setTitle(e.target.value)} 
                  className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-[#7C6AF2]/25 focus:border-[#7C6AF2] text-slate-900 dark:text-white transition-all"
                  required
                  placeholder="e.g. Publish 120 Instagram contents this quarter"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Description</label>
                <textarea 
                  value={description} 
                  onChange={e => setDescription(e.target.value)} 
                  rows={2}
                  className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-[#7C6AF2]/25 focus:border-[#7C6AF2] text-slate-900 dark:text-white transition-all"
                  placeholder="Describe what this goal aims to achieve..."
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Goal Type</label>
                  <CustomSelect 
                    value={goalType} 
                    onChange={e => setGoalType(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-[#7C6AF2]/25 focus:border-[#7C6AF2] text-slate-900 dark:text-white transition-all"
                  >
                    {GOAL_TYPES.map(gt => (
                      <option key={gt} value={gt}>{gt}</option>
                    ))}
                  </CustomSelect>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Linked Campaign</label>
                  <CustomSelect 
                    value={campaignId} 
                    onChange={e => setCampaignId(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-[#7C6AF2]/25 focus:border-[#7C6AF2] text-slate-900 dark:text-white transition-all"
                  >
                    <option value="">None (Workspace-wide)</option>
                    {(Array.isArray(campaigns) ? campaigns : []).map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </CustomSelect>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Current Value</label>
                  <input 
                    type="number" 
                    value={currentValue} 
                    onChange={e => setCurrentValue(Number(e.target.value))}
                    className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-[#7C6AF2]/25 focus:border-[#7C6AF2] text-slate-900 dark:text-white transition-all"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Target Value</label>
                  <input 
                    type="number" 
                    value={targetValue} 
                    onChange={e => setTargetValue(Number(e.target.value))}
                    className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-[#7C6AF2]/25 focus:border-[#7C6AF2] text-slate-900 dark:text-white transition-all"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Unit</label>
                  <input 
                    type="text" 
                    value={unit} 
                    onChange={e => setUnit(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-[#7C6AF2]/25 focus:border-[#7C6AF2] text-slate-900 dark:text-white transition-all"
                    required
                    placeholder="contents, tasks..."
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Owner</label>
                  <CustomSelect 
                    value={ownerId} 
                    onChange={e => setOwnerId(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-[#7C6AF2]/25 focus:border-[#7C6AF2] text-slate-900 dark:text-white transition-all"
                  >
                    <option value="">Unassigned</option>
                    {(Array.isArray(users) ? users : []).map(u => (
                      <option key={u.id} value={u.id}>{u.full_name}</option>
                    ))}
                  </CustomSelect>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Status</label>
                  <CustomSelect 
                    value={status} 
                    onChange={e => setStatus(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-[#7C6AF2]/25 focus:border-[#7C6AF2] text-slate-900 dark:text-white transition-all"
                  >
                    {GOAL_STATUSES.map(s => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </CustomSelect>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Start Date</label>
                  <input 
                    type="date" 
                    value={startDate} 
                    onChange={e => setStartDate(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-[#7C6AF2]/25 focus:border-[#7C6AF2] text-slate-900 dark:text-white transition-all"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Due Date</label>
                  <input 
                    type="date" 
                    value={dueDate} 
                    onChange={e => setDueDate(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-[#7C6AF2]/25 focus:border-[#7C6AF2] text-slate-900 dark:text-white transition-all"
                  />
                </div>
              </div>

              <div className="sticky bottom-0 -mx-6 -mb-6 px-6 pt-3 pb-4 bg-white dark:bg-slate-800 border-t border-slate-100 dark:border-slate-700">
              <button 
                type="submit"
                disabled={isSaving}
                className="w-full py-3 bg-[#18181B] hover:bg-[#27272A] text-white rounded-xl font-semibold transition-all hover:shadow-lg hover:shadow-none active:scale-[0.98] disabled:opacity-50 disabled:scale-100 flex items-center justify-center gap-2 mt-2"
              >
                {isSaving ? <Loader2 size={16} className="animate-spin" /> : editingGoal ? 'Update Goal' : 'Create Goal'}
              </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========== Goal Detail Drawer ========== */}
      {isDetailOpen && selectedGoal && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={() => { setIsDetailOpen(false); setSelectedGoal(null); }} />
          <div className="relative w-[85vw] sm:max-w-md bg-white dark:bg-slate-800 shadow-2xl border-l border-slate-100 dark:border-slate-700 flex flex-col h-full overflow-hidden animate-in slide-in-from-right duration-200">
            {/* Drawer Header */}
            <div className="flex-shrink-0 px-6 py-4 border-b border-slate-100 dark:border-slate-700 flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white truncate pr-4">
                Goal Detail
              </h3>
              <div className="flex items-center gap-2">
                <button type="button" 
                  onClick={() => handleOpenEdit(selectedGoal)}
                  className="p-2 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg text-slate-400 hover:text-[#7C6AF2] transition-colors"
                  title="Edit Goal"
                >
                  <Edit2 size={16} />
                </button>
                <button type="button" 
                  onClick={() => handleDeleteClick(selectedGoal.id)}
                  className="p-2 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg text-slate-400 hover:text-rose-600 transition-colors"
                  title="Delete Goal"
                >
                  <Trash2 size={16} />
                </button>
                <button type="button" 
                  onClick={() => { setIsDetailOpen(false); setSelectedGoal(null); }}
                  className="p-2 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg text-slate-400 hover:text-slate-600 transition-colors"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Drawer Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {/* Title & Status */}
              <div>
                <div className="flex items-center gap-2 mb-2">
                  {(() => {
                    const sc = statusConfig[selectedGoal.status] || statusConfig['Not Started'];
                    return (
                      <span className={`inline-flex items-center gap-1 text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full ${sc.bg} ${sc.text} border ${sc.border}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${sc.dot}`} />
                        {selectedGoal.status}
                      </span>
                    );
                  })()}
                  <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider flex items-center gap-1">
                    {goalTypeIcons[selectedGoal.goal_type] || <Target size={12} />}
                    {selectedGoal.goal_type}
                  </span>
                </div>
                <h2 className="text-[18px] font-bold text-[#14151A] dark:text-white leading-snug">
                  {selectedGoal.title}
                </h2>
                {selectedGoal.description && (
                  <p className="text-[#666D7C] text-[13px] mt-2 leading-relaxed">{selectedGoal.description}</p>
                )}
              </div>

              {/* Progress Ring */}
              <div className="bg-slate-50 dark:bg-slate-900/50 rounded-2xl p-5 border border-slate-100 dark:border-slate-700/50">
                <div className="flex items-center justify-between mb-4">
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Progress</span>
                  <span className="text-2xl font-extrabold text-slate-900 dark:text-white">{getProgress(selectedGoal)}%</span>
                </div>
                <div className="w-full h-3 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden mb-4">
                  <div 
                    className={`h-full transition-all duration-700 rounded-full ${progressBarColor(getProgress(selectedGoal), selectedGoal.status)}`}
                    style={{ width: `${getProgress(selectedGoal)}%` }}
                  />
                </div>
                <div className="grid grid-cols-3 gap-3 text-center">
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold text-slate-400 uppercase mb-0.5">Current</p>
                    <p className="text-lg font-extrabold text-[#7C6AF2] truncate">{selectedGoal.current_value ?? 0}</p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold text-slate-400 uppercase mb-0.5">Target</p>
                    <p className="text-lg font-extrabold text-slate-800 dark:text-white truncate">{selectedGoal.target_value ?? 0}</p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold text-slate-400 uppercase mb-0.5">Unit</p>
                    <p className="text-lg font-extrabold text-slate-500 truncate" title={selectedGoal.unit}>{selectedGoal.unit || '—'}</p>
                  </div>
                </div>
              </div>

              {/* Details List */}
              <div className="space-y-3">
                <DetailRow label="Owner" value={getOwnerName(selectedGoal.owner_id)} icon={<Users size={14} />} />
                <DetailRow label="Linked Campaign" value={getCampaignName(selectedGoal.campaign_id)} icon={<Compass size={14} />} />
                <DetailRow label="Start Date" value={selectedGoal.start_date || 'Not set'} icon={<Calendar size={14} />} />
                <DetailRow label="Due Date" value={selectedGoal.due_date || 'Not set'} icon={<Clock size={14} />} />
              </div>

              {/* Actions */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-700 space-y-2">
                <button type="button" 
                  onClick={() => handleStartProgressEdit(selectedGoal)}
                  className="w-full py-2.5 bg-[#F4F1FE] dark:bg-indigo-950/20 hover:bg-[#ECE8FD] text-[#7C6AF2] dark:text-[#7C6AF2] rounded-xl text-sm font-semibold transition-colors flex items-center justify-center gap-2 border border-[#E5DEFC]/50 dark:border-indigo-800/30"
                >
                  <TrendingUp size={14} /> Update Progress Manually
                </button>
                {((selectedGoal.campaign_id && selectedGoal.goal_type === 'Content Output') || selectedGoal.goal_type === 'Engagement Target') && (
                  <button type="button" 
                    onClick={() => handleAutoRecalculate(selectedGoal)}
                    className="w-full py-2.5 bg-emerald-50 dark:bg-emerald-950/20 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-400 rounded-xl text-sm font-semibold transition-colors flex items-center justify-center gap-2 border border-emerald-200/50 dark:border-emerald-800/30"
                  >
                    <RefreshCw size={14} /> {selectedGoal.goal_type === 'Engagement Target' ? 'Sync Reach from Social Monitoring' : 'Sync from Published Tasks'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmState.isOpen}
        title="Delete Publication Goal"
        description="Are you sure you want to delete this goal? This action cannot be undone."
        confirmLabel="Delete"
        onConfirm={confirmDelete}
        onCancel={() => setConfirmState({ isOpen: false, idToDelete: null })}
      />
    </div>
  );
}

// ---------- Sub-components ----------

function SummaryCard({ label, value, icon, color }: { label: string; value: number; icon: React.ReactNode; color: string }) {
  const colorMap: Record<string, string> = {
    slate: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700',
    emerald: 'bg-emerald-50 dark:bg-emerald-950/20 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800',
    amber: 'bg-[#FFEDD5] dark:bg-amber-950/20 text-amber-600 dark:text-amber-400 border-[#FED7AA] dark:border-amber-800',
    indigo: 'bg-[#F4F1FE] dark:bg-indigo-950/20 text-[#7C6AF2] dark:text-[#7C6AF2] border-[#E5DEFC] dark:border-indigo-800',
  };
  const iconBgMap: Record<string, string> = {
    slate: 'bg-slate-200/60 dark:bg-slate-700',
    emerald: 'bg-emerald-100 dark:bg-emerald-900/30',
    amber: 'bg-amber-100 dark:bg-amber-900/30',
    indigo: 'bg-[#ECE8FD] dark:bg-indigo-900/30',
  };

  return (
    <div className={`rounded-xl px-4 py-3 border ${colorMap[color]} flex items-center gap-3`}>
      <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${iconBgMap[color]}`}>
        {icon}
      </div>
      <div>
        <p className="text-xs font-semibold opacity-70">{label}</p>
        <p className="text-xl font-extrabold">{value}</p>
      </div>
    </div>
  );
}

function DetailRow({ label, value, icon }: { label: string; value: string; icon: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between py-2 px-3 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-900/30 transition-colors">
      <span className="flex items-center gap-2 text-xs font-semibold text-slate-400">
        {icon}
        {label}
      </span>
      <span className="text-xs font-bold text-slate-700 dark:text-slate-300 text-right max-w-[55%] truncate">
        {value}
      </span>
    </div>
  );
}
