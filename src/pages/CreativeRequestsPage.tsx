import { CustomSelect } from '../components/ui/CustomSelect';
import { isSupabaseConfigured } from '../lib/supabase';
import { useDemoStore } from '../store/demoStore';
import React, { useState, useEffect } from 'react';
import { useAuthStore } from '../store/authStore';
import { useAppStore } from '../store/appStore';
import { 
  Plus, ClipboardList, Clock, 
  Trash2, Edit2, Loader2, X, Sparkles,
  ArrowRight, CheckSquare, Filter, Eye, CheckCircle2, XCircle, RefreshCw, ChevronDown
} from 'lucide-react';
import { creativeRequestService } from '../services/creativeRequestService';
import { campaignService } from '../services/campaignService';
import { sectionService } from '../services/sectionService';
import { profileService } from '../services/profileService';
import { CreativeRequest, Project, UserProfile, Section } from '../types';
import { showToast } from '../lib/toast';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { CreativeRequestsSkeleton } from '../components/layout/PageSkeletons';
import { PageHeader, PAGE_HEADER_BADGE_CLASS } from '../components/layout/PageShell';
import { StatTile } from '../components/ui/StatTile';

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
    return <CreativeRequestsSkeleton />;
  }
  if (error) return <div className="flex-1 flex items-center justify-center p-8 text-rose-500 text-center bg-slate-50 dark:bg-slate-900/40">{error}</div>;

  return (
    <div className="mobile-page-canvas flex-1 flex flex-col h-full bg-[#F8F9FB] sm:bg-white dark:bg-slate-950 overflow-hidden relative">
      {/* Crisp .pen Header */}
      <div className="page-command-bar flex-shrink-0 px-4 sm:px-7 pt-4 sm:pt-6 pb-3 z-10 relative">
        <PageHeader
          title="Creative Requests"
          badge={<span className={PAGE_HEADER_BADGE_CLASS}>{stats.total}</span>}
          subtitle="Collect, review, and convert production briefs into pipeline tasks."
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
                <Plus size={15} /> New Request
              </button>
            </>
          }
        />
      </div>

      {/* Hairline Summary Cards matching v5YnQ */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-7 pt-2 sm:pt-3 space-y-4 pb-28 sm:pb-10 bg-[#F8F9FB] sm:bg-white dark:bg-slate-950">
        <div className="mobile-stat-strip grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: 'Total', value: stats.total, valueColor: 'text-[#14151A] dark:text-white' },
            { label: 'Submitted', value: stats.submitted, valueColor: 'text-[#2563EB]' },
            { label: 'Reviewed', value: stats.reviewed, valueColor: 'text-[#EA580C]' },
            { label: 'Converted', value: stats.converted, valueColor: 'text-[#16A34A]' },
            { label: 'Completed', value: stats.completed, valueColor: 'text-[#7C6AF2]' },
            { label: 'Urgent', value: stats.urgent, valueColor: 'text-[#DC2626]' }
          ].map(stat => (
            <StatTile key={stat.label} label={stat.label} value={stat.value} valueClassName={stat.valueColor} />
          ))}
        </div>

        {/* Clean Toolbar Strip */}
        <div className="mobile-filter-strip p-2 rounded-2xl bg-[#F4F5F7] dark:bg-slate-900/60 flex flex-wrap gap-2 items-center">
          <input 
            type="text" placeholder="Search requests..." value={search} onChange={e => setSearch(e.target.value)}
            className="min-h-9 px-3 py-1.5 bg-white dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-xl text-[12.5px] outline-none focus:border-[#7C6AF2] flex-1 min-w-[160px]"
          />
          <div className="relative">
            <CustomSelect value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="no-chevron appearance-none min-h-9 pl-3 pr-8 py-1.5 bg-white dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-xl text-[12.5px] font-medium text-[#14151A] dark:text-slate-200 outline-none focus:border-[#7C6AF2]">
              <option value="all">Status: All</option>
              {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
            </CustomSelect>
            <ChevronDown size={14} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[#666D7C]" />
          </div>
          <div className="relative">
            <CustomSelect value={typeFilter} onChange={e => setTypeFilter(e.target.value)} className="no-chevron appearance-none min-h-9 pl-3 pr-8 py-1.5 bg-white dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-xl text-[12.5px] font-medium text-[#14151A] dark:text-slate-200 outline-none focus:border-[#7C6AF2]">
              <option value="all">Type: All</option>
              {REQUEST_TYPES.map(s => <option key={s} value={s}>{s}</option>)}
            </CustomSelect>
            <ChevronDown size={14} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[#666D7C]" />
          </div>
          <div className="relative">
            <CustomSelect value={priorityFilter} onChange={e => setPriorityFilter(e.target.value)} className="no-chevron appearance-none min-h-9 pl-3 pr-8 py-1.5 bg-white dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-xl text-[12.5px] font-medium text-[#14151A] dark:text-slate-200 outline-none focus:border-[#7C6AF2]">
              <option value="all">Priority: All</option>
              {PRIORITIES.map(s => <option key={s} value={s}>{s}</option>)}
            </CustomSelect>
            <ChevronDown size={14} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[#666D7C]" />
          </div>
          <div className="relative">
            <CustomSelect value={channelFilter} onChange={e => setChannelFilter(e.target.value)} className="no-chevron appearance-none min-h-9 pl-3 pr-8 py-1.5 bg-white dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-xl text-[12.5px] font-medium text-[#14151A] dark:text-slate-200 outline-none focus:border-[#7C6AF2]">
              <option value="all">Channel: All</option>
              {CHANNELS.map(s => <option key={s} value={s}>{s}</option>)}
            </CustomSelect>
            <ChevronDown size={14} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[#666D7C]" />
          </div>
          <div className="relative">
            <CustomSelect value={campaignFilter} onChange={e => setCampaignFilter(e.target.value)} className="no-chevron appearance-none min-h-9 pl-3 pr-8 py-1.5 bg-white dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-xl text-[12.5px] font-medium text-[#14151A] dark:text-slate-200 outline-none focus:border-[#7C6AF2]">
              <option value="all">Campaign: All</option>
              {safeCampaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </CustomSelect>
            <ChevronDown size={14} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[#666D7C]" />
          </div>
          <label className="flex items-center gap-2 text-[12.5px] font-medium text-[#14151A] dark:text-slate-300 px-2 cursor-pointer">
            <input type="checkbox" checked={requestedByMe} onChange={e => setRequestedByMe(e.target.checked)} className="rounded accent-[#18181B]" />
            Mine only
          </label>
        </div>

        {/* Cards Grid */}
        {filteredRequests.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-dashed border-[#D4D6DC] rounded-2xl flex flex-col items-center justify-center p-12 text-center">
            <ClipboardList size={36} className="text-[#949BA8] mb-3" />
            <h3 className="text-base font-bold text-[#14151A] dark:text-white mb-1">No Creative Requests Yet</h3>
            <p className="text-[#666D7C] text-xs mb-5 max-w-sm">Create a request to start a media production workflow.</p>
            <button type="button" onClick={handleOpenCreate} className="px-4 py-2 bg-[#18181B] text-white rounded-xl text-xs font-semibold cursor-pointer">
              Create First Request
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredRequests.map(req => {
              const camp = safeCampaigns.find(c => c.id === req.campaign_id);
              const user = safeUsers.find(u => u.id === req.requested_by);
              return (
                <div key={req.id} className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 border border-[#EAECEF] dark:border-slate-800 flex flex-col justify-between gap-4 hover:border-[#D4D6DC] transition-colors">
                  <div>
                    <div className={`h-1 w-full rounded-full mb-3.5 ${
                      req.status === 'Converted to Task' || req.status === 'Completed' ? 'bg-[#16A34A]' :
                      req.priority === 'Urgent' || req.status === 'Rejected' ? 'bg-[#DC2626]' :
                      req.priority === 'High' || req.status === 'Reviewed' ? 'bg-[#F59E0B]' : 'bg-[#7C6AF2]'
                    }`} />
                    <div className="flex justify-between items-center gap-2 mb-2">
                      <span className="text-[10.5px] font-bold text-[#7C6AF2] uppercase tracking-wider truncate">
                        {req.request_type} • {req.channel || 'General'}
                      </span>
                      <span className={`text-[11px] px-2.5 py-0.5 rounded-full font-semibold shrink-0 ${
                        req.priority === 'Urgent' ? 'bg-[#FEE2E2] text-[#DC2626]' :
                        req.priority === 'High' ? 'bg-[#FFEDD5] text-[#EA580C]' :
                        req.status === 'Converted to Task' ? 'bg-[#DCFCE7] text-[#16A34A]' :
                        'bg-[#F4F5F7] text-[#666D7C]'
                      }`}>{req.priority}</span>
                    </div>
                    <h3 className="text-[15px] font-bold text-[#14151A] dark:text-white mb-1 truncate" title={req.title}>{req.title}</h3>
                    <div className="text-xs text-[#666D7C] space-y-0.5">
                      <p className="truncate">
                        Submitted by {user ? user.full_name : req.requester_name} • Due {req.due_date || 'Flexible'}
                      </p>
                      <p className="text-[11px] text-[#949BA8] truncate">
                        Status: <span className="font-semibold text-[#14151A] dark:text-slate-300">{req.status}</span>{camp ? ` • ${camp.name}` : ''}
                      </p>
                    </div>
                  </div>
                  <button type="button" 
                    onClick={() => setDetailRequest(req)}
                    className="w-full py-2 px-3 bg-[#F4F5F7] hover:bg-[#EAECEF] dark:bg-slate-800 dark:hover:bg-slate-700 text-[#14151A] dark:text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Eye size={13} /> {req.status === 'Converted to Task' ? 'View Converted Task' : 'Review / Convert to Task →'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Detail Drawer */}
      {detailRequest && (
        <div className="fixed inset-0 z-[70] flex justify-end">
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={() => setDetailRequest(null)} />
          <div className="relative w-[90vw] sm:max-w-md bg-white dark:bg-slate-900 border-l border-[#EAECEF] dark:border-slate-800 shadow-[0_8px_30px_rgba(20,21,26,0.16)] flex flex-col h-full animate-in slide-in-from-right duration-200">
          <div className="px-5 sm:px-6 py-4 border-b border-[#EAECEF] dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-[16px] font-bold text-[#14151A] dark:text-white flex items-center gap-2">
              Request Details
            </h2>
            <button type="button" onClick={() => setDetailRequest(null)} className="p-2 hover:bg-[#F4F5F7] dark:hover:bg-slate-800 rounded-[10px] text-[#666D7C]">
              <X size={18} />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
            <div>
              <span className="text-[11px] font-bold text-[#7C6AF2] uppercase bg-[#F4F1FE] px-2 py-1 rounded">{detailRequest.status}</span>
              <h2 className="text-[18px] font-bold mt-3 mb-1 text-[#14151A] dark:text-white break-words">{detailRequest.title}</h2>
              <p className="text-[13px] text-[#666D7C] break-words">{detailRequest.description || 'No description provided.'}</p>
            </div>
            
            <div className="grid grid-cols-2 gap-3 sm:gap-4 text-sm">
              <div className="bg-slate-50 dark:bg-slate-900/50 p-3 rounded-lg min-w-0">
                <p className="text-xs text-slate-400 mb-1">Type</p>
                <p className="font-semibold break-words">{detailRequest.request_type}</p>
              </div>
              <div className="bg-slate-50 dark:bg-slate-900/50 p-3 rounded-lg min-w-0">
                <p className="text-xs text-slate-400 mb-1">Priority</p>
                <p className="font-semibold break-words">{detailRequest.priority}</p>
              </div>
              <div className="bg-slate-50 dark:bg-slate-900/50 p-3 rounded-lg min-w-0">
                <p className="text-xs text-slate-400 mb-1">Channel</p>
                <p className="font-semibold break-words">{detailRequest.channel || '-'}</p>
              </div>
              <div className="bg-slate-50 dark:bg-slate-900/50 p-3 rounded-lg min-w-0">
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
              <div className="bg-[#F4F1FE] dark:bg-indigo-900/20 p-4 rounded-lg text-sm border border-[#EAE6FE] dark:border-indigo-800/30">
                <p className="text-xs text-[#7C6AF2] mb-1">Target Campaign</p>
                <p className="font-semibold text-[#14151A] dark:text-indigo-100">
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
                  <button type="button" onClick={() => updateStatus(detailRequest.id, 'Reviewed')} className="w-full py-2 bg-[#FFEDD5] text-[#EA580C] rounded-lg font-semibold border border-[#FED7AA] hover:bg-amber-100 flex items-center justify-center gap-2">
                    <CheckCircle2 size={16}/> Mark Reviewed
                  </button>
                )}
                {['Submitted', 'Reviewed'].includes(detailRequest.status) && (
                  <div className="flex gap-2">
                    <button type="button" onClick={() => updateStatus(detailRequest.id, 'Accepted')} className="flex-1 py-2 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 rounded-lg font-semibold border border-emerald-200 dark:border-emerald-800/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 flex items-center justify-center gap-2">
                      <CheckCircle2 size={16}/> Accept
                    </button>
                    <button type="button" onClick={() => updateStatus(detailRequest.id, 'Rejected')} className="flex-1 py-2 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 rounded-lg font-semibold border border-rose-200 dark:border-rose-800/60 hover:bg-rose-100 dark:hover:bg-rose-900/50 flex items-center justify-center gap-2">
                      <XCircle size={16}/> Reject
                    </button>
                  </div>
                )}
                {['Accepted', 'Reviewed', 'Submitted'].includes(detailRequest.status) && (
                  <button type="button" onClick={() => handleOpenConvert(detailRequest)} className="w-full py-2.5 bg-[#18181B] hover:bg-[#27272A] text-white rounded-lg font-bold flex items-center justify-center gap-2 mt-2">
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
        </div>
      )}

      {/* Form Modal */}
      {isFormOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-800 rounded-3xl max-w-[95vw] sm:max-w-md w-full p-4 sm:p-6 shadow-xl border border-slate-100 dark:border-slate-700 max-h-[90dvh] overflow-y-auto relative">
            <button type="button" onClick={() => setIsFormOpen(false)} className="absolute top-4 right-4 text-slate-400 hover:text-slate-600"><X size={20} /></button>
            <h3 className="text-[16px] font-bold text-[#14151A] dark:text-white mb-4">{editingRequest ? 'Edit Request' : 'New Request'}</h3>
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
                  <CustomSelect value={requestType} onChange={e => setRequestType(e.target.value)} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border rounded-xl">
                    {REQUEST_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                  </CustomSelect>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Priority</label>
                  <CustomSelect value={priority} onChange={e => setPriority(e.target.value)} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border rounded-xl">
                    {PRIORITIES.map(p => <option key={p} value={p}>{p}</option>)}
                  </CustomSelect>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Channel</label>
                  <CustomSelect value={channel} onChange={e => setChannel(e.target.value)} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border rounded-xl">
                    {CHANNELS.map(c => <option key={c} value={c}>{c}</option>)}
                  </CustomSelect>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Due Date</label>
                  <input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border rounded-xl" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Campaign (Optional)</label>
                <CustomSelect value={campaignId} onChange={e => setCampaignId(e.target.value)} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border rounded-xl">
                  <option value="">No Campaign</option>
                  {safeCampaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </CustomSelect>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Notes</label>
                <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border rounded-xl" />
              </div>
              <div className="sticky bottom-0 -mx-4 sm:-mx-6 -mb-4 sm:-mb-6 px-4 sm:px-6 pt-3 pb-4 sm:pb-6 bg-white dark:bg-slate-800 border-t border-slate-100 dark:border-slate-700">
              <button type="submit" disabled={isSaving} className="w-full py-3 bg-[#18181B] hover:bg-[#27272A] text-white rounded-xl font-bold flex items-center justify-center gap-2 mt-2">
                {isSaving ? <Loader2 size={16} className="animate-spin" /> : 'Save Request'}
              </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Convert to Task Modal */}
      {isConvertOpen && convertingRequest && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-800 rounded-3xl max-w-[95vw] sm:max-w-md w-full p-4 sm:p-6 shadow-xl border border-slate-100 dark:border-slate-700 relative max-h-[90dvh] overflow-y-auto">
            <button type="button" onClick={() => { setConvertingRequest(null); setIsConvertOpen(false); }} className="absolute top-4 right-4 text-slate-400 hover:text-slate-600"><X size={20} /></button>
            <h3 className="text-[16px] font-bold text-[#14151A] dark:text-white mb-2 flex items-center gap-2"><Sparkles size={16} className="text-[#7C6AF2]" /> Convert to Task</h3>
            <form onSubmit={handleConvert} className="space-y-4 text-sm font-medium mt-4">
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Target Campaign</label>
                <CustomSelect value={selectedCampaignId} onChange={e => setSelectedCampaignId(e.target.value)} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border dark:border-slate-700 text-[#14151A] dark:text-white rounded-xl" required>
                  <option value="">Select Campaign...</option>
                  {safeCampaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </CustomSelect>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Kanban Column</label>
                <CustomSelect value={selectedSectionId} onChange={e => setSelectedSectionId(e.target.value)} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border dark:border-slate-700 text-[#14151A] dark:text-white rounded-xl" required disabled={!selectedCampaignId}>
                  <option value="">Select Column...</option>
                  {campaignSections.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </CustomSelect>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Assignee</label>
                <CustomSelect value={selectedAssigneeId} onChange={e => setSelectedAssigneeId(e.target.value)} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border dark:border-slate-700 text-[#14151A] dark:text-white rounded-xl">
                  <option value="">Select Assignee...</option>
                  {safeUsers.map(u => <option key={u.id} value={u.id}>{u.full_name}</option>)}
                </CustomSelect>
              </div>
              <div className="sticky bottom-0 -mx-4 sm:-mx-6 -mb-4 sm:-mb-6 px-4 sm:px-6 pt-3 pb-4 sm:pb-6 bg-white dark:bg-slate-800 border-t border-slate-100 dark:border-slate-700">
              <button type="submit" disabled={isConverting || !selectedCampaignId || !selectedSectionId} className="w-full py-3 bg-[#18181B] hover:bg-[#27272A] text-white rounded-xl font-bold flex justify-center gap-2 mt-4">
                {isConverting ? <Loader2 size={16} className="animate-spin" /> : 'Convert & Schedule'}
              </button>
              </div>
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
