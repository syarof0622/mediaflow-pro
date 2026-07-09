import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
const KanbanBoard = React.lazy(() => import('../components/kanban/KanbanBoard').then(module => ({ default: module.KanbanBoard })));
const ProjectListView = React.lazy(() => import('../components/kanban/ProjectListView').then(module => ({ default: module.ProjectListView })));
const ProjectCalendarView = React.lazy(() => import('../components/calendar/ProjectCalendarView').then(module => ({ default: module.ProjectCalendarView })));
const ProjectTimelineView = React.lazy(() => import('../components/timeline/ProjectTimelineView').then(module => ({ default: module.ProjectTimelineView })));
const ProjectOverviewView = React.lazy(() => import('../components/timeline/ProjectOverviewView').then(module => ({ default: module.ProjectOverviewView })));
import { useAppStore } from '../store/appStore';
import { useAuthStore } from '../store/authStore';
import { campaignService } from '../services/campaignService';
import { campaignAccessService } from '../services/campaignAccessService';
import { notificationService } from '../services/notificationService';
import { chatService } from '../services/chatService';
import { isSupabaseConfigured } from '../lib/supabase';
import { Project, CampaignMember } from '../types';
import { showToast } from '../lib/toast';
import { getInitials } from '../lib/utils';
import { useLicense } from '../contexts/LicenseContext';
import { isPlanAtLeast } from '../lib/permissions';
import { PremiumFeatureOverlay } from '../components/ui/PremiumFeatureOverlay';
import { ChevronDown, Plus, X, Filter, SortDesc, Share2, MoreHorizontal, LayoutGrid, List, Calendar as CalendarIcon, FileClock, Settings, Activity, Loader2, MessageSquare, Edit2 } from 'lucide-react';
const TaskDetailDrawer = React.lazy(() => import('../components/task/TaskDetailDrawer').then(module => ({ default: module.TaskDetailDrawer })));
const CreateTaskModal = React.lazy(() => import('../components/task/CreateTaskModal').then(module => ({ default: module.CreateTaskModal })));
import { CampaignAddMemberModal } from '../components/campaign/CampaignAddMemberModal';
import { CampaignSettingsModal } from '../components/campaign/CampaignSettingsModal';

