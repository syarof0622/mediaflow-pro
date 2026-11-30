import { useDemoStore } from '../../store/demoStore';
import React, { useState, useEffect } from 'react';
import { NavLink, Link, useLocation } from 'react-router-dom';
import { 
  Home, 
  CheckSquare, 
  Inbox, 
  FolderKanban, 
  Briefcase, 
  Target, 
  Users, 
  BarChart2, 
  Zap, 
  FormInput, 
  Settings, 
  ShieldAlert,
  Layers,
  Sparkles,
  ChevronDown,
  Plus,
  ChevronsUpDown,
  Check,
  MessageSquare,
  Lock,
  Pin,
  X,
  Search
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { useAppStore } from '../../store/appStore';
import { useAuthStore } from '../../store/authStore';
import { useLicense } from '../../contexts/LicenseContext';
import { taskService } from '../../services/taskService';
import { notificationService } from '../../services/notificationService';
import { campaignService } from '../../services/campaignService';
import { isSupabaseConfigured } from '../../lib/supabase';
import {
  canViewMediaPrograms,
  canViewGoals,
  canViewTeamCapacity,
  canViewReports,
  canViewAutomations,
  canViewTemplates,
  canViewWorkspaceAdmin,
  isPlanAtLeast,
  isSuperAdmin
} from '../../lib/permissions';
import { Project, Task } from '../../types';


export function Sidebar() {
  const { toggleAIPanel, setSelectedTask, isMobileSidebarOpen, setMobileSidebarOpen } = useAppStore();
  const { currentWorkspace: mockWorkspace, projects: mockProjects, tasks: mockTasks } = useDemoStore();
  const { workspace: authWorkspace, workspaceRole, allWorkspaces, profile, switchWorkspace } = useAuthStore();
  const { details: licenseDetails } = useLicense();
  
  const currentWorkspace = (isSupabaseConfigured ? authWorkspace : mockWorkspace);
  const user = profile;
  const role = workspaceRole;
  
  const [inboxCount, setInboxCount] = useState<number | null>(null);
  const [tasksCount, setTasksCount] = useState<number | null>(null);
  const [realProjects, setRealProjects] = useState<Project[]>([]);
  const [realTasks, setRealTasks] = useState<Task[]>([]);
  const [showWorkspacePicker, setShowWorkspacePicker] = useState(false);
  const [showFavoritesModal, setShowFavoritesModal] = useState(false);
  const [favSearchQuery, setFavSearchQuery] = useState("");
  const [favTab, setFavTab] = useState<'campaigns'|'tasks'>('campaigns');
  const { pinnedProjectIds = [], pinnedTaskIds = [], setPinnedItems } = useAppStore();

  const pinStorageKey = currentWorkspace?.id && user?.id
    ? `mfp:favorites:${user.id}:${currentWorkspace.id}`
    : null;

  useEffect(() => {
    if (!pinStorageKey) {
      setPinnedItems([], []);
      return;
    }

    try {
      const saved = JSON.parse(localStorage.getItem(pinStorageKey) || '{}');
      const projectIds = Array.isArray(saved.projectIds)
        ? saved.projectIds.filter((id: unknown): id is string => typeof id === 'string').slice(0, 100)
        : [];
      const taskIds = Array.isArray(saved.taskIds)
        ? saved.taskIds.filter((id: unknown): id is string => typeof id === 'string').slice(0, 100)
        : [];
      setPinnedItems(projectIds, taskIds);
    } catch {
      localStorage.removeItem(pinStorageKey);
      setPinnedItems([], []);
    }
  }, [pinStorageKey, setPinnedItems]);

  const savePinnedItems = (projectIds: string[], taskIds: string[]) => {
    setPinnedItems(projectIds, taskIds);
    if (!pinStorageKey) return;
    localStorage.setItem(pinStorageKey, JSON.stringify({ projectIds, taskIds }));
  };

  const handleTogglePinProject = (projectId: string) => {
    const nextProjectIds = pinnedProjectIds.includes(projectId)
      ? pinnedProjectIds.filter(id => id !== projectId)
      : [...pinnedProjectIds, projectId];
    savePinnedItems(nextProjectIds, pinnedTaskIds);
  };

  const handleTogglePinTask = (taskId: string) => {
    const nextTaskIds = pinnedTaskIds.includes(taskId)
      ? pinnedTaskIds.filter(id => id !== taskId)
      : [...pinnedTaskIds, taskId];
    savePinnedItems(pinnedProjectIds, nextTaskIds);
  };

  // Load real campaigns from Supabase when workspace is available
  useEffect(() => {
    const loadCampaigns = async () => {
      if (!isSupabaseConfigured || !currentWorkspace?.id) return;
      try {
        const campaigns = await campaignService.listCampaigns(currentWorkspace.id);
        setRealProjects(campaigns);
      } catch (err) {
        console.error('Failed to load sidebar campaigns:', err);
      }
    };
    loadCampaigns();

    document.addEventListener('task-created', loadCampaigns);
    return () => document.removeEventListener('task-created', loadCampaigns);
  }, [currentWorkspace?.id]);

  const projects = isSupabaseConfigured ? realProjects : mockProjects;

  useEffect(() => {
    const fetchCounts = async () => {
      if (!currentWorkspace?.id || !user?.id) return;
      try {
        const data = await taskService.listTasks(currentWorkspace.id);
        setRealTasks(data);
        // Same definition of "open" as the dashboard: not yet scheduled or published.
        const myTasks = data.filter(t => t.assignee_id === user.id && t.status !== 'Published' && t.status !== 'Scheduled');
        
        let unreadNotifs = 0;
        if (isSupabaseConfigured) {
          const notifs = await notificationService.listNotifications(user.id);
          unreadNotifs = notifs.filter(n => !n.read_at).length;
        }

        const reviewTasks = data.filter(t => 
           t.approval_status === 'Review Requested' || 
           (t.approval_status === 'Needs Revision' && t.assignee_id === user.id)
        );
        
        const totalInbox = unreadNotifs + reviewTasks.length;
        
        setTasksCount(myTasks.length > 0 ? myTasks.length : null);
        setInboxCount(totalInbox > 0 ? totalInbox : null);
      } catch (err) {
        console.error('Failed to fetch counts', err);
      }
    };
    
    fetchCounts();
    
    const handleTaskChange = () => fetchCounts();
    document.addEventListener('task-created', handleTaskChange);
    return () => {
      document.removeEventListener('task-created', handleTaskChange);
    };
  }, [currentWorkspace?.id, user?.id]);

  const tasks = isSupabaseConfigured ? realTasks : mockTasks;

  // Check if a feature is visible based on feature flags
  const isFeatureVisible = (featureId: string) => {
    if (isSuperAdmin(profile)) return true;
    const flag = currentWorkspace?.feature_flags?.[featureId] || 'all';
    if (flag === 'hidden') return false;
    if (flag === 'owner_only') return role === 'owner' || role === 'admin';
    return true;
  };

  // Filter workspace items based on role
  const visibleWorkspaceItems = [
    ...(isFeatureVisible('projects') ? [{ icon: FolderKanban, label: 'Campaigns', path: '/projects' }] : []),
    ...(isFeatureVisible('portfolios') && (canViewMediaPrograms(role) || isSuperAdmin(profile)) ? [{ icon: Briefcase, label: 'Media Programs', path: '/portfolios', locked: !isPlanAtLeast(licenseDetails?.plan, 'Enterprise') }] : []),
    ...(isFeatureVisible('goals') && (canViewGoals(role) || isSuperAdmin(profile)) ? [{ icon: Target, label: 'Publication Goals', path: '/goals', locked: !isPlanAtLeast(licenseDetails?.plan, 'Standard') }] : []),
    ...(isFeatureVisible('workload') && (canViewTeamCapacity(role) || isSuperAdmin(profile)) ? [{ icon: Users, label: 'Team Capacity', path: '/workload', locked: !isPlanAtLeast(licenseDetails?.plan, 'Enterprise') }] : []),
  ];

  const visibleManagementItems = [
    ...(isFeatureVisible('reports') && (canViewReports(role) || isSuperAdmin(profile)) ? [{ icon: BarChart2, label: 'Media Reports', path: '/reports', locked: !isPlanAtLeast(licenseDetails?.plan, 'Standard') }] : []),
    ...(isFeatureVisible('automations') && (canViewAutomations(role) || isSuperAdmin(profile)) ? [{ icon: Zap, label: 'Workflow Automation', path: '/automations', locked: !isPlanAtLeast(licenseDetails?.plan, 'Pro') }] : []),
    ...(isFeatureVisible('forms') ? [{ icon: FormInput, label: 'Creative Requests', path: '/forms', locked: !isPlanAtLeast(licenseDetails?.plan, 'Enterprise') }] : []),
    ...(isFeatureVisible('templates') && (canViewTemplates(role) || isSuperAdmin(profile)) ? [{ icon: Layers, label: 'Content Templates', path: '/templates', locked: !isPlanAtLeast(licenseDetails?.plan, 'Basic') }] : []),
    ...(isFeatureVisible('brainstorming') ? [{ icon: Sparkles, label: 'Brainstorming', path: '/brainstorming', locked: !isPlanAtLeast(licenseDetails?.plan, 'Pro') }] : []),
  ];

  const navItems = [
    { icon: Home, label: 'Media Dashboard', path: '/dashboard' },
    { icon: CheckSquare, label: 'My Assignments', path: '/my-tasks', badge: tasksCount },
    { icon: Inbox, label: 'Review Inbox', path: '/inbox', badge: inboxCount },
    { icon: MessageSquare, label: 'Team Chat', path: '/chat' },
  ];


  return (
    <>
      {/* Mobile Backdrop */}
      {isMobileSidebarOpen && (
        <div 
          className="fixed inset-0 bg-[#0b1220]/55 backdrop-blur-sm z-40 sm:hidden"
          onClick={() => setMobileSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside className={cn(
        "mobile-newsroom-sidebar w-[min(86vw,320px)] sm:w-64 flex-shrink-0 border-r border-[var(--color-border-light)] dark:border-[var(--color-border-dark)] bg-slate-50 dark:bg-slate-900 flex flex-col h-full",
        "pb-[calc(7rem+env(safe-area-inset-bottom))] sm:pb-0",
        "absolute sm:relative inset-y-0 left-0 z-50 transform transition-transform duration-300 shadow-2xl sm:shadow-none",
        isMobileSidebarOpen ? "visible translate-x-0" : "invisible -translate-x-full sm:visible sm:translate-x-0"
      )}
        aria-label="Main navigation"
      >
        <div className="absolute top-3 right-3 sm:hidden z-10">
          <button type="button" 
            onClick={() => setMobileSidebarOpen(false)}
            className="w-11 h-11 flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white bg-white/90 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm"
            aria-label="Close navigation"
          >
            <X size={20} />
          </button>
        </div>
      
        {/* Workspace Switcher */}
        <div className="mobile-sidebar-brand min-h-16 flex items-center pl-4 pr-16 sm:pr-4 pt-[env(safe-area-inset-top)] border-b border-[var(--color-border-light)] dark:border-[var(--color-border-dark)] relative">
          <div className="flex-1 flex items-center justify-between p-1.5 rounded-lg hover:bg-slate-200/50 dark:hover:bg-slate-800 transition-colors group">
            <Link 
              to="/dashboard"
              onClick={() => setMobileSidebarOpen(false)}
              className="flex items-center gap-2.5 flex-1 cursor-pointer"
            >
              <div className="w-8 h-8 rounded mt-1 md:mt-0 bg-indigo-600 flex items-center justify-center text-white shadow-sm font-bold shadow-indigo-600/20">
                {currentWorkspace?.name ? currentWorkspace.name.substring(0, 1) : 'W'}
              </div>
              <div className="text-left overflow-hidden">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">{currentWorkspace?.name || 'Workspace'}</p>
                <p className="text-[10px] text-slate-500 font-medium capitalize">{licenseDetails?.plan || 'Free'} Plan</p>
              </div>
            </Link>
            {allWorkspaces.length > 1 && (
              <button type="button" 
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); setShowWorkspacePicker(!showWorkspacePicker); }}
                className="p-1 rounded hover:bg-slate-300/50 dark:hover:bg-slate-700 cursor-pointer flex-shrink-0"
              >
                <ChevronsUpDown size={14} className="text-slate-400 hover:text-slate-600 transition-colors" />
              </button>
            )}
          </div>

          {showWorkspacePicker && allWorkspaces.length > 1 && (
            <div className="absolute top-full left-4 right-4 mt-1 bg-white dark:bg-slate-800 rounded-xl shadow-xl border border-slate-200 dark:border-slate-700 overflow-hidden z-50">
              {allWorkspaces.map(ws => (
                <button type="button"
                  key={ws.id}
                  onClick={() => { switchWorkspace(ws); setShowWorkspacePicker(false); }}
                  className="w-full flex items-center gap-3 px-3 py-2 text-sm hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-colors text-left cursor-pointer"
                >
                  <div className="w-7 h-7 rounded bg-indigo-600 flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
                    {ws.name.substring(0, 1)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-slate-900 dark:text-slate-100 truncate text-xs">{ws.name}</p>
                    <p className="text-[10px] text-slate-500 capitalize">{ws.member_role || 'member'}</p>
                  </div>
                  {currentWorkspace?.id === ws.id && (
                    <Check size={14} className="text-indigo-600 flex-shrink-0" />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain py-4 px-3 space-y-6 scrollbar-thin scrollbar-thumb-slate-200 dark:scrollbar-thumb-slate-700 pb-8 sm:pb-4">
          <div>
            <nav className="space-y-0.5">
              {navItems.map((item) => (
                <NavItem key={item.path} item={item} onClick={() => setMobileSidebarOpen(false)}/>
              ))}
            </nav>
          </div>

          {/* Workspace Section */}
          <div>
            <h3 className="px-3 text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2 flex items-center justify-between">
              Workspace
            </h3>
            <nav className="space-y-0.5">
              {visibleWorkspaceItems.map((item) => (
                <NavItem key={item.path} item={item} onClick={() => setMobileSidebarOpen(false)}/>
              ))}
            </nav>
          </div>

          
          {visibleManagementItems.length > 0 && (
            <div>
              <h3 className="px-3 text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2">Tools</h3>
              <nav className="space-y-0.5">
                {visibleManagementItems.map((item) => (
                  <NavItem key={item.path} item={item} onClick={() => setMobileSidebarOpen(false)}/>
                ))}
              </nav>
            </div>
          )}

          {/* Project Shortcuts */}
          <div>
             <div className="px-3 flex items-center justify-between mb-2">
               <h3 className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Favorites</h3>
               <button type="button" 
                 onClick={() => setShowFavoritesModal(true)}
                 className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 cursor-pointer transition-colors"
                 title="Add to Favorites"
               >
                 <Plus size={14}/>
               </button>
             </div>
             <nav className="space-y-0.5">
               {projects
                 .filter(p => pinnedProjectIds.includes(p.id))
                 .map(p => (
                 <Link onClick={() => setMobileSidebarOpen(false)} key={p.id} to={`/projects/${p.id}`} className="flex items-center gap-3 px-3 py-2 sm:py-1.5 text-sm rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-slate-800 transition-colors group">
                   <div className="flex-1 flex items-center gap-3 truncate">
                     <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: p.color }}></span>
                     <span className="truncate">{p.name}</span>
                   </div>
                   <Pin size={12} className="text-slate-400 flex-shrink-0" />
                 </Link>
               ))}
               {tasks
                 .filter(t => pinnedTaskIds.includes(t.id))
                 .map(t => (
                 <div 
                   key={t.id} 
                   onClick={() => { setMobileSidebarOpen(false); setSelectedTask(t.id); }} 
                   className="flex items-center gap-3 px-3 py-2 sm:py-1.5 text-sm rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-slate-800 transition-colors group cursor-pointer"
                 >
                   <div className="flex-1 flex items-center gap-3 truncate">
                     <CheckSquare size={14} className="text-indigo-500 flex-shrink-0" />
                     <span className="truncate">{t.title}</span>
                   </div>
                   <Pin size={12} className="text-slate-400 flex-shrink-0" />
                 </div>
               ))}
               {projects.filter(p => pinnedProjectIds.includes(p.id)).length === 0 && tasks.filter(t => pinnedTaskIds.includes(t.id)).length === 0 && (
                 <div className="px-3 py-2 text-xs text-slate-400 italic">No favorites yet</div>
               )}
             </nav>
          </div>

        </div>

        <div className="p-4 bg-slate-50 dark:bg-slate-900 border-t border-[var(--color-border-light)] dark:border-[var(--color-border-dark)] space-y-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <Link 
            to="/ai"
            onClick={() => setMobileSidebarOpen(false)}
            className="mobile-sidebar-ai w-full relative flex items-center justify-center gap-2 px-3 py-3 md:py-2.5 rounded-xl text-sm font-semibold md:font-medium text-white shadow-md shadow-indigo-500/20 hover:shadow-lg hover:shadow-indigo-500/30 transition-all overflow-hidden group"
          >
            <div className="absolute inset-0 bg-indigo-600 group-hover:bg-indigo-700 transition-colors duration-300"></div>
            <Sparkles size={16} className="relative z-10" />
            <span className="relative z-10">AI Content Assistant</span>
            {!isPlanAtLeast(licenseDetails?.plan, 'Pro') && <Lock size={14} className="relative z-10 text-white/70 ml-auto" />}
          </Link>
          
          {/* Upgrade Banner */}
          {!isPlanAtLeast(licenseDetails?.plan, 'Pro') && (
            <div className="p-4 border-t border-[var(--color-border-light)] dark:border-[var(--color-border-dark)] hidden md:block">
              <div className="bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-100 dark:border-indigo-800/50 rounded-xl p-4 shadow-sm relative overflow-hidden group">
                <div className="absolute top-0 right-0 w-24 h-24 bg-indigo-500/10 rounded-full"></div>
                <div className="relative z-10">
                  <div className="flex items-center gap-2 text-indigo-700 dark:text-indigo-400 font-bold text-sm mb-1">
                    <Zap size={16} className="fill-indigo-500" />
                    Upgrade Plan
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mb-3 leading-relaxed">Unlock Media Programs, Goals, AI Automations, and more.</p>
                  <Link to="/admin/upgrade-center" className="w-full flex items-center justify-center py-2 px-3 bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 text-xs font-bold rounded-lg border border-indigo-100 dark:border-indigo-800/50 shadow-sm hover:shadow-md transition-all hover:-translate-y-0.5 cursor-pointer">
                    See Plans
                  </Link>
                </div>
              </div>
            </div>
          )}

          {(canViewWorkspaceAdmin(role) || isSuperAdmin(profile)) && (
            <div className="flex items-center gap-1">
              <Link onClick={() => setMobileSidebarOpen(false)} to="/admin" className="flex-1 flex items-center justify-center gap-2 py-2 text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-800 rounded-lg transition-colors">
                <ShieldAlert size={14} /> Workspace Admin
                {!isPlanAtLeast(licenseDetails?.plan, 'Enterprise') && <Lock size={12} className="text-amber-500 opacity-70 ml-auto mr-2" />}
              </Link>
              <Link onClick={() => setMobileSidebarOpen(false)} to="/settings" className="flex-1 flex items-center justify-center gap-2 py-2 text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-800 rounded-lg transition-colors">
                <Settings size={14} /> Settings
              </Link>
            </div>
          )}
          {!(canViewWorkspaceAdmin(role) || isSuperAdmin(profile)) && (
            <Link onClick={() => setMobileSidebarOpen(false)} to="/settings" className="flex items-center justify-center gap-2 py-2 text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-800 rounded-lg transition-colors">
              <Settings size={14} /> Settings
            </Link>
          )}

          {isSuperAdmin(profile) && (window.location.hostname.includes('management.mdrsh.web.id') || window.location.hostname === 'localhost') && (
            <Link onClick={() => setMobileSidebarOpen(false)} to="/admin/support" className="flex items-center justify-center gap-2 py-2 mt-2 text-xs font-bold text-white bg-slate-900 dark:bg-indigo-600/30 dark:text-indigo-400 hover:bg-slate-800 dark:hover:bg-indigo-600/50 rounded-lg transition-colors border border-slate-700 dark:border-indigo-500/30">
              <ShieldAlert size={14} /> Super Admin Support Center
            </Link>
          )}

        </div>
      </aside>

      {/* Favorites Modal */}
      {showFavoritesModal && (
        <div 
          className="fixed inset-0 z-[100] bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowFavoritesModal(false)}
        >
          <div 
            className="bg-white dark:bg-slate-900 w-full max-w-md rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Pin size={18} className="text-indigo-500" />
                  Manage Favorites
                </h3>
                <button type="button" onClick={() => setShowFavoritesModal(false)} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
                  <X size={20} />
                </button>
              </div>
              <div className="flex items-center gap-2 bg-slate-100 dark:bg-slate-800 p-1 rounded-lg">
                <button type="button" 
                  onClick={() => setFavTab('campaigns')}
                  className={cn("flex-1 text-xs font-semibold py-1.5 rounded-md transition-colors", favTab === 'campaigns' ? "bg-white dark:bg-slate-700 shadow-sm text-slate-900 dark:text-white" : "text-slate-500 hover:text-slate-700 dark:hover:text-slate-300")}
                >
                  Campaigns
                </button>
                <button type="button" 
                  onClick={() => setFavTab('tasks')}
                  className={cn("flex-1 text-xs font-semibold py-1.5 rounded-md transition-colors", favTab === 'tasks' ? "bg-white dark:bg-slate-700 shadow-sm text-slate-900 dark:text-white" : "text-slate-500 hover:text-slate-700 dark:hover:text-slate-300")}
                >
                  Tasks
                </button>
              </div>
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input 
                  type="text" 
                  placeholder={`Search ${favTab}...`}
                  value={favSearchQuery}
                  onChange={(e) => setFavSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                />
              </div>
            </div>
            <div className="p-2 max-h-[50vh] overflow-y-auto">
              {favTab === 'campaigns' && (
                projects.filter(p => (p.name || '').toLowerCase().includes(favSearchQuery.toLowerCase())).length === 0 ? (
                  <div className="p-4 text-center text-slate-500 text-sm">No campaigns found.</div>
                ) : (
                  projects
                    .filter(p => (p.name || '').toLowerCase().includes(favSearchQuery.toLowerCase()))
                    .map(p => {
                      const isPinned = pinnedProjectIds.includes(p.id);
                      return (
                        <div key={p.id} className="flex items-center justify-between p-3 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-lg transition-colors">
                          <div className="flex items-center gap-3 overflow-hidden">
                            <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: p.color }}></span>
                            <span className="font-medium text-slate-700 dark:text-slate-300 text-sm truncate">{p.name}</span>
                          </div>
                          <button type="button"
                            onClick={() => handleTogglePinProject(p.id)}
                            className={`p-1.5 rounded-md transition-colors cursor-pointer ${isPinned ? 'text-indigo-600 bg-indigo-50 dark:bg-indigo-900/30' : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'}`}
                          >
                            <Pin size={16} className={isPinned ? 'fill-indigo-600 dark:fill-indigo-400' : ''} />
                          </button>
                        </div>
                      )
                  })
                )
              )}
              {favTab === 'tasks' && (
                tasks.filter(t => (t.title || '').toLowerCase().includes(favSearchQuery.toLowerCase())).length === 0 ? (
                  <div className="p-4 text-center text-slate-500 text-sm">No tasks found.</div>
                ) : (
                  tasks
                    .filter(t => (t.title || '').toLowerCase().includes(favSearchQuery.toLowerCase()))
                    .map(t => {
                      const isPinned = pinnedTaskIds.includes(t.id);
                      return (
                        <div key={t.id} className="flex items-center justify-between p-3 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-lg transition-colors">
                          <div className="flex items-center gap-3 overflow-hidden">
                            <CheckSquare size={16} className="text-indigo-500 flex-shrink-0" />
                            <span className="font-medium text-slate-700 dark:text-slate-300 text-sm truncate">{t.title}</span>
                          </div>
                          <button type="button"
                            onClick={() => handleTogglePinTask(t.id)}
                            className={`p-1.5 rounded-md transition-colors cursor-pointer ${isPinned ? 'text-indigo-600 bg-indigo-50 dark:bg-indigo-900/30' : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'}`}
                          >
                            <Pin size={16} className={isPinned ? 'fill-indigo-600 dark:fill-indigo-400' : ''} />
                          </button>
                        </div>
                      )
                  })
                )
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function NavItem({ item, className, onClick }: { key?: React.Key, item: any; className?: string, onClick?: () => void }) {
  const [isOpen, setIsOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    if (item.children) {
      const isActive = item.children.some((child: any) => location.pathname.startsWith(child.path));
      if (isActive) setIsOpen(true);
    }
  }, [location.pathname, item.children]);

  if (item.children) {
    return (
      <div className="space-y-0.5">
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          className={cn(
            "w-full flex items-center justify-between px-3 py-2.5 sm:py-2 rounded-lg text-sm font-semibold sm:font-medium transition-all group",
            "text-slate-600 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-200",
            className
          )}
        >
          <div className="flex items-center gap-3">
            <item.icon size={18} className={cn("flex-shrink-0 transition-colors", "text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-300")} />
            {item.label}
          </div>
          <ChevronDown size={14} className={cn("transition-transform duration-200 text-slate-400", isOpen ? "rotate-180" : "")} />
        </button>
        <div className={cn("overflow-hidden transition-all duration-300", isOpen ? "max-h-96 opacity-100 mt-1" : "max-h-0 opacity-0")}>
          <div className="pl-9 space-y-0.5 border-l-2 border-slate-200 dark:border-slate-800 ml-4 py-1">
            {item.children.map((child: any) => (
              <NavItem key={child.path} item={child} onClick={onClick} className="py-1.5 text-xs font-medium" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <NavLink
      to={item.path}
      onClick={onClick}
      className={({ isActive }) => cn(
        "flex items-center justify-between px-3 py-2.5 sm:py-2 rounded-lg text-sm font-semibold sm:font-medium transition-all group",
        isActive 
          ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-400" 
          : "text-slate-600 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-200",
        className
      )}
    >
      <div className="flex items-center gap-3">
        <item.icon size={18} className={cn("flex-shrink-0 transition-colors", "text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-300")} />
        {item.label}
      </div>
      <div className="flex items-center gap-2">
        {item.locked && <Lock size={14} className="text-amber-500 opacity-70" />}
        {item.badge && (
          <span className="bg-indigo-100 text-indigo-600 dark:bg-indigo-900/50 dark:text-indigo-400 py-0.5 px-2 rounded-full text-[10px] font-bold">
            {item.badge}
          </span>
        )}
      </div>
    </NavLink>
  );
}
