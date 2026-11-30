import { isSupabaseConfigured } from '../lib/supabase';
import { useDemoStore } from '../store/demoStore';
import React, { useState, useEffect, FormEvent } from 'react';
import { useAuthStore } from '../store/authStore';
import { useAppStore } from '../store/appStore';
import { useNavigate, useLocation } from 'react-router-dom';
import { Plus, FolderKanban, Edit2, Trash2, X, AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { campaignService } from '../services/campaignService';
import { Project } from '../types';
import { showToast } from '../lib/toast';
import { CampaignsSkeleton } from '../components/layout/LoadingSkeleton';

export function ProjectListPage() {
  const { workspace: authWorkspace, profile } = useAuthStore();
  const { currentWorkspace: mockWorkspace } = useDemoStore();
  const workspace = (isSupabaseConfigured ? authWorkspace : mockWorkspace);
  const navigate = useNavigate();
  const location = useLocation();

  const [campaigns, setCampaigns] = useState<Project[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [isModalOpen, setModalOpen] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState<Project | null>(null);
  const [campaignToDelete, setCampaignToDelete] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Form State
  const [formData, setFormData] = useState<Partial<Project>>({
    name: '',
    description: '',
    status: 'Planning',
    health: 'On track',
    privacy: 'Team only',
    progress: 0,
    color: '#6366f1',
    start_date: '',
    due_date: '',
  });

  const fetchCampaigns = async () => {
    if (!workspace?.id) return;
    setIsLoading(true);
    setError(null);
    try {
      const data = await campaignService.listCampaigns(workspace.id);
      setCampaigns(data);
    } catch (err: any) {
      console.error(err);
      setError('Failed to load campaigns.');
      showToast.error('Error loading campaigns');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchCampaigns();
  }, [workspace?.id]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('create') === 'true') {
      openCreateModal();
      // Remove query param without reloading
      navigate('/projects', { replace: true });
    }
  }, [location.search, navigate]);

  const openCreateModal = () => {
    setFormData({
      name: '',
      description: '',
      status: 'Planning',
      health: 'On track',
      privacy: 'Team only',
      progress: 0,
      color: '#6366f1',
      start_date: '',
      due_date: '',
    });
    setEditingCampaign(null);
    setModalOpen(true);
  };

  const openEditModal = (e: React.MouseEvent, campaign: Project) => {
    e.stopPropagation();
    setFormData({
      ...campaign,
      start_date: campaign.start_date ? campaign.start_date.substring(0, 10) : '',
      due_date: campaign.due_date ? campaign.due_date.substring(0, 10) : '',
    });
    setEditingCampaign(campaign);
    setModalOpen(true);
  };

  const handleDelete = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setCampaignToDelete(id);
  };

  const confirmDeleteCampaign = async () => {
    if (!campaignToDelete) return;
    try {
      await campaignService.deleteCampaign(campaignToDelete);
      showToast.success('Campaign deleted successfully');
      setCampaignToDelete(null);
      fetchCampaigns();
    } catch (err) {
      console.error(err);
      showToast.error('Error deleting campaign');
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!workspace?.id) {
      showToast.error('No active workspace found. Please refresh the page.');
      return;
    }

    setIsSaving(true);
    try {
      if (editingCampaign) {
        await campaignService.updateCampaign(editingCampaign.id, formData);
        showToast.success('Campaign updated successfully');
      } else {
        await campaignService.createCampaign({
          ...formData,
          workspace_id: workspace.id,
          owner_id: profile?.id, // Ensure owner is set
        });
        showToast.success('Campaign created successfully');
      }
      setModalOpen(false);
      fetchCampaigns();
    } catch (err: any) {
      console.error('Save Campaign Error:', err);
      if (err.message?.includes('row-level security') || err.code === '42501') {
        showToast.error('Permission denied. Please ensure your workspace is fully set up.');
      } else {
        showToast.error(`Error ${editingCampaign ? 'updating' : 'creating'} campaign`);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const statusOptions = ['Planning', 'In Progress', 'In Review', 'Approved', 'Scheduled', 'Published', 'Archived'];
  const healthOptions = ['On track', 'At risk', 'Off track'];
  const privacyOptions = ['Workspace', 'Team only', 'Private'];

  if (isLoading) {
    return (
      <div className="mobile-page-canvas flex-1 flex flex-col h-full bg-slate-50 dark:bg-slate-900/40 overflow-hidden">
        <div className="flex-shrink-0 px-4 sm:px-6 py-4 sm:py-6 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex flex-row items-center justify-end sm:justify-between gap-4">
            <div className="hidden sm:block">
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
                <div className="w-9 h-9 bg-indigo-600 rounded-xl flex items-center justify-center shadow-sm shadow-indigo-500/20">
                  <FolderKanban size={18} className="text-white" />
                </div>
                Campaigns
              </h1>
              <p className="text-slate-500 text-xs mt-1.5 ml-[46px]">
                Manage all your campaigns and projects in one place to monitor team progress.
              </p>
            </div>
            <button type="button" disabled className="px-4 py-2.5 bg-indigo-600/50 text-white rounded-xl text-sm font-semibold flex items-center justify-center sm:justify-start gap-1.5 cursor-not-allowed opacity-60 w-full sm:w-auto">
              <Plus size={16} /> New Campaign
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6">
          <CampaignsSkeleton />
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="mobile-page-canvas flex-1 flex flex-col h-full bg-slate-50 dark:bg-slate-900/40 overflow-hidden relative">
        {/* Header */}
        <div className="page-command-bar flex-shrink-0 px-4 sm:px-6 py-4 sm:py-6 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 z-10 relative">
          <div className="page-command-title">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
              <div className="w-9 h-9 bg-indigo-600 rounded-xl flex items-center justify-center shadow-sm shadow-indigo-500/20">
                <FolderKanban size={18} className="text-white" />
              </div>
              Campaigns
            </h1>
            <p className="text-slate-500 dark:text-slate-400 text-xs mt-1.5 ml-[46px]">
              Manage all your campaigns and projects in one place to monitor team progress.
            </p>
          </div>
          <div className="page-command-actions flex items-center gap-2 flex-shrink-0 w-full sm:w-auto justify-between sm:justify-start">
            <button type="button"
              onClick={openCreateModal}
              className="flex-1 sm:flex-none justify-center px-5 py-2.5 bg-indigo-600 text-white rounded-xl text-sm font-bold hover:bg-indigo-700 active:bg-indigo-800 transition-all flex items-center gap-2 shadow-sm shadow-indigo-600/15"
            >
              <Plus size={16} /> New Campaign
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 pb-24">
      {error ? (
        <div className="bg-rose-50 text-rose-600 p-4 rounded-xl flex items-center gap-3">
          <AlertCircle size={20} />
          <p className="font-medium">{error}</p>
          <button type="button" onClick={fetchCampaigns} className="ml-auto underline text-sm hover:text-rose-800">Retry</button>
        </div>
      ) : (
        <div>
          {campaigns.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center py-20">
              <div className="w-16 h-16 bg-slate-100 dark:bg-slate-800 rounded-2xl flex items-center justify-center text-slate-400 mb-4">
                <FolderKanban size={32} />
              </div>
              <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-2">No campaigns found</h3>
              <p className="text-slate-500 mb-6 max-w-sm">You haven't created any campaigns yet. Create your first campaign to start organizing your work.</p>
              <button type="button"
                onClick={openCreateModal}
                className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-sm font-semibold hover:bg-indigo-700 transition-colors shadow-sm"
              >
                Create Campaign
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
              {campaigns.map((campaign) => (
                <div
                  key={campaign.id}
                  onClick={() => navigate(`/projects/${campaign.id}`)}
                  className="mobile-record-card border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 bg-white dark:bg-slate-900 hover:shadow-xl hover:border-indigo-100 dark:hover:border-slate-700 transition-all group relative cursor-pointer flex flex-col h-full"
                >
                  <div className="flex items-start justify-between mb-4">
                    <div
                      className="w-12 h-12 rounded-xl flex items-center justify-center text-white font-bold text-xl shadow-inner shrink-0"
                      style={{ backgroundColor: campaign.color || '#6366f1' }}
                    >
                      {campaign.name.charAt(0)}
                    </div>

                    <div className="flex gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                      <button type="button"
                        onClick={(e) => openEditModal(e, campaign)}
                        className="w-10 h-10 sm:w-auto sm:h-auto sm:p-1.5 flex items-center justify-center text-slate-400 hover:text-indigo-600 bg-slate-50 hover:bg-indigo-50 rounded-xl sm:rounded-lg"
                        aria-label={`Edit ${campaign.name}`}
                      >
                        <Edit2 size={14} />
                      </button>
                      <button type="button"
                        onClick={(e) => handleDelete(e, campaign.id)}
                        className="w-10 h-10 sm:w-auto sm:h-auto sm:p-1.5 flex items-center justify-center text-slate-400 hover:text-rose-600 bg-slate-50 hover:bg-rose-50 rounded-xl sm:rounded-lg"
                        aria-label={`Delete ${campaign.name}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-1 leading-tight line-clamp-1">
                    {campaign.name}
                  </h3>
                  {campaign.description && (
                    <p className="text-xs text-slate-500 line-clamp-2 mb-3 h-8">{campaign.description}</p>
                  )}
                  
                  <div className="mt-auto pt-4 space-y-3">
                    <div className="flex items-center gap-2 text-sm text-slate-500 font-medium flex-wrap">
                      <span className="flex items-center gap-1.5 px-2 py-0.5 bg-slate-100 dark:bg-slate-800 rounded text-xs">
                        <FolderKanban size={12} /> {campaign.status}
                      </span>
                      <span className={`px-2 py-0.5 rounded text-xs ${
                        campaign.health === 'On track' ? 'bg-emerald-100 text-emerald-700' :
                        campaign.health === 'At risk' ? 'bg-amber-100 text-amber-700' :
                        'bg-rose-100 text-rose-700'
                      }`}>
                        {campaign.health}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                      <div className="flex items-center gap-3">
                        <span>{campaign.progress || 0}% Complete</span>
                        <div className="flex items-center gap-1 opacity-75" title="Tasks in campaign">
                          <CheckCircle2 size={12} />
                          <span>0</span>
                        </div>
                      </div>
                      {campaign.due_date && <span>Due: {new Date(campaign.due_date).toLocaleDateString()}</span>}
                    </div>
                    
                    <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-1.5 mt-1 overflow-hidden">
                      <div 
                        className="h-full rounded-full" 
                        style={{ width: `${campaign.progress || 0}%`, backgroundColor: campaign.color || '#6366f1' }}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
        </div>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white dark:bg-slate-900 rounded-t-[1.75rem] sm:rounded-2xl w-full max-w-full sm:max-w-lg md:max-w-2xl shadow-2xl shrink-0 border border-slate-200 dark:border-slate-800 flex flex-col max-h-[92dvh] sm:max-h-[90vh]">
            <div className="flex items-center justify-between p-4 sm:p-6 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-xl font-bold dark:text-white">{editingCampaign ? 'Edit Campaign' : 'New Campaign'}</h2>
              <button type="button" disabled={isSaving} onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 p-1 rounded-lg">
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="md:col-span-2">
                  <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Campaign Name</label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    placeholder="e.g. Q3 Summer Launch"
                    required
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Description</label>
                  <textarea
                    value={formData.description || ''}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 min-h-[80px] resize-none"
                    placeholder="Campaign goals and details..."
                  />
                </div>
                
                <div>
                  <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Status</label>
                  <select 
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    {statusOptions.map(o => <option key={o} value={o}>{o}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Health</label>
                  <select 
                    value={formData.health}
                    onChange={(e) => setFormData({ ...formData, health: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                     {healthOptions.map(o => <option key={o} value={o}>{o}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Privacy</label>
                  <select 
                    value={formData.privacy}
                    onChange={(e) => setFormData({ ...formData, privacy: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                     {privacyOptions.map(o => <option key={o} value={o}>{o}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Progress (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={formData.progress}
                    onChange={(e) => setFormData({ ...formData, progress: parseInt(e.target.value) || 0 })}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Start Date</label>
                  <input
                    type="date"
                    value={formData.start_date || ''}
                    onChange={(e) => setFormData({ ...formData, start_date: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Due Date</label>
                  <input
                    type="date"
                    value={formData.due_date || ''}
                    onChange={(e) => setFormData({ ...formData, due_date: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-2">Color Theme</label>
                  <div className="flex gap-2 flex-wrap">
                    {['#6366f1', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#06b6d4', '#14b8a6', '#f43f5e', '#64748b'].map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setFormData({ ...formData, color: c })}
                        className={`w-8 h-8 rounded-full flex items-center justify-center border-2 transition-transform hover:scale-110 ${
                          formData.color === c ? 'border-slate-900 dark:border-white scale-110 shadow-sm' : 'border-transparent shadow-sm'
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className="pt-6 mt-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-3 sticky bottom-0 bg-white dark:bg-slate-900 py-4">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-6 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors flex items-center gap-2"
                >
                  {isSaving && <Loader2 size={16} className="animate-spin" />}
                  {editingCampaign ? 'Save Changes' : 'Create Campaign'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {campaignToDelete && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-slate-800 rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden py-6 px-6 relative">
            <div className="w-12 h-12 bg-rose-100 dark:bg-rose-900/30 text-rose-600 rounded-full flex items-center justify-center mb-4">
              <AlertCircle size={24} />
            </div>
            <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-2">Delete Campaign?</h3>
            <p className="text-slate-500 mb-6 text-sm leading-relaxed">
              Are you sure you want to delete this campaign? All tasks inside will be permanently deleted. This action cannot be undone.
            </p>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setCampaignToDelete(null)}
                className="px-4 py-2 font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700 rounded-xl transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeleteCampaign}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-semibold rounded-xl transition-colors"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
