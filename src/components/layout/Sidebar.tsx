import { useDemoStore } from '../../store/demoStore';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { NavLink, Link, useLocation, useNavigate } from 'react-router-dom';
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
  ChevronsUpDown,
  ChevronsLeft,
  ChevronsRight,
  Folder,
  HelpCircle,
  Check,
  MessageSquare,
  Lock,
  CircleDot,
  Eye,
  CheckCircle2,
  X,
  Radio,
  LogOut
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { useAppStore } from '../../store/appStore';
import { useAuthStore } from '../../store/authStore';
import { useLicense } from '../../contexts/LicenseContext';
import { taskService } from '../../services/taskService';
import { notificationService } from '../../services/notificationService';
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
import { Task } from '../../types';


export function Sidebar() {
  const { isMobileSidebarOpen, setMobileSidebarOpen, pinnedProjectIds = [], pinnedTaskIds = [], setPinnedItems } = useAppStore();
  const { currentWorkspace: mockWorkspace, tasks: mockTasks } = useDemoStore();
  const { workspace: authWorkspace, workspaceRole, allWorkspaces, profile, switchWorkspace, signOut } = useAuthStore();
  const { details: licenseDetails } = useLicense();
  const location = useLocation();
  const navigate = useNavigate();

  const currentWorkspace = (isSupabaseConfigured ? authWorkspace : mockWorkspace);
  const user = profile;
  const role = workspaceRole;

  const [inboxCount, setInboxCount] = useState<number | null>(null);
  const [tasksCount, setTasksCount] = useState<number | null>(null);
  const [realTasks, setRealTasks] = useState<Task[]>([]);
  const [showWorkspacePicker, setShowWorkspacePicker] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [campaignsExpanded, setCampaignsExpanded] = useState(false);
  const [openSections, setOpenSections] = useState<{ overview: boolean; comms: boolean; creative: boolean; workspace: boolean }>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('mfp:sidebar_sections') || '{}');
      return {
        overview: saved.overview !== false,
        comms: saved.comms !== undefined ? saved.comms !== false : saved.tools !== false,
        creative: saved.creative !== undefined ? saved.creative !== false : saved.tools !== false,
        workspace: saved.workspace !== false,
      };
    } catch {
      return { overview: true, comms: true, creative: true, workspace: true };
    }
  });

  const toggleSection = (key: 'overview' | 'comms' | 'creative' | 'workspace') => {
    setOpenSections((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem('mfp:sidebar_sections', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const loadedPinKeyRef = useRef<string | null>(null);
  const pinStorageKey = currentWorkspace?.id && user?.id
    ? `mfp:favorites:${user.id}:${currentWorkspace.id}`
    : null;

  useEffect(() => {
    if (!pinStorageKey) {
      loadedPinKeyRef.current = null;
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
      loadedPinKeyRef.current = pinStorageKey;
      setPinnedItems(projectIds, taskIds);
    } catch {
      localStorage.removeItem(pinStorageKey);
      loadedPinKeyRef.current = pinStorageKey;
      setPinnedItems([], []);
    }
  }, [pinStorageKey, setPinnedItems]);

  useEffect(() => {
    if (!pinStorageKey || loadedPinKeyRef.current !== pinStorageKey) return;
    localStorage.setItem(pinStorageKey, JSON.stringify({ projectIds: pinnedProjectIds, taskIds: pinnedTaskIds }));
  }, [pinStorageKey, pinnedProjectIds, pinnedTaskIds]);

  useEffect(() => {
    if (location.pathname.startsWith('/projects/')) {
      setCampaignsExpanded(true);
    }
  }, [location.pathname]);

  useEffect(() => {
    let unreadNotifsCount = 0;
    let reviewTasksCount = 0;

    const syncInboxBadge = () => {
      const totalInbox = unreadNotifsCount + reviewTasksCount;
      setInboxCount(totalInbox > 0 ? totalInbox : null);
    };

    const fetchTaskCounts = async () => {
      if (!currentWorkspace?.id || !user?.id) return;
      try {
        const data = await taskService.listTasks(currentWorkspace.id);
        setRealTasks(data);
        const myTasks = data.filter(
          (t) => t.assignee_id === user.id && t.status !== 'Published' && t.status !== 'Scheduled'
        );
        const reviewTasks = data.filter(
          (t) =>
            t.approval_status === 'Review Requested' ||
            (t.approval_status === 'Needs Revision' && t.assignee_id === user.id)
        );
        reviewTasksCount = reviewTasks.length;
        setTasksCount(myTasks.length > 0 ? myTasks.length : null);
        syncInboxBadge();
      } catch (err) {
        console.error('Failed to fetch task counts', err);
      }
    };

    const fetchNotificationCount = async () => {
      if (!user?.id || !isSupabaseConfigured) return;
      try {
        const notifs = await notificationService.listNotifications(user.id);
        unreadNotifsCount = notifs.filter((n) => !n.read_at).length;
        syncInboxBadge();
      } catch {
        // ignore transient notification count errors
      }
    };

    void fetchTaskCounts();
    void fetchNotificationCount();

    const handleTaskChange = () => void fetchTaskCounts();
    const handleNotifChange = () => void fetchNotificationCount();
    document.addEventListener('task-created', handleTaskChange);
    document.addEventListener('task-updated', handleTaskChange);
    document.addEventListener('notifications-updated', handleNotifChange);
    return () => {
      document.removeEventListener('task-created', handleTaskChange);
      document.removeEventListener('task-updated', handleTaskChange);
      document.removeEventListener('notifications-updated', handleNotifChange);
    };
  }, [currentWorkspace?.id, user?.id]);

  const tasks = isSupabaseConfigured ? realTasks : mockTasks;

  const campaignStageCounts = useMemo(() => {
    const counts = { draft: 0, inDesign: 0, inReview: 0, published: 0 };
    tasks.forEach((t) => {
      const s = (t.status || '').toLowerCase();
      if (s === 'published' || s === 'scheduled') counts.published += 1;
      else if (s === 'in review' || t.approval_status === 'Review Requested' || t.approval_status === 'Needs Revision') counts.inReview += 1;
      else if (s === 'in progress' || s === 'in design' || s === 'editing') counts.inDesign += 1;
      else counts.draft += 1;
    });
    return counts;
  }, [tasks]);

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

  const visibleInsightsItems = [
    ...(isFeatureVisible('reports') && (canViewReports(role) || isSuperAdmin(profile)) ? [{ icon: BarChart2, label: 'Media Reports', path: '/reports', locked: !isPlanAtLeast(licenseDetails?.plan, 'Standard') }] : []),
    ...(isFeatureVisible('social_monitoring') && (canViewReports(role) || isSuperAdmin(profile)) ? [{ icon: Radio, label: 'Social Monitor', path: '/social-monitoring', locked: !isPlanAtLeast(licenseDetails?.plan, 'Standard') }] : []),
  ];

  const visibleCreativeItems = [
    ...(isFeatureVisible('automations') && (canViewAutomations(role) || isSuperAdmin(profile)) ? [{ icon: Zap, label: 'Automations', path: '/automations', locked: !isPlanAtLeast(licenseDetails?.plan, 'Pro') }] : []),
    ...(isFeatureVisible('brainstorming') ? [{ icon: Sparkles, label: 'Brainstorming', path: '/brainstorming', locked: !isPlanAtLeast(licenseDetails?.plan, 'Pro') }] : []),
    ...(isFeatureVisible('forms') ? [{ icon: FormInput, label: 'Creative Requests', path: '/forms', locked: !isPlanAtLeast(licenseDetails?.plan, 'Enterprise') }] : []),
    ...(isFeatureVisible('templates') && (canViewTemplates(role) || isSuperAdmin(profile)) ? [{ icon: Layers, label: 'Content Templates', path: '/templates', locked: !isPlanAtLeast(licenseDetails?.plan, 'Basic') }] : []),
    { icon: Sparkles, label: 'AI Assistant', path: '/ai', locked: !isPlanAtLeast(licenseDetails?.plan, 'Pro') },
  ];

  const navItems = [
    { icon: Home, label: 'Dashboard', path: '/dashboard' },
    { icon: CheckSquare, label: 'My Tasks', path: '/my-tasks', badge: tasksCount },
    { icon: Inbox, label: 'Inbox', path: '/inbox', badge: inboxCount },
    { icon: MessageSquare, label: 'Team Chat', path: '/chat' },
  ];

  const commsAndAnalyticsItems = [...navItems.slice(2), ...visibleInsightsItems];

  const displayName = user?.full_name || 'Media Member';
  const displayEmail = user?.email || `${(currentWorkspace?.name || 'team').toLowerCase().replace(/[^a-z0-9]/g, '')}@mediaflow.pro`;
  const userInitials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('') || 'MF';


  const handleSignOut = async () => {
    setMobileSidebarOpen(false);
    await signOut();
    navigate('/login', { replace: true });
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {isMobileSidebarOpen && (
        <div 
          className="fixed inset-0 bg-[#0b1220]/55 backdrop-blur-sm z-[55] sm:hidden"
          onClick={() => setMobileSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside className={cn(
        "mobile-newsroom-sidebar w-[min(86vw,304px)] flex-shrink-0 border-r border-[#EAECEF] dark:border-slate-800 bg-[#F8F9FB] dark:bg-slate-900 flex flex-col h-full transition-all duration-200",
        isCollapsed ? "sm:w-[68px]" : "sm:w-[240px]",
        "pb-0",
        "fixed sm:relative inset-y-0 left-0 z-[60] sm:z-auto transform transition-transform duration-300 shadow-2xl sm:shadow-none",
        isMobileSidebarOpen ? "visible translate-x-0" : "invisible -translate-x-full sm:visible sm:translate-x-0"
      )}
        aria-label="Main navigation"
      >
        <div className="absolute top-3 right-3 sm:hidden z-10">
          <button type="button" 
            onClick={() => setMobileSidebarOpen(false)}
            className="w-9 h-9 flex items-center justify-center text-[#14151A] dark:text-white bg-white dark:bg-slate-800 rounded-lg border border-[#EAECEF] dark:border-slate-700"
            aria-label="Close navigation"
          >
            <X size={16} />
          </button>
        </div>
      
        {/* Workspace Switcher — borderless .pen style */}
        <div className="mobile-sidebar-brand min-h-[54px] flex items-center pl-3.5 pr-12 sm:pr-3 pt-[env(safe-area-inset-top)] relative">
          <div className="flex-1 flex items-center justify-between p-1 rounded-lg hover:bg-[#ECEEF2]/70 dark:hover:bg-slate-800 transition-colors group min-w-0">
            <Link 
              to="/dashboard"
              onClick={() => setMobileSidebarOpen(false)}
              className="flex items-center gap-2.5 flex-1 min-w-0 cursor-pointer"
            >
              <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#7C6AF2] via-[#EC4899] to-[#F59E0B] flex items-center justify-center text-white text-[11px] font-bold shrink-0">
                {currentWorkspace?.name ? currentWorkspace.name.substring(0, 2).toUpperCase() : 'MF'}
              </div>
              {!isCollapsed && (
                <div className="text-left overflow-hidden">
                  <p className="text-[13px] font-bold text-[#14151A] dark:text-slate-100 truncate leading-tight">{currentWorkspace?.name || 'Media Flow Pro'}</p>
                  <p className="text-[10.5px] text-[#949BA8] font-medium truncate leading-tight mt-0.5">{displayEmail}</p>
                </div>
              )}
            </Link>
            {!isCollapsed && allWorkspaces.length > 1 && (
              <button type="button" 
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); setShowWorkspacePicker(!showWorkspacePicker); }}
                className="p-1 rounded hover:bg-[#ECEEF2] dark:hover:bg-slate-700 cursor-pointer flex-shrink-0"
                title="Switch Workspace"
              >
                <ChevronsUpDown size={13} className="text-[#949BA8]" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsCollapsed(!isCollapsed)}
              className="hidden sm:flex w-6 h-6 items-center justify-center rounded-md border border-[#EAECEF] bg-white text-[#666D7C] hover:text-[#14151A] dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300 shrink-0 ml-1"
              aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              {isCollapsed ? <ChevronsRight size={13} /> : <ChevronsLeft size={13} />}
            </button>
          </div>

          {showWorkspacePicker && allWorkspaces.length > 1 && (
            <div className="absolute top-full left-3 right-3 mt-1 bg-white dark:bg-slate-800 rounded-xl shadow-lg border border-[#EAECEF] dark:border-slate-700 overflow-hidden z-50">
              {allWorkspaces.map(ws => (
                <button type="button"
                  key={ws.id}
                  onClick={() => { switchWorkspace(ws); setShowWorkspacePicker(false); }}
                  className="w-full flex items-center gap-3 px-3 py-2 text-sm hover:bg-[#F8F9FB] dark:hover:bg-slate-700/50 transition-colors text-left cursor-pointer"
                >
                  <div className="w-7 h-7 rounded-lg bg-[#18181B] flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
                    {ws.name.substring(0, 1)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-[#14151A] dark:text-slate-100 truncate text-xs">{ws.name}</p>
                    <p className="text-[10px] text-[#666D7C] capitalize">{ws.member_role || 'member'}</p>
                  </div>
                  {currentWorkspace?.id === ws.id && (
                    <Check size={14} className="text-[#7C6AF2] flex-shrink-0" />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain py-2.5 px-2.5 space-y-4 scrollbar-thin scrollbar-thumb-slate-200 dark:scrollbar-thumb-slate-700 pb-6 sm:pb-4">
          {/* Overview Section */}
          <div>
            {!isCollapsed && (
              <button
                type="button"
                onClick={() => toggleSection('overview')}
                aria-expanded={openSections.overview}
                className="w-full px-2.5 py-1 text-[11px] font-medium text-[#949BA8] hover:text-[#14151A] dark:hover:text-slate-200 tracking-wide mb-1 flex items-center gap-1 rounded-md transition-colors cursor-pointer"
              >
                <span>Overview</span>
                <ChevronDown
                  size={11}
                  className={cn(
                    "opacity-75 transition-transform duration-200",
                    !openSections.overview && "-rotate-90"
                  )}
                />
              </button>
            )}
            {(isCollapsed || openSections.overview) && (
            <nav className="space-y-0.5">
              {navItems.slice(0, 2).map((item) => (
                <NavItem key={item.path} item={item} collapsed={isCollapsed} onClick={() => setMobileSidebarOpen(false)}/>
              ))}
              {visibleWorkspaceItems.slice(0, 1).map((item) => (
                <div key={item.path} className="space-y-0.5">
                  <div className="flex items-center">
                    <div className="flex-1 min-w-0">
                      <NavItem item={item} collapsed={isCollapsed} onClick={() => setMobileSidebarOpen(false)} />
                    </div>
                    {!isCollapsed && (
                      <button
                        type="button"
                        onClick={() => setCampaignsExpanded((v) => !v)}
                        aria-label="Toggle campaign stages"
                        className="p-1.5 mr-0.5 text-[#949BA8] hover:text-[#14151A] rounded-md transition-colors cursor-pointer"
                      >
                        <ChevronDown size={12} className={cn("transition-transform duration-200", campaignsExpanded && "rotate-180")} />
                      </button>
                    )}
                  </div>
                  {!isCollapsed && campaignsExpanded && (
                    <div className="ml-4 pl-2.5 border-l border-[#EAECEF] dark:border-slate-800 space-y-0.5 py-0.5">
                      {[
                        { label: 'Draft', count: campaignStageCounts.draft, icon: Folder, to: '/projects?stage=Draft' },
                        { label: 'In Design', count: campaignStageCounts.inDesign, icon: CircleDot, to: '/projects?stage=In+Design' },
                        { label: 'In Review', count: campaignStageCounts.inReview, icon: Eye, to: '/projects?stage=In+Review' },
                        { label: 'Published', count: campaignStageCounts.published, icon: CheckCircle2, to: '/projects?stage=Published' },
                      ].map((stage) => {
                        const activeStage = new URLSearchParams(location.search).get('stage') === stage.label && location.pathname === '/projects';
                        return (
                        <Link
                          key={stage.label}
                          to={stage.to}
                          onClick={() => setMobileSidebarOpen(false)}
                          className={cn(
                            "flex items-center justify-between px-2 py-1 rounded-md text-[12px] font-medium transition-colors",
                            activeStage
                              ? "bg-[#ECEEF2] dark:bg-slate-800 text-[#14151A] dark:text-white font-semibold"
                              : "text-[#666D7C] hover:text-[#14151A] hover:bg-[#ECEEF2]/60 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800"
                          )}
                        >
                          <span className="flex items-center gap-2 truncate">
                            <stage.icon size={13} className="text-[#949BA8] shrink-0" />
                            <span className="truncate">{stage.label}</span>
                          </span>
                          <span className="text-[11px] font-medium text-[#949BA8] tabular-nums">{stage.count}</span>
                        </Link>
                      );})}
                    </div>
                  )}
                </div>
              ))}
            </nav>
            )}
          </div>

          {/* Insights & Comms Section */}
          {commsAndAnalyticsItems.length > 0 && (
            <div>
              {!isCollapsed && (
                <button
                  type="button"
                  onClick={() => toggleSection('comms')}
                  aria-expanded={openSections.comms}
                  className="w-full px-2.5 py-1 text-[11px] font-medium text-[#949BA8] hover:text-[#14151A] dark:hover:text-slate-200 tracking-wide mb-1 flex items-center gap-1 rounded-md transition-colors cursor-pointer"
                >
                  <span>Insights & Comms</span>
                  <ChevronDown
                    size={11}
                    className={cn(
                      "opacity-75 transition-transform duration-200",
                      !openSections.comms && "-rotate-90"
                    )}
                  />
                </button>
              )}
              {(isCollapsed || openSections.comms) && (
                <nav className="space-y-0.5">
                  {commsAndAnalyticsItems.map((item) => (
                    <NavItem key={item.path} item={item} collapsed={isCollapsed} onClick={() => setMobileSidebarOpen(false)}/>
                  ))}
                </nav>
              )}
            </div>
          )}

          {/* Creative & AI Section */}
          {visibleCreativeItems.length > 0 && (
            <div>
              {!isCollapsed && (
                <button
                  type="button"
                  onClick={() => toggleSection('creative')}
                  aria-expanded={openSections.creative}
                  className="w-full px-2.5 py-1 text-[11px] font-medium text-[#949BA8] hover:text-[#14151A] dark:hover:text-slate-200 tracking-wide mb-1 flex items-center gap-1 rounded-md transition-colors cursor-pointer"
                >
                  <span>Creative & AI</span>
                  <ChevronDown
                    size={11}
                    className={cn(
                      "opacity-75 transition-transform duration-200",
                      !openSections.creative && "-rotate-90"
                    )}
                  />
                </button>
              )}
              {(isCollapsed || openSections.creative) && (
                <nav className="space-y-0.5">
                  {visibleCreativeItems.map((item) => (
                    <NavItem key={item.path} item={item} collapsed={isCollapsed} onClick={() => setMobileSidebarOpen(false)}/>
                  ))}
                </nav>
              )}
            </div>
          )}

          {/* Workspace Section */}
          {visibleWorkspaceItems.length > 1 && (
            <div>
              {!isCollapsed && (
                <button
                  type="button"
                  onClick={() => toggleSection('workspace')}
                  aria-expanded={openSections.workspace}
                  className="w-full px-2.5 py-1 text-[11px] font-medium text-[#949BA8] hover:text-[#14151A] dark:hover:text-slate-200 tracking-wide mb-1 flex items-center gap-1 rounded-md transition-colors cursor-pointer"
                >
                  <span>Workspace</span>
                  <ChevronDown
                    size={11}
                    className={cn(
                      "opacity-75 transition-transform duration-200",
                      !openSections.workspace && "-rotate-90"
                    )}
                  />
                </button>
              )}
              {(isCollapsed || openSections.workspace) && (
              <nav className="space-y-0.5">
                {visibleWorkspaceItems.slice(1).map((item) => (
                  <NavItem key={item.path} item={item} collapsed={isCollapsed} onClick={() => setMobileSidebarOpen(false)}/>
                ))}
              </nav>
              )}
            </div>
          )}

        </div>

        <div className="px-2.5 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-[#F8F9FB] dark:bg-slate-900 space-y-1">
          {!isCollapsed && (
            <div className="space-y-0.5 pb-1">
              <Link onClick={() => setMobileSidebarOpen(false)} to="/help" className="flex items-center gap-2.5 px-2.5 py-1.5 text-[12.5px] font-medium text-[#666D7C] hover:text-[#14151A] dark:text-slate-400 dark:hover:text-white hover:bg-[#ECEEF2]/60 dark:hover:bg-slate-800 rounded-lg transition-colors">
                <HelpCircle size={15} className="text-[#949BA8]" /> Help Center
              </Link>
              <Link onClick={() => setMobileSidebarOpen(false)} to="/settings" className="flex items-center gap-2.5 px-2.5 py-1.5 text-[12.5px] font-medium text-[#666D7C] hover:text-[#14151A] dark:text-slate-400 dark:hover:text-white hover:bg-[#ECEEF2]/60 dark:hover:bg-slate-800 rounded-lg transition-colors">
                <Settings size={15} className="text-[#949BA8]" /> Settings
              </Link>
              {(canViewWorkspaceAdmin(role) || isSuperAdmin(profile)) && (
                <Link onClick={() => setMobileSidebarOpen(false)} to="/admin" className="flex items-center gap-2.5 px-2.5 py-1.5 text-[12.5px] font-medium text-[#666D7C] hover:text-[#14151A] dark:text-slate-400 dark:hover:text-white hover:bg-[#ECEEF2]/60 dark:hover:bg-slate-800 rounded-lg transition-colors truncate">
                  <ShieldAlert size={15} className="text-[#949BA8] shrink-0" />
                  <span className="truncate">Workspace Admin</span>
                </Link>
              )}
              {isSuperAdmin(profile) && (
                <Link onClick={() => setMobileSidebarOpen(false)} to="/admin/support" className="flex items-center gap-2.5 px-2.5 py-1.5 text-[12.5px] font-semibold text-[#7C6AF2] hover:bg-[#ECEEF2]/60 rounded-lg transition-colors">
                  <ShieldAlert size={15} /> Support Center
                </Link>
              )}
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full flex items-center gap-2.5 px-2.5 py-1.5 text-[12.5px] font-medium text-[#DC2626] hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/30 rounded-lg transition-colors text-left cursor-pointer"
              >
                <LogOut size={15} className="shrink-0" /> Sign Out
              </button>
            </div>
          )}

          {/* .pen User Profile Row at bottom */}
          <div className="border-t border-[#EAECEF] dark:border-slate-800 pt-2">
            <div className={cn("flex items-center gap-1", isCollapsed && "flex-col gap-1.5")}>
              <button
                type="button"
                onClick={() => { setMobileSidebarOpen(false); navigate('/settings'); }}
                className={cn(
                  "flex-1 min-w-0 flex items-center gap-2.5 p-1.5 rounded-lg hover:bg-[#ECEEF2]/70 dark:hover:bg-slate-800 transition-colors text-left cursor-pointer",
                  isCollapsed && "justify-center w-full"
                )}
                title={isCollapsed ? displayName : "Account & Settings"}
              >
                {user?.avatar_url ? (
                  <img src={user.avatar_url} alt={displayName} className="w-8 h-8 rounded-full object-cover shrink-0 border border-[#EAECEF]" />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-[#18181B] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                    {userInitials}
                  </div>
                )}
                {!isCollapsed && (
                  <>
                    <div className="flex-1 min-w-0">
                      <p className="text-[12.5px] font-semibold text-[#14151A] dark:text-white truncate leading-tight">{displayName}</p>
                      <p className="text-[11px] text-[#949BA8] truncate leading-tight mt-0.5">{displayEmail}</p>
                    </div>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                title="Sign Out"
                aria-label="Sign Out"
                className="p-2 rounded-lg text-[#949BA8] hover:text-[#DC2626] hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors shrink-0 cursor-pointer"
              >
                <LogOut size={14} />
              </button>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}

function NavItem({ item, collapsed, className, onClick }: { key?: React.Key, item: any; collapsed?: boolean; className?: string, onClick?: () => void }) {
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
            "w-full flex items-center justify-between px-2.5 py-2 sm:py-1.5 rounded-lg text-[13px] font-medium transition-colors group",
            "text-[#666D7C] dark:text-slate-400 hover:bg-[#ECEEF2]/60 dark:hover:bg-slate-800 hover:text-[#14151A] dark:hover:text-slate-200",
            className
          )}
        >
          <div className="flex items-center gap-2.5">
            <item.icon size={15} className="flex-shrink-0 text-[#666D7C] group-hover:text-[#14151A] dark:group-hover:text-slate-300" />
            {!collapsed && item.label}
          </div>
          {!collapsed && <ChevronDown size={13} className={cn("transition-transform duration-200 text-[#949BA8]", isOpen ? "rotate-180" : "")} />}
        </button>
        {!collapsed && (
          <div className={cn("overflow-hidden transition-all duration-300", isOpen ? "max-h-96 opacity-100 mt-1" : "max-h-0 opacity-0")}>
            <div className="pl-7 space-y-0.5 border-l border-[#EAECEF] dark:border-slate-800 ml-3.5 py-0.5">
              {item.children.map((child: any) => (
                <NavItem key={child.path} item={child} collapsed={collapsed} onClick={onClick} className="py-1.5 text-xs font-medium" />
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <NavLink
      to={item.path}
      onClick={onClick}
      title={collapsed ? item.label : undefined}
      className={({ isActive }) => cn(
        "flex items-center justify-between px-2.5 py-2 sm:py-1.5 rounded-lg text-[13px] transition-colors group",
        collapsed && "justify-center px-1.5",
        isActive 
          ? "bg-[#ECEEF2] text-[#14151A] font-semibold dark:bg-[#7C6AF2]/15 dark:text-white" 
          : "text-[#666D7C] font-medium dark:text-slate-400 hover:bg-[#ECEEF2]/60 dark:hover:bg-slate-800 hover:text-[#14151A] dark:hover:text-slate-200",
        className
      )}
    >
      {({ isActive }) => (
        <>
          <div className="flex items-center gap-2.5 min-w-0">
            <item.icon size={15} className={cn("flex-shrink-0 transition-colors", isActive ? "text-[#14151A] dark:text-white" : "text-[#666D7C] group-hover:text-[#14151A] dark:group-hover:text-slate-300")} />
            {!collapsed && <span className="truncate">{item.label}</span>}
          </div>
          {!collapsed && (
            <div className="flex items-center gap-1.5 shrink-0">
              {item.locked && <Lock size={12} className="text-amber-500 opacity-75" />}
              {item.badge && (
                <span className={cn(
                  "py-0.5 px-1.5 rounded-md text-[10px] font-bold leading-none",
                  item.path === '/inbox'
                    ? "bg-[#DC2626] text-white dark:bg-[#DC2626] dark:text-white min-w-[20px] h-5 flex items-center justify-center px-1.5"
                    : "bg-white text-[#666D7C] border border-[#EAECEF] dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700"
                )}>
                  {item.badge}
                </span>
              )}
            </div>
          )}
        </>
      )}
    </NavLink>
  );
}
