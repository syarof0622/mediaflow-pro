import { isSupabaseConfigured } from '../lib/supabase';
import { useDemoStore } from '../store/demoStore';
import React, { useState, useEffect } from 'react';
import { useAuthStore } from '../store/authStore';
import { useAppStore } from '../store/appStore';
import { 
  Plus, ClipboardList, Clock, 
  Trash2, Edit2, Loader2, X, Sparkles,
  ArrowRight, CheckSquare, Filter, Eye, CheckCircle2, XCircle, RefreshCw
} from 'lucide-react';
import { creativeRequestService } from '../services/creativeRequestService';
import { campaignService } from '../services/campaignService';
import { sectionService } from '../services/sectionService';
import { profileService } from '../services/profileService';
import { CreativeRequest, Project, UserProfile, Section } from '../types';
import { showToast } from '../lib/toast';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { PageGridSkeleton } from '../components/layout/LoadingSkeleton';

const REQUEST_TYPES = [
  'Graphic Design', 'Caption Writing', 'Video Editing', 'Photo Documentation',
  'Press Release', 'Social Media Post', 'Campaign Brief', 'Report Design',
  'Thumbnail Design', 'Event Coverage', 'Publication Material', 'Infographic', 'Article Writing'
];

const CHANNELS = [
  'Instagram', 'TikTok', 'YouTube', 'Website', 'Press Release',
  'WhatsApp Channel', 'Newsletter', 'Internal Memo', 'Event Coverage'
];

const PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'];
const STATUSES = ['Submitted', 'Reviewed', 'Accepted', 'Rejected', 'Converted to Task', 'Completed'];