export function ProjectPage() {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const { projects: mockProjects, selectedTaskId } = useAppStore();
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
          const membersData = await campaignAccessService.listCampaignMembers(found.id);
          setCampaignMembers(Array.isArray(membersData) ? membersData : []);
        }
      } catch (err) {
        console.error('Failed to load campaign context:', err);
      } finally {
        setProjectLoading(false);
      }
    };
    loadProject();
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
      // 1. List channels to see if one matches this campaign
      const chans = await chatService.listChatChannels(workspace.id);
      const existing = chans.find(c => c.campaign_id === project.id);
      
      if (existing) {
        navigate(`/chat?channel=${existing.id}`);
      } else {
        // 2. Auto-create a campaign channel
        const newChan = await chatService.createChannel({
          workspace_id: workspace.id,
          campaign_id: project.id,
          name: `campaign-${project.name.toLowerCase().replace(/\s+/g, '-')}`,
          description: `Discussion for ${project.name} campaign`,
          channel_type: 'campaign',
          is_private: false
        });
        navigate(`/chat?channel=${newChan.id}`);
      }
    } catch (err) {
      console.error('Failed to open campaign chat:', err);
      showToast.error('Could not open campaign chat.');
    }
  };

  React.useEffect(() => {
    // Only handling filter
  }, []);

  if (projectLoading) return (
    <div className="h-full flex items-center justify-center bg-slate-50 dark:bg-slate-900">
      <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
    </div>
  );

  if (!project) return (
    <div className="h-full flex items-center justify-center bg-slate-50">
       <div className="text-center">
         <h2 className="text-xl font-bold mb-2">Campaign not found</h2>
         <button type="button" onClick={() => navigate('/projects')} className="text-indigo-600 hover:underline">Return to campaigns</button>
       </div>
    </div>
  );

  return (
    <div className="flex-1 overflow-y-auto flex flex-col bg-white dark:bg-slate-900 relative">
      {/* Premium Header */}
      <div className="flex-shrink-0 px-4 sm:px-6 pt-4 sm:pt-6 pb-4 bg-white dark:bg-slate-900 relative z-10">
        <div className="flex items-start gap-3 sm:gap-4 w-full">
          <div className="w-14 h-14 rounded-2xl flex items-center justify-center text-2xl shadow-sm border border-slate-100 dark:border-slate-800 shrink-0" style={{ backgroundColor: `${project.color || '#6366f1'}15`, color: project.color || '#6366f1' }}>
            <LayoutGrid size={28} />
          </div>
          <div className="flex-1 min-w-0 flex flex-col lg:flex-row lg:items-start justify-between gap-4">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                {isEditingTitle ? (
                  <input 
                    autoFocus
                    className="text-xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white bg-transparent outline-none border-b-2 border-indigo-500 w-full"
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
                    className={`text-xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2 ${!isReadonly ? 'cursor-pointer hover:text-indigo-600 transition-colors' : ''} break-words`} 
                    onClick={() => !isReadonly && setIsEditingTitle(true)}
                    title={!isReadonly ? "Click to rename" : ""}
                  >
                    {project.name}
                    {!isReadonly && <Edit2 size={16} className="text-slate-400 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity" />}
                  </h1>
                )}
              </div>
              <div className="flex items-center gap-4 text-sm mt-2 flex-wrap">
                <span className={`flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-medium text-[11px] uppercase tracking-wider ${
                  (project.health || project.status) === 'On track' ? 'bg-emerald-50 text-emerald-700 border border-emerald-100' : 
                  (project.health || project.status) === 'At risk' ? 'bg-amber-50 text-amber-700 border border-amber-100' : 
                  (project.health || project.status) === 'Off track' ? 'bg-rose-50 text-rose-700 border border-rose-100' :
                  'bg-slate-50 text-slate-600 border border-slate-200'
                }`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${(project.health || project.status) === 'On track' ? 'bg-emerald-500' : (project.health || project.status) === 'At risk' ? 'bg-amber-500' : 'bg-rose-500'}`}></span>
                  {project.health || project.status}
                </span>
                <span className="text-slate-400">•</span>
                <span className="text-slate-500 flex items-center gap-1">
                  <Activity size={14} className="text-indigo-400"/>
                  {project.progress}% Complete
                </span>
                <span className="text-slate-400 hidden sm:block">•</span>
                <span className="text-slate-500 hidden sm:block">{project.privacy}</span>
              </div>
            </div>
            
            <div className="flex items-center gap-2 sm:gap-3 flex-wrap shrink-0 mt-2 lg:mt-0">
              <div className="hidden sm:flex -space-x-2 mr-2 group">
                  {campaignMembers.slice(0, 3).map((m, i) => (
                    <div 
                      key={m.id} 
                      onClick={() => {
                        setSelectedMemberForMsg(m);
                        setMessageType('direct_message');
                        setMessageText('');
                      }}
                      className={`w-9 h-9 rounded-full border-2 border-white dark:border-slate-900 bg-indigo-100 flex items-center justify-center text-xs font-bold text-indigo-700 transition-transform hover:!translate-y-[-2px] hover:!z-40 shadow-sm cursor-pointer`} 
                      style={{ zIndex: 30 - i }}
                      title={`Contact ${m.profiles?.full_name || 'Teammate'}`}
                    >
                      {m.profiles?.avatar_url ? (
                        <img src={m.profiles.avatar_url} className="w-full h-full rounded-full object-cover" />
                      ) : (
                        getInitials(m.profiles?.full_name || 'U')
                      )}
                    </div>
                  ))}
                 <div 
                   onClick={() => setIsAddMemberModalOpen(true)}
                   className="w-9 h-9 rounded-full border-2 border-white dark:border-slate-900 bg-slate-100 hover:bg-indigo-50 flex items-center justify-center text-xs font-bold text-slate-500 hover:text-indigo-600 z-0 hover:!translate-y-[-2px] hover:!z-40 shadow-sm cursor-pointer transition-colors"
                   title="Add member"
                 >
                   <Plus size={14}/>
                 </div>
              </div>
              
              <button type="button" 
                onClick={handleOpenCampaignChat}
                className="p-2 text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors border border-slate-200 dark:border-slate-700 flex items-center gap-1.5 text-sm font-medium shrink-0"
              >
                <MessageSquare size={16} />
                <span className="hidden md:inline">Chat</span>
              </button>

              <button type="button" 
                onClick={() => setIsAddMemberModalOpen(true)}
                className="p-2 text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors border border-slate-200 dark:border-slate-700 flex items-center gap-1.5 text-sm font-medium shrink-0"
              >
                <Share2 size={16} />
                <span className="hidden md:inline">Share</span>
              </button>
              
              <button type="button" 
                onClick={() => setIsSettingsModalOpen(true)}
                className="p-2 text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors border border-slate-200 dark:border-slate-700 flex items-center gap-1.5 text-sm font-medium shrink-0"
              >
                <Settings size={16} />
                <span className="hidden md:inline">Settings</span>
              </button>
            </div>
          </div>
        </div>
        </div>

      {/* Tab Navigation - Sticky */}
      <div className="sticky top-0 z-40 px-4 sm:px-6 pt-2 pb-0 border-b border-[var(--color-border-light)] dark:border-[var(--color-border-dark)] bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shadow-sm">
        <div className="flex flex-wrap items-center gap-2 sm:gap-6 text-sm font-medium text-slate-500">
          <TabButton active={view === 'overview'} onClick={() => setView('overview')} icon={Activity} label="Overview" />
          <TabButton active={view === 'board'} onClick={() => setView('board')} icon={LayoutGrid} label="Board" />
          <TabButton active={view === 'list'} onClick={() => setView('list')} icon={List} label="List" />
          <TabButton active={view === 'calendar'} icon={CalendarIcon} label="Calendar" onClick={() => setView('calendar')} />
          <TabButton active={view === 'timeline'} icon={FileClock} label="Timeline" className="hidden sm:flex" onClick={() => setView('timeline')} />
        </div>
      </div>

      {/* Toolbar */}
      {view !== 'overview' && view !== 'calendar' && view !== 'timeline' && (
      <div className="flex-shrink-0 px-4 sm:px-6 py-3 border-b border-[var(--color-border-light)] dark:border-[var(--color-border-dark)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/80 dark:bg-slate-900/80 backdrop-blur-sm z-0">
        <div className="flex items-center gap-2 w-full sm:w-auto justify-between sm:justify-start">
          <button type="button" 
             onClick={() => !isReadonly && setTaskModalOpen(true)}
             disabled={isReadonly}
             className={`px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-semibold flex items-center gap-1.5 ${isReadonly ? 'opacity-50 cursor-not-allowed' : 'hover:bg-indigo-700 active:bg-indigo-800'} transition-all shadow-sm shadow-indigo-600/20`}
          >
            <Plus size={16} /> Add Task
          </button>
        </div>
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:flex-none">
            <Filter size={14} className="absolute left-2.5 top-2 text-slate-400" />
            <input 
              type="text" 
              placeholder="Filter tasks..." 
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-sm text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>
          <FilterButton icon={SortDesc} label="Sort" />
        </div>
      </div>
      )}

      {/* Content Area */}
      <div className="flex-1 flex flex-col min-h-[calc(100dvh-185px)] sm:min-h-[calc(100dvh-105px)] bg-slate-50 dark:bg-slate-900/50">
        <React.Suspense fallback={
          <div className="h-full flex items-center justify-center bg-slate-50 dark:bg-slate-900">
            <div className="flex flex-col items-center gap-2 text-slate-500">
              <Loader2 className="w-6 h-6 animate-spin text-indigo-500" />
              <span className="text-sm font-medium">Loading view...</span>
            </div>
          </div>
        }>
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

      {/* Member Management Modal */}
      {isAddMemberModalOpen && workspace?.id && project && (
        <CampaignAddMemberModal 
          campaignId={project.id} 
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
          <div className="bg-white dark:bg-slate-800 rounded-3xl max-w-[95vw] sm:max-w-md w-full p-6 shadow-xl border border-slate-100 dark:border-slate-700 relative text-left">
            <button type="button" 
              onClick={() => setSelectedMemberForMsg(null)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X size={20} />
            </button>
            
            <div className="flex items-center gap-4 mb-6">
              <div className="w-12 h-12 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center font-bold text-lg overflow-hidden shrink-0">
                {selectedMemberForMsg.profiles?.avatar_url ? (
                  <img src={selectedMemberForMsg.profiles.avatar_url} alt="avatar" className="w-full h-full object-cover" />
                ) : (
                  getInitials(selectedMemberForMsg.profiles?.full_name || 'U')
                )}
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">{selectedMemberForMsg.profiles?.full_name || 'Teammate'}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">{selectedMemberForMsg.profiles?.email || 'No email'}</p>
                <span className="inline-block bg-indigo-50 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider mt-1.5 border border-indigo-100 dark:border-indigo-800">
                  {selectedMemberForMsg.role || 'Member'}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 bg-slate-50 dark:bg-slate-900 p-1 rounded-xl mb-4 border border-slate-200 dark:border-slate-750">
              <button
                type="button"
                onClick={() => setMessageType('direct_message')}
                className={`py-2 text-xs font-semibold rounded-lg transition-all ${messageType === 'direct_message' ? 'bg-white dark:bg-slate-800 shadow-sm text-indigo-600 dark:text-indigo-400' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}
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
                className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500 text-sm font-medium resize-none placeholder-slate-400"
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
                className={`flex-1 py-3 text-white rounded-xl text-sm font-semibold shadow-sm transition-colors flex items-center justify-center gap-2 ${messageType === 'mention' ? 'bg-purple-600 hover:bg-purple-700' : 'bg-indigo-600 hover:bg-indigo-700'} disabled:opacity-50 disabled:cursor-not-allowed`}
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
      className={`pb-3 px-1 border-b-2 flex items-center gap-2 transition-all font-semibold ${
        active 
          ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 dark:border-indigo-400' 
          : 'border-transparent hover:text-slate-800 dark:hover:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700'
      } ${className}`}
    >
      <Icon size={16} className={active ? '' : 'text-slate-400'} /> 
      {label}
    </button>
  );
}

function FilterButton({ icon: Icon, label, count }: any) {
  return (
    <button type="button" className="px-3 py-1.5 text-sm font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg flex items-center gap-2 transition-colors shadow-sm">
      <Icon size={14} className="text-slate-400" />
      {label}
      {count && <span className="bg-indigo-100 text-indigo-700 px-1.5 py-0.5 rounded text-[10px] ml-1">{count}</span>}
    </button>
  );
}
