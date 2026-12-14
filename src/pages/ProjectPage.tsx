import { useDemoStore } from '../store/demoStore';
import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { lazyWithRetry } from '../lib/lazyWithRetry';
const KanbanBoard = lazyWithRetry(() => import('../components/kanban/KanbanBoard').then(module => ({ default: module.KanbanBoard })));
const ProjectListView = lazyWithRetry(() => import('../components/kanban/ProjectListView').then(module => ({ default: module.ProjectListView })));
const ProjectCalendarView = lazyWithRetry(() => import('../components/calendar/ProjectCalendarView').then(module => ({ default: module.ProjectCalendarView })));
const ProjectTimelineView = lazyWithRetry(() => import('../components/timeline/ProjectTimelineView').then(module => ({ default: module.ProjectTimelineView })));
const ProjectOverviewView = lazyWithRetry(() => import('../components/timeline/ProjectOverviewView').then(module => ({ default: module.ProjectOverviewView })));
import { useAppStore } from '../store/appStore';
import { useAuthStore } from '../store/authStore';
import { campaignService } from '../services/campaignService';
import { campaignAccessService } from '../services/campaignAccessService';
import { sectionService } from '../services/sectionService';
import { taskService } from '../services/taskService';
import { notificationService } from '../services/notificationService';
import { chatService } from '../services/chatService';
import { isSupabaseConfigured } from '../lib/supabase';
import { Project, CampaignMember, Task, Section } from '../types';
import {
  SECTION_CATEGORY_OPTIONS,
  getTaskWorkflowCategory,
  isTaskFinished,
  resolveSectionColor,
} from '../utils/sectionUtils';
import { showToast } from '../lib/toast';
import { getInitials } from '../lib/utils';
import { useLicense } from '../contexts/LicenseContext';
import { isPlanAtLeast } from '../lib/permissions';
import { PremiumFeatureOverlay } from '../components/ui/PremiumFeatureOverlay';
import { CampaignBentoMetrics } from '../components/ui/CampaignBentoMetrics';
import { ProjectDetailSkeleton } from '../components/layout/PageSkeletons';
import { ProjectSubViewSkeleton } from '../components/layout/LoadingSkeleton';
import { PAGE_HEADER_TITLE_CLASS, PAGE_HEADER_SUBTITLE_CLASS } from '../components/layout/PageShell';
import { Plus, X, Filter, Share2, LayoutGrid, List, Calendar as CalendarIcon, FileClock, Settings, Activity, Loader2, MessageSquare, Edit2, ListTodo, Paperclip, TrendingUp, SlidersHorizontal } from 'lucide-react';
const TaskDetailDrawer = lazyWithRetry(() => import('../components/task/TaskDetailDrawer').then(module => ({ default: module.TaskDetailDrawer })));
const CreateTaskModal = lazyWithRetry(() => import('../components/task/CreateTaskModal').then(module => ({ default: module.CreateTaskModal })));
import { CampaignAddMemberModal } from '../components/campaign/CampaignAddMemberModal';
import { CampaignSettingsModal } from '../components/campaign/CampaignSettingsModal';

