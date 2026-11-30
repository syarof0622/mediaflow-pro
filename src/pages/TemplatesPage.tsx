import { isSupabaseConfigured } from '../lib/supabase';
import { useDemoStore } from '../store/demoStore';
import React, { useState, useEffect } from 'react';
import { useAuthStore } from '../store/authStore';
import { useAppStore } from '../store/appStore';
import { Trash2, Plus, Edit2, Loader2, Sparkles, AlertCircle, Copy, Search, ExternalLink, X, FileText, Briefcase, ListTodo, Workflow, Tag, Eye, CheckCircle2, LayoutTemplate, Instagram, Youtube, MessageCircle, Globe, Mail, Megaphone, Camera, Smartphone, Hash, RefreshCw } from 'lucide-react';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { templateService } from '../services/templateService';
import { campaignService } from '../services/campaignService';
import { sectionService } from '../services/sectionService';
import { profileService } from '../services/profileService';
import { ContentTemplate, Project, UserProfile, Section } from '../types';
import { showToast } from '../lib/toast';

const CONTENT_TYPES = [
  'Carousel', 'Feed Post', 'Story', 'Reel', 'Short Video', 'Long Video',
  'Press Release', 'Announcement', 'Photo Documentation', 'Report',
  'Infographic', 'Article', 'Poster', 'Thumbnail', 'Campaign Checklist', 'Event Coverage'
];

const CHANNELS = [
  'Instagram', 'TikTok', 'YouTube', 'Website', 'Press Release',
  'WhatsApp Channel', 'Newsletter', 'Internal Memo', 'Event Coverage', 'LinkedIn'
];

const getChannelIcon = (channel: string) => {
  switch (channel?.toLowerCase()) {
    case 'instagram': return <Instagram size={12} />;
    case 'youtube': return <Youtube size={12} />;
    case 'tiktok': return <Smartphone size={12} />;
    case 'whatsapp channel': return <MessageCircle size={12} />;
    case 'website': return <Globe size={12} />;
    case 'newsletter': return <Mail size={12} />;
    case 'press release': return <Megaphone size={12} />;
    case 'internal memo': return <FileText size={12} />;
    case 'event coverage': return <Camera size={12} />;
    case 'linkedin': return <Hash size={12} />;
    default: return <Hash size={12} />;
  }
};

const PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'];
const TASK_STATUSES = ['Idea', 'To Do', 'In Progress', 'In Review', 'Done'];
const APPROVAL_STATUSES = ['Draft', 'Pending Review', 'Approved', 'Rejected'];

