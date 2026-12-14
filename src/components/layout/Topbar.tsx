import { useDemoStore } from '../../store/demoStore';
import React, { useState, useEffect, useRef } from "react";
import {
  Search,
  Plus,
  Bell,
  MessageSquare,
  ChevronDown,
  CheckSquare,
  FolderKanban,
  Sparkles,
  Menu,
  ArrowLeft,
  ChevronRight,
  Folder,
  LogOut,
  Settings
} from "lucide-react";
import { useAppStore } from "../../store/appStore";
import { useAuthStore } from "../../store/authStore";
import { cn } from "../../lib/utils";
import { supabase, isSupabaseConfigured } from "../../lib/supabase";
import { invalidateQueryCachePrefix } from "../../lib/queryCache";
import { useLocation, useNavigate } from "react-router-dom";
import { showToast } from "../../lib/toast";
import { lazyWithRetry } from "../../lib/lazyWithRetry";
const CreateTaskModal = lazyWithRetry(() => import('../task/CreateTaskModal').then(module => ({ default: module.CreateTaskModal })));
import { taskService } from "../../services/taskService";
import { notificationService } from "../../services/notificationService";
import { canCreateCampaign, isPlanAtLeast } from "../../lib/permissions";
import { useLicense } from "../../contexts/LicenseContext";

interface TopbarProps {
  chatUnreadCount: number;
  onOpenChat: () => void;
}

