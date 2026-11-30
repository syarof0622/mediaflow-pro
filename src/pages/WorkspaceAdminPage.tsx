import { isSupabaseConfigured } from '../lib/supabase';
import { useDemoStore } from '../store/demoStore';
import React, { useState, useEffect, useMemo } from 'react';
import { useAuthStore } from '../store/authStore';
import { useAppStore } from '../store/appStore';
import { 
  Shield, Users, ShieldAlert, Loader2, X, AlertCircle,
  Settings, Trash2, CheckCircle2, Info, Building,
  Activity, Key, Link as LinkIcon, Calendar, Clock,
  FolderKanban, Copy, RefreshCw, KeyRound
} from 'lucide-react';
import { workspaceAdminService, WorkspaceMemberWithProfile, ActivityLog } from '../services/workspaceAdminService';
import { UserProfile, Workspace, InviteLink } from '../types';
import { showToast } from '../lib/toast';
import { format, parseISO } from 'date-fns';
import { useLicense } from '../contexts/LicenseContext';
import { isOwnerMode } from '../lib/distributionMode';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { PageGridSkeleton } from '../components/layout/LoadingSkeleton';

type Tab = 'overview' | 'members' | 'roles' | 'invitations' | 'activity' | 'settings';

// Reusable Style Tokens
const pageShellClass = "h-full overflow-y-auto w-full max-w-7xl mx-auto px-4 py-6 md:px-6 md:py-8 space-y-6 pb-24";
const sectionCardClass = "mt-6 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm p-4 sm:p-6 md:p-8";
const statCardClass = "rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm p-5 flex flex-col justify-between h-[110px]";
const innerCardClass = "rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/20 p-5";

interface AdminSectionCardProps {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}

function AdminSectionCard({ title, description, actions, children }: AdminSectionCardProps) {
  return (
    <div className={sectionCardClass}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h3 className="text-lg font-bold text-slate-900 dark:text-white">{title}</h3>
          {description && (
            <p className="text-slate-500 dark:text-slate-400 text-sm mt-1">{description}</p>
          )}
        </div>
        {actions && (
          <div className="flex items-center gap-3 shrink-0">
            {actions}
          </div>
        )}
      </div>
      {children}
    </div>
  );
}

const AVAILABLE_FEATURES = [
  { id: 'projects', label: 'Campaigns', desc: 'Manage marketing campaigns' },
  { id: 'portfolios', label: 'Media Programs', desc: 'Group campaigns into portfolios' },
  { id: 'goals', label: 'Publication Goals', desc: 'Track workspace objectives' },
  { id: 'workload', label: 'Team Capacity', desc: 'Monitor member assignments' },
  { id: 'reports', label: 'Media Reports', desc: 'Analytics and reporting tools' },
  { id: 'automations', label: 'Workflow Automation', desc: 'Automate repetitive tasks' },
  { id: 'forms', label: 'Creative Requests', desc: 'Intake forms for requests' },
  { id: 'templates', label: 'Content Templates', desc: 'Reusable project templates' },
  { id: 'brainstorming', label: 'Brainstorming', desc: 'AI-assisted idea generation' },
];

