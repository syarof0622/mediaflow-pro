import React, { useState, useEffect, useRef } from "react";
import {
  Search,
  Plus,
  Bell,
  HelpCircle,
  Database,
  ChevronDown,
  LogOut,
  Settings,
  CheckSquare,
  FolderKanban,
  Sparkles,
  Server
} from "lucide-react";
import { useAppStore } from "../../store/appStore";
import { useAuthStore } from "../../store/authStore";
import { getInitials, cn } from "../../lib/utils";
import { supabase, isSupabaseConfigured } from "../../lib/supabase";
import { useLocation, useNavigate } from "react-router-dom";
import { showToast } from "../../lib/toast";
const CreateTaskModal = React.lazy(() => import('../task/CreateTaskModal').then(module => ({ default: module.CreateTaskModal })));
import { taskService } from "../../services/taskService";
import { notificationService } from "../../services/notificationService";


export function Topbar() {
  const { currentUser, projects, setMobileSidebarOpen, setSelectedTask } =
    useAppStore();
  const { workspace: authWorkspace, profile, workspaceRole, signOut } = useAuthStore();
  const { currentWorkspace } = useAppStore();
  const location = useLocation();
  const navigate = useNavigate();
  const [isTaskModalOpen, setTaskModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [defaultTaskProj, setDefaultTaskProj] = useState("");
  const [defaultTaskSec, setDefaultTaskSec] = useState("");
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement>(null);
  const [isCreateMenuOpen, setIsCreateMenuOpen] = useState(false);
  const createMenuRef = useRef<HTMLDivElement>(null);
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
        () => {
          fetchUnread();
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
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target as Node)) {
        setIsProfileMenuOpen(false);
      }
      if (createMenuRef.current && !createMenuRef.current.contains(event.target as Node)) {
        setIsCreateMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Simple breadcrumbs logic
  const getBreadcrumb = () => {
    if (location.pathname.includes("/projects"))
      return projects[0]?.name || "Campaigns";
    if (location.pathname.includes("/my-tasks")) return "My Assignments";
    if (location.pathname.includes("/dashboard")) return "Media Dashboard";
    return "Workspace";
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;

    let foundTask: any = null;
    const workspaceId = authWorkspace?.id || currentWorkspace?.id;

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
      const { tasks } = useAppStore.getState();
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

  const handleLogout = async () => {
    setIsProfileMenuOpen(false);
    await signOut();
    navigate('/login');
  };

  const activeUser = isSupabaseConfigured && profile ? {
    full_name: profile.full_name || 'User',
    email: profile.email || '',
    avatar_url: profile.avatar_url
  } : currentUser;

  return (
    <header className="h-16 sm:h-16 flex-shrink-0 flex items-center justify-between px-3 sm:px-6 border-b border-[var(--color-border-light)] dark:border-[var(--color-border-dark)] bg-white/80 dark:bg-slate-900/80 backdrop-blur-md sticky top-0 z-30">
      
      {/* 📱 MOBILE TOPBAR (< sm) */}
      <div className="flex sm:hidden items-center justify-between w-full px-1">
        <div className="flex items-center gap-3 relative" ref={profileMenuRef}>
          <div 
            onClick={(e) => { e.stopPropagation(); setIsProfileMenuOpen(!isProfileMenuOpen); setIsCreateMenuOpen(false); }}
            className="w-11 h-11 rounded-full bg-gradient-to-tr from-indigo-500 to-purple-500 flex items-center justify-center text-white font-medium text-sm shadow-sm ring-2 ring-white dark:ring-slate-900 cursor-pointer overflow-hidden border border-slate-200 dark:border-slate-700"
          >
            {activeUser.avatar_url ? (
              <img src={activeUser.avatar_url} alt={activeUser.full_name} className="w-full h-full object-cover" />
            ) : (
              getInitials(activeUser.full_name || 'U')
            )}
          </div>
          <div className="flex flex-col">
            <span className="text-slate-500 dark:text-slate-400 text-xs font-semibold">
              Good Morning {activeUser.full_name?.split(' ')[0]},
            </span>
            <span className="text-slate-900 dark:text-white font-bold text-sm">
              Today {new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
            </span>
          </div>
          
          {isProfileMenuOpen && (
            <div className="absolute top-14 left-0 w-56 bg-white dark:bg-slate-800 rounded-xl shadow-lg border border-slate-100 dark:border-slate-700 overflow-hidden z-50">
              <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-700">
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{activeUser.full_name}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">{activeUser.email || 'user@example.com'}</p>
              </div>
              <div className="p-1">
                <button type="button" 
                  onClick={() => { setIsProfileMenuOpen(false); navigate('/settings'); }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/50 rounded-lg transition-colors"
                >
                  <Settings size={16} className="text-slate-400" />
                  Workspace Settings
                </button>
                {(workspaceRole === 'admin' || workspaceRole === 'owner') && (
                  <button type="button" 
                    onClick={() => { setIsProfileMenuOpen(false); navigate('/admin/upgrade-center'); }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-sm text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 rounded-lg transition-colors"
                  >
                    <Server size={16} className="text-indigo-500" />
                    Upgrade Center
                  </button>
                )}
                <button type="button" 
                  onClick={handleLogout}
                  className="w-full flex items-center gap-2 px-3 py-2 text-sm text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-lg transition-colors"
                >
                  <LogOut size={16} className={isSupabaseConfigured ? "text-rose-500" : "text-rose-400"} />
                  {isSupabaseConfigured ? "Sign out" : "Exit Demo Mode"}
                </button>
              </div>
            </div>
          )}
        </div>
        
        <div className="flex items-center gap-2">
          <button type="button" 
            onClick={() => { document.dispatchEvent(new CustomEvent('open-search')); }} 
            className="p-2.5 text-slate-500 dark:text-slate-400 relative rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-sm"
          >
            <Search size={20} />
          </button>
          <button type="button" 
            onClick={() => { navigate('/inbox'); setUnreadCount(0); }} 
            className="p-2.5 text-indigo-600 dark:text-indigo-400 relative rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-sm"
          >
            <Bell size={20} />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold ring-2 ring-white dark:ring-slate-900">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* 💻 DESKTOP TOPBAR (>= sm) */}
      <div className="hidden sm:flex flex-1 items-center gap-4">
        <div className="flex items-center text-sm font-medium text-slate-500 dark:text-slate-400">
          <span 
            onClick={() => navigate('/dashboard')} 
            className="cursor-pointer hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
          >
            MediaFlow Pro
          </span>
          <span className="mx-2 text-slate-300 dark:text-slate-600">/</span>
          <span className="text-slate-900 dark:text-slate-100">
            {getBreadcrumb()}
          </span>
        </div>

        <div
          onClick={() => document.dispatchEvent(new CustomEvent('open-search'))}
          className="w-full max-w-xs md:w-80 lg:w-96 relative group cursor-pointer"
        >
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400 group-focus-within:text-indigo-500 transition-colors">
            <Search size={16} />
          </div>
          <input
            type="text"
            readOnly
            onClick={() => document.dispatchEvent(new CustomEvent('open-search'))}
            placeholder="Search tasks, campaigns..."
            className="block w-full pl-10 pr-12 py-2 border border-slate-200 dark:border-slate-700 rounded-lg leading-5 bg-slate-50 dark:bg-slate-800/50 placeholder-slate-400 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition-all shadow-sm"
          />
          <div className="absolute inset-y-0 right-0 pr-2 flex items-center pointer-events-none">
            <span className="text-slate-400 text-[10px] font-semibold border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-800 px-1.5 py-0.5 shadow-sm">
              Enter
            </span>
          </div>
        </div>
      </div>

      <div className="hidden sm:flex items-center space-x-4 ml-2">
        <div className="relative" ref={createMenuRef}>
          <button type="button"
            onClick={() => setIsCreateMenuOpen(!isCreateMenuOpen)}
            className="flex items-center justify-center px-3 py-2 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white rounded-lg font-medium text-sm transition-all shadow-sm shadow-indigo-600/20"
          >
            <div className="flex items-center gap-1.5">
              <Plus size={18} />
              <span className="hidden lg:inline">Create</span>
              <div className="hidden lg:block w-px h-4 bg-indigo-500 mx-1"></div>
              <ChevronDown size={14} className={cn("hidden lg:block transition-transform duration-200", isCreateMenuOpen ? "rotate-180 opacity-100" : "opacity-70")} />
            </div>
          </button>
          
          {isCreateMenuOpen && (
            <div className="absolute top-full mt-2 left-0 w-56 bg-white dark:bg-slate-800 rounded-xl shadow-xl border border-slate-100 dark:border-slate-700 overflow-hidden z-50 animate-in fade-in slide-in-from-top-2 duration-200">
              <div className="p-1.5">
                <button type="button" 
                  onClick={() => {
                    setIsCreateMenuOpen(false);
                    setDefaultTaskProj("");
                    setDefaultTaskSec("");
                    setTaskModalOpen(true);
                  }}
                  className="w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/50 rounded-lg transition-colors group text-left"
                >
                  <div className="w-7 h-7 rounded-lg bg-emerald-100 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 transition-transform group-hover:scale-105">
                    <CheckSquare size={14} strokeWidth={2.5} />
                  </div>
                  New Assignment
                </button>
                <button type="button" 
                  onClick={() => {
                    setIsCreateMenuOpen(false);
                    navigate('/projects?create=true');
                  }}
                  className="w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/50 rounded-lg transition-colors group text-left"
                >
                  <div className="w-7 h-7 rounded-lg bg-purple-100 dark:bg-purple-500/20 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0 transition-transform group-hover:scale-105">
                    <FolderKanban size={14} strokeWidth={2.5} />
                  </div>
                  New Campaign
                </button>
                <button type="button" 
                  onClick={() => {
                    setIsCreateMenuOpen(false);
                    navigate('/ai');
                  }}
                  className="w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/50 rounded-lg transition-colors group text-left"
                >
                  <div className="w-7 h-7 rounded-lg bg-indigo-100 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0 transition-transform group-hover:scale-105">
                    <Sparkles size={14} strokeWidth={2.5} />
                  </div>
                  Ask AI Assistant
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="h-6 border-r border-slate-200 dark:border-slate-700"></div>

        {isSupabaseConfigured && (
          <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-1.5 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 rounded-md text-[11px] font-bold uppercase tracking-wide border border-emerald-200 dark:border-emerald-500/20 shadow-sm">
            <Database size={12} />
            Connected
          </div>
        )}

        <button type="button" 
          onClick={() => { navigate('/inbox'); setUnreadCount(0); }} 
          className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 relative rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          <Bell size={20} />
          {unreadCount > 0 && (
            <span className="absolute top-1.5 right-1.5 flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full bg-rose-500 ring-2 ring-white dark:ring-slate-900 text-white text-[9px] font-bold">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>

        <button type="button" onClick={() => navigate('/help')} className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">
          <HelpCircle size={20} />
        </button>

        <div className="relative" ref={profileMenuRef}>
          <div 
            onClick={() => setIsProfileMenuOpen(!isProfileMenuOpen)} 
            className="flex items-center gap-2 cursor-pointer ml-1 p-1 pr-2 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors border border-transparent hover:border-slate-200 dark:hover:border-slate-700"
          >
            {activeUser.avatar_url ? (
               <img src={activeUser.avatar_url} alt={activeUser.full_name} className="w-8 h-8 rounded-full border border-slate-200 shadow-sm object-cover" />
            ) : (
               <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-indigo-500 to-purple-500 flex items-center justify-center text-white font-medium text-sm shadow-sm ring-2 ring-white dark:ring-slate-900">
                 {getInitials(activeUser.full_name || 'U')}
               </div>
            )}
            <ChevronDown size={14} className="text-slate-400" />
          </div>

          {isProfileMenuOpen && (
            <div className="absolute right-0 mt-2 w-56 bg-white dark:bg-slate-800 rounded-xl shadow-lg border border-slate-100 dark:border-slate-700 overflow-hidden z-50">
              <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-700">
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{activeUser.full_name}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">{activeUser.email || 'user@example.com'}</p>
              </div>
              <div className="p-1">
                <button type="button" 
                  onClick={() => { setIsProfileMenuOpen(false); navigate('/settings'); }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/50 rounded-lg transition-colors"
                >
                  <Settings size={16} className="text-slate-400" />
                  Workspace Settings
                </button>
                {(workspaceRole === 'admin' || workspaceRole === 'owner') && (
                  <button type="button" 
                    onClick={() => { setIsProfileMenuOpen(false); navigate('/admin/upgrade-center'); }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-sm text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 rounded-lg transition-colors"
                  >
                    <Server size={16} className="text-indigo-500" />
                    Upgrade Center
                  </button>
                )}
                <button type="button" 
                  onClick={handleLogout}
                  className="w-full flex items-center gap-2 px-3 py-2 text-sm text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-lg transition-colors"
                >
                  <LogOut size={16} className={isSupabaseConfigured ? "text-rose-500" : "text-rose-400"} />
                  {isSupabaseConfigured ? "Sign out" : "Exit Demo Mode"}
                </button>
              </div>
            </div>
          )}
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