export function Topbar({ chatUnreadCount, onOpenChat }: TopbarProps) {
  const { setMobileSidebarOpen, setSelectedTask } = useAppStore();
  const { projects } = useDemoStore();
  const { workspace: authWorkspace, workspaceRole, profile, signOut } = useAuthStore();
  const { currentWorkspace } = useDemoStore();
  const { details: licenseDetails } = useLicense();
  const location = useLocation();
  const navigate = useNavigate();
  const [isTaskModalOpen, setTaskModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [defaultTaskProj, setDefaultTaskProj] = useState("");
  const [defaultTaskSec, setDefaultTaskSec] = useState("");
  const [isCreateMenuOpen, setIsCreateMenuOpen] = useState(false);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const createMenuRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const [unreadCount, setUnreadCount] = useState(0);


  useEffect(() => {
    const handleOpenTaskModal = (e: any) => {
      if (e.detail?.projectId) setDefaultTaskProj(e.detail.projectId);
      if (e.detail?.sectionId) setDefaultTaskSec(e.detail.sectionId);
      setTaskModalOpen(true);
    };
    document.addEventListener("open-create-task", handleOpenTaskModal);
    return () =>
      document.removeEventListener("open-create-task", handleOpenTaskModal);
  }, []);

  // Load unread notification count
  useEffect(() => {
    const fetchUnread = async () => {
      if (!profile?.id || !isSupabaseConfigured) return;
      try {
        const notifications = await notificationService.listNotifications(profile.id);
        const unread = notifications.filter((n: any) => !n.read_at).length;
        setUnreadCount(unread);
      } catch {
        // silently ignore
      }
    };

    fetchUnread();

    if (!profile?.id || !isSupabaseConfigured || !supabase) return;

    // Listen to notification changes in real time for this user
    const channel = supabase
      .channel(`user-notifications-${profile.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${profile.id}`
        },
        (payload) => {
          invalidateQueryCachePrefix('notifications:');
          fetchUnread();
          document.dispatchEvent(new CustomEvent('notifications-updated'));
          // A new chat message folds into the existing unread notification (UPDATE), so toast for both.
          const isFreshChatUpdate =
            payload.eventType === 'UPDATE' &&
            (payload.new as { entity_type?: string; read_at?: string | null })?.entity_type === 'chat_channel' &&
            !(payload.new as { read_at?: string | null })?.read_at;
          if ((payload.eventType === 'INSERT' || isFreshChatUpdate) && payload.new) {
            const notif = payload.new as { type?: string; title?: string; body?: string; entity_type?: string; entity_id?: string };
            const viewingSameChannel =
              notif.entity_type === 'chat_channel' &&
              window.location.pathname === '/chat' &&
              new URLSearchParams(window.location.search).get('channel') === notif.entity_id;

            if (!viewingSameChannel && notif.title) {
              const summary = notif.body ? `${notif.title} — ${notif.body}` : notif.title;
              showToast.info(summary.length > 120 ? `${summary.slice(0, 117)}...` : summary);
            }
          }
        }
      )
      .subscribe();

    // Also refresh when a task is assigned locally
    document.addEventListener('task-assigned', fetchUnread);
    return () => {
      channel.unsubscribe();
      document.removeEventListener('task-assigned', fetchUnread);
    };
  }, [profile?.id]);



  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (createMenuRef.current && !createMenuRef.current.contains(event.target as Node)) {
        setIsCreateMenuOpen(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
        setIsUserMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Simple breadcrumbs logic
  const getBreadcrumb = () => {
    const projectMatch = location.pathname.match(/^\/projects\/([^/]+)/);
    if (projectMatch) {
      return projects.find(project => project.id === projectMatch[1])?.name || "Campaign";
    }
    const routeLabels: Record<string, string> = {
      "/dashboard": "Dashboard",
      "/projects": "Campaigns",
      "/my-tasks": "My Tasks",
      "/inbox": "Inbox",
      "/chat": "Team Chat",
      "/ai": "AI Assistant",
      "/portfolios": "Media Programs",
      "/goals": "Publication Goals",
      "/workload": "Team Capacity",
      "/reports": "Media Reports",
      "/social-monitoring": "Social Media Monitoring",
      "/automations": "Automations",
      "/forms": "Creative Requests",
      "/templates": "Content Templates",
      "/brainstorming": "Brainstorming",
      "/settings": "Settings",
      "/admin": "Workspace Admin",
      "/admin/upgrade-center": "Upgrade Center",
      "/admin/support": "Support Center",
      "/help": "Help Center"
    };
    const exactLabel = routeLabels[location.pathname];
    if (exactLabel) return exactLabel;
    const parentRoute = Object.keys(routeLabels).find(route => route !== "/" && location.pathname.startsWith(`${route}/`));
    if (parentRoute) return routeLabels[parentRoute];
    return "Workspace";
  };

  const getRootCrumb = () => {
    const path = location.pathname;
    if (path.startsWith('/projects')) return { label: 'Campaigns', to: '/projects' };
    if (['/inbox', '/chat', '/brainstorming', '/automations', '/reports', '/social-monitoring', '/forms', '/templates', '/ai'].some(p => path.startsWith(p))) {
      return { label: 'Tools', to: '/dashboard' };
    }
    if (['/portfolios', '/goals', '/workload'].some(p => path.startsWith(p))) {
      return { label: 'Workspace', to: '/dashboard' };
    }
    if (path.startsWith('/admin/support')) return { label: 'Super Admin', to: '/admin/support' };
    if (path.startsWith('/admin')) return { label: 'Admin', to: '/admin' };
    if (path.startsWith('/help')) return { label: 'Resources', to: '/help' };
    if (path.startsWith('/settings')) return { label: 'Account', to: '/settings' };
    return { label: 'Overview', to: '/dashboard' };
  };
  const rootCrumb = getRootCrumb();

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;

    let foundTask: any = null;
    const workspaceId = isSupabaseConfigured ? authWorkspace?.id : currentWorkspace?.id;

    if (isSupabaseConfigured && workspaceId) {
      try {
        const dbTasks = await taskService.listTasks(workspaceId);
        foundTask = dbTasks.find((t) =>
          t.title.toLowerCase().includes(searchQuery.toLowerCase()),
        );
      } catch (err) {
        console.error("Failed to search tasks from Supabase:", err);
      }
    }

    if (!foundTask) {
      const { tasks } = useDemoStore.getState();
      foundTask = tasks.find((t) =>
        t.title.toLowerCase().includes(searchQuery.toLowerCase()),
      );
    }

    if (foundTask) {
      if (foundTask.project_id) navigate(`/projects/${foundTask.project_id}`);
      setTimeout(() => setSelectedTask(foundTask.id), 100);
      setSearchQuery("");
    } else {
      showToast.error(`No task found matching "${searchQuery}"`);
    }
  };

  const openChat = () => {
    onOpenChat();
  };

  return (
    <header className="mobile-topbar min-h-[52px] sm:h-[56px] flex-shrink-0 flex items-center justify-between px-4 sm:px-7 pt-[env(safe-area-inset-top)] sm:pt-0 border-b border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 sticky top-0 z-30">
      
      {/* 📱 MOBILE TOPBAR (< sm) */}
      <div className="flex sm:hidden items-center justify-between w-full min-w-0 gap-2">
        <div className="flex items-center min-w-0 gap-2">
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(true)}
            className="w-10 h-10 -ml-1.5 flex items-center justify-center rounded-xl text-[#14151A] dark:text-white hover:bg-[#F4F5F7] dark:hover:bg-slate-800 transition-colors"
            aria-label="Open navigation"
          >
            <Menu size={19} />
          </button>
          <h1 className="text-[16.5px] font-bold tracking-[-0.02em] truncate text-[#14151A] dark:text-white">
            {getBreadcrumb()}
          </h1>
        </div>
        
        <div className="flex items-center gap-1 shrink-0">
          <button type="button" 
            onClick={() => { document.dispatchEvent(new CustomEvent('open-search')); }} 
            className="w-10 h-10 flex items-center justify-center rounded-xl text-[#666D7C] hover:text-[#14151A] hover:bg-[#F4F5F7] dark:hover:bg-slate-800 transition-colors"
            aria-label="Search"
          >
            <Search size={18} />
          </button>
          <button type="button" 
            onClick={() => { navigate('/inbox'); setUnreadCount(0); }} 
            className="relative w-10 h-10 flex items-center justify-center rounded-xl text-[#666D7C] hover:text-[#14151A] hover:bg-[#F4F5F7] dark:hover:bg-slate-800 transition-colors"
            aria-label={unreadCount > 0 ? `${unreadCount} unread notifications` : "Notifications"}
          >
            <Bell size={18} />
            {unreadCount > 0 && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#DC2626] ring-2 ring-white dark:ring-slate-900" />
            )}
          </button>
        </div>
      </div>

      {/* 💻 DESKTOP TOPBAR (>= sm) */}
      <div className="hidden sm:flex flex-1 items-center justify-between gap-4 min-w-0">
        <div className="flex items-center gap-2 text-[13px] min-w-0">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="p-1.5 -ml-1.5 rounded-lg text-[#949BA8] hover:text-[#14151A] hover:bg-[#F4F5F7] dark:hover:bg-slate-800 dark:hover:text-white transition-colors"
            aria-label="Go back"
            title="Back"
          >
            <ArrowLeft size={14} />
          </button>
          <button
            type="button"
            onClick={() => navigate(rootCrumb.to)}
            className="flex items-center gap-1.5 text-[#666D7C] hover:text-[#14151A] dark:text-slate-400 dark:hover:text-white font-medium transition-colors shrink-0"
          >
            <Folder size={13} className="text-[#949BA8]" />
            <span>{rootCrumb.label}</span>
          </button>
          <ChevronRight size={12} className="text-[#949BA8] shrink-0" />
          <div className="flex items-center gap-1.5 font-semibold text-[#14151A] dark:text-white truncate">
            <Folder size={13} className="text-[#666D7C] shrink-0" />
            <span className="truncate">{getBreadcrumb()}</span>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => document.dispatchEvent(new CustomEvent('open-search'))}
            className="w-52 h-[34px] px-2.5 rounded-lg bg-[#F4F5F7] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 flex items-center justify-between text-[12.5px] text-[#949BA8] hover:border-[#D5D9E2] transition-colors"
          >
            <span className="flex items-center gap-2">
              <Search size={13} className="text-[#949BA8]" />
              <span>Search</span>
            </span>
            <kbd className="text-[10px] font-semibold text-[#949BA8] bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-700 rounded px-1.5 py-0.5 leading-none">
              ⌘K
            </kbd>
          </button>

          <div className="h-[18px] w-px bg-[#EAECEF] dark:bg-slate-700" />

          <button
            type="button"
            onClick={openChat}
            className="relative inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[12.5px] font-medium text-[#14151A] dark:text-slate-200 hover:bg-[#F4F5F7] dark:hover:bg-slate-800 transition-colors"
            aria-label={chatUnreadCount > 0 ? `${chatUnreadCount} unread chat messages` : 'Open team chat'}
          >
            <MessageSquare size={14} className="text-[#666D7C]" />
            <span className="hidden lg:inline">Chat</span>
            {chatUnreadCount > 0 && (
              <span className="flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full bg-[#DC2626] text-white text-[9.5px] font-bold">
                {chatUnreadCount > 9 ? '9+' : chatUnreadCount}
              </span>
            )}
          </button>

          <button type="button" 
            onClick={() => { navigate('/inbox'); setUnreadCount(0); }} 
            className="relative inline-flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-[12.5px] font-medium text-[#14151A] dark:text-slate-200 hover:bg-[#F4F5F7] dark:hover:bg-slate-800 transition-colors"
            aria-label={unreadCount > 0 ? `${unreadCount} unread notifications` : "Notifications"}
          >
            <Bell size={14} className="text-[#666D7C]" />
            {unreadCount > 0 && (
              <span className="flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full bg-[#DC2626] text-white text-[9.5px] font-bold">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>

          <div className="relative" ref={createMenuRef}>
            <button type="button"
              onClick={() => setIsCreateMenuOpen(!isCreateMenuOpen)}
              className="inline-flex items-center justify-center gap-1.5 h-[34px] px-3.5 bg-[#18181B] hover:bg-[#27272A] dark:bg-white dark:text-[#18181B] text-white rounded-lg font-semibold text-[12.5px] transition-colors"
            >
              <Plus size={14} />
              <span>Create</span>
              <ChevronDown size={13} className={cn("transition-transform duration-200 opacity-75", isCreateMenuOpen ? "rotate-180" : "")} />
            </button>
          
          {isCreateMenuOpen && (
            <div className="absolute top-full mt-2 right-0 w-56 bg-white dark:bg-slate-800 rounded-xl shadow-xl border border-[#EAECEF] dark:border-slate-700 overflow-hidden z-50 animate-in fade-in slide-in-from-top-2 duration-200">
              <div className="p-1.5">
                <button type="button" 
                  onClick={() => {
                    setIsCreateMenuOpen(false);
                    setDefaultTaskProj("");
                    setDefaultTaskSec("");
                    setTaskModalOpen(true);
                  }}
                  className="w-full flex items-center gap-3 px-3 py-2 text-sm font-medium text-[#14151A] dark:text-slate-200 hover:bg-[#F8F9FB] dark:hover:bg-slate-700/50 rounded-lg transition-colors group text-left"
                >
                  <div className="w-7 h-7 rounded-lg bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <CheckSquare size={14} strokeWidth={2.3} />
                  </div>
                  New Assignment
                </button>
                {(!isSupabaseConfigured || profile?.is_super_admin || canCreateCampaign(workspaceRole)) && (
                  <button type="button" 
                    onClick={() => {
                      setIsCreateMenuOpen(false);
                      navigate('/projects?create=true');
                    }}
                    className="w-full flex items-center gap-3 px-3 py-2 text-sm font-medium text-[#14151A] dark:text-slate-200 hover:bg-[#F8F9FB] dark:hover:bg-slate-700/50 rounded-lg transition-colors group text-left"
                  >
                    <div className="w-7 h-7 rounded-lg bg-[#ECE8FD] dark:bg-[#7C6AF2]/20 text-[#7C6AF2] dark:text-[#7C6AF2] flex items-center justify-center shrink-0">
                      <FolderKanban size={14} strokeWidth={2.3} />
                    </div>
                    New Campaign
                  </button>
                )}
                {(!isSupabaseConfigured || isPlanAtLeast(licenseDetails?.plan, 'Pro')) && (
                  <button type="button" 
                    onClick={() => {
                      setIsCreateMenuOpen(false);
                      navigate('/ai');
                    }}
                    className="w-full flex items-center gap-3 px-3 py-2 text-sm font-medium text-[#14151A] dark:text-slate-200 hover:bg-[#F8F9FB] dark:hover:bg-slate-700/50 rounded-lg transition-colors group text-left"
                  >
                    <div className="w-7 h-7 rounded-lg bg-violet-100 dark:bg-violet-500/20 text-violet-700 dark:text-violet-400 flex items-center justify-center shrink-0">
                      <Sparkles size={14} strokeWidth={2.3} />
                    </div>
                    AI Content Assistant
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

          {/* Account Menu with Sign Out */}
          <div className="relative" ref={userMenuRef}>
            <button
              type="button"
              onClick={() => setIsUserMenuOpen((prev) => !prev)}
              className="flex items-center gap-2 h-[34px] pl-1.5 pr-2 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-[#F4F5F7] dark:hover:bg-slate-700 transition-colors cursor-pointer"
              aria-label="Account menu"
              title={profile?.full_name || 'Account menu'}
            >
              {profile?.avatar_url ? (
                <img src={profile.avatar_url} alt={profile.full_name || 'User'} className="w-6 h-6 rounded-full object-cover" />
              ) : (
                <span className="w-6 h-6 rounded-full bg-[#18181B] text-white text-[10px] font-bold flex items-center justify-center">
                  {(profile?.full_name || 'MF').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('') || 'MF'}
                </span>
              )}
              <ChevronDown size={13} className="text-[#666D7C]" />
            </button>

            {isUserMenuOpen && (
              <div className="absolute top-full mt-2 right-0 w-56 bg-white dark:bg-slate-800 rounded-xl shadow-xl border border-[#EAECEF] dark:border-slate-700 overflow-hidden z-50 animate-in fade-in slide-in-from-top-2 duration-150">
                <div className="px-3.5 py-2.5 border-b border-[#EAECEF] dark:border-slate-700">
                  <p className="text-xs font-bold text-[#14151A] dark:text-white truncate">{profile?.full_name || 'Media Member'}</p>
                  <p className="text-[11px] text-[#949BA8] truncate">{profile?.email || ''}</p>
                </div>
                <div className="p-1.5 space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setIsUserMenuOpen(false);
                      navigate('/settings');
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-[#14151A] dark:text-slate-200 hover:bg-[#F8F9FB] dark:hover:bg-slate-700/50 rounded-lg transition-colors text-left cursor-pointer"
                  >
                    <Settings size={14} className="text-[#666D7C]" />
                    Account Settings
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setIsUserMenuOpen(false);
                      await signOut();
                      navigate('/login', { replace: true });
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-[#DC2626] dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg transition-colors text-left cursor-pointer"
                  >
                    <LogOut size={14} />
                    Sign Out
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {isTaskModalOpen && (
        <React.Suspense fallback={null}>
          <CreateTaskModal
            isOpen={isTaskModalOpen}
            onClose={() => setTaskModalOpen(false)}
            defaultProjectId={defaultTaskProj}
            defaultSectionId={defaultTaskSec}
          />
        </React.Suspense>
      )}
    </header>
  );
}