export function WorkspaceAdminPage() {
  const { workspace: authWorkspace, profile, workspaceRole } = useAuthStore();
  const { currentWorkspace } = useDemoStore();
  const { details: licenseDetails, removeLicense } = useLicense();
  const activeWorkspace = (isSupabaseConfigured ? authWorkspace : currentWorkspace);

  // State
  const [activeTab, setActiveTab] = useState<Tab>('overview');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Data State
  const [overview, setOverview] = useState<any>(null);
  const [members, setMembers] = useState<WorkspaceMemberWithProfile[]>([]);
  const [invites, setInvites] = useState<InviteLink[]>([]);
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [workspaceInfo, setWorkspaceInfo] = useState<Partial<Workspace> | null>(null);

  // Form States
  const [workspaceName, setWorkspaceName] = useState('');
  const [workspaceSlug, setWorkspaceSlug] = useState('');
  const [workspaceLogo, setWorkspaceLogo] = useState('');
  const [featureFlags, setFeatureFlags] = useState<Record<string, 'all' | 'owner_only' | 'hidden'>>({});
  const [isSavingInfo, setIsSavingInfo] = useState(false);
  const [memberToRemove, setMemberToRemove] = useState<WorkspaceMemberWithProfile | null>(null);
  const [inviteToDelete, setInviteToDelete] = useState<InviteLink | null>(null);

  // Check Permissions
  const isAdmin = workspaceRole === 'owner' || workspaceRole === 'admin';
  const isOwner = workspaceRole === 'owner';

  const loadData = async () => {
    if (!activeWorkspace?.id || !isAdmin) {
      setIsLoading(false);
      return;
    }
    
    setIsLoading(true);
    setError(null);
    try {
      setWorkspaceInfo(activeWorkspace);
      setWorkspaceName(activeWorkspace.name || '');
      setWorkspaceSlug(activeWorkspace.slug || '');
      setWorkspaceLogo(activeWorkspace.logo_url || '');
      setFeatureFlags(activeWorkspace.feature_flags || {});

      const [overviewData, membersData, invitesData, logsData] = await Promise.all([
        workspaceAdminService.getWorkspaceAdminOverview(activeWorkspace.id),
        workspaceAdminService.listWorkspaceMembers(activeWorkspace.id),
        workspaceAdminService.listWorkspaceInvites(activeWorkspace.id),
        workspaceAdminService.listWorkspaceActivityLogs(activeWorkspace.id)
      ]);

      setOverview(overviewData);
      setMembers(membersData || []);
      setInvites(invitesData || []);
      setLogs(logsData || []);
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Failed to load workspace administration data.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [activeWorkspace?.id, isAdmin]);

  const handleUpdateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workspaceName.trim() || !workspaceSlug.trim() || !activeWorkspace?.id || !isAdmin) return;

    setIsSavingInfo(true);
    try {
      const updates = { 
        name: workspaceName,
        slug: workspaceSlug.toLowerCase().replace(/\s+/g, '-'),
        logo_url: workspaceLogo,
        feature_flags: featureFlags
      };
      await workspaceAdminService.updateWorkspace(activeWorkspace.id, updates);
      showToast.success('Workspace info updated successfully.');
      loadData();
    } catch (err: any) {
      console.error(err);
      showToast.error('Failed to update workspace info.');
    } finally {
      setIsSavingInfo(false);
    }
  };

  const handleChangeRole = async (member: WorkspaceMemberWithProfile, newRole: string) => {
    if (!activeWorkspace?.id || !isAdmin) return;
    if (member.user_id === profile?.id) {
      showToast.error('You cannot change your own role here.');
      return;
    }
    if (member.role === 'owner' && !isOwner) {
      showToast.error('Only the owner can change another owner\'s role.');
      return;
    }

    try {
      await workspaceAdminService.updateWorkspaceMemberRole(member.user_id, newRole, activeWorkspace.id);
      showToast.success(`Role updated successfully to ${newRole}.`);
      loadData();
    } catch (err: any) {
      console.error(err);
      showToast.error('Failed to update role.');
    }
  };

  const handleRemoveMember = async () => {
    if (!activeWorkspace?.id || !memberToRemove || !isAdmin) return;
    if (memberToRemove.user_id === profile?.id) {
      showToast.error('You cannot remove yourself.');
      return;
    }
    if (memberToRemove.role === 'owner' && !isOwner) {
      showToast.error('Only the owner can remove another owner.');
      return;
    }

    try {
      await workspaceAdminService.removeWorkspaceMember(memberToRemove.user_id, activeWorkspace.id);
      showToast.success(`${memberToRemove.profiles?.full_name} has been removed from workspace.`);
      setMemberToRemove(null);
      loadData();
    } catch (err: any) {
      console.error(err);
      showToast.error('Failed to remove member.');
    }
  };

  const handleDisableInvite = async (inviteId: string) => {
    if (!isAdmin) return;
    try {
      await workspaceAdminService.disableInviteLink(inviteId);
      showToast.success('Invite link disabled.');
      loadData();
    } catch (err: any) {
      console.error(err);
      showToast.error('Failed to disable invite link.');
    }
  };

  const handleDeleteInvite = async () => {
    if (!isAdmin || !inviteToDelete) return;
    try {
      await workspaceAdminService.deleteInviteLink(inviteToDelete.id);
      showToast.success('Invite link deleted.');
      setInviteToDelete(null);
      loadData();
    } catch (err: any) {
      console.error(err);
      showToast.error('Failed to delete invite link.');
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    showToast.success('Link copied to clipboard!');
  };

  if (isLoading) {
    return (
      <div className="mobile-page-canvas flex-1 flex flex-col h-full bg-slate-50 dark:bg-slate-900/40 overflow-hidden relative">
        <div className="page-command-bar flex-shrink-0 px-4 sm:px-6 py-4 sm:py-6 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 z-10 relative">
          <div className="page-command-title">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
              <div className="w-9 h-9 bg-indigo-600 rounded-xl flex items-center justify-center shadow-sm shadow-indigo-500/20">
                <Shield size={18} className="text-white" />
              </div>
              Workspace Admin
            </h1>
            <p className="text-slate-500 dark:text-slate-400 text-xs mt-1.5 ml-[46px]">
              Manage workspace members, roles, and administrative settings.
            </p>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <PageGridSkeleton cards={4} />
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="p-4 sm:p-8 max-w-[1000px] mx-auto h-full min-h-[calc(100vh-64px)] flex flex-col items-center justify-center">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 rounded-3xl p-8 text-center shadow-sm border border-slate-200 dark:border-slate-800">
           <div className="w-16 h-16 bg-rose-50 dark:bg-rose-900/40 text-rose-500 rounded-2xl flex items-center justify-center mx-auto mb-6">
              <ShieldAlert size={32} />
           </div>
           <h2 className="text-2xl font-bold text-slate-900 dark:text-white mb-3">Access Denied</h2>
           <p className="text-slate-500 dark:text-slate-400 mb-8">You do not have permission to view the Workspace Admin area. Only Workspace Owners and Administrators can access this page.</p>
           <button type="button" 
             onClick={() => window.history.back()}
             className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold transition-all shadow-sm"
           >
             Go Back
           </button>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="h-full flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-900/50 p-6 text-center min-h-[500px]">
        <ShieldAlert className="w-12 h-12 text-rose-500 mb-4" />
        <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-2">Error Loading Data</h3>
        <p className="text-slate-500 max-w-sm mb-6">{error}</p>
        <button type="button" onClick={loadData} className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold transition-colors">
          Try Again
        </button>
      </div>
    );
  }

  const tabs = [
    { id: 'overview', label: 'Overview', icon: Building },
    { id: 'members', label: 'Members', icon: Users },
    { id: 'roles', label: 'Roles & Access', icon: Shield },
    { id: 'invitations', label: 'Invitations', icon: LinkIcon },
    { id: 'activity', label: 'Activity Log', icon: Activity },
    { id: 'settings', label: 'Workspace Info', icon: Settings },
  ] as const;

  return (
    <div className="mobile-page-canvas flex-1 flex flex-col h-full bg-slate-50 dark:bg-slate-900/40 overflow-hidden relative">
      {/* Header */}
      <div className="page-command-bar flex-shrink-0 px-4 sm:px-6 py-4 sm:py-6 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 z-10 relative">
        <div className="page-command-title">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
            <div className="w-9 h-9 bg-indigo-600 rounded-xl flex items-center justify-center shadow-sm shadow-indigo-500/20">
              <Shield size={18} className="text-white" />
            </div>
            Workspace Admin
          </h1>
          <p className="text-slate-500 text-xs mt-1.5 ml-[46px]">
            Manage <strong className="text-slate-700 dark:text-slate-300">{activeWorkspace?.name}</strong> workspace members, roles, and administrative settings.
          </p>
        </div>
        <div className="page-command-actions flex items-center gap-3">
          <span className="bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 border border-indigo-200 dark:border-indigo-800">
            <KeyRound size={12} /> {workspaceRole}
          </span>
          <button type="button" onClick={loadData} className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-500 transition-colors">
            <RefreshCw size={18} />
          </button>
        </div>
      </div>

      <div className={pageShellClass}>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
         <div className={statCardClass}>
            <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mb-2">
               <Users size={20} />
            </div>
            <div>
               <p className="text-2xl font-bold text-slate-900 dark:text-white leading-none mb-1">{overview?.totalMembers || 0}</p>
               <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Total Members</p>
            </div>
         </div>
         <div className={statCardClass}>
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-2">
               <Shield size={20} />
            </div>
            <div>
               <p className="text-2xl font-bold text-slate-900 dark:text-white leading-none mb-1">{overview?.admins || 0}</p>
               <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Admins & Owners</p>
            </div>
         </div>
         <div className={statCardClass}>
            <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-2">
               <FolderKanban size={20} />
            </div>
            <div>
               <p className="text-2xl font-bold text-slate-900 dark:text-white leading-none mb-1">{overview?.activeCampaigns || 0}</p>
               <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Active Campaigns</p>
            </div>
         </div>
         <div className={statCardClass}>
            <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-900/20 text-amber-600 dark:text-amber-400 flex items-center justify-center mb-2">
               <LinkIcon size={20} />
            </div>
            <div>
               <p className="text-2xl font-bold text-slate-900 dark:text-white leading-none mb-1">{overview?.activeInvites || 0}</p>
               <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Active Invites</p>
            </div>
         </div>
      </div>

      {/* Tabs */}
      <div className="mt-8 border-b border-slate-200 dark:border-slate-800 overflow-x-auto scrollbar-hide">
        <div className="flex gap-6 min-w-max px-1">
          {tabs.map(tab => (
            <button type="button"
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 py-4 text-sm font-semibold border-b-2 transition-colors ${
                activeTab === tab.id
                  ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 dark:border-indigo-400'
                  : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
              }`}
            >
              <tab.icon size={16} />
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab Content Area */}
      <div className="min-h-[400px]">
        
        {/* TAB A: OVERVIEW */}
        {activeTab === 'overview' && (
          <div className="animate-in fade-in">
            <AdminSectionCard title="Workspace Overview" description="General status and information about this workspace.">
              <div className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div className={innerCardClass}>
                    <p className="text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wider font-bold mb-1">Workspace ID</p>
                    <p className="text-sm font-mono text-slate-700 dark:text-slate-300 select-all">{activeWorkspace?.id}</p>
                  </div>
                  <div className={innerCardClass}>
                    <p className="text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wider font-bold mb-1">Total Teams</p>
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-300">{overview?.totalTeams || 0} teams registered</p>
                  </div>
                </div>

                <div className="pt-6 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <Shield size={16} className="text-emerald-500"/> Active Application License
                    </h4>
                    {!isOwnerMode() && (
                      <button type="button" onClick={removeLicense} className="bg-rose-50 hover:bg-rose-100 text-rose-600 dark:bg-rose-900/20 dark:hover:bg-rose-900/40 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5">
                        <Key size={14}/> Change App License
                      </button>
                    )}
                  </div>
                  
                  {isOwnerMode() ? (
                    <div className="bg-indigo-50 dark:bg-indigo-900/20 rounded-2xl border border-indigo-100 dark:border-indigo-800 p-5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                        <div>
                          <p className="text-[10px] text-indigo-500 dark:text-indigo-400 uppercase font-bold tracking-wider mb-1">Customer / Plan</p>
                          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">System Owner</p>
                          <span className="text-[10px] bg-indigo-600 text-white px-2 py-0.5 rounded uppercase font-bold mt-1 inline-block shadow-sm">UNLIMITED</span>
                        </div>
                        <div>
                          <p className="text-[10px] text-indigo-500 dark:text-indigo-400 uppercase font-bold tracking-wider mb-1">License Prefix</p>
                          <p className="text-sm font-mono text-slate-700 dark:text-slate-300">HQ-CENTRAL</p>
                        </div>
                        <div>
                          <p className="text-[10px] text-indigo-500 dark:text-indigo-400 uppercase font-bold tracking-wider mb-1">Activated On</p>
                          <p className="text-sm text-slate-700 dark:text-slate-300">System Genesis</p>
                        </div>
                        <div>
                          <p className="text-[10px] text-indigo-500 dark:text-indigo-400 uppercase font-bold tracking-wider mb-1">Expiration</p>
                          <p className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">Never (Lifetime)</p>
                        </div>
                      </div>
                    </div>
                  ) : licenseDetails ? (
                    <div className="bg-slate-50 dark:bg-slate-900/50 rounded-2xl border border-slate-200 dark:border-slate-800 p-5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                        <div>
                          <p className="text-[10px] text-slate-500 uppercase font-bold tracking-wider mb-1">Customer / Plan</p>
                          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">{licenseDetails.customer_email || 'Unknown'}</p>
                          <span className="text-[10px] bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-400 px-2 py-0.5 rounded uppercase font-bold mt-1 inline-block">{licenseDetails.plan}</span>
                        </div>
                        <div>
                          <p className="text-[10px] text-slate-500 uppercase font-bold tracking-wider mb-1">License Prefix</p>
                          <p className="text-sm font-mono text-slate-700 dark:text-slate-300">{licenseDetails.license_prefix || 'Hidden'}-****</p>
                        </div>
                        <div>
                          <p className="text-[10px] text-slate-500 uppercase font-bold tracking-wider mb-1">Activated On</p>
                          <p className="text-sm text-slate-700 dark:text-slate-300">{licenseDetails.activated_at ? format(parseISO(licenseDetails.activated_at), 'dd MMM yyyy, HH:mm') : '-'}</p>
                        </div>
                        <div>
                          <p className="text-[10px] text-slate-500 uppercase font-bold tracking-wider mb-1">Expiration</p>
                          <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">{licenseDetails.expires_at ? format(parseISO(licenseDetails.expires_at), 'dd MMM yyyy') : 'Never (Lifetime)'}</p>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-amber-50 text-amber-700 p-4 rounded-xl text-sm border border-amber-200">
                      License details are currently unavailable.
                    </div>
                  )}
                </div>

                <div className="pt-6 border-t border-slate-100 dark:border-slate-800">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-3">Quick Actions</h4>
                  <div className="flex flex-wrap gap-3">
                    <button type="button" onClick={() => setActiveTab('members')} className="bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors flex items-center gap-2">
                      <Users size={16}/> Manage Members
                    </button>
                    <button type="button" onClick={() => setActiveTab('invitations')} className="bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors flex items-center gap-2">
                      <LinkIcon size={16}/> View Invites
                    </button>
                    <button type="button" onClick={() => setActiveTab('settings')} className="bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors flex items-center gap-2">
                      <Settings size={16}/> Edit Settings
                    </button>
                  </div>
                </div>
              </div>
            </AdminSectionCard>
          </div>
        )}

        {/* TAB B: MEMBERS */}
        {activeTab === 'members' && (
          <div className="animate-in fade-in">
            <AdminSectionCard title={`Workspace Members (${members.length})`} description="Manage members, change their access roles, or remove them from the workspace.">
              <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                {/* Desktop Table View */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm min-w-[600px]">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-bold uppercase tracking-wider text-xs">
                        <th className="py-4 pl-4 pr-2">User</th>
                        <th className="py-4 px-2">Role</th>
                        <th className="py-4 px-2">Status</th>
                        <th className="py-4 px-2">Joined</th>
                        <th className="py-4 pl-2 pr-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium text-slate-700 dark:text-slate-300">
                      {members.map(member => {
                         const isSelf = member.user_id === profile?.id;
                         const isRowOwner = member.role === 'owner';
                         const canEdit = isAdmin && !isSelf && (!isRowOwner || isOwner);

                         return (
                          <tr key={member.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/20">
                            <td className="py-3 pl-4 pr-2 flex items-center gap-3">
                              <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center font-bold text-xs overflow-hidden shrink-0">
                                 {member.profiles?.avatar_url ? (
                                    <img src={member.profiles.avatar_url} alt="avatar" className="w-full h-full object-cover"/>
                                 ) : (
                                    <span>{member.profiles?.full_name?.substring(0,2)?.toUpperCase() || 'U'}</span>
                                 )}
                              </div>
                              <div>
                                <p className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                                   {member.profiles?.full_name || 'Unknown User'}
                                   {isSelf && <span className="text-[9px] bg-indigo-50 text-indigo-600 dark:bg-indigo-900/30 dark:text-indigo-400 px-1.5 py-0.5 rounded-full uppercase tracking-wider">You</span>}
                                </p>
                                <p className="text-xs text-slate-500 font-normal">{member.profiles?.email || 'No email'}</p>
                              </div>
                            </td>
                            <td className="py-3 px-2">
                              {canEdit ? (
                                <select
                                  value={member.role}
                                  onChange={e => handleChangeRole(member, e.target.value)}
                                  className="bg-transparent border border-slate-200 dark:border-slate-700 rounded-lg p-1.5 outline-none text-xs font-semibold cursor-pointer focus:ring-1 focus:ring-indigo-500 text-slate-700 dark:text-slate-300"
                                >
                                  {isOwner && <option value="owner" className="bg-white dark:bg-slate-800 text-slate-950 dark:text-slate-50">Owner</option>}
                                  <option value="admin" className="bg-white dark:bg-slate-800 text-slate-950 dark:text-slate-50">Admin</option>
                                  <option value="editor" className="bg-white dark:bg-slate-800 text-slate-950 dark:text-slate-50">Editor</option>
                                  <option value="member" className="bg-white dark:bg-slate-800 text-slate-950 dark:text-slate-50">Member</option>
                                  <option value="viewer" className="bg-white dark:bg-slate-800 text-slate-950 dark:text-slate-50">Viewer</option>
                                  <option value="guest" className="bg-white dark:bg-slate-800 text-slate-950 dark:text-slate-50">Guest</option>
                                </select>
                              ) : (
                                <span className="capitalize text-xs font-semibold bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded-md">{member.role}</span>
                              )}
                            </td>
                            <td className="py-3 px-2">
                               <span className={`text-[10px] uppercase font-bold px-2 py-1 rounded-full ${member.status === 'active' ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400' : 'bg-amber-50 text-amber-600'}`}>
                                 {member.status || 'Active'}
                               </span>
                            </td>
                            <td className="py-3 px-2 text-xs text-slate-500 font-normal">
                              {member.created_at ? format(parseISO(member.created_at), 'MMM d, yyyy') : '-'}
                            </td>
                            <td className="py-3 pl-2 pr-4 text-right">
                              {canEdit && (
                                <button type="button"
                                  onClick={() => setMemberToRemove(member)}
                                  className="p-1.5 hover:bg-rose-50 text-slate-400 hover:text-rose-600 rounded-lg transition-colors"
                                  title="Remove Member"
                                >
                                  <Trash2 size={16} />
                                </button>
                              )}
                            </td>
                          </tr>
                         );
                      })}
                      {members.length === 0 && (
                         <tr>
                            <td colSpan={5} className="py-8 text-center text-slate-500 text-sm">No members found.</td>
                         </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                
                {/* Mobile Card View */}
                <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                  {members.map(member => {
                    const isSelf = member.user_id === profile?.id;
                    const isRowOwner = member.role === 'owner';
                    const canEdit = isAdmin && !isSelf && (!isRowOwner || isOwner);
                    
                    return (
                      <div key={member.id} className="p-4 bg-white dark:bg-slate-900 flex flex-col gap-3">
                        <div className="flex items-start justify-between">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center font-bold text-sm overflow-hidden shrink-0">
                               {member.profiles?.avatar_url ? (
                                  <img src={member.profiles.avatar_url} alt="avatar" className="w-full h-full object-cover"/>
                               ) : (
                                  <span>{member.profiles?.full_name?.substring(0,2)?.toUpperCase() || 'U'}</span>
                               )}
                            </div>
                            <div>
                              <p className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                                 {member.profiles?.full_name || 'Unknown User'}
                                 {isSelf && <span className="text-[9px] bg-indigo-50 text-indigo-600 dark:bg-indigo-900/30 dark:text-indigo-400 px-1.5 py-0.5 rounded-full uppercase tracking-wider">You</span>}
                              </p>
                              <p className="text-xs text-slate-500 font-medium">{member.profiles?.email || 'No email'}</p>
                            </div>
                          </div>
                          {canEdit && (
                            <button type="button"
                              onClick={() => setMemberToRemove(member)}
                              className="p-2 text-slate-400 hover:text-rose-600 bg-slate-50 hover:bg-rose-50 dark:bg-slate-800 rounded-lg transition-colors"
                              title="Remove Member"
                            >
                              <Trash2 size={16} />
                            </button>
                          )}
                        </div>
                        
                        <div className="flex items-center justify-between mt-1 bg-slate-50 dark:bg-slate-800/50 p-2.5 rounded-xl border border-slate-100 dark:border-slate-800">
                          <div>
                            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Role</p>
                            {canEdit ? (
                              <select
                                value={member.role}
                                onChange={e => handleChangeRole(member, e.target.value)}
                                className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg p-1 outline-none text-xs font-semibold text-slate-700 dark:text-slate-300"
                              >
                                {isOwner && <option value="owner">Owner</option>}
                                <option value="admin">Admin</option>
                                <option value="editor">Editor</option>
                                <option value="member">Member</option>
                                <option value="viewer">Viewer</option>
                                <option value="guest">Guest</option>
                              </select>
                            ) : (
                              <span className="capitalize text-xs font-semibold">{member.role}</span>
                            )}
                          </div>
                          
                          <div className="text-right">
                            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Status</p>
                            <span className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded-full ${member.status === 'active' ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400' : 'bg-amber-50 text-amber-600'}`}>
                              {member.status || 'Active'}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  {members.length === 0 && (
                     <div className="p-8 text-center text-slate-500 text-sm">No members found.</div>
                  )}
                </div>
              </div>
            </AdminSectionCard>
          </div>
        )}

        {/* TAB C: ROLES & ACCESS */}
        {activeTab === 'roles' && (
          <div className="animate-in fade-in">
            <AdminSectionCard title="Roles & Access" description="View available workspace roles and their corresponding permissions matrix.">
              <div className="space-y-8">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-4">Workspace Roles</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                    {[
                      { role: 'Owner', desc: 'Full access to workspace, settings, and destructive actions.' },
                      { role: 'Admin', desc: 'Manage members, campaigns, teams, reports, and templates.' },
                      { role: 'Editor', desc: 'Manage campaigns, content workflow, and tasks.' },
                      { role: 'Member', desc: 'Access assigned/shared campaigns and tasks.' },
                      { role: 'Viewer', desc: 'Read-only access to shared content.' },
                      { role: 'Guest', desc: 'Limited access to explicitly shared items.' },
                    ].map(r => (
                      <div key={r.role} className={innerCardClass}>
                        <h5 className="font-bold text-slate-900 dark:text-white mb-1">{r.role}</h5>
                        <p className="text-sm text-slate-500 dark:text-slate-400">{r.desc}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-6 border-t border-slate-100 dark:border-slate-800">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-4">Permissions Matrix</h4>
                  <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-2xl">
                    <table className="w-full text-left border-collapse text-sm min-w-[600px]">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
                          <th className="py-3 px-4">Permission</th>
                          <th className="py-3 px-2 text-center">Owner</th>
                          <th className="py-3 px-2 text-center">Admin</th>
                          <th className="py-3 px-2 text-center">Editor</th>
                          <th className="py-3 px-2 text-center">Member</th>
                          <th className="py-3 px-2 text-center">Guest</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium text-slate-700 dark:text-slate-300 text-xs">
                         {[
                           { p: 'Manage Workspace Settings', o: true, a: true, e: false, m: false, g: false },
                           { p: 'Manage Members & Roles', o: true, a: true, e: false, m: false, g: false },
                           { p: 'Create & Delete Campaigns', o: true, a: true, e: true, m: false, g: false },
                           { p: 'Manage All Tasks', o: true, a: true, e: true, m: false, g: false },
                           { p: 'View Shared Campaigns', o: true, a: true, e: true, m: true, g: true },
                           { p: 'Delete Workspace', o: true, a: false, e: false, m: false, g: false },
                         ].map((row) => (
                           <tr key={row.p} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/10">
                             <td className="py-3 px-4 font-semibold">{row.p}</td>
                             <td className="py-3 px-2 text-center">{row.o ? <CheckCircle2 size={16} className="text-emerald-500 mx-auto" /> : <X size={16} className="text-slate-300 dark:text-slate-700 mx-auto" />}</td>
                             <td className="py-3 px-2 text-center">{row.a ? <CheckCircle2 size={16} className="text-emerald-500 mx-auto" /> : <X size={16} className="text-slate-300 dark:text-slate-700 mx-auto" />}</td>
                             <td className="py-3 px-2 text-center">{row.e ? <CheckCircle2 size={16} className="text-emerald-500 mx-auto" /> : <X size={16} className="text-slate-300 dark:text-slate-700 mx-auto" />}</td>
                             <td className="py-3 px-2 text-center">{row.m ? <CheckCircle2 size={16} className="text-emerald-500 mx-auto" /> : <X size={16} className="text-slate-300 dark:text-slate-700 mx-auto" />}</td>
                             <td className="py-3 px-2 text-center">{row.g ? <CheckCircle2 size={16} className="text-emerald-500 mx-auto" /> : <X size={16} className="text-slate-300 dark:text-slate-700 mx-auto" />}</td>
                           </tr>
                         ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </AdminSectionCard>
          </div>
        )}

        {/* TAB D: INVITATIONS */}
        {activeTab === 'invitations' && (
          <div className="animate-in fade-in">
            <AdminSectionCard 
              title="Invitations" 
              description="Create and manage active invite links for new workspace members."
              actions={
                <button type="button" 
                  onClick={() => showToast.info('Create invite modal opening... (Implement specific modal hook if needed)')} 
                  className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors flex items-center gap-1.5 shadow-sm"
                >
                  <span>+ Create Invite Link</span>
                </button>
              }
            >
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {invites.map(inv => {
                   const isExpired = inv.expires_at ? new Date(inv.expires_at) < new Date() : false;
                   const isDisabled = (inv as any).disabled || isExpired;
                   
                   return (
                   <div key={inv.id} className={`border ${isDisabled ? 'border-slate-200 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-900/50' : 'border-indigo-100 bg-white dark:border-slate-700 dark:bg-slate-800'} p-5 rounded-2xl flex flex-col justify-between min-h-[200px]`}>
                      <div>
                         <div className="flex justify-between items-start mb-2">
                            <span className={`text-[10px] font-bold uppercase px-2 py-1 rounded-md ${isDisabled ? 'bg-slate-200 text-slate-500 dark:bg-slate-800 dark:text-slate-400' : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400'}`}>
                              {isDisabled ? 'Disabled/Expired' : 'Active'}
                            </span>
                            <span className="text-xs font-semibold bg-slate-100 dark:bg-slate-700 px-2 py-1 rounded-md capitalize text-slate-700 dark:text-slate-300">
                               Role: {inv.role}
                            </span>
                         </div>
                         <p className="text-sm font-mono bg-slate-50 dark:bg-slate-900/50 p-2 rounded-lg truncate text-slate-600 dark:text-slate-400 mb-2 border border-slate-100 dark:border-slate-800">
                           {window.location.origin}/invite/{inv.token}
                         </p>
                         <p className="text-xs text-slate-500 dark:text-slate-400">
                            Scope: {inv.invite_type} <br/>
                            Uses: {inv.use_count || 0} {inv.max_uses ? `/ ${inv.max_uses}` : '(Unlimited)'}
                         </p>
                      </div>
                      <div className="flex gap-2 mt-4 pt-4 border-t border-slate-100 dark:border-slate-800">
                         <button type="button" onClick={() => copyToClipboard(`${window.location.origin}/invite/${inv.token}`)} className="flex-1 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 transition-colors">
                            <Copy size={14} /> Copy Link
                         </button>
                         {!isDisabled && (
                           <button type="button" onClick={() => handleDisableInvite(inv.id)} className="px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-600 dark:bg-rose-900/20 dark:hover:bg-rose-900/40 rounded-lg text-xs font-semibold transition-colors">
                              Revoke
                           </button>
                         )}
                         <button
                           type="button"
                           onClick={() => setInviteToDelete(inv)}
                           className="px-3 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 dark:text-slate-300 dark:border-slate-700 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5"
                         >
                           <Trash2 size={14} />
                           Delete
                         </button>
                      </div>
                   </div>
                )})}
                {invites.length === 0 && (
                  <div className="col-span-1 lg:col-span-2 text-center py-12 border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-3xl text-slate-500">
                     <LinkIcon size={32} className="mx-auto mb-3 opacity-20 text-slate-400" />
                     <p className="font-semibold text-slate-700 dark:text-slate-300">No active invitations</p>
                     <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Create an invite link to add new members.</p>
                  </div>
                )}
              </div>
            </AdminSectionCard>
          </div>
        )}

        <ConfirmDialog
          open={Boolean(inviteToDelete)}
          title="Delete Invite Link"
        description={`Delete the generated invite link${inviteToDelete ? ` for ${window.location.origin}/invite/${inviteToDelete.token}` : ''}? This removes the link permanently and will also remove its acceptance history.`}
        confirmLabel="Delete"
        variant="danger"
        onConfirm={handleDeleteInvite}
        onCancel={() => setInviteToDelete(null)}
      />

        {/* TAB E: ACTIVITY LOG */}
        {activeTab === 'activity' && (
          <div className="animate-in fade-in">
            <AdminSectionCard title="Workspace Activity Log" description="Recent administrative and collaboration activities in this workspace.">
              <div className="space-y-4">
                 {logs.map(log => (
                   <div key={log.id} className="flex gap-4 p-4 border border-slate-100 dark:border-slate-800 rounded-2xl hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                     <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 flex shrink-0 items-center justify-center overflow-hidden">
                       {log.profiles?.avatar_url ? (
                          <img src={log.profiles.avatar_url} alt="actor" className="w-full h-full object-cover"/>
                       ) : (
                          <Activity size={18} className="text-slate-400" />
                       )}
                     </div>
                     <div>
                        <p className="text-sm text-slate-700 dark:text-slate-300">
                           <strong className="text-slate-900 dark:text-white font-semibold">{log.profiles?.full_name || 'System'}</strong> {log.action}
                        </p>
                        <div className="flex items-center gap-2 mt-1">
                           <span className="text-[10px] font-semibold uppercase bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded text-slate-500 dark:text-slate-400">{log.entity_type}</span>
                           <span className="text-xs text-slate-400 flex items-center gap-1"><Clock size={12}/> {log.created_at ? format(parseISO(log.created_at), 'MMM d, HH:mm') : '-'}</span>
                        </div>
                     </div>
                   </div>
                 ))}
                 {logs.length === 0 && (
                    <div className="text-center py-12 text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-3xl">
                      <Activity size={32} className="mx-auto mb-3 opacity-20 text-slate-400" />
                      <p className="font-semibold text-slate-700 dark:text-slate-300">No activity recorded yet.</p>
                    </div>
                 )}
              </div>
            </AdminSectionCard>
          </div>
        )}

        {/* TAB F: WORKSPACE INFO */}
        {activeTab === 'settings' && (
          <div className="animate-in fade-in">
            <AdminSectionCard title="Workspace Settings" description="Update your workspace profiles and configurations.">
              <div className="space-y-8">
                <form onSubmit={handleUpdateWorkspace} className="space-y-5 max-w-2xl">
                   <div>
                      <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1.5">Workspace Name</label>
                      <input 
                        type="text" 
                        value={workspaceName}
                        onChange={e => setWorkspaceName(e.target.value)}
                        required
                        className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500 text-sm font-medium"
                      />
                   </div>
                   
                   <div>
                      <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1.5">Workspace Slug</label>
                      <div className="flex items-center">
                        <span className="px-4 py-3 bg-slate-100 dark:bg-slate-800 border border-r-0 border-slate-200 dark:border-slate-700 rounded-l-xl text-slate-500 text-sm select-none">{window.location.host}/</span>
                        <input 
                          type="text" 
                          value={workspaceSlug}
                          onChange={e => setWorkspaceSlug(e.target.value.toLowerCase().replace(/\s+/g, '-'))}
                          required
                          className="flex-1 px-4 py-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-r-xl text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500 text-sm font-medium font-mono"
                        />
                      </div>
                      <p className="text-xs text-slate-500 mt-1.5">URL friendly identifier. Lowercase, no spaces.</p>
                   </div>

                   <div>
                      <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1.5">Logo URL (Optional)</label>
                      <input 
                        type="url" 
                        value={workspaceLogo}
                        onChange={e => setWorkspaceLogo(e.target.value)}
                        placeholder="https://example.com/logo.png"
                        className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500 text-sm font-medium"
                      />
                   </div>

                   <div className="pt-6 border-t border-slate-200 dark:border-slate-800">
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-4">Feature Flags & Early Access</h4>
                      <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">
                        Control which modules are visible to your team. Useful for hiding unused features or testing them as an admin before a wider rollout.
                      </p>
                      
                      <div className="space-y-4">
                        {AVAILABLE_FEATURES.map(feature => (
                          <div key={feature.id} className="flex items-center justify-between p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                            <div>
                              <p className="font-bold text-slate-900 dark:text-white text-sm">{feature.label}</p>
                              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{feature.desc}</p>
                            </div>
                            <select
                              value={featureFlags[feature.id] || 'all'}
                              onChange={(e) => setFeatureFlags(prev => ({ ...prev, [feature.id]: e.target.value as any }))}
                              className="px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white text-sm font-medium outline-none focus:ring-2 focus:ring-indigo-500 min-w-[160px]"
                            >
                              <option value="all">Available to All</option>
                              <option value="owner_only">Owner/Admin Only</option>
                              <option value="hidden">Disabled / Hidden</option>
                            </select>
                          </div>
                        ))}
                      </div>
                   </div>

                   <div className="pt-6">
                     <button
                        type="submit"
                        disabled={isSavingInfo || !workspaceName.trim() || !workspaceSlug.trim()}
                        className="py-3 px-6 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl text-sm font-bold shadow-sm transition-all flex items-center gap-2"
                     >
                        {isSavingInfo && <Loader2 size={16} className="animate-spin" />}
                        Save Changes
                     </button>
                   </div>
                </form>

                <div className="pt-8 border-t border-rose-100 dark:border-rose-900/30">
                   <h4 className="text-rose-600 dark:text-rose-400 font-bold mb-4 flex items-center gap-2"><ShieldAlert size={18}/> Danger Zone</h4>
                   <div className="space-y-4">
                     <div className="bg-rose-50 dark:bg-rose-950/10 border border-rose-200 dark:border-rose-900/50 rounded-2xl p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                        <div>
                          <p className="font-bold text-slate-900 dark:text-white text-sm">Delete Workspace</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Permanently remove this workspace and all its data. This cannot be undone.</p>
                        </div>
                        <button type="button" disabled className="shrink-0 py-2.5 px-4 bg-rose-600/50 text-white rounded-xl text-xs font-bold cursor-not-allowed">
                          Coming Soon
                        </button>
                     </div>
                     <div className="bg-slate-50 dark:bg-slate-800/30 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                        <div>
                          <p className="font-bold text-slate-900 dark:text-white text-sm">Transfer Ownership</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Transfer full admin rights to another workspace member.</p>
                        </div>
                        <button type="button" disabled className="shrink-0 py-2.5 px-4 bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-400 rounded-xl text-xs font-bold cursor-not-allowed">
                          Coming Soon
                        </button>
                     </div>
                   </div>
                </div>
              </div>
            </AdminSectionCard>
          </div>
        )}

      </div>

      {/* Eviction Confirm Modal */}
      {memberToRemove && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-800 rounded-3xl max-w-[95vw] sm:max-w-sm w-full p-6 shadow-xl border border-slate-100 dark:border-slate-700 relative text-center">
            <button type="button" 
              onClick={() => setMemberToRemove(null)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X size={20} />
            </button>
            
            <div className="w-14 h-14 bg-rose-50 dark:bg-rose-950/20 text-rose-500 rounded-2xl flex items-center justify-center mx-auto mb-4">
               <ShieldAlert size={28} />
            </div>

            <h3 className="text-lg font-bold mb-2 text-slate-900 dark:text-white">Remove Member?</h3>
            <p className="text-slate-400 text-sm mb-6">
              Are you sure you want to remove <b>{memberToRemove.profiles?.full_name}</b> from the workspace? They will lose access to all campaigns and files immediately.
            </p>
            
            <div className="flex gap-3">
              <button type="button"
                onClick={() => setMemberToRemove(null)}
                className="flex-1 py-3 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 rounded-xl text-sm font-semibold transition-colors"
              >
                Cancel
              </button>
              <button type="button"
                onClick={handleRemoveMember}
                className="flex-1 py-3 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-sm font-semibold shadow-sm transition-colors"
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
