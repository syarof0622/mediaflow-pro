import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { useDemoStore } from '../../store/demoStore';
import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, X, FolderKanban, CheckSquare, Loader2 } from 'lucide-react';
import { taskService } from '../../services/taskService';
import { campaignService } from '../../services/campaignService';
import { useAuthStore } from '../../store/authStore';
import { useAppStore } from '../../store/appStore';
import { Task, Project } from '../../types';

export function GlobalSearchModal() {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [results, setResults] = useState<{ tasks: Task[], campaigns: Project[] }>({ tasks: [], campaigns: [] });
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const { workspace: authWorkspace } = useAuthStore();
  const { currentWorkspace } = useDemoStore();
  const workspace = (isSupabaseConfigured ? authWorkspace : currentWorkspace);

  useEffect(() => {
    const handleOpen = () => {
      setIsOpen(true);
      setTimeout(() => inputRef.current?.focus(), 100);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        handleOpen();
      }
      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
      }
    };

    document.addEventListener('open-search', handleOpen);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('open-search', handleOpen);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!query.trim() || !workspace?.id) {
      setResults({ tasks: [], campaigns: [] });
      return;
    }

    const delayDebounceFn = setTimeout(async () => {
      setIsSearching(true);
      try {
        const q = query.trim();
        if (isSupabaseConfigured && supabase) {
          const safePattern = `%${q.replace(/[%_,()]/g, '')}%`;
          const [tasksRes, campaignsRes] = await Promise.all([
            supabase
              .from('content_tasks')
              .select('id,workspace_id,campaign_id,title,status,priority')
              .eq('workspace_id', workspace.id)
              .ilike('title', safePattern)
              .limit(10),
            supabase
              .from('campaigns')
              .select('id,workspace_id,name,status,campaign_type,progress')
              .eq('workspace_id', workspace.id)
              .ilike('name', safePattern)
              .limit(5),
          ]);
          const matchedTasks = ((tasksRes.data || []) as any[]).map((t) => ({
            ...t,
            project_id: t.campaign_id,
          })) as Task[];
          const matchedCampaigns = (campaignsRes.data || []) as unknown as Project[];
          setResults({ tasks: matchedTasks, campaigns: matchedCampaigns });
        } else {
          const [allTasks, allCampaigns] = await Promise.all([
            taskService.listTasks(workspace.id),
            campaignService.listCampaigns(workspace.id),
          ]);
          const lower = q.toLowerCase();
          const matchedTasks = allTasks.filter((t) => t.title.toLowerCase().includes(lower)).slice(0, 10);
          const matchedCampaigns = allCampaigns.filter((c) => c.name.toLowerCase().includes(lower)).slice(0, 5);
          setResults({ tasks: matchedTasks, campaigns: matchedCampaigns });
        }
      } catch (err) {
        console.error('Search error:', err);
      } finally {
        setIsSearching(false);
      }
    }, 300);

    return () => clearTimeout(delayDebounceFn);
  }, [query, workspace?.id]);

  const closeSearch = () => {
    setIsOpen(false);
    setQuery('');
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-end sm:items-start justify-center sm:pt-24 sm:px-4 bg-slate-950/50 backdrop-blur-sm" onClick={closeSearch}>
      <div className="bg-white dark:bg-slate-900 w-full max-w-2xl min-h-[55dvh] sm:min-h-0 max-h-[calc(100dvh-0.5rem)] sm:max-h-none rounded-t-[24px] sm:rounded-2xl shadow-2xl overflow-hidden border border-[#EAECEF] dark:border-slate-800 animate-in fade-in slide-in-from-bottom-4 sm:slide-in-from-top-4" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Workspace search">
        <div className="flex items-center px-4 py-3.5 border-b border-[#EAECEF] dark:border-slate-800">
          <Search size={20} className="text-slate-400 mr-3" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tasks, campaigns, and more..."
            className="flex-1 bg-transparent border-none outline-none text-slate-900 dark:text-white placeholder-slate-400"
          />
          {isSearching && <Loader2 size={16} className="animate-spin text-slate-400 mr-2" />}
          <button type="button" onClick={closeSearch} className="w-10 h-10 -mr-2 flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors" aria-label="Close search">
            <X size={20} />
          </button>
        </div>

        <div className="max-h-[calc(100dvh-5rem)] sm:max-h-[60vh] overflow-y-auto overscroll-contain pb-[max(1rem,env(safe-area-inset-bottom))]">
          {!query.trim() && (
            <div className="p-8 text-center text-slate-400 text-sm">
              Start typing to search across your workspace
            </div>
          )}

          {query.trim() && !isSearching && results.campaigns.length === 0 && results.tasks.length === 0 && (
            <div className="p-8 text-center text-slate-500 text-sm">
              No results found for "{query}"
            </div>
          )}

          {results.campaigns.length > 0 && (
            <div className="pt-4">
              <h3 className="px-4 text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Campaigns</h3>
              <ul className="space-y-1">
                {results.campaigns.map(c => (
                  <li key={c.id}>
                    <button type="button" 
                      onClick={() => {
                        navigate(`/projects/${c.id}`);
                        closeSearch();
                      }}
                      className="w-full min-h-14 text-left flex items-center gap-3 px-4 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <div className="w-8 h-8 rounded-lg bg-[#F4F1FE] dark:bg-indigo-900/30 text-[#7C6AF2] dark:text-[#7C6AF2] flex items-center justify-center shrink-0">
                        <FolderKanban size={16} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{c.name}</p>
                        <p className="text-xs text-slate-500 truncate">{c.status} • {c.health}</p>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {results.tasks.length > 0 && (
            <div className="pt-4">
              <h3 className="px-4 text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Tasks</h3>
              <ul className="space-y-1">
                {results.tasks.map(t => (
                  <li key={t.id}>
                    <button type="button" 
                      onClick={() => {
                        document.dispatchEvent(new CustomEvent('open-task-details', { detail: { taskId: t.id } }));
                        closeSearch();
                      }}
                      className="w-full min-h-14 text-left flex items-center gap-3 px-4 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                        <CheckSquare size={16} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{t.title}</p>
                        <p className="text-xs text-slate-500 truncate">{t.status}</p>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
