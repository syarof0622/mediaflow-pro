import React, { useState } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { Home, Sparkles, Plus, ListTodo, Bell, CheckSquare, FolderKanban } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useAppStore } from '../../store/appStore';

export function MobileBottomNav() {
  useAppStore();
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
          className="sm:hidden fixed inset-0 bg-[#0b1220]/45 backdrop-blur-sm z-[38]"
          onClick={() => setIsFabOpen(false)}
        />
      )}

      <nav
        className="mobile-command-dock sm:hidden fixed z-40 flex justify-between items-center"
        aria-label="Quick navigation"
      >
      
      {/* Home */}
      <NavLink 
        to="/dashboard"
        end
        className={navItemClass}
      >
        <Home size={18} strokeWidth={2.1} className={cn(location.pathname === '/dashboard' && "text-[#7C6AF2]")} />
        <span>Home</span>
      </NavLink>

      {/* Assignments */}
      <NavLink 
        to="/my-tasks"
        className={navItemClass}
      >
        <ListTodo size={18} strokeWidth={2.1} />
        <span>Tasks</span>
      </NavLink>

      {/* FAB: Create */}
      <div className="relative flex min-w-0 flex-1 flex-col items-center justify-center">
        {/* Bubble Menu */}
        {isFabOpen && (
          <div className="absolute bottom-[4.6rem] flex flex-col gap-2 animate-in fade-in zoom-in-95 duration-200 w-60">
            <button type="button" 
              onClick={() => handleAction('task')}
              className="mobile-create-action flex items-center gap-3 bg-white dark:bg-slate-800 px-3.5 py-3 border border-[#EAECEF] dark:border-slate-700 text-sm font-semibold text-[#14151A] dark:text-white hover:bg-[#F8F9FB] transition-colors"
            >
              <div className="w-8 h-8 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <CheckSquare size={15} strokeWidth={2.5} />
              </div>
              New Assignment
            </button>
            <button type="button" 
              onClick={() => handleAction('campaign')}
              className="mobile-create-action flex items-center gap-3 bg-white dark:bg-slate-800 px-3.5 py-3 border border-[#EAECEF] dark:border-slate-700 text-sm font-semibold text-[#14151A] dark:text-white hover:bg-[#F8F9FB] transition-colors"
            >
              <div className="w-8 h-8 rounded-full bg-[#ECE8FD] dark:bg-[#7C6AF2]/20 text-[#7C6AF2] dark:text-[#7C6AF2] flex items-center justify-center shrink-0">
                <FolderKanban size={15} strokeWidth={2.5} />
              </div>
              New Campaign
            </button>
            <button type="button" 
              onClick={() => handleAction('ai')}
              className="mobile-create-action flex items-center gap-3 bg-white dark:bg-slate-800 px-3.5 py-3 border border-[#EAECEF] dark:border-slate-700 text-sm font-semibold text-[#14151A] dark:text-white hover:bg-[#F8F9FB] transition-colors"
            >
              <div className="w-8 h-8 rounded-full bg-violet-100 dark:bg-violet-500/20 text-violet-700 dark:text-violet-400 flex items-center justify-center shrink-0">
                <Sparkles size={15} strokeWidth={2.5} />
              </div>
              AI Content Assistant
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
              ? "bg-[#18181B] text-white rotate-45"
              : "bg-[#18181B] text-white hover:bg-[#27272A] active:scale-95"
          )}
        >
          <Plus size={19} strokeWidth={2.6} />
        </button>
      </div>

      {/* Board / Campaigns */}
      <NavLink 
        to="/projects"
        className={navItemClass}
      >
        <FolderKanban size={18} strokeWidth={2.1} className={cn(location.pathname.startsWith('/projects') && "text-[#7C6AF2]")} />
        <span>Board</span>
      </NavLink>

      {/* Inbox */}
      <NavLink
        to="/inbox"
        className={navItemClass}
      >
        <Bell size={18} strokeWidth={2.1} className={cn(location.pathname === '/inbox' && "text-[#7C6AF2]")} />
        <span>Inbox</span>
      </NavLink>

    </nav>
    </>
  );
}
