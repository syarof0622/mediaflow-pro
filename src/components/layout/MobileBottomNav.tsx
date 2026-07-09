import React, { useState } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { Home, Sparkles, Plus, Calendar, User, MessageSquare, CheckSquare, FolderKanban } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useAuthStore } from '../../store/authStore';
import { useAppStore } from '../../store/appStore';
import { getInitials } from '../../lib/utils';

export function MobileBottomNav() {
  const { profile } = useAuthStore();
  const { currentUser } = useAppStore();
  const location = useLocation();
  const navigate = useNavigate();

  const activeUser = profile ? {
    full_name: profile.full_name || 'User',
    avatar_url: profile.avatar_url
  } : currentUser;

  const [isFabOpen, setIsFabOpen] = useState(false);

  const handleCreateClick = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsFabOpen(!isFabOpen);
  };

  const handleAction = (action: string) => {
    setIsFabOpen(false);
    if (action === 'task') {
      document.dispatchEvent(new CustomEvent('open-create-task'));
    } else if (action === 'campaign') {
      navigate('/projects?create=true');
    } else if (action === 'ai') {
      navigate('/ai');
    }
  };

  return (
    <>
      {/* Backdrop for FAB Menu */}
      {isFabOpen && (
        <div 
          className="sm:hidden fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-[45]"
          onClick={() => setIsFabOpen(false)}
        />
      )}

      <div className="sm:hidden fixed bottom-0 left-0 right-0 z-50 bg-white dark:bg-slate-900 border-t border-[var(--color-border-light)] dark:border-[var(--color-border-dark)] px-6 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] flex justify-between items-center shadow-[0_-4px_20px_rgba(0,0,0,0.05)] dark:shadow-[0_-4px_20px_rgba(0,0,0,0.2)]">
      
      {/* Home */}
      <NavLink 
        to="/dashboard"
        className={({ isActive }) => cn(
          "flex flex-col items-center justify-center p-2 rounded-xl transition-colors",
          isActive ? "text-indigo-600 dark:text-indigo-400" : "text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
        )}
      >
        <Home size={24} strokeWidth={2.5} className={cn(location.pathname === '/dashboard' && "fill-indigo-100 dark:fill-indigo-900/30")} />
      </NavLink>

      {/* Chat */}
      <NavLink 
        to="/chat"
        className={({ isActive }) => cn(
          "flex flex-col items-center justify-center p-2 rounded-xl transition-colors",
          isActive ? "text-indigo-600 dark:text-indigo-400" : "text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
        )}
      >
        <MessageSquare size={24} strokeWidth={2.5} className={cn(location.pathname === '/chat' && "fill-indigo-100 dark:fill-indigo-900/30")} />
      </NavLink>

      {/* FAB: Create */}
      <div className="relative -top-5 flex justify-center">
        {/* Bubble Menu */}
        {isFabOpen && (
          <div className="absolute bottom-16 flex flex-col gap-3 animate-in fade-in zoom-in-95 duration-200 w-48 mb-2">
            <button type="button" 
              onClick={() => handleAction('task')}
              className="flex items-center gap-3 bg-white dark:bg-slate-800 p-3 rounded-2xl shadow-xl shadow-slate-200/50 dark:shadow-black/50 border border-slate-100 dark:border-slate-700 text-sm font-bold text-slate-700 dark:text-white hover:bg-slate-50 transition-colors"
            >
              <div className="w-8 h-8 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <CheckSquare size={16} strokeWidth={2.5} />
              </div>
              New Assignment
            </button>
            <button type="button" 
              onClick={() => handleAction('campaign')}
              className="flex items-center gap-3 bg-white dark:bg-slate-800 p-3 rounded-2xl shadow-xl shadow-slate-200/50 dark:shadow-black/50 border border-slate-100 dark:border-slate-700 text-sm font-bold text-slate-700 dark:text-white hover:bg-slate-50 transition-colors"
            >
              <div className="w-8 h-8 rounded-full bg-purple-100 dark:bg-purple-500/20 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
                <FolderKanban size={16} strokeWidth={2.5} />
              </div>
              New Campaign
            </button>
            <button type="button" 
              onClick={() => handleAction('ai')}
              className="flex items-center gap-3 bg-white dark:bg-slate-800 p-3 rounded-2xl shadow-xl shadow-slate-200/50 dark:shadow-black/50 border border-slate-100 dark:border-slate-700 text-sm font-bold text-slate-700 dark:text-white hover:bg-slate-50 transition-colors"
            >
              <div className="w-8 h-8 rounded-full bg-indigo-100 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                <Sparkles size={16} strokeWidth={2.5} />
              </div>
              Ask AI Assistant
            </button>
          </div>
        )}

        <button type="button"
          onClick={handleCreateClick}
          className={cn(
            "w-14 h-14 rounded-full flex items-center justify-center shadow-lg transition-all duration-300",
            isFabOpen 
              ? "bg-slate-800 hover:bg-slate-900 text-white shadow-slate-400/30 rotate-45"
              : "bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white shadow-indigo-500/30 active:scale-95"
          )}
        >
          <Plus size={28} strokeWidth={3} />
        </button>
      </div>

      {/* Calendar / Projects */}
      <NavLink 
        to="/projects"
        className={({ isActive }) => cn(
          "flex flex-col items-center justify-center p-2 rounded-xl transition-colors",
          isActive ? "text-indigo-600 dark:text-indigo-400" : "text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
        )}
      >
        <Calendar size={24} strokeWidth={2.5} className={cn(location.pathname.startsWith('/projects') && "fill-indigo-100 dark:fill-indigo-900/30")} />
      </NavLink>

      {/* Profile */}
      <NavLink 
        to="/settings"
        className={({ isActive }) => cn(
          "flex flex-col items-center justify-center p-2 rounded-xl transition-colors",
          isActive ? "text-indigo-600 dark:text-indigo-400" : "text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
        )}
      >
        {activeUser?.avatar_url ? (
          <img src={activeUser.avatar_url} alt="Profile" className={cn(
            "w-7 h-7 rounded-full object-cover border-2",
            location.pathname === '/settings' ? "border-indigo-600 dark:border-indigo-400" : "border-transparent"
          )} />
        ) : (
          <div className={cn(
            "w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold text-white border-2",
            location.pathname === '/settings' ? "bg-indigo-600 border-indigo-200" : "bg-slate-300 dark:bg-slate-700 border-transparent text-slate-600 dark:text-slate-300"
          )}>
            {getInitials(activeUser?.full_name || 'U')}
          </div>
        )}
      </NavLink>

    </div>
    </>
  );
}
