import { isSupabaseConfigured } from '../lib/supabase';
import { useDemoStore } from '../store/demoStore';
import React, { useState, useEffect } from 'react';
import { useAuthStore } from '../store/authStore';
import { useAppStore } from '../store/appStore';
import { 
  Plus, Briefcase, Calendar, Users, Activity, 
  Trash2, Edit2, Loader2, Link2, X, ChevronRight,
  TrendingUp, AlertCircle, Heart, FolderKanban
} from 'lucide-react';
import { mediaProgramService } from '../services/mediaProgramService';
import { campaignService } from '../services/campaignService';
import { profileService } from '../services/profileService';
import { MediaProgram, Project, UserProfile } from '../types';
import { showToast } from '../lib/toast';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';

export function MediaProgramsPage() {
  const { workspace: authWorkspace, initialized } = useAuthStore();
  const { currentWorkspace } = useDemoStore();
  const activeWorkspace = (isSupabaseConfigured ? authWorkspace : currentWorkspace);

  const [programs, setPrograms] = useState<MediaProgram[]>([]);
  const [campaigns, setCampaigns] = useState<Project[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [linkages, setLinkages] = useState<Record<string, string[]>>({}); // programId -> campaignIds

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modals state
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingProgram, setEditingProgram] = useState<MediaProgram | null>(null);
  const [isLinkModalOpen, setIsLinkModalOpen] = useState(false);
  const [selectedProgramForLink, setSelectedProgramForLink] = useState<MediaProgram | null>(null);
  
  // Confirm Dialog State
  const [confirmState, setConfirmState] = useState<{ isOpen: boolean; idToDelete: string | null }>({ isOpen: false, idToDelete: null });

  // Form fields
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [ownerId, setOwnerId] = useState('');
  const [status, setStatus] = useState('Planning');
  const [health, setHealth] = useState('On track');
  const [startDate, setStartDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [color, setColor] = useState('#6366f1');
  const [isSaving, setIsSaving] = useState(false);

  const loadData = async () => {
    if (!activeWorkspace?.id) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const [progsData, campsData, usersData] = await Promise.all([
        mediaProgramService.listPrograms(activeWorkspace.id),
        campaignService.listCampaigns(activeWorkspace.id),
        profileService.getProfiles()
      ]);

      const safeProgs = Array.isArray(progsData) ? progsData : [];
      const safeCamps = Array.isArray(campsData) ? campsData : [];
      const safeUsersList = Array.isArray(usersData) ? usersData : [];

      setCampaigns(safeCamps);
      setUsers(safeUsersList);

      // Load linkages for each program
      const linksMap: Record<string, string[]> = {};
      await Promise.all(
        safeProgs.map(async (p) => {
          const ids = await mediaProgramService.listLinkedCampaignIds(p.id);
          linksMap[p.id] = Array.isArray(ids) ? ids : [];
        })
      );
      
      setLinkages(linksMap);
      setPrograms(safeProgs);
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Failed to load Media Programs.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (initialized) {
      if (activeWorkspace?.id) {
        loadData();
      } else {
        setIsLoading(false);
      }
    }
  }, [activeWorkspace?.id, initialized]);

  const handleOpenCreate = () => {
    setEditingProgram(null);
    setName('');
    setDescription('');
    setOwnerId(users[0]?.id || '');
    setStatus('Planning');
    setHealth('On track');
    setStartDate('');
    setDueDate('');
    setColor('#6366f1');
    setIsFormOpen(true);
  };

  const handleOpenEdit = (prog: MediaProgram) => {
    setEditingProgram(prog);
    setName(prog.name);
    setDescription(prog.description || '');
    setOwnerId(prog.owner_id || '');
    setStatus(prog.status);
    setHealth(prog.health);
    setStartDate(prog.start_date || '');
    setDueDate(prog.due_date || '');
    setColor(prog.color);
    setIsFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !activeWorkspace?.id) return;

    setIsSaving(true);
    const payload = {
      workspace_id: activeWorkspace.id,
      name,
      description,
      owner_id: ownerId || null,
      status,
      health,
      start_date: startDate || null,
      due_date: dueDate || null,
      color,
    } as any;

    try {
      if (editingProgram) {
        await mediaProgramService.updateProgram(editingProgram.id, payload, activeWorkspace.id);
        showToast.success('Media Program updated successfully.');
      } else {
        await mediaProgramService.createProgram(payload);
        showToast.success('Media Program created successfully.');
      }
      setIsFormOpen(false);
      loadData();
    } catch (err: any) {
      console.error(err);
      showToast.error(err.message || 'Failed to save Media Program.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteClick = (id: string) => {
    setConfirmState({ isOpen: true, idToDelete: id });
  };

  const confirmDelete = async () => {
    const id = confirmState.idToDelete;
    if (!id || !activeWorkspace?.id) return;
    try {
      await mediaProgramService.deleteProgram(id, activeWorkspace.id);
      showToast.success('Media Program deleted successfully.');
      loadData();
    } catch (err: any) {
      console.error(err);
      showToast.error(err.message || 'Failed to delete Media Program.');
    } finally {
      setConfirmState({ isOpen: false, idToDelete: null });
    }
  };

  const handleToggleLinkCampaign = async (campaignId: string) => {
    if (!selectedProgramForLink) return;
    const currentLinks = linkages[selectedProgramForLink.id] || [];
    const isLinked = currentLinks.includes(campaignId);

    try {
      if (isLinked) {
        await mediaProgramService.unlinkCampaign(selectedProgramForLink.id, campaignId);
        showToast.success('Campaign unlinked successfully.');
      } else {
        await mediaProgramService.linkCampaign(selectedProgramForLink.id, campaignId);
        showToast.success('Campaign linked successfully.');
      }
      loadData();
    } catch (err: any) {
      console.error(err);
      showToast.error('Failed to update campaign link.');
    }
  };

  // Helper selectors
  const getOwnerName = (id?: string) => {
    if (!id) return 'No owner';
    const safeUsers = Array.isArray(users) ? users : [];
    return safeUsers.find(u => u.id === id)?.full_name || 'Unknown User';
  };

  // Calculate metrics per program
  const getProgramMetrics = (progId: string) => {
    const linkedIds = linkages[progId] || [];
    const safeCampaigns = Array.isArray(campaigns) ? campaigns : [];
    const linkedCampaigns = safeCampaigns.filter(c => linkedIds.includes(c.id));
    
    const count = linkedCampaigns.length;
    const avgProgress = count > 0 
      ? Math.round(linkedCampaigns.reduce((acc, c) => acc + (c.progress || 0), 0) / count)
      : 0;

    return { count, avgProgress };
  };

  if (isLoading) {
    return (
      <div className="h-full flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-900/50">
        <Loader2 className="w-10 h-10 animate-spin text-indigo-600 mb-4" />
        <p className="text-slate-500 text-sm font-medium">Loading Media Programs...</p>
      </div>
    );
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
    <div className="mobile-page-canvas flex-1 flex flex-col h-full bg-slate-50 dark:bg-slate-900/40 overflow-hidden">
      {/* Header */}
      <div className="page-command-bar flex-shrink-0 px-4 sm:px-6 py-4 sm:py-6 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 z-10 relative">
        <div className="page-command-title">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
            <div className="w-9 h-9 bg-indigo-600 rounded-xl flex items-center justify-center shadow-sm shadow-indigo-500/20">
              <Briefcase size={18} className="text-white" />
            </div>
            Media Programs
          </h1>
          <p className="text-slate-500 text-xs mt-1.5 ml-[46px]">
            Group and manage various media campaigns into integrated strategic programs.
          </p>
        </div>
        <button type="button" 
          onClick={handleOpenCreate}
          className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-semibold hover:bg-indigo-700 active:bg-indigo-800 transition-all flex items-center justify-center sm:justify-start gap-1.5 shadow-sm shadow-indigo-600/10 w-full sm:w-auto"
        >
          <Plus size={16} /> Create Program
        </button>
      </div>

      {/* Grid Content */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        {(Array.isArray(programs) ? programs : []).length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center p-8 text-center">
            <div className="w-16 h-16 bg-slate-100 dark:bg-slate-800 text-slate-400 rounded-2xl flex items-center justify-center mb-4">
              <Briefcase size={32} />
            </div>
            <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-2">No Media Programs</h3>
            <p className="text-slate-500 max-w-sm mb-6">Create your first media program to group and monitor your campaigns efficiently.</p>
            <button type="button" 
              onClick={handleOpenCreate}
              className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold transition-all hover:scale-105 active:scale-95 shadow-sm shadow-indigo-600/20"
            >
              Create Program
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {(Array.isArray(programs) ? programs : []).map((prog) => {
              const { count, avgProgress } = getProgramMetrics(prog.id);
              return (
                <div 
                  key={prog.id}
                  className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-800 rounded-2xl p-6 shadow-sm hover:shadow-md transition-shadow relative overflow-hidden group"
                >
                  {/* Color strip on top */}
                  <div className="absolute top-0 left-0 right-0 h-1.5" style={{ backgroundColor: prog.color }} />

                  {/* Top Bar */}
                  <div className="flex items-center justify-between mb-4">
                    <span className={`text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full ${
                      prog.health === 'On track' ? 'bg-emerald-50 text-emerald-700 border border-emerald-100' :
                      prog.health === 'At risk' ? 'bg-amber-50 text-amber-700 border border-amber-100' :
                      'bg-rose-50 text-rose-700 border border-rose-100'
                    }`}>
                      {prog.health}
                    </span>
                    <div className="flex items-center gap-1.5 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity">
                      <button type="button" 
                        onClick={() => { setSelectedProgramForLink(prog); setIsLinkModalOpen(true); }}
                        title="Link Campaigns"
                        className="p-1 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg text-slate-500 hover:text-indigo-600 transition-colors"
                      >
                        <Link2 size={15} />
                      </button>
                      <button type="button" 
                        onClick={() => handleOpenEdit(prog)}
                        className="p-1 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
                      >
                        <Edit2 size={15} />
                      </button>
                      <button type="button" 
                        onClick={() => handleDeleteClick(prog.id)}
                        className="p-1 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg text-slate-500 hover:text-rose-600 transition-colors"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>

                  {/* Title & Info */}
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white truncate mb-1">
                    {prog.name}
                  </h3>
                  <p className="text-slate-400 dark:text-slate-500 text-xs line-clamp-2 mb-4 h-8">
                    {prog.description || 'No description.'}
                  </p>

                  {/* Stats line */}
                  <div className="grid grid-cols-2 gap-4 py-3 border-y border-slate-50 dark:border-slate-700/50 mb-4 text-xs font-medium text-slate-500">
                    <div className="flex items-center gap-1.5">
                      <FolderKanban size={14} className="text-indigo-500" />
                      <span>{count} Campaigns</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Users size={14} className="text-emerald-500" />
                      <span className="truncate">{getOwnerName(prog.owner_id)}</span>
                    </div>
                  </div>

                  {/* Progress Ring / Bar */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300">
                      <span>Average Progress</span>
                      <span>{avgProgress}%</span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden">
                      <div 
                        className="h-full bg-indigo-600 transition-all duration-500"
                        style={{ width: `${avgProgress}%` }}
                      />
                    </div>
                  </div>

                  {/* Timeline Dates */}
                  <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-400 dark:text-slate-500 mt-4">
                    <Calendar size={12} />
                    <span>
                      {prog.start_date || '?'} — {prog.due_date || '?'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Form Modal */}
      {isFormOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-800 rounded-3xl max-w-[95vw] sm:max-w-md w-full p-4 sm:p-6 shadow-xl border border-slate-100 dark:border-slate-700 relative max-h-[90vh] flex flex-col">
            <button type="button" 
              onClick={() => setIsFormOpen(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X size={20} />
            </button>
            <h3 className="text-xl font-bold mb-4 text-slate-900 dark:text-white">
              {editingProgram ? 'Edit Media Program' : 'Create Media Program'}
            </h3>
            <form onSubmit={handleSave} className="space-y-4 text-sm font-medium">
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Program Name</label>
                <input 
                  type="text" 
                  value={name} 
                  onChange={e => setName(e.target.value)} 
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-1 focus:ring-indigo-500 text-slate-900 dark:text-white"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Description</label>
                <textarea 
                  value={description} 
                  onChange={e => setDescription(e.target.value)} 
                  rows={3}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-1 focus:ring-indigo-500 text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Status</label>
                  <select 
                    value={status} 
                    onChange={e => setStatus(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-1 focus:ring-indigo-500 text-slate-900 dark:text-white"
                  >
                    <option value="Planning">Planning</option>
                    <option value="Active">Active</option>
                    <option value="On Hold">On Hold</option>
                    <option value="Completed">Completed</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Health</label>
                  <select 
                    value={health} 
                    onChange={e => setHealth(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-1 focus:ring-indigo-500 text-slate-900 dark:text-white"
                  >
                    <option value="On track">On Track</option>
                    <option value="At risk">At Risk</option>
                    <option value="Off track">Off Track</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Owner</label>
                <select 
                  value={ownerId} 
                  onChange={e => setOwnerId(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-1 focus:ring-indigo-500 text-slate-900 dark:text-white"
                >
                  <option value="">Select Owner...</option>
                  {(Array.isArray(users) ? users : []).map(u => (
                    <option key={u.id} value={u.id}>{u.full_name}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Start Date</label>
                  <input 
                    type="date" 
                    value={startDate} 
                    onChange={e => setStartDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-1 focus:ring-indigo-500 text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Due Date</label>
                  <input 
                    type="date" 
                    value={dueDate} 
                    onChange={e => setDueDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-1 focus:ring-indigo-500 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Color Theme</label>
                <div className="flex items-center gap-2">
                  <input 
                    type="color" 
                    value={color} 
                    onChange={e => setColor(e.target.value)} 
                    className="w-8 h-8 rounded-lg border-0 cursor-pointer overflow-hidden p-0"
                  />
                  <span className="text-xs text-slate-500">{color}</span>
                </div>
              </div>

              <div className="pt-2">
                <button 
                  type="submit"
                  disabled={isSaving}
                  className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold transition-all hover:scale-[1.01] active:scale-95 disabled:opacity-50 disabled:scale-100 flex items-center justify-center gap-2"
                >
                  {isSaving ? <Loader2 size={16} className="animate-spin" /> : 'Save Program'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Link Campaigns Modal */}
      {isLinkModalOpen && selectedProgramForLink && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-800 rounded-3xl max-w-[95vw] sm:max-w-md w-full p-4 sm:p-6 shadow-xl border border-slate-100 dark:border-slate-700 relative flex flex-col max-h-[80vh]">
            <button type="button" 
              onClick={() => { setSelectedProgramForLink(null); setIsLinkModalOpen(false); }}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X size={20} />
            </button>
            <h3 className="text-xl font-bold mb-2 text-slate-900 dark:text-white">Link Campaigns</h3>
            <p className="text-slate-400 text-xs mb-4">Select campaigns in this workspace to include in the program <b>{selectedProgramForLink.name}</b>.</p>
            
            <div className="flex-1 overflow-y-auto divide-y divide-slate-50 dark:divide-slate-700 pr-1">
              {(Array.isArray(campaigns) ? campaigns : []).map(c => {
                const isLinked = (linkages[selectedProgramForLink.id] || []).includes(c.id);
                return (
                  <div key={c.id} className="py-3 flex items-center justify-between">
                    <div>
                      <p className="font-semibold text-slate-800 dark:text-slate-200 text-sm">{c.name}</p>
                      <p className="text-xs text-slate-500">{c.progress}% Completed</p>
                    </div>
                    <button type="button" 
                      onClick={() => handleToggleLinkCampaign(c.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                        isLinked 
                          ? 'bg-rose-50 border-rose-200 text-rose-600 hover:bg-rose-100 dark:bg-rose-950/20 dark:border-rose-900/30' 
                          : 'bg-indigo-50 border-indigo-200 text-indigo-600 hover:bg-indigo-100 dark:bg-indigo-950/20 dark:border-indigo-900/30'
                      }`}
                    >
                      {isLinked ? 'Unlink' : 'Link'}
                    </button>
                  </div>
                );
              })}
              {(Array.isArray(campaigns) ? campaigns : []).length === 0 && (
                <p className="text-slate-500 text-xs italic text-center py-6">No campaigns found in this workspace.</p>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmState.isOpen}
        title="Delete Media Program"
        description="Are you sure you want to delete this Media Program? This action cannot be undone."
        confirmLabel="Delete"
        onConfirm={confirmDelete}
        onCancel={() => setConfirmState({ isOpen: false, idToDelete: null })}
      />
    </div>
  );
}
