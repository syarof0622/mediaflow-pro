import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { KanbanBoard } from '../components/kanban/KanbanBoard';
import { ProjectOverviewView } from '../components/timeline/ProjectOverviewView';
import { ProjectTimelineView } from '../components/timeline/ProjectTimelineView';
import { campaignService } from '../services/campaignService';
import { Project } from '../types';
import { Loader2, LayoutGrid, Calendar as CalendarIcon, FileClock } from 'lucide-react';
import { isSupabaseConfigured } from '../lib/supabase';
import { PublicProjectSkeleton } from '../components/layout/PageSkeletons';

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
    return <PublicProjectSkeleton />;
  }

  if (error || !project) {
    return (
      <div className="h-screen w-full flex flex-col items-center justify-center bg-[#F8F9FB] dark:bg-slate-950 px-4">
        <div className="bg-white dark:bg-slate-900 p-8 rounded-[16px] border border-[#EAECEF] dark:border-slate-800 max-w-md w-full text-center">
          <div className="w-12 h-12 bg-[#FEE2E2] text-[#DC2626] rounded-[12px] flex items-center justify-center mx-auto mb-4">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <h2 className="text-[18px] font-bold text-[#14151A] dark:text-white mb-1.5">Access Denied</h2>
          <p className="text-[13px] text-[#666D7C] dark:text-slate-400 mb-6">{error || 'This project is private.'}</p>
          <Link to="/" className="inline-flex items-center justify-center h-[38px] px-5 bg-[#18181B] hover:bg-[#27272A] text-white rounded-[9px] text-[13px] font-semibold transition-colors">
            Go to Home
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-screen bg-[#F8F9FB] dark:bg-slate-950 overflow-hidden">
      {/* Crisp Public Header (.pen I7ho3W) */}
      <header className="h-16 flex-shrink-0 bg-white dark:bg-slate-900 border-b border-[#EAECEF] dark:border-slate-800 flex items-center justify-between px-4 sm:px-8 z-10 gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-[9px] bg-[#18181B] text-white flex items-center justify-center font-bold text-[13px] shrink-0">
            {project.name.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0 flex items-center gap-2.5 flex-wrap">
            <h1 className="text-[15px] font-bold text-[#14151A] dark:text-white leading-tight truncate">
              {project.name}
            </h1>
            <span className="text-[11.5px] font-semibold text-[#666D7C] bg-[#F4F5F7] dark:bg-slate-800 px-2.5 py-1 rounded-[6px] shrink-0">
              Public Read-Only Permalink
            </span>
          </div>
        </div>
        
        <div className="flex items-center gap-2.5 shrink-0">
          {/* Segmented View Toggles */}
          <div className="flex items-center gap-1 bg-[#F4F5F7] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 p-1 rounded-[9px]">
            <button type="button"
              onClick={() => setView('overview')}
              className={`min-h-8 flex items-center gap-1.5 px-3 py-1 rounded-[7px] text-xs font-semibold transition-colors cursor-pointer ${
                view === 'overview'
                  ? 'bg-white dark:bg-slate-900 text-[#14151A] dark:text-white border border-[#EAECEF] dark:border-slate-700'
                  : 'text-[#666D7C] dark:text-slate-400 hover:text-[#14151A] border border-transparent'
              }`}
            >
              <FileClock size={14} /> <span className="hidden sm:inline">Overview</span>
            </button>
            <button type="button"
              onClick={() => setView('board')}
              className={`min-h-8 flex items-center gap-1.5 px-3 py-1 rounded-[7px] text-xs font-semibold transition-colors cursor-pointer ${
                view === 'board'
                  ? 'bg-white dark:bg-slate-900 text-[#14151A] dark:text-white border border-[#EAECEF] dark:border-slate-700'
                  : 'text-[#666D7C] dark:text-slate-400 hover:text-[#14151A] border border-transparent'
              }`}
            >
              <LayoutGrid size={14} /> <span className="hidden sm:inline">Board</span>
            </button>
            <button type="button"
              onClick={() => setView('timeline')}
              className={`min-h-8 flex items-center gap-1.5 px-3 py-1 rounded-[7px] text-xs font-semibold transition-colors cursor-pointer ${
                view === 'timeline'
                  ? 'bg-white dark:bg-slate-900 text-[#14151A] dark:text-white border border-[#EAECEF] dark:border-slate-700'
                  : 'text-[#666D7C] dark:text-slate-400 hover:text-[#14151A] border border-transparent'
              }`}
            >
              <CalendarIcon size={14} /> <span className="hidden sm:inline">Timeline</span>
            </button>
          </div>
          <Link
            to="/login"
            className="hidden sm:inline-flex items-center h-[34px] px-3.5 bg-[#18181B] hover:bg-[#27272A] text-white rounded-[8px] text-[12.5px] font-semibold transition-colors"
          >
            Sign In to Edit
          </Link>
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