export function ProjectPage() {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { selectedTaskId, setSelectedTask } = useAppStore();

  // Support deep-linking directly to a task (e.g., from macOS SwiftUI Daily Tasks widget)
  useEffect(() => {
    const targetTaskId = searchParams.get('task');
    if (targetTaskId) {
      setSelectedTask(targetTaskId);
      const next = new URLSearchParams(searchParams);
      next.delete('task');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams, setSelectedTask]);
  const { projects: mockProjects } = useDemoStore();
  const { workspace, profile } = useAuthStore();
  const { details: licenseDetails } = useLicense();
  
  // Quick Messaging State
  const [selectedMemberForMsg, setSelectedMemberForMsg] = useState<CampaignMember | null>(null);
  const [messageText, setMessageText] = useState('');
  const [messageType, setMessageType] = useState<'direct_message' | 'mention'>('direct_message');
  const [isSendingMsg, setIsSendingMsg] = useState(false);
  const [view, setView] = useState<'board' | 'list' | 'overview' | 'calendar' | 'timeline'>('board');
  const [modalDefaultSectionId, setModalDefaultSectionId] = useState<string | undefined>();
  const [modalDefaultDueDate, setModalDefaultDueDate] = useState<string | undefined>();
  const [filterText, setFilterText] = useState('');
  const [realProject, setRealProject] = useState<Project | null>(null);
  const [campaignTasks, setCampaignTasks] = useState<Task[]>([]);
  const [campaignSections, setCampaignSections] = useState<Section[]>([]);
  // On phones the summary widgets would push the list/board ~600px down, so they start collapsed (toggle: Widgets).
  const [showWidgets, setShowWidgets] = useState(
    () => !(typeof window !== 'undefined' && window.matchMedia?.('(max-width: 639px)').matches),
  );
  const [showFilterInput, setShowFilterInput] = useState(false);
  const [projectLoading, setProjectLoading] = useState(isSupabaseConfigured);
  const [isAddMemberModalOpen, setIsAddMemberModalOpen] = useState(false);
  const [campaignMembers, setCampaignMembers] = useState<CampaignMember[]>([]);
  const [isTaskModalOpen, setTaskModalOpen] = useState(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [editingName, setEditingName] = useState('');
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [isReadonly, setIsReadonly] = useState(false);

  // Load real project from Supabase when configured
  useEffect(() => {
    if (!isSupabaseConfigured || !projectId) {
      setProjectLoading(false);
      return;
    }
    const loadProject = async () => {
      try {
        const context = await campaignService.getCampaignAccessContext(projectId);
        if (!context.accessible) {
          setRealProject(null);
          return;
        }

        const found = context.campaign;
        setRealProject(found);

        // If the workspace of the campaign is different from current active workspace,
        // switch the active workspace so everything matches.
        if (workspace && found.workspace_id !== workspace.id) {
          useAuthStore.getState().switchWorkspace(context.workspace);
        }
        
        setIsReadonly(context.is_readonly || false);

        if (found) {
          const [membersData, tasksData, sectionsData] = await Promise.all([
            campaignAccessService.listCampaignMembers(found.id),
            taskService.listTasksByCampaign(found.id).catch(() => []),
            sectionService.listSections(found.id).catch(() => []),
          ]);
          setCampaignMembers(Array.isArray(membersData) ? membersData : []);
          setCampaignTasks(Array.isArray(tasksData) ? tasksData : []);
          setCampaignSections(Array.isArray(sectionsData) ? sectionsData : []);
        }
      } catch (err) {
        console.error('Failed to load campaign context:', err);
      } finally {
        setProjectLoading(false);
      }
    };
    loadProject();
    const refreshTasks = () => {
      if (projectId && isSupabaseConfigured) {
        Promise.all([
          taskService.listTasksByCampaign(projectId).catch(() => []),
          sectionService.listSections(projectId).catch(() => []),
        ]).then(([tasksData, sectionsData]) => {
          setCampaignTasks(Array.isArray(tasksData) ? tasksData : []);
          if (Array.isArray(sectionsData)) setCampaignSections(sectionsData);
        }).catch(() => {});
      }
    };
    document.addEventListener('task-created', refreshTasks);
    document.addEventListener('task-updated', refreshTasks);
    document.addEventListener('sections-updated', refreshTasks);
    return () => {
      document.removeEventListener('task-created', refreshTasks);
      document.removeEventListener('task-updated', refreshTasks);
      document.removeEventListener('sections-updated', refreshTasks);
    };
  }, [projectId, workspace?.id]);

  const project = isSupabaseConfigured
    ? (realProject || null)
    : (mockProjects.find(p => p.id === projectId) || mockProjects[0]);

  useEffect(() => {
    if (project && !isEditingTitle) {
      setEditingName(project.name);
    }
  }, [project, isEditingTitle]);

  const handleUpdateName = async () => {
    if (!project || editingName === project.name || !editingName.trim()) {
       setIsEditingTitle(false);
       setEditingName(project?.name || '');
       return;
    }
    try {
      if (isSupabaseConfigured) {
        const updated = await campaignService.updateCampaign(project.id, { name: editingName.trim() });
        setRealProject(updated);
        showToast.success('Campaign renamed');
      }
    } catch (err) {
      showToast.error('Failed to rename campaign');
      setEditingName(project.name);
    }
    setIsEditingTitle(false);
  };

  const handleSendMessage = async () => {
    if (!selectedMemberForMsg || !messageText.trim() || !project) return;
    setIsSendingMsg(true);
    try {
      const payload = {
        workspace_id: project.workspace_id,
        user_id: selectedMemberForMsg.user_id,
        type: messageType,
        title: messageType === 'mention' 
          ? `You were mentioned by ${profile?.full_name || 'a teammate'}`
          : `New message from ${profile?.full_name || 'a teammate'}`,
        body: messageText,
        entity_type: 'campaign',
        entity_id: project.id
      };
      
      await notificationService.createNotification(payload);
      showToast.success(
        messageType === 'mention' 
          ? `Mention sent to ${selectedMemberForMsg.profiles?.full_name || 'User'} successfully!`
          : `Direct message sent to ${selectedMemberForMsg.profiles?.full_name || 'User'} successfully!`
      );
      setSelectedMemberForMsg(null);
      setMessageText('');
    } catch (err: any) {
      console.error(err);
      showToast.error(`Failed to send message: ${err?.message || err}`);
    } finally {
      setIsSendingMsg(false);
    }
  };

  const handleOpenCampaignChat = async () => {
    if (!project || !workspace?.id) return;
    try {
      const channel = await chatService.getOrCreateCampaignChannel(workspace.id, project.id, project.name);
      if (channel) {
        navigate(`/chat?channel=${channel.id}`);
      } else {
        showToast.error('Could not open campaign chat.');
      }
    } catch (err: any) {
      console.error('Failed to open campaign chat:', err);
      showToast.error(`Could not open campaign chat: ${err?.message || err}`);
    }
  };

  React.useEffect(() => {
    // Only handling filter
  }, []);

  if (projectLoading) return <ProjectDetailSkeleton />;

  if (!project) return (
    <div className="h-full flex items-center justify-center bg-white dark:bg-slate-950">
       <div className="text-center">
         <h2 className="text-xl font-bold mb-2 text-[#14151A] dark:text-white">Campaign not found</h2>
         <button type="button" onClick={() => navigate('/projects')} className="text-[#7C6AF2] hover:underline">Return to campaigns</button>
       </div>
    </div>
  );

  const demoTasksForProj = useDemoStore.getState().tasks.filter(t => t.project_id === project.id);
  const demoSectionsForProj = useDemoStore.getState().sections.filter(s => s.project_id === project.id);
  const metricsTasks = isSupabaseConfigured ? campaignTasks : demoTasksForProj;
  const activeSections = isSupabaseConfigured ? campaignSections : demoSectionsForProj;
  const sectionsMap = new Map(activeSections.map((s) => [s.id, s]));

  const draftCount = metricsTasks.filter((t) => getTaskWorkflowCategory(t, sectionsMap) === 'backlog').length;
  const inDesignCount = metricsTasks.filter((t) => getTaskWorkflowCategory(t, sectionsMap) === 'in_progress').length;
  const inReviewCount = metricsTasks.filter((t) => getTaskWorkflowCategory(t, sectionsMap) === 'in_review').length;
  const totalTaskComments = metricsTasks.reduce((s, t) => s + (t.comments_count || 0), 0);
  const totalTaskAssets = metricsTasks.reduce((s, t) => s + (t.attachments_count || 0), 0);

  // Real 7-point Burndown (Ideal vs Actual remaining deliverables)
  const burndownTotal = metricsTasks.length;
  const completedCount = metricsTasks.filter((t) => isTaskFinished(t, sectionsMap)).length;
  const liveCompletionPercent = burndownTotal > 0 ? Math.round((completedCount / burndownTotal) * 100) : (project.progress ?? 0);

  const statusMetrics = (() => {
    if (activeSections.length > 0 && activeSections.length <= 4) {
      return activeSections.map((sec) => ({
        label: sec.name,
        value: metricsTasks.filter((t) => t.section_id === sec.id).length,
        color: resolveSectionColor(sec),
      }));
    }
    if (activeSections.length > 4) {
      return SECTION_CATEGORY_OPTIONS.map((cat) => {
        const count = metricsTasks.filter((t) => getTaskWorkflowCategory(t, sectionsMap) === cat.value).length;
        return {
          label: cat.label,
          value: count,
          color: cat.defaultColor,
        };
      });
    }
    return [
      { label: 'Draft', value: draftCount, color: '#949BA8' },
      { label: 'In Design', value: inDesignCount, color: '#F59E0B' },
      { label: 'In Review', value: inReviewCount, color: '#EC4899' },
    ];
  })();
  const burndownLabels = ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'Now'];
  const burndownIdeal = burndownLabels.map((_, idx) => Math.max(0, Math.round(burndownTotal * (1 - idx / 6))));
  const burndownActual = burndownLabels.map((_, idx) => {
    if (burndownTotal === 0) return 0;
    const cutoff = Date.now() - (6 - idx) * 86400000;
    const doneByDay = metricsTasks.filter((t) => {
      if (!isTaskFinished(t, sectionsMap)) return false;
      const ts = t.updated_at ? new Date(t.updated_at).getTime() : 0;
      return ts > 0 ? ts <= cutoff : idx === 6;
    }).length;
    return Math.max(0, burndownTotal - (idx === 6 ? completedCount : doneByDay));
  });

  return (
    <div className="mobile-page-canvas flex-1 overflow-y-auto flex flex-col bg-[#F8F9FB] sm:bg-white dark:bg-slate-950 relative">
      <div className="flex-1 flex flex-col px-4 sm:px-7 pt-4 sm:pt-6 pb-6 sm:pb-10 space-y-4 sm:space-y-5">
        {/* Open .pen Campaign Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 max-sm:sr-only">
          <div className="min-w-0 flex-1">
            {isEditingTitle ? (
              <input 
                autoFocus
                className="text-[20px] sm:text-[22px] font-bold tracking-[-0.02em] leading-[1.25] text-[#14151A] dark:text-white bg-transparent outline-none border-b-2 border-[#7C6AF2] w-full"
                value={editingName}
                onChange={e => setEditingName(e.target.value)}
                onBlur={handleUpdateName}
                onKeyDown={e => {
                  if (e.key === 'Enter') handleUpdateName();
                  if (e.key === 'Escape') {
                     setEditingName(project.name);
                     setIsEditingTitle(false);
                  }
                }}
              />
            ) : (
              <h1 
                className={`${PAGE_HEADER_TITLE_CLASS} inline-flex ${!isReadonly ? 'cursor-pointer hover:text-[#7C6AF2] transition-colors' : ''} break-words`} 
                onClick={() => !isReadonly && setIsEditingTitle(true)}
                title={!isReadonly ? "Click to rename" : ""}
              >
                {project.name}
                {!isReadonly && <Edit2 size={14} className="text-[#667085] opacity-60" />}
              </h1>
            )}
            <p className={`${PAGE_HEADER_SUBTITLE_CLASS} line-clamp-1`}>
              {project.description || `${metricsTasks.length} deliverables · ${liveCompletionPercent}% complete · ${project.health || project.status}`}
            </p>
          </div>
          
          <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 max-sm:hidden">
            <div className="flex -space-x-2 mr-1">
              {campaignMembers.slice(0, 4).map((m, i) => {
                const tints = ['bg-[#F4F1FE] dark:bg-slate-800 text-[#7C6AF2]', 'bg-[#FCE7F3] text-[#DB2777]', 'bg-[#FEF3C7] text-[#B45309]', 'bg-[#DCFCE7] text-[#15803D]'];
                return (
                <div 
                  key={m.id} 
                  onClick={() => {
                    setSelectedMemberForMsg(m);
                    setMessageType('direct_message');
                    setMessageText('');
                  }}
                  className={`w-7 h-7 rounded-full border-2 border-white dark:border-slate-900 flex items-center justify-center text-[10px] font-bold hover:translate-y-[-2px] cursor-pointer overflow-hidden ${tints[i % tints.length]}`} 
                  style={{ zIndex: 30 - i }}
                  title={`Contact ${m.profiles?.full_name || 'Teammate'}`}
                >
                  {m.profiles?.avatar_url ? (
                    <img src={m.profiles.avatar_url} className="w-full h-full object-cover" />
                  ) : (
                    getInitials(m.profiles?.full_name || 'U')
                  )}
                </div>
              );})}
              <button
                type="button"
                onClick={() => setIsAddMemberModalOpen(true)}
                className="w-7 h-7 rounded-full border-2 border-white dark:border-slate-900 bg-[#F4F5F7] hover:bg-[#ECEEF2] flex items-center justify-center text-xs font-bold text-[#666D7C] hover:text-[#14151A] z-0 cursor-pointer transition-colors"
                title="Add member"
              >
                <Plus size={12}/>
              </button>
            </div>
            
            <button type="button" 
              onClick={handleOpenCampaignChat}
              className="min-h-9 px-2.5 py-1.5 text-[#14151A] dark:text-slate-200 hover:bg-[#F4F5F7] dark:hover:bg-slate-800 rounded-lg transition-colors border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 flex items-center gap-1.5 text-[12.5px] font-medium shrink-0 cursor-pointer"
              title="Campaign Chat"
            >
              <MessageSquare size={14} className="text-[#666D7C]" />
            </button>

            <button type="button" 
              onClick={() => setIsAddMemberModalOpen(true)}
              className="min-h-9 px-2.5 py-1.5 text-[#14151A] dark:text-slate-200 hover:bg-[#F4F5F7] dark:hover:bg-slate-800 rounded-lg transition-colors border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 flex items-center gap-1.5 text-[12.5px] font-medium shrink-0 cursor-pointer"
              title="Share campaign"
            >
              <Share2 size={14} className="text-[#666D7C]" />
            </button>
            
            <button type="button" 
              onClick={() => setIsSettingsModalOpen(true)}
              className="min-h-9 px-2.5 py-1.5 text-[#14151A] dark:text-slate-200 hover:bg-[#F4F5F7] dark:hover:bg-slate-800 rounded-lg transition-colors border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 flex items-center gap-1.5 text-[12.5px] font-medium shrink-0 cursor-pointer"
              title="Campaign settings"
            >
              <Settings size={14} className="text-[#666D7C]" />
            </button>
          </div>
        </div>

        {/* 3-Card .pen Bento Metrics Strip (kOkZJ) */}
        {showWidgets && (
          <CampaignBentoMetrics
            statusTitle="Task status"
            statusIcon={ListTodo}
            statusMetrics={statusMetrics}
            miniCards={[
              {
                title: 'Comments',
                icon: MessageSquare,
                value: totalTaskComments || metricsTasks.length,
                deltaText: `+${Math.max(12, totalTaskComments)}% vs last week`,
                deltaPositive: totalTaskComments > 0,
                bars: [5, 8, 6, 10, 9, 12],
                barColor: '#7C6AF2',
                onClick: handleOpenCampaignChat,
              },
              {
                title: 'Assets',
                icon: Paperclip,
                value: totalTaskAssets || metricsTasks.length,
                deltaText: `${liveCompletionPercent}% complete`,
                deltaPositive: true,
                bars: [4, 7, 5, 9, 8, 11],
                barColor: '#F59E0B',
                onClick: () => setView('list'),
              },
            ]}
            chartTitle="Burndown chart"
            chartSubtitle="Ideal vs actual remaining deliverables"
            chartIcon={TrendingUp}
            primarySeries={burndownActual}
            secondarySeries={burndownIdeal}
            seriesLabels={burndownLabels}
            primaryLabel="Actual"
            secondaryLabel="Ideal"
            onEditStatus={() => !isReadonly && setIsSettingsModalOpen(true)}
            onOpenStatus={() => setView('overview')}
          />
        )}

        {/* Unified Single-Row View Switcher + Filter / Add Task (.pen kOkZJ) */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="inline-flex min-w-0 items-center gap-1 p-1 rounded-xl bg-[#F4F5F7] dark:bg-slate-800/80 text-[12.5px] font-medium overflow-x-auto max-w-full">
            <TabButton active={view === 'list'} onClick={() => setView('list')} icon={List} label="List" />
            <TabButton active={view === 'board'} onClick={() => setView('board')} icon={LayoutGrid} label="Board" />
            <TabButton active={view === 'overview'} onClick={() => setView('overview')} icon={Activity} label="Overview" />
            <TabButton active={view === 'calendar'} icon={CalendarIcon} label="Calendar" onClick={() => setView('calendar')} />
            <TabButton active={view === 'timeline'} icon={FileClock} label="Timeline" onClick={() => setView('timeline')} />
          </div>

          <div className="flex items-center gap-2 sm:flex-wrap justify-between sm:justify-end">
            <button
              type="button"
              onClick={() => setShowWidgets((w) => !w)}
              aria-label="Widgets" title="Widgets" className="min-h-10 min-w-10 max-sm:justify-center sm:min-h-9 px-3 max-sm:px-0 py-1.5 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900 text-[12.5px] font-medium text-[#14151A] dark:text-slate-200 hover:bg-[#F4F5F7] flex items-center gap-1.5 cursor-pointer"
            >
              <SlidersHorizontal size={13} className="text-[#666D7C]" />
              <span className="max-sm:hidden">Widgets</span>
            </button>
            <button
              type="button"
              onClick={() => setShowFilterInput((f) => !f)}
              aria-label="Filter" title="Filter"
              className={`min-h-10 min-w-10 max-sm:justify-center sm:min-h-9 px-3 max-sm:px-0 py-1.5 rounded-lg border text-[12.5px] font-medium flex items-center gap-1.5 cursor-pointer ${
                showFilterInput || filterText
                  ? 'border-[#7C6AF2] bg-[#F4F1FE] text-[#7C6AF2]'
                  : 'border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900 text-[#14151A] dark:text-slate-200 hover:bg-[#F4F5F7]'
              }`}
            >
              <Filter size={13} />
              <span className="max-sm:hidden">Filter</span>
            </button>
            {/* Phones: campaign actions live here, in the same row (the page header is hidden to keep the content large). */}
            <button type="button" onClick={handleOpenCampaignChat} aria-label="Campaign Chat" title="Campaign Chat" className="sm:hidden min-h-10 min-w-10 flex items-center justify-center rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900 cursor-pointer">
              <MessageSquare size={15} className="text-[#666D7C]" />
            </button>
            <button type="button" onClick={() => setIsAddMemberModalOpen(true)} aria-label="Share campaign" title="Share campaign" className="sm:hidden min-h-10 min-w-10 flex items-center justify-center rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900 cursor-pointer">
              <Share2 size={15} className="text-[#666D7C]" />
            </button>
            <button type="button" onClick={() => setIsSettingsModalOpen(true)} aria-label="Campaign settings" title="Campaign settings" className="sm:hidden min-h-10 min-w-10 flex items-center justify-center rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900 cursor-pointer">
              <Settings size={15} className="text-[#666D7C]" />
            </button>
            {!isReadonly && view !== 'overview' && (
              <button type="button"
                onClick={() => setTaskModalOpen(true)}
                aria-label="Add Task" className="min-h-10 max-sm:flex-1 max-sm:px-2.5 whitespace-nowrap sm:min-h-9 px-3.5 py-1.5 bg-[#18181B] hover:bg-[#27272A] dark:bg-[#7C6AF2] text-white rounded-lg text-[12.5px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <Plus size={14} /> Add Task
              </button>
            )}
          </div>
        </div>

        {showFilterInput && (
          <div className="flex items-center gap-2 max-w-md">
            <div className="relative flex-1">
              <Filter size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#667085]" />
              <input
                type="text"
                placeholder="Filter deliverables by title..."
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                className="w-full min-h-9 pl-8 pr-3 py-1 text-[12.5px] text-[#14151A] dark:text-slate-200 bg-white dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-lg outline-none focus:border-[#7C6AF2]"
              />
            </div>
            {filterText && (
              <button
                type="button"
                onClick={() => setFilterText('')}
                className="text-xs font-medium text-[#666D7C] hover:text-[#14151A] px-2"
              >
                Clear
              </button>
            )}
          </div>
        )}

        {/* Content Area on clean white/transparent canvas */}
        <div className="flex-1 flex flex-col min-h-[420px]">
          <React.Suspense fallback={<ProjectSubViewSkeleton mode={view} />}>
            {view === 'board' ? (
              <KanbanBoard projectId={project.id} filterText={filterText} isReadonly={isReadonly} />
            ) : view === 'list' ? (
              <ProjectListView projectId={project.id} filterText={filterText} isReadonly={isReadonly} />
            ) : view === 'calendar' ? (
              <PremiumFeatureOverlay 
                isLocked={!isPlanAtLeast(licenseDetails?.plan, 'Basic')}
                title="Visualize your schedule with Calendar View"
                description="Keep track of all your campaign deadlines and milestones in one unified view. Upgrade to Basic Plan to unlock."
                buttonText="Upgrade to Basic"
              >
                <ProjectCalendarView projectId={project.id} filterText={filterText} />
              </PremiumFeatureOverlay>
            ) : view === 'timeline' ? (
              <PremiumFeatureOverlay 
                isLocked={!isPlanAtLeast(licenseDetails?.plan, 'Basic')}
                title="Plan and manage projects better with timeline"
                description="We turned your project into timeline view, so you stay on schedule and hit your deadlines. Upgrade to Basic Plan to unlock."
                buttonText="Upgrade to Basic"
              >
                <ProjectTimelineView projectId={project.id} filterText={filterText} />
              </PremiumFeatureOverlay>
            ) : view === 'overview' ? (
              <ProjectOverviewView projectId={project.id} filterText={filterText} project={project} />
            ) : (
              <KanbanBoard projectId={project.id} filterText={filterText} />
            )}
          </React.Suspense>
        </div>
      </div>

      {/* Member Management Modal */}
      {isAddMemberModalOpen && workspace?.id && project && (
        <CampaignAddMemberModal 
          campaignId={project.id} 
          campaignSlug={project.slug}
          workspaceId={workspace.id} 
          existingMembers={campaignMembers}
          isPublic={project.is_public}
          onTogglePublic={(val) => {
             if (realProject) setRealProject({ ...realProject, is_public: val });
          }}
          onClose={() => setIsAddMemberModalOpen(false)}
          onAdded={(newMember) => setCampaignMembers([...campaignMembers, newMember])}
          onRemoved={(removedId) => setCampaignMembers(prev => prev.filter(m => m.id !== removedId))}
        />
      )}

      {/* Campaign Settings Modal */}
      {isSettingsModalOpen && (
        <CampaignSettingsModal
          project={project}
          onClose={() => setIsSettingsModalOpen(false)}
          onUpdate={(updatedProject) => {
            if (isSupabaseConfigured) {
              setRealProject(updatedProject);
            }
            // MOCK updating: useAppStore or local state. We only update realProject for now if supabase configured.
          }}
        />
      )}

      {/* Create Task Modal */}
      {isTaskModalOpen && (
      <React.Suspense fallback={null}>
        <CreateTaskModal
          isOpen={isTaskModalOpen}
          onClose={() => {
            setTaskModalOpen(false);
            setModalDefaultSectionId(undefined);
            setModalDefaultDueDate(undefined);
          }}
          defaultProjectId={project.id}
          defaultSectionId={modalDefaultSectionId}
          defaultDueDate={modalDefaultDueDate}
        />
      </React.Suspense>
      )}

      {/* Quick Contact / Direct Message Pop-up Modal */}
      {selectedMemberForMsg && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-900 rounded-[16px] max-w-[95vw] sm:max-w-md w-full p-6 shadow-[0_12px_36px_rgba(20,21,26,0.12)] border border-[#EAECEF] dark:border-slate-800 relative text-left">
            <button type="button" 
              onClick={() => setSelectedMemberForMsg(null)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X size={20} />
            </button>
            
            <div className="flex items-center gap-4 mb-6">
              <div className="w-12 h-12 rounded-full bg-[#ECE8FD] text-[#7C6AF2] flex items-center justify-center font-bold text-lg overflow-hidden shrink-0">
                {selectedMemberForMsg.profiles?.avatar_url ? (
                  <img src={selectedMemberForMsg.profiles.avatar_url} alt="avatar" className="w-full h-full object-cover" />
                ) : (
                  getInitials(selectedMemberForMsg.profiles?.full_name || 'U')
                )}
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">{selectedMemberForMsg.profiles?.full_name || 'Teammate'}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">{selectedMemberForMsg.profiles?.email || 'No email'}</p>
                <span className="inline-block bg-[#F4F1FE] dark:bg-indigo-900/40 text-[#7C6AF2] dark:text-[#7C6AF2] px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider mt-1.5 border border-[#EAE6FE] dark:border-indigo-800">
                  {selectedMemberForMsg.role || 'Member'}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 bg-slate-50 dark:bg-slate-900 p-1 rounded-xl mb-4 border border-slate-200 dark:border-slate-750">
              <button
                type="button"
                onClick={() => setMessageType('direct_message')}
                className={`py-2 text-xs font-semibold rounded-lg transition-all ${messageType === 'direct_message' ? 'bg-white dark:bg-slate-800 shadow-sm text-[#7C6AF2] dark:text-[#7C6AF2]' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}
              >
                Direct Message
              </button>
              <button
                type="button"
                onClick={() => setMessageType('mention')}
                className={`py-2 text-xs font-semibold rounded-lg transition-all ${messageType === 'mention' ? 'bg-white dark:bg-slate-800 shadow-sm text-purple-600 dark:text-purple-400' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}
              >
                Mention
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Message Content</label>
              <textarea
                value={messageText}
                onChange={(e) => setMessageText(e.target.value)}
                placeholder={messageType === 'mention' ? "Hey, please check this campaign detail..." : "Hi! Just checking in about..."}
                rows={4}
                required
                className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#7C6AF2] text-sm font-medium resize-none placeholder-slate-400"
              />
            </div>

            <div className="flex gap-3 mt-6">
              <button
                type="button"
                onClick={() => setSelectedMemberForMsg(null)}
                className="flex-1 py-3 bg-slate-100 dark:bg-slate-750 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-sm font-semibold transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSendMessage}
                disabled={isSendingMsg || !messageText.trim()}
                className={`flex-1 py-3 text-white rounded-xl text-sm font-semibold shadow-sm transition-colors flex items-center justify-center gap-2 ${messageType === 'mention' ? 'bg-purple-600 hover:bg-purple-700' : 'bg-[#18181B] hover:bg-[#27272A]'} disabled:opacity-50 disabled:cursor-not-allowed`}
              >
                {isSendingMsg && <Loader2 size={16} className="animate-spin" />}
                {messageType === 'mention' ? 'Mention Teammate' : 'Send Message'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function TabButton({ active, onClick, icon: Icon, label, className = '' }: any) {
  return (
    <button type="button" 
      onClick={onClick}
      className={`shrink-0 whitespace-nowrap min-h-8 px-3 py-1 rounded-lg flex items-center gap-1.5 transition-colors text-[12.5px] font-medium cursor-pointer ${
        active 
          ? 'bg-white dark:bg-slate-900 text-[#14151A] dark:text-white font-semibold shadow-xs border border-[#EAECEF] dark:border-slate-700' 
          : 'text-[#666D7C] dark:text-slate-400 hover:text-[#14151A] dark:hover:text-slate-200 border border-transparent'
      } ${className}`}
    >
      <Icon size={13} className={active ? 'text-[#7C6AF2]' : 'text-[#667085]'} /> 
      {label}
    </button>
  );
}
