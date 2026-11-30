import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { KanbanBoard } from '../components/kanban/KanbanBoard';
import { ProjectOverviewView } from '../components/timeline/ProjectOverviewView';
import { ProjectTimelineView } from '../components/timeline/ProjectTimelineView';
import { campaignService } from '../services/campaignService';
import { Project } from '../types';
import { Loader2, LayoutGrid, Calendar as CalendarIcon, FileClock } from 'lucide-react';
import { isSupabaseConfigured } from '../lib/supabase';

export function PublicProjectPage() {
  const { projectId, permalink } = useParams<{ projectId?: string; permalink?: string }>();
  const shareKey = permalink || projectId || '';
  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<'board' | 'overview' | 'timeline'>('board');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const loadPublicProject = async () => {
      if (!shareKey) return;
      try {
        const context = await campaignService.getCampaignAccessContext(shareKey);
        if (context.accessible && context.campaign) {
          setProject(context.campaign);
        } else {
          setError('Project not found or is no longer public.');
        }
      } catch (err) {
        console.error('Error loading public project:', err);
        setError('Failed to load project data.');
      } finally {
        setLoading(false);
      }
    };
    
    loadPublicProject();
  }, [shareKey]);

  if (loading) {
    return (
      <div className="h-screen w-full flex items-center justify-center bg-slate-50 dark:bg-slate-900">
        <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
      </div>
    );
  }

  if (error || !project) {
    return (
      <div className="h-screen w-full flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-900 px-4">
        <div className="bg-white dark:bg-slate-800 p-8 rounded-2xl shadow-xl max-w-md w-full text-center">
          <div className="w-16 h-16 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <h2 className="text-xl font-bold text-slate-800 dark:text-white mb-2">Access Denied</h2>
          <p className="text-slate-600 dark:text-slate-400 mb-6">{error || 'This project is private.'}</p>
          <Link to="/" className="inline-flex items-center justify-center px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold transition-colors">
            Go to Home
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-screen bg-slate-50 dark:bg-slate-900 overflow-hidden">
      {/* Public Header */}
      <header className="h-16 flex-shrink-0 bg-white dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between px-6 z-10">
        <div className="flex items-center gap-4">
          <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center font-bold">
            {project.name.charAt(0).toUpperCase()}
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-800 dark:text-white leading-tight">
              {project.name}
            </h1>
            <div className="flex items-center gap-2 text-xs font-medium mt-0.5">
              <span className="text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-700 px-2 py-0.5 rounded-full">
                Public View
              </span>
              <span className="text-slate-400">•</span>
              <span className="text-slate-500 dark:text-slate-400">Read-Only</span>
            </div>
          </div>
        </div>
        
        {/* View Toggles */}
        <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-900/50 p-1 rounded-xl">
          <button type="button"
            onClick={() => setView('overview')}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-semibold transition-all ${
              view === 'overview'
                ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:bg-white/50 dark:hover:bg-slate-800/50'
            }`}
          >
            <FileClock size={16} /> <span className="hidden sm:inline">Overview</span>
          </button>
          <button type="button"
            onClick={() => setView('board')}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-semibold transition-all ${
              view === 'board'
                ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:bg-white/50 dark:hover:bg-slate-800/50'
            }`}
          >
            <LayoutGrid size={16} /> <span className="hidden sm:inline">Board</span>
          </button>
          <button type="button"
            onClick={() => setView('timeline')}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-semibold transition-all ${
              view === 'timeline'
                ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:bg-white/50 dark:hover:bg-slate-800/50'
            }`}
          >
            <CalendarIcon size={16} /> <span className="hidden sm:inline">Timeline</span>
          </button>
        </div>
      </header>

      {/* Content Area */}
      <div className="flex-1 overflow-auto relative">
        <div className="absolute inset-0">
          {view === 'overview' ? (
            <ProjectOverviewView projectId={project.id} filterText="" project={project} />
          ) : view === 'timeline' ? (
            <ProjectTimelineView projectId={project.id} filterText="" />
          ) : (
            <KanbanBoard projectId={project.id} filterText="" isReadonly />
          )}
        </div>
      </div>
    </div>
  );
}