export function CreativeRequestsPage() {
  const { workspace: authWorkspace, profile: authProfile, workspaceRole, initialized } = useAuthStore();
  const { currentWorkspace, currentUser } = useDemoStore();
  const activeWorkspace = (isSupabaseConfigured ? authWorkspace : currentWorkspace);
  const activeUser = (isSupabaseConfigured ? authProfile : currentUser);

  const isAdminOrEditor = workspaceRole === 'owner' || workspaceRole === 'admin' || workspaceRole === 'editor';

  const [requests, setRequests] = useState<CreativeRequest[]>([]);
  const [campaigns, setCampaigns] = useState<Project[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [channelFilter, setChannelFilter] = useState('all');
  const [campaignFilter, setCampaignFilter] = useState('all');
  const [requestedByMe, setRequestedByMe] = useState(false);

  // Form State
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingRequest, setEditingRequest] = useState<CreativeRequest | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [requestType, setRequestType] = useState(REQUEST_TYPES[0]);
  const [campaignId, setCampaignId] = useState('');
  const [priority, setPriority] = useState('Medium');
  const [channel, setChannel] = useState(CHANNELS[0]);
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');

  // Conversion Modal
  const [isConvertOpen, setIsConvertOpen] = useState(false);
  const [convertingRequest, setConvertingRequest] = useState<CreativeRequest | null>(null);
  const [selectedCampaignId, setSelectedCampaignId] = useState('');
  const [campaignSections, setCampaignSections] = useState<Section[]>([]);
  const [selectedSectionId, setSelectedSectionId] = useState('');
  const [selectedAssigneeId, setSelectedAssigneeId] = useState('');
  const [isConverting, setIsConverting] = useState(false);

  // Detail Drawer
  const [detailRequest, setDetailRequest] = useState<CreativeRequest | null>(null);

  // Confirm Dialog State
  const [confirmState, setConfirmState] = useState<{ isOpen: boolean; idToDelete: string | null }>({ isOpen: false, idToDelete: null });

  const loadData = async () => {
    if (!activeWorkspace?.id) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const [reqData, campsData, usersData] = await Promise.all([
        creativeRequestService.listRequests(activeWorkspace.id),
        campaignService.listCampaigns(activeWorkspace.id),
        profileService.getProfiles()
      ]);
      setRequests(Array.isArray(reqData) ? reqData : []);
      setCampaigns(Array.isArray(campsData) ? campsData : []);
      setUsers(Array.isArray(usersData) ? usersData : []);
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Failed to load requests');
    } finally {
      setIsLoading(false);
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
    setEditingRequest(null);
    setTitle('');
    setDescription('');
    setRequestType(REQUEST_TYPES[0]);
    setCampaignId('');
    setPriority('Medium');
    setChannel(CHANNELS[0]);
    setDueDate('');
    setNotes('');
    setIsFormOpen(true);
  };

  const handleOpenEdit = (req: CreativeRequest) => {
    setEditingRequest(req);
    setTitle(req.title);
    setDescription(req.description || '');
    setRequestType(req.request_type || REQUEST_TYPES[0]);
    setCampaignId(req.campaign_id || '');
    setPriority(req.priority || 'Medium');
    setChannel(req.channel || CHANNELS[0]);
    setDueDate(req.due_date || '');
    setNotes(req.notes || '');
    setIsFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !activeWorkspace?.id || !activeUser?.id) return;

    setIsSaving(true);
    const payload: Partial<CreativeRequest> = {
      workspace_id: activeWorkspace.id,
      title,
      description,
      request_type: requestType,
      campaign_id: campaignId || undefined,
      priority,
      channel,
      due_date: dueDate || undefined,
      notes,
      requested_by: activeUser.id,
      requester_name: activeUser.full_name,
      requester_email: activeUser.email,
      status: editingRequest ? editingRequest.status : 'Submitted'
    };

    try {
      if (editingRequest) {
        await creativeRequestService.updateRequest(editingRequest.id, payload, activeWorkspace.id);
        showToast.success('Request updated');
      } else {
        await creativeRequestService.createRequest(payload);
        showToast.success('Request submitted');
      }
      setIsFormOpen(false);
      loadData();
    } catch (err: any) {
      console.error(err);
      showToast.error('Failed to save request');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteRequestClick = (id: string) => {
    setConfirmState({ isOpen: true, idToDelete: id });
  };

  const confirmDelete = async () => {
    const id = confirmState.idToDelete;
    if (!id || !activeWorkspace?.id) return;
    try {
      await creativeRequestService.deleteRequest(id, activeWorkspace.id);
      showToast.success('Request deleted');
      setDetailRequest(null);
      loadData();
    } catch (err: any) {
      console.error(err);
      showToast.error('Failed to delete request');
    } finally {
      setConfirmState({ isOpen: false, idToDelete: null });
    }
  };

  const updateStatus = async (id: string, newStatus: string) => {
    if (!activeWorkspace?.id) return;
    try {
      await creativeRequestService.updateRequest(id, { status: newStatus }, activeWorkspace.id);
      showToast.success(`Marked as ${newStatus}`);
      if (detailRequest?.id === id) setDetailRequest({ ...detailRequest, status: newStatus });
      loadData();
    } catch (err) {
      console.error(err);
      showToast.error('Failed to update status');
    }
  };

  const handleOpenConvert = (req: CreativeRequest) => {
    setConvertingRequest(req);
    setSelectedCampaignId(req.campaign_id || campaigns[0]?.id || '');
    setSelectedAssigneeId('');
    setIsConvertOpen(true);
  };

  const handleConvert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!convertingRequest || !selectedCampaignId || !selectedSectionId) return;

    setIsConverting(true);
    try {
      await creativeRequestService.convertToTask(
        convertingRequest,
        selectedCampaignId,
        selectedSectionId,
        selectedAssigneeId || undefined,
        activeUser?.id
      );
      showToast.success('Request converted to task!');
      setIsConvertOpen(false);
      setConvertingRequest(null);
      if (detailRequest?.id === convertingRequest.id) setDetailRequest(null);
      loadData();
    } catch (err: any) {
      console.error(err);
      showToast.error('Failed to convert request');
    } finally {
      setIsConverting(false);
    }
  };

  // Safe defaults
  const safeRequests = Array.isArray(requests) ? requests : [];
  const safeCampaigns = Array.isArray(campaigns) ? campaigns : [];
  const safeUsers = Array.isArray(users) ? users : [];

  const filteredRequests = safeRequests.filter(req => {
    if (search && !req.title.toLowerCase().includes(search.toLowerCase())) return false;
    if (typeFilter !== 'all' && req.request_type !== typeFilter) return false;
    if (statusFilter !== 'all' && req.status !== statusFilter) return false;
    if (priorityFilter !== 'all' && req.priority !== priorityFilter) return false;
    if (channelFilter !== 'all' && req.channel !== channelFilter) return false;
    if (campaignFilter !== 'all' && req.campaign_id !== campaignFilter) return false;
    if (requestedByMe && req.requested_by !== activeUser?.id) return false;
    return true;
  });

  const stats = {
    total: safeRequests.length,
    submitted: safeRequests.filter(r => r.status === 'Submitted').length,
    reviewed: safeRequests.filter(r => r.status === 'Reviewed').length,
    converted: safeRequests.filter(r => r.status === 'Converted to Task').length,
    completed: safeRequests.filter(r => r.status === 'Completed').length,
    urgent: safeRequests.filter(r => r.priority === 'Urgent').length
  };

  if (isLoading) {
    return (
      <div className="mobile-page-canvas flex-1 flex flex-col h-full bg-slate-50 dark:bg-slate-900/40 overflow-hidden relative">
        <div className="page-command-bar flex-shrink-0 px-4 sm:px-6 py-4 sm:py-6 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 z-10 relative">
          <div className="page-command-title">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
              <div className="w-9 h-9 bg-indigo-600 rounded-xl flex items-center justify-center shadow-sm shadow-indigo-500/20">
                <ClipboardList size={18} className="text-white" />
              </div>
              Creative Requests
            </h1>
            <p className="text-slate-500 dark:text-slate-400 text-xs mt-1.5 ml-[46px]">
              Collect, review, and convert media production requests into actionable content tasks.
            </p>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <PageGridSkeleton cards={6} />
        </div>
      </div>
    );
  }
  if (error) return <div className="flex-1 flex items-center justify-center p-8 text-rose-500 text-center bg-slate-50 dark:bg-slate-900/40">{error}</div>;

  return (
    <div className="mobile-page-canvas flex-1 flex flex-col h-full bg-slate-50 dark:bg-slate-900/40 overflow-hidden relative">
      {/* Header */}
      <div className="page-command-bar flex-shrink-0 px-4 sm:px-6 py-4 sm:py-6 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 z-10 relative">
        <div className="page-command-title">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
            <div className="w-9 h-9 bg-indigo-600 rounded-xl flex items-center justify-center shadow-sm shadow-indigo-500/20">
              <ClipboardList size={18} className="text-white" />
            </div>
            Creative Requests
          </h1>
          <p className="text-slate-500 dark:text-slate-400 text-xs mt-1.5 ml-[46px]">
            Collect, review, and convert media production requests into actionable content tasks.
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
          
          <button type="button" 
            onClick={handleOpenCreate}
            className="flex-1 sm:flex-none justify-center px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold flex items-center gap-2 transition-colors"
          >
            <Plus size={16} /> New Request
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="mobile-stat-strip px-6 py-4 grid grid-cols-2 md:grid-cols-6 gap-4">
        {[
          { label: 'Total Requests', value: stats.total, color: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-900/20' },
          { label: 'Submitted', value: stats.submitted, color: 'text-blue-600 bg-blue-50 dark:bg-blue-900/20' },
          { label: 'Reviewed', value: stats.reviewed, color: 'text-amber-600 bg-amber-50 dark:bg-amber-900/20' },
          { label: 'Converted', value: stats.converted, color: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-900/20' },
          { label: 'Completed', value: stats.completed, color: 'text-purple-600 bg-purple-50 dark:bg-purple-900/20' },
          { label: 'Urgent', value: stats.urgent, color: 'text-rose-600 bg-rose-50 dark:bg-rose-900/20' }
        ].map(stat => (
          <div key={stat.label} className={`p-4 rounded-xl border border-slate-100 dark:border-slate-800 flex flex-col justify-center items-center ${stat.color}`}>
            <span className="text-2xl font-bold">{stat.value}</span>
            <span className="text-xs font-semibold uppercase mt-1">{stat.label}</span>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="mobile-filter-strip px-6 py-3 border-y border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900/50 flex flex-wrap gap-3">
        <input 
          type="text" placeholder="Search..." value={search} onChange={e => setSearch(e.target.value)}
          className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border rounded-lg text-sm"
        />
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border rounded-lg text-sm">
          <option value="all">All Statuses</option>
          {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)} className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border rounded-lg text-sm">
          <option value="all">All Types</option>
          {REQUEST_TYPES.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <select value={priorityFilter} onChange={e => setPriorityFilter(e.target.value)} className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border rounded-lg text-sm">
          <option value="all">All Priorities</option>
          {PRIORITIES.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <select value={channelFilter} onChange={e => setChannelFilter(e.target.value)} className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border rounded-lg text-sm">
          <option value="all">All Channels</option>
          {CHANNELS.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <select value={campaignFilter} onChange={e => setCampaignFilter(e.target.value)} className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border rounded-lg text-sm">
          <option value="all">All Campaigns</option>
          {safeCampaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
          <input type="checkbox" checked={requestedByMe} onChange={e => setRequestedByMe(e.target.checked)} />
          Requested by me
        </label>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 pb-24 bg-slate-50 dark:bg-slate-900/40">
        {filteredRequests.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center p-6 text-center">
            <ClipboardList size={48} className="text-slate-300 dark:text-slate-700 mb-4" />
            <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-2">No creative requests yet</h3>
            <p className="text-slate-500 mb-6 max-w-md">Create a request to start a media production workflow.</p>
            <button type="button" onClick={handleOpenCreate} className="px-5 py-2.5 bg-indigo-600 text-white rounded-xl font-semibold">
              Create First Request
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {filteredRequests.map(req => {
              const camp = safeCampaigns.find(c => c.id === req.campaign_id);
              const user = safeUsers.find(u => u.id === req.requested_by);
              return (
                <div key={req.id} className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm relative group hover:shadow-md transition-all">
                  <div className={`absolute top-0 left-0 right-0 h-1 rounded-t-xl ${
                    req.status === 'Converted to Task' || req.status === 'Completed' ? 'bg-emerald-500' :
                    req.status === 'Rejected' ? 'bg-rose-500' :
                    req.status === 'Reviewed' ? 'bg-amber-500' : 'bg-indigo-500'
                  }`} />
                  <div className="flex justify-between items-start mb-2">
                    <span className="text-xs font-bold text-slate-500 uppercase">{req.request_type}</span>
                    <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${
                      req.priority === 'Urgent' ? 'bg-rose-100 text-rose-700' :
                      req.priority === 'High' ? 'bg-amber-100 text-amber-700' :
                      'bg-slate-100 text-slate-700'
                    }`}>{req.priority}</span>
                  </div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-2 truncate" title={req.title}>{req.title}</h3>
                  <div className="text-xs text-slate-500 mb-4 space-y-1">
                    <p>Status: <strong className="text-slate-700 dark:text-slate-300">{req.status}</strong></p>
                    {camp && <p className="truncate">Campaign: {camp.name}</p>}
                    <p className="flex items-center gap-1"><Clock size={12}/> Due: {req.due_date || 'None'}</p>
                  </div>
                  <div className="flex items-center justify-between mt-4 pt-4 border-t border-slate-100 dark:border-slate-700">
                    <div className="text-xs text-slate-500 truncate">
                      By {user ? user.full_name : req.requester_name}
                    </div>
                    <button type="button" 
                      onClick={() => setDetailRequest(req)}
                      className="px-3 py-1 bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-white rounded-md text-xs font-semibold flex items-center gap-1"
                    >
                      <Eye size={14} /> View
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Detail Drawer */}
      {detailRequest && (
        <div className="absolute inset-y-0 right-0 w-[85vw] sm:max-w-md bg-white dark:bg-slate-800 shadow-2xl border-l border-slate-200 dark:border-slate-700 z-40 flex flex-col animate-in slide-in-from-right duration-200">
          <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-700 flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              Request Details
            </h2>
            <button type="button" onClick={() => setDetailRequest(null)} className="p-2 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-full text-slate-500">
              <X size={20} />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            <div>
              <span className="text-xs font-bold text-indigo-600 uppercase bg-indigo-50 px-2 py-1 rounded">{detailRequest.status}</span>
              <h1 className="text-2xl font-bold mt-3 mb-1 text-slate-900 dark:text-white">{detailRequest.title}</h1>
              <p className="text-sm text-slate-500">{detailRequest.description || 'No description provided.'}</p>
            </div>
            
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div className="bg-slate-50 dark:bg-slate-900/50 p-3 rounded-lg">
                <p className="text-xs text-slate-400 mb-1">Type</p>
                <p className="font-semibold">{detailRequest.request_type}</p>
              </div>
              <div className="bg-slate-50 dark:bg-slate-900/50 p-3 rounded-lg">
                <p className="text-xs text-slate-400 mb-1">Priority</p>
                <p className="font-semibold">{detailRequest.priority}</p>
              </div>
              <div className="bg-slate-50 dark:bg-slate-900/50 p-3 rounded-lg">
                <p className="text-xs text-slate-400 mb-1">Channel</p>
                <p className="font-semibold">{detailRequest.channel || '-'}</p>
              </div>
              <div className="bg-slate-50 dark:bg-slate-900/50 p-3 rounded-lg">
                <p className="text-xs text-slate-400 mb-1">Due Date</p>
                <p className="font-semibold">{detailRequest.due_date || '-'}</p>
              </div>
            </div>

            <div className="bg-slate-50 dark:bg-slate-900/50 p-4 rounded-lg text-sm">
              <p className="text-xs text-slate-400 mb-2">Requested By</p>
              <p className="font-semibold">{detailRequest.requester_name}</p>
              <p className="text-slate-500 text-xs">{detailRequest.requester_email}</p>
            </div>

            {detailRequest.campaign_id && (
              <div className="bg-indigo-50 dark:bg-indigo-900/20 p-4 rounded-lg text-sm border border-indigo-100 dark:border-indigo-800/30">
                <p className="text-xs text-indigo-400 mb-1">Target Campaign</p>
                <p className="font-semibold text-indigo-900 dark:text-indigo-100">
                  {safeCampaigns.find(c => c.id === detailRequest.campaign_id)?.name || 'Unknown Campaign'}
                </p>
              </div>
            )}

            {detailRequest.notes && (
              <div>
                <p className="text-xs text-slate-400 mb-1 font-bold">Notes</p>
                <p className="text-sm bg-slate-50 dark:bg-slate-900 p-3 rounded-lg border border-slate-100 dark:border-slate-800">{detailRequest.notes}</p>
              </div>
            )}
          </div>
          
          <div className="p-6 border-t border-slate-100 dark:border-slate-700 bg-white dark:bg-slate-800 flex flex-col gap-2">
            {(isAdminOrEditor || detailRequest.requested_by === activeUser?.id) && ['Submitted', 'Reviewed', 'New', 'In Review'].includes(detailRequest.status) && (
              <button type="button" onClick={() => handleOpenEdit(detailRequest)} className="w-full py-2 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 text-slate-700 dark:text-white rounded-lg font-semibold flex items-center justify-center gap-2">
                <Edit2 size={16}/> Edit Request
              </button>
            )}
            
            {isAdminOrEditor && (
              <>
                {detailRequest.status === 'Submitted' && (
                  <button type="button" onClick={() => updateStatus(detailRequest.id, 'Reviewed')} className="w-full py-2 bg-amber-50 text-amber-700 rounded-lg font-semibold border border-amber-200 hover:bg-amber-100 flex items-center justify-center gap-2">
                    <CheckCircle2 size={16}/> Mark Reviewed
                  </button>
                )}
                {['Submitted', 'Reviewed'].includes(detailRequest.status) && (
                  <div className="flex gap-2">
                    <button type="button" onClick={() => updateStatus(detailRequest.id, 'Accepted')} className="flex-1 py-2 bg-emerald-50 text-emerald-700 rounded-lg font-semibold border border-emerald-200 hover:bg-emerald-100 flex items-center justify-center gap-2">
                      <CheckCircle2 size={16}/> Accept
                    </button>
                    <button type="button" onClick={() => updateStatus(detailRequest.id, 'Rejected')} className="flex-1 py-2 bg-rose-50 text-rose-700 rounded-lg font-semibold border border-rose-200 hover:bg-rose-100 flex items-center justify-center gap-2">
                      <XCircle size={16}/> Reject
                    </button>
                  </div>
                )}
                {['Accepted', 'Reviewed', 'Submitted'].includes(detailRequest.status) && (
                  <button type="button" onClick={() => handleOpenConvert(detailRequest)} className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold flex items-center justify-center gap-2 mt-2">
                    <Sparkles size={16}/> Convert to Task
                  </button>
                )}
                {detailRequest.status === 'Converted to Task' && (
                  <button type="button" onClick={() => updateStatus(detailRequest.id, 'Completed')} className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold flex items-center justify-center gap-2">
                    <CheckSquare size={16}/> Mark Completed
                  </button>
                )}
                <button type="button" onClick={() => handleDeleteRequestClick(detailRequest.id)} className="w-full py-2 mt-2 bg-transparent text-rose-500 hover:bg-rose-50 rounded-lg font-semibold flex items-center justify-center gap-2">
                  <Trash2 size={16}/> Delete
                </button>
              </>
            )}
            {!isAdminOrEditor && detailRequest.requested_by === activeUser?.id && detailRequest.status !== 'Converted to Task' && detailRequest.status !== 'Completed' && (
               <button type="button" onClick={() => handleDeleteRequestClick(detailRequest.id)} className="w-full py-2 mt-2 bg-transparent text-rose-500 hover:bg-rose-50 rounded-lg font-semibold flex items-center justify-center gap-2">
                  <Trash2 size={16}/> Delete Request
               </button>
            )}
          </div>
        </div>
      )}

      {/* Form Modal */}
      {isFormOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-800 rounded-3xl max-w-[95vw] sm:max-w-md w-full p-4 sm:p-6 shadow-xl border border-slate-100 dark:border-slate-700 max-h-[90vh] overflow-y-auto relative">
            <button type="button" onClick={() => setIsFormOpen(false)} className="absolute top-4 right-4 text-slate-400 hover:text-slate-600"><X size={20} /></button>
            <h3 className="text-xl font-bold mb-4">{editingRequest ? 'Edit Request' : 'New Request'}</h3>
            <form onSubmit={handleSave} className="space-y-4 text-sm font-medium">
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Title</label>
                <input type="text" value={title} onChange={e => setTitle(e.target.value)} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border rounded-xl" required />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Description</label>
                <textarea value={description} onChange={e => setDescription(e.target.value)} rows={3} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border rounded-xl" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Type</label>
                  <select value={requestType} onChange={e => setRequestType(e.target.value)} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border rounded-xl">
                    {REQUEST_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Priority</label>
                  <select value={priority} onChange={e => setPriority(e.target.value)} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border rounded-xl">
                    {PRIORITIES.map(p => <option key={p} value={p}>{p}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Channel</label>
                  <select value={channel} onChange={e => setChannel(e.target.value)} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border rounded-xl">
                    {CHANNELS.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Due Date</label>
                  <input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border rounded-xl" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Campaign (Optional)</label>
                <select value={campaignId} onChange={e => setCampaignId(e.target.value)} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border rounded-xl">
                  <option value="">No Campaign</option>
                  {safeCampaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Notes</label>
                <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border rounded-xl" />
              </div>
              <button type="submit" disabled={isSaving} className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold flex items-center justify-center gap-2 mt-2">
                {isSaving ? <Loader2 size={16} className="animate-spin" /> : 'Save Request'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Convert to Task Modal */}
      {isConvertOpen && convertingRequest && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-800 rounded-3xl max-w-[95vw] sm:max-w-md w-full p-4 sm:p-6 shadow-xl border border-slate-100 dark:border-slate-700 relative max-h-[90vh] overflow-y-auto">
            <button type="button" onClick={() => { setConvertingRequest(null); setIsConvertOpen(false); }} className="absolute top-4 right-4 text-slate-400 hover:text-slate-600"><X size={20} /></button>
            <h3 className="text-xl font-bold mb-2 flex items-center gap-2"><Sparkles className="text-indigo-500" /> Convert to Task</h3>
            <form onSubmit={handleConvert} className="space-y-4 text-sm font-medium mt-4">
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Target Campaign</label>
                <select value={selectedCampaignId} onChange={e => setSelectedCampaignId(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border rounded-xl" required>
                  <option value="">Select Campaign...</option>
                  {safeCampaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Kanban Column</label>
                <select value={selectedSectionId} onChange={e => setSelectedSectionId(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border rounded-xl" required disabled={!selectedCampaignId}>
                  <option value="">Select Column...</option>
                  {campaignSections.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Assignee</label>
                <select value={selectedAssigneeId} onChange={e => setSelectedAssigneeId(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border rounded-xl">
                  <option value="">Select Assignee...</option>
                  {safeUsers.map(u => <option key={u.id} value={u.id}>{u.full_name}</option>)}
                </select>
              </div>
              <button type="submit" disabled={isConverting || !selectedCampaignId || !selectedSectionId} className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold flex justify-center gap-2 mt-4">
                {isConverting ? <Loader2 size={16} className="animate-spin" /> : 'Convert & Schedule'}
              </button>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmState.isOpen}
        title="Delete Creative Request"
        description="Are you sure you want to delete this request? This action cannot be undone."
        confirmLabel="Delete"
        onConfirm={confirmDelete}
        onCancel={() => setConfirmState({ isOpen: false, idToDelete: null })}
      />
    </div>
  );
}
