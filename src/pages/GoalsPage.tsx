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

// ---------- status color helpers ----------
const statusConfig: Record<string, { bg: string; text: string; border: string; dot: string }> = {
  'Not Started': { bg: 'bg-slate-50 dark:bg-slate-800', text: 'text-slate-600 dark:text-slate-400', border: 'border-slate-200 dark:border-slate-700', dot: 'bg-slate-400' },
  'On Track':    { bg: 'bg-emerald-50 dark:bg-emerald-950/20', text: 'text-emerald-700 dark:text-emerald-400', border: 'border-emerald-200 dark:border-emerald-800', dot: 'bg-emerald-500' },
  'At Risk':     { bg: 'bg-amber-50 dark:bg-amber-950/20', text: 'text-amber-700 dark:text-amber-400', border: 'border-amber-200 dark:border-amber-800', dot: 'bg-amber-500' },
  'Completed':   { bg: 'bg-indigo-50 dark:bg-indigo-950/20', text: 'text-indigo-700 dark:text-indigo-400', border: 'border-indigo-200 dark:border-indigo-800', dot: 'bg-indigo-500' },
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
  if (pct >= 40) return 'bg-amber-500';
  return 'bg-indigo-600';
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
    return (
      <div className="h-full flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-900/50">
        <Loader2 className="w-10 h-10 animate-spin text-indigo-600 mb-4" />
        <p className="text-slate-500 text-sm font-medium">Loading Publication Goals...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="h-full flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-900/50 p-6 text-center">
        <AlertCircle className="w-12 h-12 text-rose-500 mb-4" />
        <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-2">Error Loading Data</h3>
        <p className="text-slate-500 max-w-sm mb-6">{error}</p>
        <button type="button" onClick={loadData} className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold transition-colors">
          Retry
        </button>
      </div>
    );
  }

  const safeGoals = Array.isArray(goals) ? goals : [];

  return (
    <div className="mobile-page-canvas flex-1 flex flex-col h-full bg-slate-50 dark:bg-slate-900/40 overflow-hidden relative">
      {/* Header */}
      <div className="flex-shrink-0 px-4 sm:px-6 py-4 sm:py-6 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 z-10 relative">
        <div className="page-command-bar flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-3 sm:mb-5">
          <div className="page-command-title">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
              <div className="w-9 h-9 bg-indigo-100 dark:bg-indigo-950/40 rounded-xl flex items-center justify-center shadow-sm shadow-indigo-500/20">
                <Target size={18} className="text-white" />
              </div>
              Publication Goals
            </h1>
            <p className="text-slate-500 text-xs mt-1.5 ml-[46px]">
              Track media output, campaign targets, approval speed, and publication performance.
            </p>
          </div>
          <button type="button" 
            onClick={handleOpenCreate}
            className="px-4 py-2.5 bg-indigo-600 text-white rounded-xl text-sm font-semibold hover:bg-indigo-700 active:bg-indigo-800 transition-all flex items-center justify-center sm:justify-start gap-1.5 shadow-sm shadow-indigo-600/20 hover:shadow-md hover:shadow-indigo-600/20 w-full sm:w-auto"
          >
            <Plus size={16} /> New Goal
          </button>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <SummaryCard label="Total Goals" value={summaryCards.total} icon={<Target size={16} />} color="slate" />
          <SummaryCard label="On Track" value={summaryCards.onTrack} icon={<TrendingUp size={16} />} color="emerald" />
          <SummaryCard label="At Risk" value={summaryCards.atRisk} icon={<AlertCircle size={16} />} color="amber" />
          <SummaryCard label="Completed" value={summaryCards.completed} icon={<CheckCircle2 size={16} />} color="indigo" />
        </div>
      </div>

      {/* Goals Grid */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        {safeGoals.length === 0 ? (
          <div className="h-full flex items-center justify-center p-6">
            <div className="max-w-md w-full bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-3xl p-10 text-center shadow-sm">
              <div className="w-20 h-20 bg-indigo-100 dark:bg-indigo-950/40 text-indigo-500 rounded-2xl flex items-center justify-center mx-auto mb-6">
                <Target size={36} />
              </div>
              <h3 className="text-xl font-bold mb-2 text-slate-900 dark:text-white">No Publication Goals Yet</h3>
              <p className="text-slate-500 text-sm mb-8 leading-relaxed">
                Define measurable targets like content output, campaign completion, or approval speed to track your media team's performance.
              </p>
              <button type="button" 
                onClick={handleOpenCreate} 
                className="px-6 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold transition-all hover:shadow-lg hover:shadow-indigo-600/20 active:scale-95"
              >
                Create First Goal
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {safeGoals.map((goal) => {
              const pct = getProgress(goal);
              const sc = statusConfig[goal.status] || statusConfig['Not Started'];
              const isEditingProgress = editingProgressId === goal.id;

              return (
                <div 
                  key={goal.id}
                  className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700/60 rounded-2xl shadow-sm hover:shadow-md transition-all relative overflow-hidden group cursor-pointer"
                  onClick={() => handleOpenDetail(goal)}
                >
                  {/* Top accent */}
                  <div className={`absolute top-0 left-0 right-0 h-1 ${
                    goal.status === 'Completed' ? 'bg-emerald-500' :
                    goal.status === 'On Track' ? 'bg-indigo-500' :
                    goal.status === 'At Risk' ? 'bg-amber-500' :
                    goal.status === 'Missed' ? 'bg-rose-500' :
                    'bg-slate-300'
                  }`} />

                  <div className="p-5">
                    {/* Header Row */}
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2">
                        <span className={`inline-flex items-center gap-1 text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full ${sc.bg} ${sc.text} border ${sc.border}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${sc.dot}`} />
                          {goal.status}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity" onClick={e => e.stopPropagation()}>
                        {goal.campaign_id && goal.goal_type === 'Content Output' && (
                          <button type="button" 
                            onClick={() => handleAutoRecalculate(goal)}
                            title="Sync from published tasks"
                            className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg text-slate-400 hover:text-indigo-600 transition-colors"
                          >
                            <RefreshCw size={13} />
                          </button>
                        )}
                        <button type="button" 
                          onClick={() => handleOpenEdit(goal)}
                          className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
                        >
                          <Edit2 size={13} />
                        </button>
                        <button type="button" 
                          onClick={() => handleDeleteClick(goal.id)}
                          className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg text-slate-400 hover:text-rose-600 transition-colors"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>

                    {/* Goal Type Badge */}
                    <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">
                      {goalTypeIcons[goal.goal_type] || <Target size={14} />}
                      <span>{goal.goal_type || 'General'}</span>
                    </div>

                    {/* Title */}
                    <h3 className="text-[15px] font-bold text-slate-900 dark:text-white line-clamp-2 mb-1.5 leading-snug">
                      {goal.title}
                    </h3>

                    {/* Campaign Link */}
                    <div className="flex items-center gap-1.5 text-xs text-indigo-500 font-medium mb-4">
                      <Compass size={12} />
                      <span className="truncate">{getCampaignName(goal.campaign_id)}</span>
                    </div>

                    {/* Metrics Row */}
                    <div className="grid grid-cols-3 gap-2.5 mb-4" onClick={e => e.stopPropagation()}>
                      <div className="bg-slate-50 dark:bg-slate-900/50 p-2.5 rounded-xl text-center border border-slate-100/60 dark:border-slate-700/40">
                        <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider mb-0.5">Current</p>
                        {isEditingProgress ? (
                          <input 
                            type="number"
                            value={editProgressValue}
                            onChange={e => setEditProgressValue(Number(e.target.value))}
                            className="w-full text-center text-sm font-extrabold bg-white dark:bg-slate-800 border border-indigo-300 rounded-lg py-0.5 text-indigo-600 outline-none"
                            autoFocus
                            onKeyDown={e => { if (e.key === 'Enter') handleSaveProgress(goal); if (e.key === 'Escape') setEditingProgressId(null); }}
                          />
                        ) : (
                          <p 
                            className="text-sm font-extrabold text-slate-800 dark:text-white cursor-pointer hover:text-indigo-600 transition-colors"
                            onClick={() => handleStartProgressEdit(goal)}
                            title="Click to update progress"
                          >
                            {goal.current_value ?? 0}
                          </p>
                        )}
                      </div>
                      <div className="bg-slate-50 dark:bg-slate-900/50 p-2.5 rounded-xl text-center border border-slate-100/60 dark:border-slate-700/40">
                        <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider mb-0.5">Target</p>
                        <p className="text-sm font-extrabold text-slate-800 dark:text-white">{goal.target_value ?? 0}</p>
                      </div>
                      <div className="bg-slate-50 dark:bg-slate-900/50 p-2.5 rounded-xl text-center border border-slate-100/60 dark:border-slate-700/40">
                        <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider mb-0.5">Unit</p>
                        <p className="text-sm font-extrabold text-slate-500 truncate">{goal.unit || '—'}</p>
                      </div>
                    </div>

                    {/* Save Progress Button (inline edit mode) */}
                    {isEditingProgress && (
                      <div className="flex gap-2 mb-3" onClick={e => e.stopPropagation()}>
                        <button type="button" 
                          onClick={() => handleSaveProgress(goal)}
                          className="flex-1 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold transition-colors"
                        >
                          Save Progress
                        </button>
                        <button type="button" 
                          onClick={() => setEditingProgressId(null)}
                          className="px-3 py-1.5 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 text-slate-600 dark:text-slate-300 rounded-lg text-xs font-semibold transition-colors"
                        >
                          Cancel
                        </button>
                      </div>
                    )}

                    {/* Progress Bar */}
                    <div className="space-y-1.5 mb-4">
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span className="text-slate-400">Progress</span>
                        <span className="text-slate-700 dark:text-slate-300">{pct}%</span>
                      </div>
                      <div className="w-full h-2 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden">
                        <div 
                          className={`h-full transition-all duration-500 rounded-full ${progressBarColor(pct, goal.status)}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    {/* Footer */}
                    <div className="flex items-center justify-between text-[10px] font-semibold text-slate-400 dark:text-slate-500 pt-3 border-t border-slate-50 dark:border-slate-700/50">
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
          <div className="bg-white dark:bg-slate-800 rounded-2xl max-w-[95vw] sm:max-w-lg w-full shadow-2xl border border-slate-100 dark:border-slate-700 relative max-h-[90vh] overflow-y-auto">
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
                  className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 text-slate-900 dark:text-white transition-all"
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
                  className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 text-slate-900 dark:text-white transition-all"
                  placeholder="Describe what this goal aims to achieve..."
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Goal Type</label>
                  <select 
                    value={goalType} 
                    onChange={e => setGoalType(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 text-slate-900 dark:text-white transition-all"
                  >
                    {GOAL_TYPES.map(gt => (
                      <option key={gt} value={gt}>{gt}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Linked Campaign</label>
                  <select 
                    value={campaignId} 
                    onChange={e => setCampaignId(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 text-slate-900 dark:text-white transition-all"
                  >
                    <option value="">None (Workspace-wide)</option>
                    {(Array.isArray(campaigns) ? campaigns : []).map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Current Value</label>
                  <input 
                    type="number" 
                    value={currentValue} 
                    onChange={e => setCurrentValue(Number(e.target.value))}
                    className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 text-slate-900 dark:text-white transition-all"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Target Value</label>
                  <input 
                    type="number" 
                    value={targetValue} 
                    onChange={e => setTargetValue(Number(e.target.value))}
                    className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 text-slate-900 dark:text-white transition-all"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Unit</label>
                  <input 
                    type="text" 
                    value={unit} 
                    onChange={e => setUnit(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 text-slate-900 dark:text-white transition-all"
                    required
                    placeholder="contents, tasks..."
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Owner</label>
                  <select 
                    value={ownerId} 
                    onChange={e => setOwnerId(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 text-slate-900 dark:text-white transition-all"
                  >
                    <option value="">Unassigned</option>
                    {(Array.isArray(users) ? users : []).map(u => (
                      <option key={u.id} value={u.id}>{u.full_name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Status</label>
                  <select 
                    value={status} 
                    onChange={e => setStatus(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 text-slate-900 dark:text-white transition-all"
                  >
                    {GOAL_STATUSES.map(s => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Start Date</label>
                  <input 
                    type="date" 
                    value={startDate} 
                    onChange={e => setStartDate(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 text-slate-900 dark:text-white transition-all"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Due Date</label>
                  <input 
                    type="date" 
                    value={dueDate} 
                    onChange={e => setDueDate(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 text-slate-900 dark:text-white transition-all"
                  />
                </div>
              </div>

              <button 
                type="submit"
                disabled={isSaving}
                className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold transition-all hover:shadow-lg hover:shadow-indigo-600/20 active:scale-[0.98] disabled:opacity-50 disabled:scale-100 flex items-center justify-center gap-2 mt-2"
              >
                {isSaving ? <Loader2 size={16} className="animate-spin" /> : editingGoal ? 'Update Goal' : 'Create Goal'}
              </button>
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
                  className="p-2 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg text-slate-400 hover:text-indigo-600 transition-colors"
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
                <h2 className="text-xl font-bold text-slate-900 dark:text-white leading-snug">
                  {selectedGoal.title}
                </h2>
                {selectedGoal.description && (
                  <p className="text-slate-500 text-sm mt-2 leading-relaxed">{selectedGoal.description}</p>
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
                    <p className="text-lg font-extrabold text-indigo-600 truncate">{selectedGoal.current_value ?? 0}</p>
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
                  className="w-full py-2.5 bg-indigo-50 dark:bg-indigo-950/20 hover:bg-indigo-100 text-indigo-700 dark:text-indigo-400 rounded-xl text-sm font-semibold transition-colors flex items-center justify-center gap-2 border border-indigo-200/50 dark:border-indigo-800/30"
                >
                  <TrendingUp size={14} /> Update Progress Manually
                </button>
                {selectedGoal.campaign_id && selectedGoal.goal_type === 'Content Output' && (
                  <button type="button" 
                    onClick={() => handleAutoRecalculate(selectedGoal)}
                    className="w-full py-2.5 bg-emerald-50 dark:bg-emerald-950/20 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-400 rounded-xl text-sm font-semibold transition-colors flex items-center justify-center gap-2 border border-emerald-200/50 dark:border-emerald-800/30"
                  >
                    <RefreshCw size={14} /> Sync from Published Tasks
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
    amber: 'bg-amber-50 dark:bg-amber-950/20 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-800',
    indigo: 'bg-indigo-50 dark:bg-indigo-950/20 text-indigo-600 dark:text-indigo-400 border-indigo-200 dark:border-indigo-800',
  };
  const iconBgMap: Record<string, string> = {
    slate: 'bg-slate-200/60 dark:bg-slate-700',
    emerald: 'bg-emerald-100 dark:bg-emerald-900/30',
    amber: 'bg-amber-100 dark:bg-amber-900/30',
    indigo: 'bg-indigo-100 dark:bg-indigo-900/30',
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
