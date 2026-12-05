import { isSupabaseConfigured } from '../lib/supabase';
import { useDemoStore } from '../store/demoStore';
import React, { useState, useEffect, useMemo } from 'react';
import { useAuthStore } from '../store/authStore';
import { useAppStore } from '../store/appStore';
import { 
  Plus, Loader2, X, AlertCircle, Trash2, Edit2,
  BrainCircuit, Calendar, Users, RefreshCw, ArrowRight, Sparkles
} from 'lucide-react';
import { brainstormingService } from '../services/brainstormingService';
import { BrainstormingBoard } from '../types/brainstorming';
import { showToast } from '../lib/toast';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { BrainstormingListSkeleton } from '../components/layout/PageSkeletons';
import { PageHeader, PAGE_HEADER_BADGE_CLASS } from '../components/layout/PageShell';
import { useNavigate } from 'react-router-dom';
import { format, parseISO } from 'date-fns';

export function BrainstormingPage() {
  const { workspace: authWorkspace, profile } = useAuthStore();
  const { currentWorkspace } = useDemoStore();
  const activeWorkspace = (isSupabaseConfigured ? authWorkspace : currentWorkspace);
  const navigate = useNavigate();

  const [boards, setBoards] = useState<BrainstormingBoard[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modal & Forms
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingBoardId, setEditingBoardId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [boardFilter, setBoardFilter] = useState<'all' | 'mine' | 'shared' | 'recent'>('all');

  const filteredBoards = useMemo(() => {
    switch (boardFilter) {
      case 'mine':
        return boards.filter(b => b.created_by === profile?.id);
      case 'shared':
        return boards.filter(b => b.created_by !== profile?.id);
      case 'recent':
        return [...boards].sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
      default:
        return boards;
    }
  }, [boards, boardFilter, profile?.id]);

  const sharedCount = useMemo(() => boards.filter(b => b.created_by !== profile?.id).length, [boards, profile?.id]);
  const totalNodesCount = useMemo(() => boards.reduce((sum, b) => sum + (Array.isArray(b.nodes) ? b.nodes.length : 0), 0), [boards]);

  // Confirm delete
  const [confirmState, setConfirmState] = useState<{ isOpen: boolean; idToDelete: string | null }>({ isOpen: false, idToDelete: null });

  const loadData = async () => {
    if (!activeWorkspace?.id) return;
    setIsLoading(true);
    setError(null);
    try {
      const data = await brainstormingService.listBoards(activeWorkspace.id);
      setBoards(data || []);
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Failed to load brainstorming boards.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [activeWorkspace?.id]);

  const handleOpenCreate = () => {
    setEditingBoardId(null);
    setName('');
    setDescription('');
    setIsFormOpen(true);
  };

  const handleEditClick = (board: BrainstormingBoard, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingBoardId(board.id);
    setName(board.name);
    setDescription(board.description || '');
    setIsFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !activeWorkspace?.id || !profile?.id) return;
    setIsSaving(true);
    try {
      if (editingBoardId) {
        await brainstormingService.updateBoard(editingBoardId, {
          name,
          description
        });
        showToast.success('Board updated successfully!');
        setIsFormOpen(false);
        loadData();
      } else {
        const newBoard = await brainstormingService.createBoard({
          workspace_id: activeWorkspace.id,
          name,
          description,
          created_by: profile.id,
          nodes: [],
          edges: []
        });
        showToast.success('Board created successfully!');
        setIsFormOpen(false);
        navigate(`/brainstorming/${newBoard.id}`);
      }
    } catch (err: any) {
      console.error(err);
      showToast.error(editingBoardId ? 'Failed to update board.' : 'Failed to create board.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteClick = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setConfirmState({ isOpen: true, idToDelete: id });
  };

  const confirmDelete = async () => {
    if (!confirmState.idToDelete) return;
    try {
      await brainstormingService.deleteBoard(confirmState.idToDelete);
      showToast.success('Board deleted successfully.');
      loadData();
    } catch (err: any) {
      console.error(err);
      showToast.error('Failed to delete board.');
    } finally {
      setConfirmState({ isOpen: false, idToDelete: null });
    }
  };

  if (isLoading) {
    return <BrainstormingListSkeleton />;
  }

  if (error) {
    return (
      <div className="h-full flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-900/50 p-6 text-center">
        <AlertCircle className="w-12 h-12 text-rose-500 mb-4" />
        <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-2">Error Loading Data</h3>
        <p className="text-slate-500 max-w-sm mb-6">{error}</p>
        <button type="button" onClick={loadData} className="px-5 py-2.5 bg-[#18181B] hover:bg-[#27272A] text-white rounded-xl font-semibold transition-colors">
          Try Again
        </button>
      </div>
    );
  }

  return (
    <div className="mobile-page-canvas flex-1 flex flex-col h-full bg-[#F8F9FB] sm:bg-white dark:bg-slate-950 overflow-hidden relative">
      {/* Crisp .pen Brainstorming Hub Header */}
      <div className="page-command-bar flex-shrink-0 px-4 sm:px-7 pt-4 sm:pt-6 pb-3 z-10 relative">
        <PageHeader
          title="Brainstorming"
          badge={<span className={PAGE_HEADER_BADGE_CLASS}>{boards.length}</span>}
          subtitle="Visual mind maps, content flows, and real-time ideation canvases."
          actionsClassName="page-command-actions flex items-center gap-2 flex-shrink-0 w-full sm:w-auto"
          actions={
            <>
              <button type="button" 
                onClick={loadData}
                className="min-h-11 sm:min-h-9 min-w-11 sm:min-w-9 flex items-center justify-center bg-white dark:bg-slate-800 text-[#666D7C] hover:text-[#14151A] border border-[#EAECEF] dark:border-slate-700 rounded-[10px] transition-colors cursor-pointer"
                aria-label="Refresh"
              >
                <RefreshCw size={16} />
              </button>
              <button type="button"
                onClick={handleOpenCreate}
                className="flex-1 sm:flex-none min-h-11 sm:min-h-9 justify-center px-4 py-2 bg-[#18181B] hover:bg-[#27272A] dark:bg-[#7C6AF2] text-white rounded-[10px] text-[13px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus size={15} /> New Board
              </button>
            </>
          }
        />
      </div>

      <div className="flex-1 overflow-y-auto px-4 sm:px-7 pt-2 sm:pt-3 space-y-5 pb-28 sm:pb-10">
        {/* .pen 3-Card Summary KPI Strip matching carjr */}
        <div className="grid grid-cols-3 gap-3 sm:gap-4">
          <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-3.5 sm:p-4">
            <div className="flex items-center justify-between text-[11px] font-medium text-[#666D7C]">
              <span>Active Boards</span>
              <BrainCircuit size={14} className="text-[#949BA8] hidden sm:block" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-xl sm:text-2xl font-bold text-[#14151A] dark:text-white tabular-nums">{boards.length}</span>
              <span className="text-[11px] font-semibold text-[#7C6AF2] hidden sm:inline">Canvases</span>
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-3.5 sm:p-4">
            <div className="flex items-center justify-between text-[11px] font-medium text-[#666D7C]">
              <span>Mapped Ideas</span>
              <Sparkles size={14} className="text-[#949BA8] hidden sm:block" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-xl sm:text-2xl font-bold text-[#14151A] dark:text-white tabular-nums">{totalNodesCount}</span>
              <span className="text-[11px] font-semibold text-[#16A34A] hidden sm:inline">Nodes</span>
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-3.5 sm:p-4">
            <div className="flex items-center justify-between text-[11px] font-medium text-[#666D7C]">
              <span>Team Shared</span>
              <Users size={14} className="text-[#949BA8] hidden sm:block" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-xl sm:text-2xl font-bold text-[#14151A] dark:text-white tabular-nums">{sharedCount}</span>
              <span className="text-[11px] font-semibold text-[#EA580C] hidden sm:inline">Collab</span>
            </div>
          </div>
        </div>

        {/* Filter Segmented Strip */}
        <div className="flex items-center justify-between gap-3">
          <div className="inline-flex items-center bg-[#F4F5F7] dark:bg-slate-800 p-1 rounded-xl overflow-x-auto no-scrollbar max-w-full">
            {([
              { id: 'all', label: 'All Boards' },
              { id: 'mine', label: 'My Boards' },
              { id: 'shared', label: 'Shared' },
              { id: 'recent', label: 'Recent' },
            ] as const).map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setBoardFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-[12px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  boardFilter === tab.id
                    ? 'bg-white dark:bg-slate-900 text-[#14151A] dark:text-white shadow-xs'
                    : 'text-[#666D7C] dark:text-slate-400 hover:text-[#14151A]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

      {filteredBoards.length === 0 ? (
        <div className="border border-dashed border-[#D4D6DC] dark:border-slate-800 rounded-2xl p-12 text-center bg-white dark:bg-slate-900">
          <div className="w-14 h-14 bg-[#F4F5F7] dark:bg-indigo-900/20 text-[#7C6AF2] rounded-2xl flex items-center justify-center mx-auto mb-4">
            <BrainCircuit size={28} />
          </div>
          <h3 className="text-lg font-bold text-[#14151A] dark:text-white mb-1.5">No Brainstorming Boards</h3>
          <p className="text-[#666D7C] dark:text-slate-400 text-sm mb-6 max-w-md mx-auto">Start visualizing campaign concepts with your team on an infinite interactive canvas.</p>
          <button type="button"
            onClick={handleOpenCreate}
            className="min-h-11 px-5 py-2.5 bg-[#18181B] hover:bg-[#27272A] text-white rounded-[10px] font-medium text-[13px] transition-colors cursor-pointer"
          >
            Create Your First Board
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredBoards.map(board => (
            <div
              key={board.id}
              onClick={() => navigate(`/brainstorming/${board.id}`)}
              className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-5 hover:border-[#D4D6DC] dark:hover:border-slate-700 transition-colors cursor-pointer group flex flex-col justify-between min-h-[175px] relative overflow-hidden"
            >
              <div className="absolute inset-0 opacity-[0.025] dark:opacity-[0.05] pointer-events-none" style={{ backgroundImage: 'radial-gradient(circle at 1.5px 1.5px, #14151A 1px, transparent 0)', backgroundSize: '14px 14px' }}></div>

              <div>
                <div className="flex items-center justify-between mb-3 relative z-10">
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F4F5F7] dark:bg-slate-800 text-[11px] font-medium text-[#666D7C]">
                    <Calendar size={11} />
                    {format(parseISO(board.updated_at), 'MMM d, yyyy')}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {board.created_by !== profile?.id ? (
                      <span className="px-2.5 py-0.5 text-[11px] font-semibold bg-[#FFEDD5] text-[#EA580C] rounded-full">Shared</span>
                    ) : (
                      <span className="px-2.5 py-0.5 text-[11px] font-semibold bg-[#F4F1FE] text-[#7C6AF2] rounded-full">Canvas</span>
                    )}
                    <div className="flex items-center gap-0.5 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity">
                      <button type="button"
                        onClick={(e) => handleEditClick(board, e)}
                        className="w-7 h-7 flex items-center justify-center text-[#666D7C] hover:text-[#14151A] hover:bg-[#F4F5F7] rounded-lg transition-colors"
                        aria-label={`Edit ${board.name}`}
                      >
                        <Edit2 size={13} />
                      </button>
                      <button type="button"
                        onClick={(e) => handleDeleteClick(board.id, e)}
                        className="w-7 h-7 flex items-center justify-center text-[#666D7C] hover:text-[#DC2626] hover:bg-[#FEE2E2] rounded-lg transition-colors"
                        aria-label={`Delete ${board.name}`}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </div>
                
                <div className="relative z-10">
                  <h3 className="text-[16px] font-bold text-[#14151A] dark:text-white mb-1 group-hover:text-[#7C6AF2] transition-colors truncate">
                    {board.name}
                  </h3>
                  <p className="text-[12.5px] text-[#666D7C] line-clamp-2">{board.description || 'Open visual workspace to map out nodes, content pillars, and campaign concepts.'}</p>
                </div>
              </div>

              <div className="flex items-center justify-between mt-4 pt-3.5 border-t border-[#EAECEF] dark:border-slate-800 relative z-10">
                <div className="flex items-center gap-2 text-xs text-[#666D7C]">
                  <div className="w-6 h-6 rounded-full bg-[#F4F5F7] dark:bg-slate-800 overflow-hidden flex items-center justify-center text-[10px] font-bold text-[#14151A]">
                    {board._creator?.avatar_url ? (
                      <img src={board._creator.avatar_url} alt="avatar" className="w-full h-full object-cover" />
                    ) : (
                      board._creator?.full_name?.charAt(0).toUpperCase() || 'U'
                    )}
                  </div>
                  <span className="font-medium text-[#14151A] dark:text-slate-200">{board._creator?.full_name?.split(' ')[0] || 'Team'}</span>
                </div>
                <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#18181B] text-white text-[11.5px] font-semibold group-hover:bg-[#27272A] transition-colors">
                  Open Canvas <ArrowRight size={12} />
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
      </div>

      {/* Create Modal */}
      {isFormOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-md w-full shadow-xl border border-slate-200 dark:border-slate-800">
            <div className="p-6">
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-[16px] font-bold text-[#14151A] dark:text-white">
                  {editingBoardId ? 'Edit Brainstorming Board' : 'New Brainstorming Board'}
                </h3>
                <button type="button" onClick={() => setIsFormOpen(false)} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
                  <X size={20} />
                </button>
              </div>

              <form onSubmit={handleSave} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1.5">Board Name *</label>
                  <input
                    type="text"
                    value={name}
                    onChange={e => setName(e.target.value)}
                    required
                    placeholder="e.g. Q4 Marketing Campaign Ideas"
                    className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-[#7C6AF2] outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1.5">Description (Optional)</label>
                  <textarea
                    value={description}
                    onChange={e => setDescription(e.target.value)}
                    placeholder="Brief description of what this board is for..."
                    rows={3}
                    className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-[#7C6AF2] outline-none resize-none"
                  />
                </div>

                <div className="pt-4">
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="w-full min-h-11 py-2.5 bg-[#18181B] hover:bg-[#27272A] dark:bg-[#7C6AF2] text-white rounded-[10px] font-semibold transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    {isSaving ? <Loader2 size={16} className="animate-spin" /> : (editingBoardId ? 'Save Changes' : 'Create Board')}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmState.isOpen}
        title="Delete Brainstorming Board"
        description="Are you sure you want to delete this board? This action cannot be undone and all ideas will be lost."
        confirmLabel="Delete Board"
        onConfirm={confirmDelete}
        onCancel={() => setConfirmState({ isOpen: false, idToDelete: null })}
      />
    </div>
  );
}
