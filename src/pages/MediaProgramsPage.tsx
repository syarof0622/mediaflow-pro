import { CustomSelect } from '../components/ui/CustomSelect';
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
import { MediaProgramsSkeleton } from '../components/layout/PageSkeletons';
import { PageHeader, PAGE_HEADER_BADGE_CLASS } from '../components/layout/PageShell';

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
    return <MediaProgramsSkeleton />;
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
    <div className="mobile-page-canvas flex-1 flex flex-col h-full bg-[#F8F9FB] sm:bg-white dark:bg-slate-950 overflow-hidden">
      {/* Crisp .pen Header */}
      <div className="page-command-bar flex-shrink-0 px-4 sm:px-7 pt-4 sm:pt-6 pb-3 z-10 relative">
        <PageHeader
          title="Media Programs"
          badge={<span className={PAGE_HEADER_BADGE_CLASS}>{(Array.isArray(programs) ? programs : []).length}</span>}
          subtitle="Group campaigns into strategic initiatives and track portfolio health."
          actions={
            <button type="button" 
              onClick={handleOpenCreate}
              className="min-h-11 sm:min-h-9 px-4 py-2 bg-[#18181B] hover:bg-[#27272A] dark:bg-[#7C6AF2] text-white rounded-[10px] text-[13px] font-medium transition-colors flex items-center justify-center gap-1.5 w-full sm:w-auto cursor-pointer"
            >
              <Plus size={15} /> Create Program
            </button>
          }
        />
      </div>

      {/* Grid Content */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-7 pt-2 sm:pt-3 pb-28 sm:pb-10">
        {(Array.isArray(programs) ? programs : []).length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center p-8 text-center">
            <div className="w-16 h-16 bg-slate-100 dark:bg-slate-800 text-slate-400 rounded-2xl flex items-center justify-center mb-4">
              <Briefcase size={32} />
            </div>
            <h3 className="text-[18px] font-bold text-[#14151A] dark:text-white mb-2">No Media Programs</h3>
            <p className="text-[#666D7C] text-[13px] max-w-sm mb-6">Create your first media program to group and monitor your campaigns efficiently.</p>
            <button type="button" 
              onClick={handleOpenCreate}
              className="px-5 py-2.5 bg-[#18181B] hover:bg-[#27272A] text-white rounded-xl font-semibold transition-all hover:scale-105 active:scale-95 shadow-sm shadow-none"
            >
              Create Program
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {(Array.isArray(programs) ? programs : []).map((prog) => {
              const { count, avgProgress } = getProgramMetrics(prog.id);
              const accent = prog.color || '#7C6AF2';
              return (
                <div 
                  key={prog.id}
                  className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-5 hover:border-[#D4D6DC] transition-colors relative flex flex-col justify-between group"
                >
                  <div>
                    {/* Top Bar matching NM4KD: Square colored icon badge + status pill */}
                    <div className="flex items-center justify-between mb-3.5">
                      <div className="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0" style={{ backgroundColor: accent }}>
                        <FolderKanban size={17} />
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                          prog.health === 'On track' ? 'bg-[#DCFCE7] text-[#16A34A]' :
                          prog.health === 'At risk' ? 'bg-[#FFEDD5] text-[#EA580C]' :
                          'bg-[#FEE2E2] text-[#DC2626]'
                        }`}>
                          {prog.health}
                        </span>
                        <div className="flex items-center gap-0.5 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity">
                          <button type="button" 
                            onClick={() => { setSelectedProgramForLink(prog); setIsLinkModalOpen(true); }}
                            title="Link Campaigns"
                            className="p-1.5 hover:bg-[#F4F5F7] rounded-lg text-[#666D7C] hover:text-[#7C6AF2] transition-colors cursor-pointer"
                          >
                            <Link2 size={14} />
                          </button>
                          <button type="button" 
                            onClick={() => handleOpenEdit(prog)}
                            className="p-1.5 hover:bg-[#F4F5F7] rounded-lg text-[#666D7C] hover:text-[#14151A] transition-colors cursor-pointer"
                          >
                            <Edit2 size={14} />
                          </button>
                          <button type="button" 
                            onClick={() => handleDeleteClick(prog.id)}
                            className="p-1.5 hover:bg-[#FEE2E2] rounded-lg text-[#666D7C] hover:text-[#DC2626] transition-colors cursor-pointer"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Title & Info */}
                    <h3 className="text-[16px] font-bold text-[#14151A] dark:text-white truncate mb-1">
                      {prog.name}
                    </h3>
                    <p className="text-[#666D7C] dark:text-slate-400 text-[12.5px] line-clamp-2 mb-5 min-h-[36px]">
                      {prog.description || 'Cross-campaign editorial program and strategic deliverables.'}
                    </p>
                  </div>

                  {/* Progress Bar matching NM4KD */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#666D7C]">
                      <span className="truncate min-w-0">{count} Campaigns • {getOwnerName(prog.owner_id)}</span>
                      <span className="font-bold text-[#14151A] dark:text-white tabular-nums shrink-0">{avgProgress}%</span>
                    </div>
                    <div className="w-full h-1.5 bg-[#F4F5F7] dark:bg-slate-800 rounded-full overflow-hidden">
                      <div 
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${avgProgress}%`, backgroundColor: accent }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Linked Campaigns Table matching NM4KD */}
        {programs.length > 0 && campaigns.length > 0 && (
          <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl overflow-hidden mt-5">
            <div className="px-5 py-3 bg-[#FAFAFB] dark:bg-slate-900/50 border-b border-[#EAECEF] dark:border-slate-800 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#949BA8]">
              <span>Linked Campaigns</span>
              <span>Program • Status • Progress</span>
            </div>
            <div className="divide-y divide-[#EAECEF] dark:divide-slate-800">
              {campaigns.slice(0, 6).map(camp => {
                const prog = programs.find(p => p.id === (camp as any).program_id);
                return (
                  <div key={camp.id} className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-4 hover:bg-[#F8F9FB]">
                    <span className="text-[13.5px] font-semibold text-[#14151A] dark:text-white truncate">{camp.name}</span>
                    <span className="text-xs text-[#666D7C] truncate sm:shrink-0">
                      {prog ? prog.name : 'Unassigned'} • {camp.status} • {camp.progress || 0}%
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Form Modal */}
      {isFormOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-900 rounded-[16px] max-w-[95vw] sm:max-w-md w-full p-5 sm:p-6 shadow-[0_12px_36px_rgba(20,21,26,0.12)] border border-[#EAECEF] dark:border-slate-800 relative max-h-[90dvh] flex flex-col overflow-hidden">
            <button type="button" 
              onClick={() => setIsFormOpen(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X size={20} />
            </button>
            <h3 className="text-[16px] font-bold mb-4 text-[#14151A] dark:text-white shrink-0 pr-8">
              {editingProgram ? 'Edit Media Program' : 'Create Media Program'}
            </h3>
            <form onSubmit={handleSave} className="space-y-4 text-sm font-medium overflow-y-auto flex-1 min-h-0 pr-1">
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Program Name</label>
                <input 
                  type="text" 
                  value={name} 
                  onChange={e => setName(e.target.value)} 
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-1 focus:ring-[#7C6AF2] text-slate-900 dark:text-white"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Description</label>
                <textarea 
                  value={description} 
                  onChange={e => setDescription(e.target.value)} 
                  rows={3}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-1 focus:ring-[#7C6AF2] text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Status</label>
                  <CustomSelect 
                    value={status} 
                    onChange={e => setStatus(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-1 focus:ring-[#7C6AF2] text-slate-900 dark:text-white"
                  >
                    <option value="Planning">Planning</option>
                    <option value="Active">Active</option>
                    <option value="On Hold">On Hold</option>
                    <option value="Completed">Completed</option>
                  </CustomSelect>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Health</label>
                  <CustomSelect 
                    value={health} 
                    onChange={e => setHealth(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-1 focus:ring-[#7C6AF2] text-slate-900 dark:text-white"
                  >
                    <option value="On track">On Track</option>
                    <option value="At risk">At Risk</option>
                    <option value="Off track">Off Track</option>
                  </CustomSelect>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Owner</label>
                <CustomSelect 
                  value={ownerId} 
                  onChange={e => setOwnerId(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-1 focus:ring-[#7C6AF2] text-slate-900 dark:text-white"
                >
                  <option value="">Select Owner...</option>
                  {(Array.isArray(users) ? users : []).map(u => (
                    <option key={u.id} value={u.id}>{u.full_name}</option>
                  ))}
                </CustomSelect>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Start Date</label>
                  <input 
                    type="date" 
                    value={startDate} 
                    onChange={e => setStartDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-1 focus:ring-[#7C6AF2] text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Due Date</label>
                  <input 
                    type="date" 
                    value={dueDate} 
                    onChange={e => setDueDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-1 focus:ring-[#7C6AF2] text-slate-900 dark:text-white"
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

              <div className="sticky bottom-0 bg-white dark:bg-slate-900 pt-3 pb-1 -mb-1">
                <button 
                  type="submit"
                  disabled={isSaving}
                  className="w-full py-3 bg-[#18181B] hover:bg-[#27272A] text-white rounded-xl font-semibold transition-all hover:scale-[1.01] active:scale-95 disabled:opacity-50 disabled:scale-100 flex items-center justify-center gap-2"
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
          <div className="bg-white dark:bg-slate-800 rounded-3xl max-w-[95vw] sm:max-w-md w-full p-4 sm:p-6 shadow-xl border border-slate-100 dark:border-slate-700 relative flex flex-col max-h-[80dvh]">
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
                  <div key={c.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-slate-800 dark:text-slate-200 text-sm truncate">{c.name}</p>
                      <p className="text-xs text-slate-500">{c.progress}% Completed</p>
                    </div>
                    <button type="button" 
                      onClick={() => handleToggleLinkCampaign(c.id)}
                      className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                        isLinked 
                          ? 'bg-rose-50 border-rose-200 text-rose-600 hover:bg-rose-100 dark:bg-rose-950/20 dark:border-rose-900/30' 
                          : 'bg-[#F4F1FE] border-[#E5DEFC] text-[#7C6AF2] hover:bg-[#ECE8FD] dark:bg-indigo-950/20 dark:border-indigo-900/30'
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
