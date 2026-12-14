import { readableOn } from '../lib/accentTheme';
import { CustomSelect } from '../components/ui/CustomSelect';
import { isSupabaseConfigured } from '../lib/supabase';
import { useDemoStore } from '../store/demoStore';
import React, { useState, useEffect, FormEvent } from 'react';
import { useAuthStore } from '../store/authStore';
import { useAppStore } from '../store/appStore';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  Plus, FolderKanban, Edit2, Trash2, X, AlertCircle, CheckCircle2, Loader2,
  Flag, Search, Layers, TrendingUp, Calendar, MessageSquare, LayoutGrid, FileClock, Filter, SlidersHorizontal,
  ChevronLeft, ChevronRight
} from 'lucide-react';
import { campaignService } from '../services/campaignService';
import { taskService } from '../services/taskService';
import { profileService } from '../services/profileService';
import { Project, Task, UserProfile } from '../types';
import { showToast } from '../lib/toast';
import { CampaignsSkeleton } from '../components/layout/LoadingSkeleton';
import { PageHeader } from '../components/layout/PageShell';
import { CampaignBentoMetrics } from '../components/ui/CampaignBentoMetrics';
import { campaignStatusMatchesStage, getTaskPipelineStage } from '../lib/pipelineStages';

export function ProjectListPage() {
  const { workspace: authWorkspace, profile } = useAuthStore();
  const { currentWorkspace: mockWorkspace, tasks: mockTasks } = useDemoStore();
  const setSelectedTask = useAppStore((s) => s.setSelectedTask);
  const workspace = (isSupabaseConfigured ? authWorkspace : mockWorkspace);
  const navigate = useNavigate();
  const location = useLocation();

  const [campaigns, setCampaigns] = useState<Project[]>([]);
  const [workspaceTasks, setWorkspaceTasks] = useState<Task[]>([]);
  const [workspaceUsers, setWorkspaceUsers] = useState<UserProfile[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [isModalOpen, setModalOpen] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState<Project | null>(null);
  const [campaignToDelete, setCampaignToDelete] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [healthFilter, setHealthFilter] = useState<'All' | 'On track' | 'At risk' | 'Off track'>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'cards' | 'board' | 'calendar' | 'timeline'>('cards');
  const [showWidgets, setShowWidgets] = useState(true);
  const [showFilterBar, setShowFilterBar] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [timelineRangeDays, setTimelineRangeDays] = useState<42 | 90>(42);

  // Form State
  const [formData, setFormData] = useState<Partial<Project>>({
    name: '',
    description: '',
    status: 'Planning',
    health: 'On track',
    privacy: 'Team only',
    progress: 0,
    color: '#6366f1',
    start_date: '',
    due_date: '',
  });

  const fetchCampaigns = async () => {
    if (!workspace?.id) return;
    setIsLoading(true);
    setError(null);
    try {
      const [data, tData, uData] = await Promise.all([
        campaignService.listCampaigns(workspace.id),
        isSupabaseConfigured ? taskService.listTasks(workspace.id).catch(() => []) : Promise.resolve(mockTasks),
        isSupabaseConfigured ? profileService.getProfiles().catch(() => []) : Promise.resolve([])
      ]);
      setCampaigns(data);
      setWorkspaceTasks(tData);
      setWorkspaceUsers(uData);
    } catch (err: any) {
      console.error(err);
      setError('Failed to load campaigns.');
      showToast.error('Error loading campaigns');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchCampaigns();
  }, [workspace?.id]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('create') === 'true') {
      openCreateModal();
      // Remove query param without reloading
      navigate('/projects', { replace: true });
    }
  }, [location.search, navigate]);

  const openCreateModal = () => {
    setFormData({
      name: '',
      description: '',
      status: 'Planning',
      health: 'On track',
      privacy: 'Team only',
      progress: 0,
      color: '#6366f1',
      start_date: '',
      due_date: '',
    });
    setEditingCampaign(null);
    setModalOpen(true);
  };

  const openEditModal = (e: React.MouseEvent, campaign: Project) => {
    e.stopPropagation();
    setFormData({
      ...campaign,
      start_date: campaign.start_date ? campaign.start_date.substring(0, 10) : '',
      due_date: campaign.due_date ? campaign.due_date.substring(0, 10) : '',
    });
    setEditingCampaign(campaign);
    setModalOpen(true);
  };

  const handleDelete = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setCampaignToDelete(id);
  };

  const confirmDeleteCampaign = async () => {
    if (!campaignToDelete) return;
    try {
      await campaignService.deleteCampaign(campaignToDelete);
      showToast.success('Campaign deleted successfully');
      setCampaignToDelete(null);
      fetchCampaigns();
    } catch (err) {
      console.error(err);
      showToast.error('Error deleting campaign');
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!workspace?.id) {
      showToast.error('No active workspace found. Please refresh the page.');
      return;
    }

    setIsSaving(true);
    try {
      if (editingCampaign) {
        await campaignService.updateCampaign(editingCampaign.id, formData);
        showToast.success('Campaign updated successfully');
      } else {
        await campaignService.createCampaign({
          ...formData,
          workspace_id: workspace.id,
          owner_id: profile?.id, // Ensure owner is set
        });
        showToast.success('Campaign created successfully');
      }
      setModalOpen(false);
      fetchCampaigns();
    } catch (err: any) {
      console.error('Save Campaign Error:', err);
      if (err.message?.includes('row-level security') || err.code === '42501') {
        showToast.error('Permission denied. Please ensure your workspace is fully set up.');
      } else {
        showToast.error(`Error ${editingCampaign ? 'updating' : 'creating'} campaign`);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const statusOptions = ['Planning', 'In Progress', 'In Review', 'Approved', 'Scheduled', 'Published', 'Archived'];
  const healthOptions = ['On track', 'At risk', 'Off track'];
  const privacyOptions = ['Workspace', 'Team only', 'Private'];

  const planningCount = campaigns.filter(c => (c.status || 'Planning') === 'Planning').length;
  const onTrackCount = campaigns.filter(c => (c.health || 'On track') === 'On track').length;
  const publishedCampaignsCount = campaigns.filter(c => c.status === 'Published' || c.status === 'Approved').length;
  const totalCommentsCount = workspaceTasks.reduce((sum, t) => sum + (t.comments_count || 0), 0);
  const publishedTasksCount = workspaceTasks.filter(t => t.status === 'Published' || t.status === 'Approved').length;

  const stageFilter = new URLSearchParams(location.search).get('stage') || '';

  const stageMatchingTasks = stageFilter
    ? workspaceTasks.filter((t) => {
        if (getTaskPipelineStage(t) !== stageFilter) return false;
        const q = searchQuery.trim().toLowerCase();
        if (!q) return true;
        return (
          (t.title || '').toLowerCase().includes(q) ||
          (t.status || '').toLowerCase().includes(q)
        );
      })
    : [];

  const stageMatchingCampaignIds = new Set(
    stageMatchingTasks.map((t) => t.project_id).filter(Boolean) as string[]
  );

  const campaignById = new Map(campaigns.map((c) => [c.id, c]));

  const filteredCampaigns = campaigns.filter(c => {
    const matchesHealth = healthFilter === 'All' || (c.health || 'On track') === healthFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery = !q || c.name.toLowerCase().includes(q) || (c.description || '').toLowerCase().includes(q);
    let matchesStage = true;
    if (stageFilter) {
      matchesStage =
        campaignStatusMatchesStage(c.status, stageFilter) ||
        stageMatchingCampaignIds.has(c.id);
    }
    return matchesHealth && matchesQuery && matchesStage;
  });

  if (isLoading) {
    return <CampaignsSkeleton />;
  }

  return (
    <>
      <div className="mobile-page-canvas flex-1 flex flex-col h-full bg-[#F8F9FB] sm:bg-white dark:bg-slate-950 overflow-hidden relative">
        <div className="flex-1 overflow-y-auto px-4 sm:px-7 pt-4 sm:pt-6 pb-28 sm:pb-10 space-y-4 sm:space-y-5">
          <PageHeader
            title="Campaigns"
            subtitle="Streamline content pipelines, assign team members, and stay on top of release timelines."
            subtitleClassName="max-w-2xl"
            actions={
            <div className="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto shrink-0">
              <div className="flex items-center -space-x-2">
                {workspaceUsers.slice(0, 4).map((member, idx) => {
                  const tints = ['bg-[#F4F1FE] dark:bg-slate-800 text-[#7C6AF2]', 'bg-[#FCE7F3] text-[#DB2777]', 'bg-[#FEF3C7] text-[#B45309]', 'bg-[#DCFCE7] text-[#15803D]'];
                  return (
                    <div
                      key={member.id}
                      title={member.full_name}
                      className={`w-7 h-7 rounded-full border-2 border-white dark:border-slate-900 flex items-center justify-center text-[10px] font-bold overflow-hidden ${tints[idx % tints.length]}`}
                      style={{ zIndex: 20 - idx }}
                    >
                      {member.avatar_url ? (
                        <img src={member.avatar_url} alt={member.full_name} className="w-full h-full object-cover" />
                      ) : (
                        member.full_name?.substring(0, 2)?.toUpperCase() || 'MF'
                      )}
                    </div>
                  );
                })}
                <button
                  type="button"
                  onClick={openCreateModal}
                  aria-label="New Campaign"
                  className="hidden sm:flex w-7 h-7 rounded-full border-2 border-white dark:border-slate-900 bg-[#F4F5F7] hover:bg-[#ECEEF2] text-[#666D7C] items-center justify-center text-xs font-bold z-0 cursor-pointer transition-colors"
                >
                  <Plus size={12} />
                </button>
              </div>
              <button
                type="button"
                onClick={openCreateModal}
                className="sm:hidden flex-1 justify-center min-h-11 px-3.5 bg-[#18181B] text-white rounded-[12px] text-[12.5px] font-semibold flex items-center gap-1.5"
              >
                <Plus size={14} /> New
              </button>
            </div>
            }
          />

          {/* 3-Card .pen Bento Strip (Campaign Status Spectrum + Deliverables/Published + Campaign Velocity) */}
          {showWidgets && campaigns.length > 0 && (
            <CampaignBentoMetrics
              statusTitle="Campaign status"
              statusIcon={Layers}
              statusMetrics={[
                { label: 'Planning', value: planningCount },
                { label: 'On track', value: onTrackCount },
                { label: 'Published', value: publishedCampaignsCount },
              ]}
              miniCards={[
                {
                  title: 'Deliverables',
                  icon: MessageSquare,
                  value: workspaceTasks.length || campaigns.length,
                  deltaText: `+${Math.max(4, totalCommentsCount || workspaceTasks.length)} active comments`,
                  deltaPositive: true,
                  bars: [4, 7, 5, 9, 8, 12],
                  barColor: '#7C6AF2',
                  onClick: () => navigate('/my-tasks'),
                },
                {
                  title: 'Published',
                  icon: CheckCircle2,
                  value: publishedTasksCount,
                  deltaText: `${campaigns.length > 0 ? Math.round((onTrackCount / campaigns.length) * 100) : 100}% pipeline healthy`,
                  deltaPositive: true,
                  bars: [3, 6, 4, 8, 7, 10],
                  barColor: '#F59E0B',
                  onClick: () => navigate('/reports'),
                },
              ]}
              chartTitle="Campaign velocity"
              chartSubtitle="Last 7 days active vs published"
              chartIcon={TrendingUp}
              primarySeries={Array.from({ length: 7 }, (_, idx) => {
                const dayCutoff = Date.now() - (6 - idx) * 86400000;
                return workspaceTasks.filter(t => ['Published', 'Scheduled'].includes(t.status || '') && (!t.updated_at || new Date(t.updated_at).getTime() <= dayCutoff)).length;
              })}
              secondarySeries={Array.from({ length: 7 }, (_, idx) => {
                const dayCutoff = Date.now() - (6 - idx) * 86400000;
                return workspaceTasks.filter(t => !t.created_at || new Date(t.created_at).getTime() <= dayCutoff).length;
              })}
              seriesLabels={['-6d', '-5d', '-4d', '-3d', '-2d', '-1d', 'Today']}
              primaryLabel="Published"
              secondaryLabel="Total Scope"
              onOpenStatus={() => setActiveTab('board')}
            />
          )}

          {/* Segmented View Switcher + Filter / New Campaign Toolbar (.pen t51qt) */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="inline-flex items-center p-1 bg-[#F4F5F7] dark:bg-slate-900 rounded-xl overflow-x-auto max-w-full">
              {[
                { id: 'cards' as const, label: 'Cards', icon: Layers },
                { id: 'board' as const, label: 'Board', icon: LayoutGrid },
                { id: 'calendar' as const, label: 'Calendar', icon: Calendar },
                { id: 'timeline' as const, label: 'Timeline', icon: FileClock },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`min-h-8 px-3 py-1 rounded-lg text-[12.5px] font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                      active
                        ? 'bg-white dark:bg-slate-800 text-[#14151A] dark:text-white font-semibold shadow-xs border border-[#EAECEF] dark:border-slate-700'
                        : 'text-[#666D7C] dark:text-slate-400 hover:text-[#14151A]'
                    }`}
                  >
                    <Icon size={13} />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 flex-wrap justify-between sm:justify-end">
              <button
                type="button"
                onClick={() => setShowWidgets((w) => !w)}
                className="min-h-9 px-3 py-1.5 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900 text-[12.5px] font-medium text-[#14151A] dark:text-slate-200 hover:bg-[#F4F5F7] flex items-center gap-1.5 cursor-pointer"
              >
                <SlidersHorizontal size={13} className="text-[#666D7C]" />
                <span>Widgets</span>
              </button>
              <button
                type="button"
                onClick={() => setShowFilterBar((f) => !f)}
                className={`min-h-9 px-3 py-1.5 rounded-lg border text-[12.5px] font-medium flex items-center gap-1.5 cursor-pointer ${
                  showFilterBar || healthFilter !== 'All' || searchQuery
                    ? 'border-[#7C6AF2] bg-[#F4F1FE] text-[#7C6AF2]'
                    : 'border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900 text-[#14151A] dark:text-slate-200 hover:bg-[#F4F5F7]'
                }`}
              >
                <Filter size={13} />
                <span>Filter</span>
              </button>
              <button
                type="button"
                onClick={openCreateModal}
                className="hidden sm:inline-flex min-h-9 px-3.5 py-1.5 bg-[#18181B] hover:bg-[#27272A] dark:bg-[#7C6AF2] text-white rounded-lg text-[12.5px] font-semibold items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Plus size={14} />
                <span>New Campaign</span>
              </button>
            </div>
          </div>

          {/* Expandable Health & Search Filter Row */}
          {showFilterBar && campaigns.length > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl bg-[#FAFAFB] dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800">
              <div className="inline-flex items-center p-0.5 bg-[#F4F5F7] dark:bg-slate-800 rounded-lg overflow-x-auto max-w-full">
                {(['All', 'On track', 'At risk', 'Off track'] as const).map(tab => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setHealthFilter(tab)}
                    className={`min-h-8 px-2.5 py-1 rounded-md text-[12px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      healthFilter === tab
                        ? 'bg-white dark:bg-slate-700 text-[#14151A] dark:text-white shadow-xs'
                        : 'text-[#666D7C] dark:text-slate-400 hover:text-[#14151A]'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
              <div className="relative w-full sm:w-64">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#667085]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Search campaigns..."
                  className="w-full min-h-9 pl-8 pr-3 py-1 bg-white dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-lg text-[12.5px] text-[#14151A] dark:text-white placeholder:text-[#667085] outline-none focus:border-[#7C6AF2]"
                />
              </div>
            </div>
          )}

          {stageFilter && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-[#F4F1FE] dark:bg-indigo-950/40 border border-[#E5DEFC] dark:border-indigo-900/60">
                <div className="flex items-center gap-2 text-[13px]">
                  <span className="font-semibold text-[#7C6AF2] dark:text-indigo-300">
                    Stage: {stageFilter}
                  </span>
                  <span className="text-[#666D7C] dark:text-slate-300">
                    · {stageMatchingTasks.length} deliverable{stageMatchingTasks.length === 1 ? '' : 's'}
                    {filteredCampaigns.length > 0
                      ? ` across ${filteredCampaigns.length} campaign${filteredCampaigns.length === 1 ? '' : 's'}`
                      : ''}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/projects', { replace: true })}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-700 text-xs font-semibold text-[#14151A] dark:text-slate-200 hover:bg-[#F8F9FB] dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <X size={12} /> Clear Stage
                </button>
              </div>

              {stageMatchingTasks.length > 0 && (
                <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-[#EAECEF] dark:border-slate-800 flex items-center justify-between bg-[#FAFAFB] dark:bg-slate-900/70">
                    <span className="text-[12.5px] font-semibold text-[#14151A] dark:text-white">
                      {stageFilter} Deliverables ({stageMatchingTasks.length})
                    </span>
                    <span className="text-[11px] text-[#666D7C] dark:text-slate-400">
                      Click any item to inspect
                    </span>
                  </div>
                  <div className="divide-y divide-[#EAECEF]/70 dark:divide-slate-800/70">
                    {stageMatchingTasks.map((task) => {
                      const parentCampaign = task.project_id ? campaignById.get(task.project_id) : null;
                      return (
                        <button
                          key={task.id}
                          type="button"
                          onClick={() => setSelectedTask(task.id)}
                          className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[#F8F9FB] dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
                        >
                          <div className="min-w-0 flex-1 flex items-center gap-2.5">
                            <CheckCircle2
                              size={15}
                              className={
                                stageFilter === 'Published'
                                  ? 'text-emerald-500 shrink-0'
                                  : 'text-[#7C6AF2] shrink-0'
                              }
                            />
                            <span className="text-[13px] font-medium text-[#14151A] dark:text-slate-100 truncate">
                              {task.title}
                            </span>
                            {parentCampaign && (
                              <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-md bg-[#F4F5F7] dark:bg-slate-800 text-[11px] font-medium text-[#666D7C] dark:text-slate-300 truncate max-w-[180px]">
                                {parentCampaign.name}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {task.due_date && (
                              <span className="text-[11px] text-[#667085] dark:text-slate-400">
                                {new Date(task.due_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                              </span>
                            )}
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#F4F1FE] text-[#7C6AF2] dark:bg-indigo-950/60 dark:text-indigo-300">
                              {task.status}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {error ? (
            <div className="bg-[#FEE2E2] text-[#B91C1C] p-4 rounded-xl flex items-center gap-3">
              <AlertCircle size={20} />
              <p className="font-medium">{error}</p>
              <button type="button" onClick={fetchCampaigns} className="ml-auto underline text-sm hover:opacity-80">Retry</button>
            </div>
          ) : (
            <div>
              {campaigns.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-center py-20 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl">
                  <div className="w-14 h-14 bg-[#F4F5F7] dark:bg-slate-800 rounded-2xl flex items-center justify-center text-[#666D7C] mb-4">
                    <FolderKanban size={28} />
                  </div>
                  <h3 className="text-lg font-bold text-[#14151A] dark:text-white mb-1.5">No campaigns yet</h3>
                  <p className="text-[#666D7C] text-sm mb-6 max-w-sm">Create your first campaign to start organizing deliverables, briefs, and schedules.</p>
                  <button type="button"
                    onClick={openCreateModal}
                    className="min-h-11 px-5 py-2.5 bg-[#18181B] hover:bg-[#27272A] text-white rounded-[10px] text-[13px] font-medium transition-colors"
                  >
                    Create Campaign
                  </button>
                </div>
              ) : filteredCampaigns.length === 0 && stageMatchingTasks.length === 0 ? (
                <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-10 text-center">
                  <p className="text-sm font-semibold text-[#14151A] dark:text-white">No campaigns match this filter</p>
                  <button
                    type="button"
                    onClick={() => { setHealthFilter('All'); setSearchQuery(''); if (stageFilter) navigate('/projects', { replace: true }); }}
                    className="mt-3 px-3.5 py-1.5 rounded-lg bg-[#F4F5F7] text-[#14151A] text-xs font-semibold cursor-pointer"
                  >
                    Reset Filter
                  </button>
                </div>
              ) : filteredCampaigns.length === 0 ? null : activeTab === 'board' ? (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {(['On track', 'At risk', 'Off track'] as const).map((group) => {
                    const groupItems = filteredCampaigns.filter(c => (c.health || 'On track') === group);
                    return (
                      <div key={group} className="bg-[#FAFAFB] dark:bg-slate-900/50 rounded-2xl p-3 space-y-2.5 border border-[#EAECEF] dark:border-slate-800">
                        <div className="flex items-center justify-between px-1">
                          <span className="text-[13px] font-semibold text-[#14151A] dark:text-white">{group}</span>
                          <span className="text-[11px] font-semibold text-[#666D7C] bg-white dark:bg-slate-800 px-2 py-0.5 rounded-full border border-[#EAECEF]">{groupItems.length}</span>
                        </div>
                        {groupItems.map((campaign) => (
                          <div
                            key={campaign.id}
                            onClick={() => navigate(`/projects/${campaign.id}`)}
                            className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 hover:border-[#D5D9E2] cursor-pointer space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold text-[#667085]">{campaign.status}</span>
                              <span className="text-[11px] font-semibold text-[#14151A] dark:text-slate-200 tabular-nums">{campaign.progress || 0}%</span>
                            </div>
                            <p className="text-[13.5px] font-semibold text-[#14151A] dark:text-white">{campaign.name}</p>
                            <div className="w-full h-1.5 bg-[#F4F5F7] rounded-full overflow-hidden">
                              <div className="h-full rounded-full" style={{ width: `${campaign.progress || 0}%`, backgroundColor: campaign.color || '#7C6AF2' }} />
                            </div>
                          </div>
                        ))}
                      </div>
                    );
                  })}
                </div>
              ) : activeTab === 'calendar' ? (() => {
                const year = calendarMonth.getFullYear();
                const month = calendarMonth.getMonth();
                const firstDayIdx = new Date(year, month, 1).getDay();
                const daysInMonth = new Date(year, month + 1, 0).getDate();
                const totalCells = Math.ceil((firstDayIdx + daysInMonth) / 7) * 7;
                const today = new Date();
                const isSameYMD = (a: Date, b: Date) =>
                  a.getFullYear() === b.getFullYear() &&
                  a.getMonth() === b.getMonth() &&
                  a.getDate() === b.getDate();

                const campaignsByDateKey = new Map<string, Project[]>();
                const unscheduledCampaigns: Project[] = [];
                filteredCampaigns.forEach((c) => {
                  const rawDate = c.due_date || c.start_date;
                  if (!rawDate) {
                    unscheduledCampaigns.push(c);
                    return;
                  }
                  const parsed = new Date(rawDate);
                  if (Number.isNaN(parsed.getTime())) {
                    unscheduledCampaigns.push(c);
                    return;
                  }
                  const key = `${parsed.getFullYear()}-${parsed.getMonth()}-${parsed.getDate()}`;
                  const list = campaignsByDateKey.get(key) || [];
                  list.push(c);
                  campaignsByDateKey.set(key, list);
                });

                const monthLabel = calendarMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
                return (
                  <div className="space-y-4">
                    <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl overflow-hidden">
                      {/* Calendar Header */}
                      <div className="px-4 sm:px-5 py-3.5 border-b border-[#EAECEF] dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2 min-w-0 flex-wrap">
                          <h3 className="text-[14.5px] font-bold text-[#14151A] dark:text-white">{monthLabel}</h3>
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#F4F5F7] dark:bg-slate-800 text-[#666D7C] dark:text-slate-300 tabular-nums">
                            {filteredCampaigns.length - unscheduledCampaigns.length} scheduled
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setCalendarMonth(new Date(year, month - 1, 1))}
                            aria-label="Previous month"
                            className="w-8 h-8 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-[#666D7C] hover:text-[#14151A] hover:bg-[#F4F5F7] flex items-center justify-center transition-colors cursor-pointer"
                          >
                            <ChevronLeft size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setCalendarMonth(new Date(today.getFullYear(), today.getMonth(), 1))}
                            className="h-8 px-2.5 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-[12px] font-semibold text-[#14151A] dark:text-slate-200 hover:bg-[#F4F5F7] transition-colors cursor-pointer"
                          >
                            Today
                          </button>
                          <button
                            type="button"
                            onClick={() => setCalendarMonth(new Date(year, month + 1, 1))}
                            aria-label="Next month"
                            className="w-8 h-8 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-[#666D7C] hover:text-[#14151A] hover:bg-[#F4F5F7] flex items-center justify-center transition-colors cursor-pointer"
                          >
                            <ChevronRight size={15} />
                          </button>
                        </div>
                      </div>

                      <div className="overflow-x-auto">
                        <div className="min-w-[640px]">
                          {/* Weekday Headers */}
                          <div className="grid grid-cols-7 border-b border-[#EAECEF] dark:border-slate-800 bg-[#FAFAFB] dark:bg-slate-900/60">
                            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                              <div key={d} className="px-2.5 py-2 text-[11px] font-semibold text-[#666D7C] dark:text-slate-400 uppercase tracking-wider text-center sm:text-left">
                                {d}
                              </div>
                            ))}
                          </div>

                          {/* Calendar Cells */}
                          <div className="grid grid-cols-7 divide-x divide-y divide-[#EAECEF] dark:divide-slate-800">
                            {Array.from({ length: totalCells }, (_, idx) => {
                              const dayNum = idx - firstDayIdx + 1;
                              const isCurrentMonth = dayNum >= 1 && dayNum <= daysInMonth;
                              const cellDate = new Date(year, month, dayNum);
                              const isTodayCell = isSameYMD(cellDate, today);
                              const cellKey = `${cellDate.getFullYear()}-${cellDate.getMonth()}-${cellDate.getDate()}`;
                              const dayCampaigns = isCurrentMonth ? (campaignsByDateKey.get(cellKey) || []) : [];

                              return (
                                <div
                                  key={idx}
                                  className={`min-h-[96px] sm:min-h-[112px] p-1.5 sm:p-2 transition-colors ${
                                    isCurrentMonth ? 'bg-white dark:bg-slate-900' : 'bg-[#FAFAFB]/70 dark:bg-slate-950/50'
                                  }`}
                                >
                                  <div className="flex items-center justify-between mb-1">
                                    <span
                                      className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-[11.5px] font-semibold tabular-nums ${
                                        isTodayCell
                                          ? 'bg-[#7C6AF2] text-white'
                                          : isCurrentMonth
                                            ? 'text-[#14151A] dark:text-slate-200'
                                            : 'text-[#667085]/60 dark:text-slate-600'
                                      }`}
                                    >
                                      {cellDate.getDate()}
                                    </span>
                                    {dayCampaigns.length > 0 && (
                                      <span className="text-[10px] font-semibold text-[#667085] hidden sm:inline">
                                        {dayCampaigns.length}
                                      </span>
                                    )}
                                  </div>
                                  <div className="space-y-1">
                                    {dayCampaigns.map((camp) => (
                                      <button
                                        key={camp.id}
                                        type="button"
                                        onClick={() => navigate(`/projects/${camp.id}`)}
                                        title={`${camp.name} • ${camp.status} (${camp.progress || 0}%)`}
                                        className="w-full text-left px-1.5 py-1 rounded-md text-[11px] font-semibold text-[#14151A] dark:text-white bg-[#F4F5F7] dark:bg-slate-800 hover:bg-[#ECEEF2] dark:hover:bg-slate-700 flex items-center gap-1.5 transition-colors cursor-pointer truncate"
                                      >
                                        <span
                                          className="w-2 h-2 rounded-full shrink-0"
                                          style={{ backgroundColor: camp.color || '#7C6AF2' }}
                                        />
                                        <span className="truncate flex-1">{camp.name}</span>
                                        <span className="text-[10px] text-[#666D7C] dark:text-slate-400 tabular-nums hidden md:inline">
                                          {camp.progress || 0}%
                                        </span>
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Unscheduled Campaigns Strip */}
                    {unscheduledCampaigns.length > 0 && (
                      <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-4">
                        <div className="flex flex-wrap items-center justify-between gap-1.5 mb-2.5">
                          <span className="text-[12.5px] font-bold text-[#14151A] dark:text-white">
                            Unscheduled Campaigns ({unscheduledCampaigns.length})
                          </span>
                          <span className="text-[11px] text-[#666D7C]">Set a start or due date to plot on calendar</span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {unscheduledCampaigns.map((camp) => (
                            <div
                              key={camp.id}
                              onClick={() => navigate(`/projects/${camp.id}`)}
                              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-[#EAECEF] dark:border-slate-700 bg-[#FAFAFB] dark:bg-slate-800/60 hover:border-[#D5D9E2] cursor-pointer"
                            >
                              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: camp.color || '#7C6AF2' }} />
                              <span className="text-[12px] font-semibold text-[#14151A] dark:text-white">{camp.name}</span>
                              <button
                                type="button"
                                onClick={(e) => openEditModal(e, camp)}
                                className="text-[11px] font-semibold text-[#7C6AF2] hover:underline ml-1 cursor-pointer"
                              >
                                Set date
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })() : activeTab === 'timeline' ? (() => {
                const DAY_MS = 86400000;
                const todayStart = new Date();
                todayStart.setHours(0, 0, 0, 0);

                const validStarts = filteredCampaigns
                  .map((c) => (c.start_date ? new Date(c.start_date) : c.due_date ? new Date(new Date(c.due_date).getTime() - 14 * DAY_MS) : null))
                  .filter((d): d is Date => Boolean(d && !Number.isNaN(d.getTime())));
                const minStartMs = validStarts.length > 0
                  ? Math.min(todayStart.getTime() - 7 * DAY_MS, ...validStarts.map((d) => d.getTime() - 3 * DAY_MS))
                  : todayStart.getTime() - 7 * DAY_MS;

                const windowStart = new Date(minStartMs);
                windowStart.setHours(0, 0, 0, 0);
                const totalWindowMs = timelineRangeDays * DAY_MS;
                const weekCount = Math.ceil(timelineRangeDays / 7);
                const weekHeaders = Array.from({ length: weekCount }, (_, i) => {
                  const d = new Date(windowStart.getTime() + i * 7 * DAY_MS);
                  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
                });
                const todayOffsetPct = ((todayStart.getTime() - windowStart.getTime()) / totalWindowMs) * 100;

                return (
                  <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl overflow-hidden">
                    {/* Timeline Header */}
                    <div className="px-4 sm:px-5 py-3.5 border-b border-[#EAECEF] dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-[14.5px] font-bold text-[#14151A] dark:text-white">Campaign Roadmap Timeline</h3>
                        <p className="text-[11.5px] text-[#666D7C]">Horizontal schedule from campaign start date to deadline</p>
                      </div>
                      <div className="inline-flex items-center bg-[#F4F5F7] dark:bg-slate-800 p-0.5 rounded-lg">
                        {([42, 90] as const).map((days) => (
                          <button
                            key={days}
                            type="button"
                            onClick={() => setTimelineRangeDays(days)}
                            className={`px-2.5 py-1 rounded-md text-[11.5px] font-semibold transition-colors cursor-pointer ${
                              timelineRangeDays === days
                                ? 'bg-white dark:bg-slate-700 text-[#14151A] dark:text-white shadow-xs'
                                : 'text-[#666D7C] dark:text-slate-400 hover:text-[#14151A]'
                            }`}
                          >
                            {days === 42 ? '6 Weeks' : '3 Months'}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Gantt Grid */}
                    <div className="overflow-x-auto">
                      <div className="min-w-[720px]">
                        {/* Column Header Row */}
                        <div className="flex border-b border-[#EAECEF] dark:border-slate-800 bg-[#FAFAFB] dark:bg-slate-900/60">
                          <div className="sticky left-0 z-20 w-40 sm:w-64 shrink-0 px-3 sm:px-4 py-2.5 text-[11px] font-semibold text-[#666D7C] uppercase tracking-wider border-r border-[#EAECEF] dark:border-slate-800 bg-[#FAFAFB] dark:bg-slate-900">
                            Campaign
                          </div>
                          <div className="flex-1 grid" style={{ gridTemplateColumns: `repeat(${weekCount}, minmax(0, 1fr))` }}>
                            {weekHeaders.map((label, idx) => (
                              <div
                                key={idx}
                                className="px-2 py-2.5 text-[11px] font-semibold text-[#666D7C] border-r last:border-r-0 border-[#EAECEF]/70 dark:border-slate-800 truncate"
                              >
                                {label}
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Campaign Rows */}
                        <div className="divide-y divide-[#EAECEF] dark:divide-slate-800">
                          {filteredCampaigns.map((campaign, idx) => {
                            const hasStart = Boolean(campaign.start_date && !Number.isNaN(new Date(campaign.start_date).getTime()));
                            const hasDue = Boolean(campaign.due_date && !Number.isNaN(new Date(campaign.due_date).getTime()));
                            const startMs = hasStart
                              ? new Date(campaign.start_date!).getTime()
                              : hasDue
                                ? new Date(campaign.due_date!).getTime() - 10 * DAY_MS
                                : todayStart.getTime();
                            const endMs = hasDue
                              ? Math.max(startMs + 3 * DAY_MS, new Date(campaign.due_date!).getTime())
                              : startMs + 12 * DAY_MS;

                            const rawLeft = ((startMs - windowStart.getTime()) / totalWindowMs) * 100;
                            const rawRight = ((endMs - windowStart.getTime()) / totalWindowMs) * 100;
                            const leftPct = Math.max(0, Math.min(92, rawLeft));
                            const widthPct = Math.max(6, Math.min(100 - leftPct, rawRight - leftPct));
                            const barColor = campaign.color || '#7C6AF2';

                            return (
                              <div
                                key={campaign.id}
                                onClick={() => navigate(`/projects/${campaign.id}`)}
                                className="flex items-stretch hover:bg-[#FAFAFB] dark:hover:bg-slate-800/30 cursor-pointer transition-colors"
                              >
                                <div className="sticky left-0 z-20 w-40 sm:w-64 shrink-0 px-3 sm:px-4 py-3 border-r border-[#EAECEF] dark:border-slate-800 flex items-center gap-2 sm:gap-2.5 min-w-0 bg-white dark:bg-slate-900">
                                  <div
                                    className="w-7 h-7 rounded-lg flex items-center justify-center text-white text-[11px] font-bold shrink-0"
                                    style={{ backgroundColor: barColor }}
                                  >
                                    {campaign.name.charAt(0).toUpperCase()}
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <p className="text-[12.5px] font-semibold text-[#14151A] dark:text-white truncate">{campaign.name}</p>
                                    <p className="text-[10.5px] text-[#666D7C] truncate">
                                      CMP-{String(idx + 1).padStart(2, '0')} · {campaign.status} · {campaign.progress || 0}%
                                    </p>
                                  </div>
                                </div>

                                <div className="flex-1 relative py-3 px-1 flex items-center">
                                  {/* Background weekly gridlines */}
                                  <div
                                    className="absolute inset-0 grid pointer-events-none"
                                    style={{ gridTemplateColumns: `repeat(${weekCount}, minmax(0, 1fr))` }}
                                  >
                                    {weekHeaders.map((_, wIdx) => (
                                      <div key={wIdx} className="border-r last:border-r-0 border-[#EAECEF]/50 dark:border-slate-800/60" />
                                    ))}
                                  </div>

                                  {/* Today Marker */}
                                  {todayOffsetPct >= 0 && todayOffsetPct <= 100 && (
                                    <div
                                      className="absolute top-0 bottom-0 w-px bg-[#7C6AF2]/55 pointer-events-none z-10"
                                      style={{ left: `${todayOffsetPct}%` }}
                                    />
                                  )}

                                  {/* Duration Bar */}
                                  <div
                                    title={`${campaign.name}: ${hasStart ? new Date(campaign.start_date!).toLocaleDateString() : 'Auto'} → ${hasDue ? new Date(campaign.due_date!).toLocaleDateString() : 'No deadline'} (${campaign.progress || 0}%)`}
                                    className={`relative z-20 h-7 rounded-lg overflow-hidden flex items-center px-2.5 text-[11px] font-semibold shadow-2xs transition-transform hover:scale-[1.01] ${
                                      !hasStart && !hasDue ? 'border border-dashed border-[#D5D9E2] dark:border-slate-600' : ''
                                    }`}
                                    style={{
                                      marginLeft: `${leftPct}%`,
                                      width: `${widthPct}%`,
                                      backgroundColor: `${barColor}22`,
                                      borderLeft: `3px solid ${barColor}`,
                                    }}
                                  >
                                    <div
                                      className="absolute inset-y-0 left-0 opacity-20 pointer-events-none"
                                      style={{ width: `${campaign.progress || 0}%`, backgroundColor: barColor }}
                                    />
                                    <span className="relative truncate text-[#14151A] dark:text-white">
                                      {hasDue
                                        ? `${campaign.progress || 0}% · Due ${new Date(campaign.due_date!).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`
                                        : 'No dates set'}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })() : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredCampaigns.map((campaign, idx) => {
                    const campTasks = workspaceTasks.filter(t => t.project_id === campaign.id);
                    const campComments = campTasks.reduce((s, t) => s + (t.comments_count || 0), 0);
                    return (
                    <div
                      key={campaign.id}
                      onClick={() => navigate(`/projects/${campaign.id}`)}
                      className="mobile-record-card border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-4 sm:p-5 bg-white dark:bg-slate-900 hover:border-[#D5D9E2] dark:hover:border-slate-700 transition-colors group relative cursor-pointer flex flex-col h-full"
                    >
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <div className="flex items-center gap-2 min-w-0">
                          <div
                            className="w-8 h-8 rounded-lg flex items-center justify-center text-white font-bold text-xs shrink-0"
                            style={{ backgroundColor: campaign.color || '#7C6AF2', color: readableOn(campaign.color || '#7C6AF2') }}
                          >
                            {campaign.name.charAt(0).toUpperCase()}
                          </div>
                          <span className="text-[11px] font-semibold text-[#667085] tracking-wide">
                            CMP-{String(idx + 1).padStart(2, '0')}
                          </span>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <span className={`px-2 py-0.5 rounded-md text-[10.5px] font-semibold flex items-center gap-1 ${
                            campaign.health === 'On track' ? 'bg-[#DCFCE7] text-[#15803D] dark:bg-emerald-950/60' :
                            campaign.health === 'At risk' ? 'bg-[#FFEDD5] text-[#C2410C] dark:bg-amber-950/60' :
                            'bg-[#FEE2E2] text-[#B91C1C] dark:bg-rose-950/60'
                          }`}>
                            <Flag size={10} />
                            {campaign.health}
                          </span>
                          <div className="flex gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity ml-0.5">
                            <button type="button"
                              onClick={(e) => openEditModal(e, campaign)}
                              className="w-7 h-7 flex items-center justify-center text-[#667085] hover:text-[#14151A] hover:bg-[#F4F5F7] rounded-md"
                              aria-label={`Edit ${campaign.name}`}
                            >
                              <Edit2 size={12} />
                            </button>
                            <button type="button"
                              onClick={(e) => handleDelete(e, campaign.id)}
                              className="w-7 h-7 flex items-center justify-center text-[#667085] hover:text-[#DC2626] hover:bg-[#FEE2E2] rounded-md"
                              aria-label={`Delete ${campaign.name}`}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                      </div>

                      <h3 className="text-[14.5px] font-bold text-[#14151A] dark:text-white mb-1 leading-snug line-clamp-1 group-hover:text-[#7C6AF2] transition-colors">
                        {campaign.name}
                      </h3>
                      <p className="text-[12px] text-[#666D7C] dark:text-slate-400 line-clamp-2 mb-3.5 min-h-[34px]">
                        {campaign.description || 'Coordinate deliverables, timelines, and editorial review gates.'}
                      </p>

                      {/* Metadata pill tags + date row (.pen t51qt) */}
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="px-2 py-0.5 rounded-md bg-[#F4F5F7] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 text-[10.5px] font-medium text-[#666D7C] truncate">
                            {campaign.status}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-[#F4F5F7] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 text-[10.5px] font-medium text-[#666D7C] truncate">
                            {campaign.privacy || 'Team only'}
                          </span>
                        </div>
                        {campaign.due_date && (
                          <span className="text-[11px] text-[#667085] flex items-center gap-1 shrink-0">
                            <Calendar size={11} />
                            {new Date(campaign.due_date).toLocaleDateString()}
                          </span>
                        )}
                      </div>

                      {/* Thin Progress Bar */}
                      <div className="w-full bg-[#F4F5F7] dark:bg-slate-800 rounded-full h-1.5 overflow-hidden mb-3">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{ width: `${campaign.progress || 0}%`, backgroundColor: campaign.color || '#7C6AF2' }}
                        />
                      </div>

                      {/* Footer hairline: Avatars left, comments + % done right */}
                      <div className="mt-auto pt-2.5 border-t border-[#EAECEF] dark:border-slate-800 flex items-center justify-between text-[11px] text-[#666D7C]">
                        <div className="flex -space-x-1.5">
                          {(workspaceUsers.length > 0 ? workspaceUsers.slice(0, 2) : [{ id: '1', full_name: profile?.full_name || 'MF' } as UserProfile]).map((m, mIdx) => (
                            <div
                              key={m.id}
                              className="w-5 h-5 rounded-full border border-white dark:border-slate-900 bg-[#F4F1FE] dark:bg-slate-800 text-[#7C6AF2] flex items-center justify-center text-[8px] font-bold overflow-hidden"
                              style={{ zIndex: 10 - mIdx }}
                            >
                              {m.avatar_url ? (
                                <img src={m.avatar_url} alt={m.full_name} className="w-full h-full object-cover" />
                              ) : (
                                m.full_name?.substring(0, 2)?.toUpperCase() || 'MF'
                              )}
                            </div>
                          ))}
                        </div>
                        <div className="flex items-center gap-2.5 tabular-nums">
                          <span className="flex items-center gap-1 text-[#667085]">
                            <MessageSquare size={11} />
                            {campComments || campTasks.length}
                          </span>
                          <span className="font-semibold text-[#14151A] dark:text-slate-200">{campaign.progress || 0}% done</span>
                        </div>
                      </div>
                    </div>
                  );})}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white dark:bg-slate-900 rounded-t-[1.75rem] sm:rounded-2xl w-full max-w-full sm:max-w-lg md:max-w-2xl shadow-2xl shrink-0 border border-slate-200 dark:border-slate-800 flex flex-col max-h-[92dvh] sm:max-h-[90vh]">
            <div className="flex items-center justify-between p-4 sm:p-6 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-[16px] font-bold text-[#14151A] dark:text-white">{editingCampaign ? 'Edit Campaign' : 'New Campaign'}</h2>
              <button type="button" disabled={isSaving} onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 p-1 rounded-lg">
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="md:col-span-2">
                  <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Campaign Name</label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7C6AF2]"
                    placeholder="e.g. Q3 Summer Launch"
                    required
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Description</label>
                  <textarea
                    value={formData.description || ''}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7C6AF2] min-h-[80px] resize-none"
                    placeholder="Campaign goals and details..."
                  />
                </div>
                
                <div>
                  <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Status</label>
                  <CustomSelect 
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7C6AF2]"
                  >
                    {statusOptions.map(o => <option key={o} value={o}>{o}</option>)}
                  </CustomSelect>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Health</label>
                  <CustomSelect 
                    value={formData.health}
                    onChange={(e) => setFormData({ ...formData, health: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7C6AF2]"
                  >
                     {healthOptions.map(o => <option key={o} value={o}>{o}</option>)}
                  </CustomSelect>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Privacy</label>
                  <CustomSelect 
                    value={formData.privacy}
                    onChange={(e) => setFormData({ ...formData, privacy: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7C6AF2]"
                  >
                     {privacyOptions.map(o => <option key={o} value={o}>{o}</option>)}
                  </CustomSelect>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Progress (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={formData.progress}
                    onChange={(e) => setFormData({ ...formData, progress: parseInt(e.target.value) || 0 })}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7C6AF2]"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Start Date</label>
                  <input
                    type="date"
                    value={formData.start_date || ''}
                    onChange={(e) => setFormData({ ...formData, start_date: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7C6AF2]"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Due Date</label>
                  <input
                    type="date"
                    value={formData.due_date || ''}
                    onChange={(e) => setFormData({ ...formData, due_date: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7C6AF2]"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-2">Color Theme</label>
                  <div className="flex gap-2 flex-wrap">
                    {['#6366f1', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#06b6d4', '#14b8a6', '#f43f5e', '#64748b'].map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setFormData({ ...formData, color: c })}
                        className={`w-8 h-8 rounded-full flex items-center justify-center border-2 transition-transform hover:scale-110 ${
                          formData.color === c ? 'border-slate-900 dark:border-white scale-110 shadow-sm' : 'border-transparent shadow-sm'
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className="pt-6 mt-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-3 sticky bottom-0 bg-white dark:bg-slate-900 py-4">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="min-h-11 sm:min-h-9 px-6 py-2 text-sm font-medium text-white bg-[#18181B] hover:bg-[#27272A] dark:bg-[#7C6AF2] rounded-[10px] transition-colors flex items-center gap-2"
                >
                  {isSaving && <Loader2 size={16} className="animate-spin" />}
                  {editingCampaign ? 'Save Changes' : 'Create Campaign'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {campaignToDelete && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-slate-800 rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden py-6 px-6 relative">
            <div className="w-12 h-12 bg-rose-100 dark:bg-rose-900/30 text-rose-600 rounded-full flex items-center justify-center mb-4">
              <AlertCircle size={24} />
            </div>
            <h3 className="text-[16px] font-bold text-[#14151A] dark:text-white mb-2">Delete Campaign?</h3>
            <p className="text-slate-500 mb-6 text-sm leading-relaxed">
              Are you sure you want to delete this campaign? All tasks inside will be permanently deleted. This action cannot be undone.
            </p>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setCampaignToDelete(null)}
                className="px-4 py-2 font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700 rounded-xl transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeleteCampaign}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-semibold rounded-xl transition-colors"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