export function TemplatesPage() {
  const { workspace: authWorkspace, profile: authProfile, workspaceRole, initialized } = useAuthStore();
  const { currentWorkspace, currentUser } = useDemoStore();
  const activeWorkspace = (isSupabaseConfigured ? authWorkspace : currentWorkspace);
  const activeUser = (isSupabaseConfigured ? authProfile : currentUser);

  const isAdminOrEditor = workspaceRole === 'owner' || workspaceRole === 'admin' || workspaceRole === 'editor';

  const [templates, setTemplates] = useState<ContentTemplate[]>([]);
  const [campaigns, setCampaigns] = useState<Project[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<{ isOpen: boolean; idToDelete: string | null }>({ isOpen: false, idToDelete: null });

  // Filters
  const [search, setSearch] = useState('');
  const [channelFilter, setChannelFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [visibilityFilter, setVisibilityFilter] = useState('all');

  // Modals / Drawers
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<ContentTemplate | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [previewTemplate, setPreviewTemplate] = useState<ContentTemplate | null>(null);

  const [isUseModalOpen, setIsUseModalOpen] = useState(false);
  const [useTemplateRef, setUseTemplateRef] = useState<ContentTemplate | null>(null);

  // Form Fields
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [contentType, setContentType] = useState(CONTENT_TYPES[0]);
  const [channel, setChannel] = useState(CHANNELS[0]);
  const [isShared, setIsShared] = useState(true);
  const [defaultPriority, setDefaultPriority] = useState('Medium');
  const [defaultStatus, setDefaultStatus] = useState('Idea');
  const [defaultApprovalStatus, setDefaultApprovalStatus] = useState('Draft');
  
  const [defaultBrief, setDefaultBrief] = useState('');
  const [defaultCaptionStructure, setDefaultCaptionStructure] = useState('');
  const [defaultHashtags, setDefaultHashtags] = useState('');
  const [defaultChecklistRaw, setDefaultChecklistRaw] = useState('');
  const [requiredAssetsRaw, setRequiredAssetsRaw] = useState('');
  const [approvalStepsRaw, setApprovalStepsRaw] = useState('');
  const [defaultNotes, setDefaultNotes] = useState('');

  // Use Template Form Fields
  const [selectedCampaignId, setSelectedCampaignId] = useState('');
  const [campaignSections, setCampaignSections] = useState<Section[]>([]);
  const [selectedSectionId, setSelectedSectionId] = useState('');
  const [selectedAssigneeId, setSelectedAssigneeId] = useState('');
  const [taskDueDate, setTaskDueDate] = useState('');
  const [taskTitle, setTaskTitle] = useState('');
  const [isDeploying, setIsDeploying] = useState(false);

  const loadData = async () => {
    if (!activeWorkspace?.id) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const [tempsData, campsData, usersData] = await Promise.all([
        templateService.listContentTemplates(activeWorkspace.id),
        campaignService.listCampaigns(activeWorkspace.id),
        profileService.getProfiles()
      ]);
      setTemplates(Array.isArray(tempsData) ? tempsData : []);
      setCampaigns(Array.isArray(campsData) ? campsData : []);
      setUsers(Array.isArray(usersData) ? usersData : []);
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Failed to load templates.');
    } finally {
      setIsLoading(false);
    }
  };

  const [isImporting, setIsImporting] = useState(false);
  const handleImportDefaults = async () => {
    if (!activeWorkspace?.id || !activeUser?.id) return;
    setIsImporting(true);
    try {
      const newTemplates = await templateService.seedDefaultTemplates(activeWorkspace.id, activeUser.id);
      if (newTemplates.length === 0) {
        showToast.info('All default templates already exist in your workspace.');
      } else {
        showToast.success(`${newTemplates.length} default templates added successfully!`);
      }
      loadData();
    } catch (err: any) {
      console.error(err);
      showToast.error(err.message || 'Failed to import templates.');
    } finally {
      setIsImporting(false);
    }
  };

  useEffect(() => {
    if (initialized) {
      if (activeWorkspace?.id) loadData();
      else setIsLoading(false);
    }
  }, [activeWorkspace?.id, initialized]);

  useEffect(() => {
    if (!selectedCampaignId) {
      setCampaignSections([]);
      setSelectedSectionId('');
      return;
    }
    const loadSections = async () => {
      try {
        const sections = await sectionService.listSections(selectedCampaignId);
        setCampaignSections(sections);
        if (sections.length > 0) setSelectedSectionId(sections[0].id);
      } catch (err) {
        console.error(err);
      }
    };
    loadSections();
  }, [selectedCampaignId]);

  const handleOpenCreate = () => {
    setEditingTemplate(null);
    setName('');
    setDescription('');
    setContentType(CONTENT_TYPES[0]);
    setChannel(CHANNELS[0]);
    setIsShared(true);
    setDefaultPriority('Medium');
    setDefaultStatus('Idea');
    setDefaultApprovalStatus('Draft');
    setDefaultBrief('');
    setDefaultCaptionStructure('');
    setDefaultHashtags('');
    setDefaultChecklistRaw('');
    setRequiredAssetsRaw('');
    setApprovalStepsRaw('');
    setDefaultNotes('');
    setIsFormOpen(true);
  };

  const handleOpenEdit = (temp: ContentTemplate) => {
    setEditingTemplate(temp);
    setName(temp.name || '');
    setDescription(temp.description || '');
    setContentType(temp.content_type || CONTENT_TYPES[0]);
    setChannel(temp.channel || CHANNELS[0]);
    setIsShared(temp.is_shared !== false);

    const td = temp.template_data || {};
    setDefaultPriority(td.default_priority || 'Medium');
    setDefaultStatus(td.default_status || 'Idea');
    setDefaultApprovalStatus(td.default_approval_status || 'Draft');
    setDefaultBrief(td.default_brief || '');
    setDefaultCaptionStructure(td.default_caption_structure || '');
    setDefaultHashtags(td.default_hashtags || '');
    setDefaultChecklistRaw((td.default_checklist || []).join('\n'));
    setRequiredAssetsRaw((td.required_assets || []).join('\n'));
    setApprovalStepsRaw((td.approval_steps || []).join('\n'));
    setDefaultNotes(td.default_notes || '');

    setIsFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !activeWorkspace?.id || !activeUser?.id) return;

    setIsSaving(true);

    const parseLines = (text: string) => text.split('\n').map(l => l.trim()).filter(Boolean);

    const payload: Partial<ContentTemplate> = {
      workspace_id: activeWorkspace.id,
      created_by: activeUser.id,
      name,
      description,
      content_type: contentType,
      channel,
      is_shared: isShared,
      template_data: {
        default_priority: defaultPriority,
        default_status: defaultStatus,
        default_approval_status: defaultApprovalStatus,
        default_brief: defaultBrief,
        default_caption_structure: defaultCaptionStructure,
        default_hashtags: defaultHashtags,
        default_checklist: parseLines(defaultChecklistRaw),
        required_assets: parseLines(requiredAssetsRaw),
        approval_steps: parseLines(approvalStepsRaw),
        default_notes: defaultNotes
      }
    };

    try {
      if (editingTemplate) {
        await templateService.updateContentTemplate(editingTemplate.id, payload);
        showToast.success('Template updated successfully.');
      } else {
        await templateService.createContentTemplate(payload);
        showToast.success('Template created successfully.');
      }
      setIsFormOpen(false);
      loadData();
    } catch (err: any) {
      console.error(err);
      showToast.error(err.message || 'Failed to save template.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDuplicate = async (id: string) => {
    try {
      await templateService.duplicateTemplate(id);
      showToast.success('Template duplicated!');
      loadData();
    } catch (err: any) {
      console.error(err);
      showToast.error('Failed to duplicate template.');
    }
  };

  const handleDeleteClick = (id: string) => {
    setConfirmState({ isOpen: true, idToDelete: id });
  };

  const confirmDelete = async () => {
    const id = confirmState.idToDelete;
    if (!id || !activeWorkspace?.id) return;
    try {
      await templateService.deleteContentTemplate(id);
      showToast.success('Template deleted successfully');
      setTemplates(prev => prev.filter(t => t.id !== id));
      if (previewTemplate?.id === id) setIsPreviewOpen(false);
    } catch (err: any) {
      console.error(err);
      showToast.error(err.message || 'Failed to delete template');
    } finally {
      setConfirmState({ isOpen: false, idToDelete: null });
    }
  };

  const handleOpenUse = (temp: ContentTemplate) => {
    setUseTemplateRef(temp);
    setTaskTitle(temp.name);
    setSelectedCampaignId(campaigns[0]?.id || '');
    setSelectedAssigneeId(activeUser?.id || '');
    setTaskDueDate('');
    setIsUseModalOpen(true);
    if (isPreviewOpen) setIsPreviewOpen(false);
  };

  const handleUse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!useTemplateRef || !selectedCampaignId || !selectedSectionId || !activeWorkspace?.id || !activeUser?.id) return;

    setIsDeploying(true);
    try {
      await templateService.useTemplateToCreateTask(useTemplateRef.id, {
        campaign_id: selectedCampaignId,
        section_id: selectedSectionId,
        assignee_id: selectedAssigneeId || undefined,
        due_date: taskDueDate || undefined,
        title: taskTitle,
        workspace_id: activeWorkspace.id,
        creator_id: activeUser.id
      });
      showToast.success('Task created from template!');
      setIsUseModalOpen(false);
      setUseTemplateRef(null);
      // Let app know to refresh tasks
      document.dispatchEvent(new CustomEvent('task-created', { detail: { projectId: selectedCampaignId } }));
    } catch (err: any) {
      console.error(err);
      showToast.error('Failed to create task from template.');
    } finally {
      setIsDeploying(false);
    }
  };

  const safeTemplates = Array.isArray(templates) ? templates : [];
  const safeCampaigns = Array.isArray(campaigns) ? campaigns : [];
  const safeUsers = Array.isArray(users) ? users : [];

  const filteredTemplates = safeTemplates.filter(temp => {
    if (search && !temp.name.toLowerCase().includes(search.toLowerCase())) return false;
    if (channelFilter !== 'all' && temp.channel !== channelFilter) return false;
    if (typeFilter !== 'all' && temp.content_type !== typeFilter) return false;
    if (visibilityFilter === 'shared' && !temp.is_shared) return false;
    if (visibilityFilter === 'my' && temp.created_by !== activeUser?.id) return false;
    return true;
  });

  const getMostUsedChannel = () => {
    const counts = safeTemplates.reduce((acc, t) => {
      if (t.channel) acc[t.channel] = (acc[t.channel] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);
    const sorted = Object.entries(counts).sort((a: [string, number], b: [string, number]) => b[1] - a[1]);
    return sorted.length > 0 ? sorted[0][0] : 'None';
  };

  const uniqueTypes = new Set(safeTemplates.map(t => t.content_type).filter(Boolean)).size;

  const stats = {
    total: safeTemplates.length,
    shared: safeTemplates.filter(t => t.is_shared).length,
    my: safeTemplates.filter(t => t.created_by === activeUser?.id).length,
    topChannel: getMostUsedChannel(),
    typeCount: uniqueTypes
  };

  if (isLoading) {
    return (
      <div className="h-full flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-900/50">
        <Loader2 className="w-10 h-10 animate-spin text-indigo-600 mb-4" />
        <p className="text-slate-500 text-sm font-medium">Loading Templates...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="h-full flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-900/50 p-6 text-center">
        <AlertCircle className="w-12 h-12 text-rose-500 mb-4" />
        <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-2">Error Loading Templates</h3>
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
              <LayoutTemplate size={18} className="text-white" />
            </div>
            Content Templates
          </h1>
          <p className="text-slate-500 text-xs mt-1.5 ml-[46px]">
            Create reusable templates for captions, media tasks, campaign checklists, and publication workflows.
          </p>
        </div>
        <div className="page-command-actions flex items-center gap-2 flex-shrink-0 w-full sm:w-auto justify-between sm:justify-start">
          <button type="button" 
            onClick={loadData}
            className="flex items-center justify-center p-2.5 bg-white dark:bg-slate-800 text-slate-500 hover:text-indigo-600 border border-slate-200 dark:border-slate-700 rounded-xl transition-colors tooltip-trigger relative group"
            aria-label="Refresh"
          >
            <RefreshCw size={18} />
            <span className="absolute -top-10 left-1/2 -translate-x-1/2 bg-slate-900 text-white text-[10px] font-bold px-2 py-1 rounded opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none">Refresh</span>
          </button>
          
          {isAdminOrEditor && (
            <>
              <button type="button" 
                onClick={handleImportDefaults}
                disabled={isImporting}
                className="flex items-center justify-center p-2.5 bg-white dark:bg-slate-800 text-indigo-500 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 border border-slate-200 dark:border-slate-700 rounded-xl transition-colors tooltip-trigger relative group disabled:opacity-50"
                aria-label="Import Defaults"
              >
                {isImporting ? <Loader2 size={18} className="animate-spin" /> : <Sparkles size={18} />}
                <span className="absolute -top-10 left-1/2 -translate-x-1/2 bg-slate-900 text-white text-[10px] font-bold px-2 py-1 rounded opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none z-50">Import Defaults</span>
              </button>
              
              <button type="button" 
                onClick={handleOpenCreate}
                className="flex-1 sm:flex-none justify-center px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold flex items-center gap-2 transition-colors"
              >
                <Plus size={16} /> New Template
              </button>
            </>
          )}
        </div>
      </div>

      {/* Summary Cards */}
      <div className="mobile-stat-strip px-6 py-4 grid grid-cols-2 md:grid-cols-5 gap-4">
        <div className="p-4 rounded-xl border border-slate-100 dark:border-slate-800 flex flex-col justify-center items-center bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600">
          <span className="text-2xl font-bold">{stats.total}</span>
          <span className="text-xs font-semibold uppercase mt-1">Total Templates</span>
        </div>
        <div className="p-4 rounded-xl border border-slate-100 dark:border-slate-800 flex flex-col justify-center items-center bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600">
          <span className="text-2xl font-bold">{stats.shared}</span>
          <span className="text-xs font-semibold uppercase mt-1">Shared Templates</span>
        </div>
        <div className="p-4 rounded-xl border border-slate-100 dark:border-slate-800 flex flex-col justify-center items-center bg-blue-50 dark:bg-blue-900/20 text-blue-600">
          <span className="text-2xl font-bold">{stats.my}</span>
          <span className="text-xs font-semibold uppercase mt-1">My Templates</span>
        </div>
        <div className="p-4 rounded-xl border border-slate-100 dark:border-slate-800 flex flex-col justify-center items-center bg-amber-50 dark:bg-amber-900/20 text-amber-600">
          <span className="text-xl font-bold truncate max-w-[100px]">{stats.topChannel}</span>
          <span className="text-xs font-semibold uppercase mt-1">Top Channel</span>
        </div>
        <div className="p-4 rounded-xl border border-slate-100 dark:border-slate-800 flex flex-col justify-center items-center bg-purple-50 dark:bg-purple-900/20 text-purple-600">
          <span className="text-2xl font-bold">{stats.typeCount}</span>
          <span className="text-xs font-semibold uppercase mt-1">Template Types</span>
        </div>
      </div>

      {/* Filters */}
      <div className="mobile-filter-strip px-6 py-3 border-y border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900/50 flex flex-wrap gap-3">
        <input 
          type="text" placeholder="Search templates..." value={search} onChange={e => setSearch(e.target.value)}
          className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500"
        />
        <select value={channelFilter} onChange={e => setChannelFilter(e.target.value)} className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500">
          <option value="all">All Channels</option>
          {CHANNELS.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)} className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500">
          <option value="all">All Content Types</option>
          {CONTENT_TYPES.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <select value={visibilityFilter} onChange={e => setVisibilityFilter(e.target.value)} className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500">
          <option value="all">All Visibility</option>
          <option value="shared">Shared</option>
          <option value="my">My Templates</option>
        </select>
      </div>

      {/* Grid Content */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        {filteredTemplates.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center p-6 text-center">
            <LayoutTemplate size={48} className="text-slate-300 dark:text-slate-700 mb-4" />
            <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-2">No content templates yet</h3>
            <p className="text-slate-500 mb-6 max-w-md">Create your first template or import our default templates to speed up media production.</p>
            {isAdminOrEditor && (
              <div className="flex flex-col sm:flex-row gap-3">
                <button type="button" onClick={handleImportDefaults} disabled={isImporting} className="px-5 py-2.5 bg-white dark:bg-slate-800 text-indigo-600 border border-indigo-200 dark:border-indigo-900/50 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 rounded-xl font-semibold shadow-sm flex items-center gap-2 transition-colors disabled:opacity-50">
                  {isImporting ? <Loader2 size={18} className="animate-spin" /> : <Sparkles size={18} />} Import Default Templates
                </button>
                <button type="button" onClick={handleOpenCreate} className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 transition-colors text-white rounded-xl font-semibold shadow-sm flex items-center gap-2">
                  <Plus size={18} /> Create First Template
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredTemplates.map(temp => {
              const creator = safeUsers.find(u => u.id === temp.created_by);
              const canEdit = isAdminOrEditor || temp.created_by === activeUser?.id;

              return (
                <div key={temp.id} className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm hover:shadow-md transition-shadow relative flex flex-col group">
                  <div className="flex justify-between items-start mb-3">
                    <span className="flex items-center gap-1.5 text-[10px] uppercase font-bold text-slate-500 bg-slate-100 dark:bg-slate-900 px-2 py-0.5 rounded-full">
                      {getChannelIcon(temp.channel || '')} {temp.channel || 'General'}
                    </span>
                    {temp.is_shared ? (
                      <span className="text-[10px] bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full font-bold">Shared</span>
                    ) : (
                      <span className="text-[10px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded-full font-bold">Private</span>
                    )}
                  </div>
                  
                  <h3 className="text-base font-bold text-slate-900 dark:text-white mb-1 truncate" title={temp.name}>{temp.name}</h3>
                  <p className="text-xs text-slate-500 line-clamp-2 mb-4 h-8">{temp.description || 'No description'}</p>
                  
                  <div className="text-xs text-slate-500 mb-4 flex-1">
                    <p>Type: <strong className="text-slate-700 dark:text-slate-300">{temp.content_type || 'Unknown'}</strong></p>
                    <p className="truncate mt-1">Creator: {creator ? creator.full_name : 'Unknown creator'}</p>
                    <p className="mt-1 text-[10px]">Created: {temp.created_at ? new Date(temp.created_at).toLocaleDateString() : '-'}</p>
                  </div>

                  <div className="pt-4 border-t border-slate-100 dark:border-slate-700 flex items-center justify-between">
                    <button type="button" onClick={() => { setPreviewTemplate(temp); setIsPreviewOpen(true); }} className="text-indigo-600 hover:text-indigo-700 text-xs font-bold flex items-center gap-1">
                      <Eye size={14} /> Preview
                    </button>
                    
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={() => handleOpenUse(temp)} className="p-1.5 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded" title="Use Template">
                        <Plus size={14} />
                      </button>
                      {isAdminOrEditor && (
                        <button type="button" onClick={() => handleDuplicate(temp.id)} className="p-1.5 bg-slate-50 text-slate-600 hover:bg-slate-200 rounded" title="Duplicate">
                          <Copy size={14} />
                        </button>
                      )}
                      {canEdit && (
                        <>
                          <button type="button" onClick={() => handleOpenEdit(temp)} className="p-1.5 bg-slate-50 text-slate-600 hover:bg-slate-200 rounded" title="Edit">
                            <Edit2 size={14} />
                          </button>
                          <button type="button" onClick={() => handleDeleteClick(temp.id)} className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg" title="Delete">
                            <Trash2 size={14} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Preview Drawer */}
      {isPreviewOpen && previewTemplate && (
        <div className="absolute inset-y-0 right-0 w-[85vw] sm:max-w-md bg-white dark:bg-slate-800 shadow-2xl border-l border-slate-200 dark:border-slate-700 z-40 flex flex-col animate-in slide-in-from-right duration-200">
          <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-700 flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              Template Preview
            </h2>
            <button type="button" onClick={() => { setPreviewTemplate(null); setIsPreviewOpen(false); }} className="p-2 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-full text-slate-500">
              <X size={20} />
            </button>
          </div>
          
          <div className="flex-1 overflow-y-auto p-6 space-y-6 text-sm">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <span className="flex items-center gap-1.5 text-[10px] bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300 px-2 py-0.5 rounded font-bold uppercase">
                  {getChannelIcon(previewTemplate.channel || '')} {previewTemplate.channel}
                </span>
                <span className="text-[10px] bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-400 px-2 py-0.5 rounded font-bold uppercase">{previewTemplate.content_type}</span>
              </div>
              <h1 className="text-2xl font-bold mb-1 text-slate-900 dark:text-white">{previewTemplate.name}</h1>
              <p className="text-slate-500">{previewTemplate.description || 'No description provided.'}</p>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="bg-slate-50 dark:bg-slate-900/50 p-3 rounded-lg border border-slate-100 dark:border-slate-800">
                <p className="text-[10px] text-slate-400 font-bold uppercase mb-1">Status</p>
                <p className="font-semibold">{previewTemplate.template_data?.default_status || '-'}</p>
              </div>
              <div className="bg-slate-50 dark:bg-slate-900/50 p-3 rounded-lg border border-slate-100 dark:border-slate-800">
                <p className="text-[10px] text-slate-400 font-bold uppercase mb-1">Priority</p>
                <p className="font-semibold">{previewTemplate.template_data?.default_priority || '-'}</p>
              </div>
              <div className="bg-slate-50 dark:bg-slate-900/50 p-3 rounded-lg border border-slate-100 dark:border-slate-800">
                <p className="text-[10px] text-slate-400 font-bold uppercase mb-1">Approval</p>
                <p className="font-semibold truncate" title={previewTemplate.template_data?.default_approval_status || '-'}>{previewTemplate.template_data?.default_approval_status || '-'}</p>
              </div>
            </div>

            {previewTemplate.template_data?.default_brief && (
              <div>
                <p className="text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">Default Brief</p>
                <div className="bg-slate-50 dark:bg-slate-900 p-4 rounded-xl border border-slate-100 dark:border-slate-800 whitespace-pre-wrap">{previewTemplate.template_data.default_brief}</div>
              </div>
            )}

            {previewTemplate.template_data?.default_caption_structure && (
              <div>
                <p className="text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">Caption Structure</p>
                <pre className="bg-slate-50 dark:bg-slate-900 p-4 rounded-xl border border-slate-100 dark:border-slate-800 font-mono text-xs whitespace-pre-wrap">{previewTemplate.template_data.default_caption_structure}</pre>
              </div>
            )}

            {previewTemplate.template_data?.default_hashtags && (
              <div>
                <p className="text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">Hashtags</p>
                <p className="text-indigo-600 dark:text-indigo-400">{previewTemplate.template_data.default_hashtags}</p>
              </div>
            )}

            {previewTemplate.template_data?.default_checklist && previewTemplate.template_data.default_checklist.length > 0 && (
              <div>
                <p className="text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">Task Checklist</p>
                <ul className="space-y-2">
                  {previewTemplate.template_data.default_checklist.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2 bg-slate-50 dark:bg-slate-900 p-2.5 rounded-lg border border-slate-100 dark:border-slate-800">
                      <CheckCircle2 size={16} className="text-indigo-500 mt-0.5 shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {previewTemplate.template_data?.required_assets && previewTemplate.template_data.required_assets.length > 0 && (
              <div>
                <p className="text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">Required Assets</p>
                <ul className="list-disc pl-5 text-slate-600 dark:text-slate-300 space-y-1">
                  {previewTemplate.template_data.required_assets.map((item, idx) => <li key={idx}>{item}</li>)}
                </ul>
              </div>
            )}
            
            {previewTemplate.template_data?.approval_steps && previewTemplate.template_data.approval_steps.length > 0 && (
              <div>
                <p className="text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">Approval Steps</p>
                <ol className="list-decimal pl-5 text-slate-600 dark:text-slate-300 space-y-1">
                  {previewTemplate.template_data.approval_steps.map((item, idx) => <li key={idx}>{item}</li>)}
                </ol>
              </div>
            )}

            {previewTemplate.template_data?.default_notes && (
              <div>
                <p className="text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">Notes</p>
                <div className="bg-amber-50 dark:bg-amber-900/10 text-amber-800 dark:text-amber-500 p-4 rounded-xl border border-amber-100 dark:border-amber-900/30 whitespace-pre-wrap">{previewTemplate.template_data.default_notes}</div>
              </div>
            )}

          </div>
          
          <div className="p-6 border-t border-slate-100 dark:border-slate-700 bg-white dark:bg-slate-800">
            <button type="button" onClick={() => handleOpenUse(previewTemplate)} className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold flex items-center justify-center gap-2 shadow-md">
              <Sparkles size={16} /> Use Template
            </button>
          </div>
        </div>
      )}

      {/* Create / Edit Form Modal */}
      {isFormOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-800 rounded-3xl max-w-[95vw] sm:max-w-2xl w-full p-4 sm:p-6 shadow-xl border border-slate-100 dark:border-slate-700 max-h-[90vh] flex flex-col relative">
            <button type="button" onClick={() => setIsFormOpen(false)} className="absolute top-4 right-4 text-slate-400 hover:text-slate-600"><X size={20} /></button>
            <h3 className="text-xl font-bold mb-4">{editingTemplate ? 'Edit Template' : 'New Template'}</h3>
            <form onSubmit={handleSave} className="space-y-6 text-sm font-medium overflow-y-auto pr-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="col-span-2">
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Name</label>
                  <input type="text" value={name} onChange={e => setName(e.target.value)} className="w-full text-sm px-3 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg" required />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Description</label>
                  <textarea value={description} onChange={e => setDescription(e.target.value)} rows={2} className="w-full text-sm px-3 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg" />
                </div>
                
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Content Type</label>
                  <select value={contentType} onChange={e => setContentType(e.target.value)} className="w-full text-sm px-3 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg">
                    {CONTENT_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Channel</label>
                  <select value={channel} onChange={e => setChannel(e.target.value)} className="w-full text-sm px-3 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg">
                    {CHANNELS.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Default Status</label>
                  <select value={defaultStatus} onChange={e => setDefaultStatus(e.target.value)} className="w-full text-sm px-3 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg">
                    {TASK_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Default Priority</label>
                  <select value={defaultPriority} onChange={e => setDefaultPriority(e.target.value)} className="w-full text-sm px-3 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg">
                    {PRIORITIES.map(p => <option key={p} value={p}>{p}</option>)}
                  </select>
                </div>
                
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Default Approval Status</label>
                  <select value={defaultApprovalStatus} onChange={e => setDefaultApprovalStatus(e.target.value)} className="w-full text-sm px-3 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg">
                    {APPROVAL_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div className="flex items-center pt-5">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={isShared} onChange={e => setIsShared(e.target.checked)} className="w-4 h-4 text-indigo-600 rounded" />
                    <span>Shared with workspace members</span>
                  </label>
                </div>
              </div>

              <hr className="border-slate-100 dark:border-slate-800" />
              
              <div className="space-y-4">
                <h4 className="font-bold text-indigo-600">Template Data</h4>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Brief Acuan / Guide</label>
                  <textarea value={defaultBrief} onChange={e => setDefaultBrief(e.target.value)} rows={3} className="w-full text-sm px-3 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg" placeholder="Background, tone of voice, objective..." />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Caption Structure</label>
                  <textarea value={defaultCaptionStructure} onChange={e => setDefaultCaptionStructure(e.target.value)} rows={4} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-xs" placeholder="[Hook]&#10;[Body]&#10;[CTA]" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Default Hashtags</label>
                  <input type="text" value={defaultHashtags} onChange={e => setDefaultHashtags(e.target.value)} className="w-full text-sm px-3 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg" placeholder="#campaign #marketing" />
                </div>
                
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Checklist (1 per line)</label>
                    <textarea value={defaultChecklistRaw} onChange={e => setDefaultChecklistRaw(e.target.value)} rows={4} className="w-full text-sm px-3 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg" placeholder="Drafting&#10;Review&#10;Publishing" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Required Assets (1 per line)</label>
                    <textarea value={requiredAssetsRaw} onChange={e => setRequiredAssetsRaw(e.target.value)} rows={4} className="w-full text-sm px-3 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg" placeholder="Key Visual&#10;Logo&#10;Fonts" />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Approval Steps (1 per line)</label>
                    <textarea value={approvalStepsRaw} onChange={e => setApprovalStepsRaw(e.target.value)} rows={3} className="w-full text-sm px-3 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg" placeholder="Copywriter Review&#10;Manager Approval" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Internal Notes</label>
                    <textarea value={defaultNotes} onChange={e => setDefaultNotes(e.target.value)} rows={3} className="w-full text-sm px-3 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg" placeholder="Internal memo for creator..." />
                  </div>
                </div>
              </div>

              <div className="pt-4 mt-4 border-t border-slate-100 dark:border-slate-800">
                <button type="submit" disabled={isSaving} className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold flex items-center justify-center gap-2">
                  {isSaving ? <Loader2 size={16} className="animate-spin" /> : 'Save Template'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Use Template Modal */}
      {isUseModalOpen && useTemplateRef && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-800 rounded-3xl max-w-[95vw] sm:max-w-md w-full p-4 sm:p-6 shadow-xl border border-slate-100 dark:border-slate-700 relative max-h-[90vh] overflow-y-auto">
            <button type="button" onClick={() => { setUseTemplateRef(null); setIsUseModalOpen(false); }} className="absolute top-4 right-4 text-slate-400 hover:text-slate-600"><X size={20} /></button>
            <h3 className="text-xl font-bold mb-2 flex items-center gap-2"><Sparkles className="text-indigo-500" /> Use Template</h3>
            <p className="text-xs text-slate-500 mb-4">Create a new task based on <b>{useTemplateRef.name}</b></p>
            <form onSubmit={handleUse} className="space-y-4 text-sm font-medium mt-4">
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Task Title</label>
                <input type="text" value={taskTitle} onChange={e => setTaskTitle(e.target.value)} className="w-full text-sm px-3 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg" required />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Target Campaign</label>
                <select value={selectedCampaignId} onChange={e => setSelectedCampaignId(e.target.value)} className="w-full text-sm px-3 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg" required>
                  <option value="">Select Campaign...</option>
                  {safeCampaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Kanban Column</label>
                <select value={selectedSectionId} onChange={e => setSelectedSectionId(e.target.value)} className="w-full text-sm px-3 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg" required disabled={!selectedCampaignId}>
                  <option value="">Select Column...</option>
                  {campaignSections.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Assignee</label>
                <select value={selectedAssigneeId} onChange={e => setSelectedAssigneeId(e.target.value)} className="w-full text-sm px-3 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg">
                  <option value="">Unassigned</option>
                  {safeUsers.map(u => <option key={u.id} value={u.id}>{u.full_name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Due Date (Optional)</label>
                <input type="date" value={taskDueDate} onChange={e => setTaskDueDate(e.target.value)} className="w-full text-sm px-3 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg" />
              </div>
              <button type="submit" disabled={isDeploying || !selectedCampaignId || !selectedSectionId} className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold flex justify-center gap-2 mt-4">
                {isDeploying ? <Loader2 size={16} className="animate-spin" /> : 'Create Task'}
              </button>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmState.isOpen}
        title="Delete Template"
        description="Are you sure you want to delete this template? This action cannot be undone."
        confirmLabel="Delete"
        onConfirm={confirmDelete}
        onCancel={() => setConfirmState({ isOpen: false, idToDelete: null })}
      />
    </div>
  );
}
