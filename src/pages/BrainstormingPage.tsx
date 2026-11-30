import { isSupabaseConfigured } from '../lib/supabase';
import { useDemoStore } from '../store/demoStore';
import React, { useState, useEffect } from 'react';
import { useAuthStore } from '../store/authStore';
import { useAppStore } from '../store/appStore';
import { 
  Plus, Loader2, X, AlertCircle, Trash2, Edit2,
  BrainCircuit, Calendar, Users, RefreshCw
} from 'lucide-react';
import { brainstormingService } from '../services/brainstormingService';
import { BrainstormingBoard } from '../types/brainstorming';
import { showToast } from '../lib/toast';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { PageGridSkeleton } from '../components/layout/LoadingSkeleton';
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
    return <PageGridSkeleton cards={6} label="Loading Brainstorming Boards..." />;
  }

  if (error) {
    return (
      <div className="h-full flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-900/50 p-6 text-center">
        <AlertCircle className="w-12 h-12 text-rose-500 mb-4" />
        <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-2">Error Loading Data</h3>
        <p className="text-slate-500 max-w-sm mb-6">{error}</p>
        <button type="button" onClick={loadData} className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold transition-colors">
          Try Again
        </button>
      </div>
    );
  }

  return (
    <div className="mobile-page-canvas flex-1 flex flex-col h-full bg-slate-50 dark:bg-slate-900/40 overflow-hidden relative">
      {/* Header */}
      <div className="page-command-bar flex-shrink-0 px-4 sm:px-6 py-4 sm:py-6 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 z-10 relative">
        <div className="page-command-title">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
            <div className="w-9 h-9 bg-indigo-600 rounded-xl flex items-center justify-center shadow-sm shadow-indigo-500/20">
              <BrainCircuit size={18} className="text-white" />
            </div>
            Brainstorming
          </h1>
          <p className="text-slate-500 dark:text-slate-400 text-xs mt-1.5 ml-[46px]">
            Create mind maps and wireframes to visualize your ideas.
          </p>
        </div>
        <div className="page-command-actions flex items-center gap-2 flex-shrink-0 w-full sm:w-auto justify-between sm:justify-start">
          <button type="button" 
            onClick={loadData}
            className="flex items-center justify-center p-2.5 bg-white dark:bg-slate-800 text-slate-500 hover:text-indigo-600 border border-slate-200 dark:border-slate-700 rounded-xl transition-colors tooltip-trigger relative group"
            aria-label="Refresh"
          >
            <RefreshCw size={18} />
          </button>
          <button type="button"
            onClick={handleOpenCreate}
            className="flex-1 sm:flex-none justify-center px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold flex items-center gap-2 transition-colors shadow-sm"
          >
            <Plus size={16} /> New Board
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6 pb-24">
      {boards.length === 0 ? (
        <div className="border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center bg-white dark:bg-slate-900">
          <div className="w-16 h-16 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-500 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <BrainCircuit size={32} />
          </div>
          <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-2">No Brainstorming Boards</h3>
          <p className="text-slate-500 dark:text-slate-400 text-sm mb-6 max-w-md mx-auto">Start visualizing your ideas with your team using real-time mind mapping boards.</p>
          <button type="button"
            onClick={handleOpenCreate}
            className="px-6 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold text-sm transition-all"
          >
            Create Your First Board
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {boards.map(board => (
            <div
              key={board.id}
              onClick={() => navigate(`/brainstorming/${board.id}`)}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all cursor-pointer group flex flex-col relative overflow-hidden"
            >
              {/* Pattern Background overlay */}
              <div className="absolute inset-0 opacity-[0.02] dark:opacity-[0.04] pointer-events-none" style={{ backgroundImage: 'radial-gradient(circle at 2px 2px, currentColor 1px, transparent 0)', backgroundSize: '16px 16px' }}></div>

              <div className="flex items-start justify-between mb-4 relative z-10">
                <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 flex items-center justify-center shrink-0">
                  <BrainCircuit size={20} />
                </div>
                <div className="flex items-center gap-1 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-all">
                  <button type="button"
                    onClick={(e) => handleEditClick(board, e)}
                    className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 rounded-lg transition-colors"
                  >
                    <Edit2 size={16} />
                  </button>
                  <button type="button"
                    onClick={(e) => handleDeleteClick(board.id, e)}
                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/20 rounded-lg transition-colors"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
              
              <div className="relative z-10 flex-1">
                <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-1 group-hover:text-indigo-600 transition-colors flex items-center gap-2">
                  <span className="truncate">{board.name}</span>
                  {board.created_by !== profile?.id && (
                    <span className="flex-shrink-0 px-2 py-0.5 text-[10px] font-bold bg-amber-100 text-amber-700 rounded-full">Shared</span>
                  )}
                </h3>
                <p className="text-sm text-slate-500 line-clamp-2 h-10">{board.description || 'No description provided.'}</p>
              </div>

              <div className="flex items-center justify-between mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 relative z-10">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <div className="w-5 h-5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden flex items-center justify-center text-[8px] font-bold">
                    {board._creator?.avatar_url ? (
                      <img src={board._creator.avatar_url} alt="avatar" className="w-full h-full object-cover" />
                    ) : (
                      board._creator?.full_name?.charAt(0).toUpperCase() || 'U'
                    )}
                  </div>
                  <span>{board._creator?.full_name?.split(' ')[0] || 'Unknown'}</span>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-slate-400 font-medium">
                  <Calendar size={12} />
                  {format(parseISO(board.updated_at), 'MMM d, yyyy')}
                </div>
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
                <h3 className="text-xl font-bold text-slate-900 dark:text-white">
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
                    className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1.5">Description (Optional)</label>
                  <textarea
                    value={description}
                    onChange={e => setDescription(e.target.value)}
                    placeholder="Brief description of what this board is for..."
                    rows={3}
                    className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-indigo-500 outline-none resize-none"
                  />
                </div>

                <div className="pt-4">
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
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
