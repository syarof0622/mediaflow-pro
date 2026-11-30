import React, { useState } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { Home, Sparkles, Plus, ListTodo, Menu, CheckSquare, FolderKanban } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useAppStore } from '../../store/appStore';

export function MobileBottomNav() {
  const { setMobileSidebarOpen } = useAppStore();
  const location = useLocation();
  const navigate = useNavigate();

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

  const navItemClass = ({ isActive }: { isActive: boolean }) => cn(
    "mobile-nav-entry group flex min-w-0 flex-1 flex-col items-center justify-center gap-1 py-1 text-[9px] font-semibold tracking-tight transition-colors",
    isActive
      ? "mobile-nav-entry-active"
      : "hover:text-slate-900 dark:hover:text-white"
  );

  return (
    <>
      {/* Backdrop for FAB Menu */}
      {isFabOpen && (
        <div 
          className="sm:hidden fixed inset-0 bg-[#0b1220]/45 backdrop-blur-sm z-[45]"
          onClick={() => setIsFabOpen(false)}
        />
      )}

      <nav
        className="mobile-command-dock sm:hidden fixed z-50 flex justify-between items-end"
        aria-label="Quick navigation"
      >
      
      {/* Home */}
      <NavLink 
        to="/dashboard"
        end
        className={navItemClass}
      >
        <Home size={20} strokeWidth={2.1} className={cn(location.pathname === '/dashboard' && "fill-white/10")} />
        <span>Home</span>
      </NavLink>

      {/* Assignments */}
      <NavLink 
        to="/my-tasks"
        className={navItemClass}
      >
        <ListTodo size={20} strokeWidth={2.2} />
        <span>Tasks</span>
      </NavLink>

      {/* FAB: Create */}
      <div className="relative flex min-w-0 flex-1 flex-col items-center justify-center">
        {/* Bubble Menu */}
        {isFabOpen && (
          <div className="absolute bottom-[4.6rem] flex flex-col gap-2 animate-in fade-in zoom-in-95 duration-200 w-56">
            <button type="button" 
              onClick={() => handleAction('task')}
              className="mobile-create-action flex items-center gap-3 bg-white dark:bg-slate-800 p-3 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-800 dark:text-white hover:bg-slate-50 transition-colors"
            >
              <div className="w-8 h-8 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <CheckSquare size={16} strokeWidth={2.5} />
              </div>
              New Assignment
            </button>
            <button type="button" 
              onClick={() => handleAction('campaign')}
              className="mobile-create-action flex items-center gap-3 bg-white dark:bg-slate-800 p-3 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-800 dark:text-white hover:bg-slate-50 transition-colors"
            >
              <div className="w-8 h-8 rounded-full bg-purple-100 dark:bg-purple-500/20 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
                <FolderKanban size={16} strokeWidth={2.5} />
              </div>
              New Campaign
            </button>
            <button type="button" 
              onClick={() => handleAction('ai')}
              className="mobile-create-action flex items-center gap-3 bg-white dark:bg-slate-800 p-3 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-800 dark:text-white hover:bg-slate-50 transition-colors"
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
          aria-label={isFabOpen ? "Close create menu" : "Open create menu"}
          aria-expanded={isFabOpen}
          className={cn(
            "mobile-fab flex items-center justify-center self-center transition-all duration-300",
            isFabOpen 
              ? "text-slate-950 rotate-45"
              : "text-indigo-600 hover:text-indigo-500 active:text-indigo-700 active:scale-95"
          )}
        >
          <Plus size={21} strokeWidth={2.8} />
        </button>
      </div>

      {/* Calendar / Projects */}
      <NavLink 
        to="/projects"
        className={navItemClass}
      >
        <FolderKanban size={20} strokeWidth={2.2} />
        <span>Campaigns</span>
      </NavLink>

      {/* Full menu */}
      <button
        type="button"
        onClick={() => setMobileSidebarOpen(true)}
        className="mobile-nav-entry group flex min-w-0 flex-1 flex-col items-center justify-center gap-1 py-1 text-[9px] font-semibold tracking-tight transition-colors hover:text-slate-900 dark:hover:text-white"
        aria-label="Open all features"
      >
        <Menu size={20} strokeWidth={2.2} />
        <span>More</span>
      </button>

    </nav>
    </>
  );
}
