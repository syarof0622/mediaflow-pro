import { CustomSelect } from '../components/ui/CustomSelect';
import { PageSizeOption, PaginationBar, slicePaginated } from '../components/ui/PaginationBar';
import { isSupabaseConfigured } from '../lib/supabase';
import { useDemoStore } from '../store/demoStore';
import React, { useState, useEffect } from 'react';
import { useAuthStore } from '../store/authStore';
import {
  Shield,
  Users,
  ShieldAlert,
  Loader2,
  X,
  Settings,
  Trash2,
  CheckCircle2,
  Building,
  Activity,
  Key,
  Link as LinkIcon,
  Clock,
  Copy,
  RefreshCw,
  KeyRound,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Plus,
} from 'lucide-react';
import { workspaceAdminService, WorkspaceMemberWithProfile, ActivityLog } from '../services/workspaceAdminService';
import { inviteService } from '../services/inviteService';
import { Workspace, InviteLink } from '../types';
import { showToast } from '../lib/toast';
import { getPublicAppHost, getPublicAppOrigin } from '../lib/runtimeConfig';
import { format, parseISO } from 'date-fns';
import { useLicense } from '../contexts/LicenseContext';
import { isOwnerMode } from '../lib/distributionMode';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { WorkspaceAdminSkeleton } from '../components/layout/PageSkeletons';
import { ListRowsSkeleton } from '../components/layout/LoadingSkeleton';
import { PageHeader } from '../components/layout/PageShell';

type Tab = 'overview' | 'members' | 'roles' | 'invitations' | 'activity' | 'settings';

const AVAILABLE_FEATURES = [
  { id: 'projects', label: 'Campaigns', desc: 'Manage marketing campaigns' },
  { id: 'portfolios', label: 'Media Programs', desc: 'Group campaigns into portfolios' },
  { id: 'goals', label: 'Publication Goals', desc: 'Track workspace objectives' },
  { id: 'workload', label: 'Team Capacity', desc: 'Monitor member assignments' },
  { id: 'reports', label: 'Media Reports', desc: 'Analytics and reporting tools' },
  { id: 'social_monitoring', label: 'Social Monitor', desc: 'Social Media Monitoring & API connectors' },
  { id: 'automations', label: 'Workflows', desc: 'Automate repetitive tasks' },
  { id: 'forms', label: 'Creative Requests', desc: 'Intake forms for requests' },
  { id: 'templates', label: 'Content Templates', desc: 'Reusable project templates' },
  { id: 'brainstorming', label: 'Mind Map', desc: 'AI-assisted idea generation' },
];

const RBAC_ROLES = [
  {
    role: 'Owner',
    badgeClass: 'bg-[#EEF2FF] text-[#4338CA]',
    desc: 'Billing, Transfer Ownership, System Logs & Delete Workspace',
  },
  {
    role: 'Admin',
    badgeClass: 'bg-[#DCFCE7] text-[#15803D]',
    desc: 'Manage Members, Invites, Feature Flags & All Campaigns',
  },
  {
    role: 'Editor',
    badgeClass: 'bg-[#F4F5F7] text-[#14151A]',
    desc: 'Create Campaigns, Approve Assets, AI Studio & Reports',
  },
  {
    role: 'Member',
    badgeClass: 'bg-[#F4F5F7] text-[#14151A]',
    desc: 'Collaborate on assigned campaigns, deliverables & comments',
  },
  {
    role: 'Viewer',
    badgeClass: 'bg-[#F4F5F7] text-[#666D7C]',
    desc: 'Read-only Campaign Portal & Timestamp Review Comments',
  },
  {
    role: 'Guest',
    badgeClass: 'bg-[#F4F5F7] text-[#666D7C]',
    desc: 'Limited access to explicitly shared items',
  },
];

interface AdminSectionCardProps {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}

function AdminSectionCard({ title, description, actions, children }: AdminSectionCardProps) {
  return (
    <div className="rounded-[14px] border border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div>
          <h3 className="text-[15px] font-bold text-[#14151A] dark:text-white">{title}</h3>
          {description && (
            <p className="text-[#666D7C] dark:text-slate-400 text-[12px] mt-0.5">{description}</p>
          )}
        </div>
        {actions && <div className="flex items-center gap-2.5 shrink-0">{actions}</div>}
      </div>
      {children}
    </div>
  );
}

export function WorkspaceAdminPage() {
  const { workspace: authWorkspace, profile, workspaceRole } = useAuthStore();
  const { currentWorkspace } = useDemoStore();
  const { details: licenseDetails, removeLicense } = useLicense();
  const activeWorkspace = isSupabaseConfigured ? authWorkspace : currentWorkspace;

  const [activeTab, setActiveTab] = useState<Tab>('members');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [overview, setOverview] = useState<any>(null);
  const [members, setMembers] = useState<WorkspaceMemberWithProfile[]>([]);
  const [invites, setInvites] = useState<InviteLink[]>([]);
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [pagedLogs, setPagedLogs] = useState<ActivityLog[]>([]);
  const [logsTotal, setLogsTotal] = useState(0);
  const [logsPage, setLogsPage] = useState(1);
  const [logsPerPage, setLogsPerPage] = useState(10);
  const [membersPage, setMembersPage] = useState(1);
  const [membersPageSize, setMembersPageSize] = useState<PageSizeOption>(10);
  const [invitesPage, setInvitesPage] = useState(1);
  const [invitesPageSize, setInvitesPageSize] = useState<PageSizeOption>(10);
  const [logsEntityFilter, setLogsEntityFilter] = useState('all');
  const [isLoadingLogsPage, setIsLoadingLogsPage] = useState(false);
  const [, setWorkspaceInfo] = useState<Partial<Workspace> | null>(null);

  const [workspaceName, setWorkspaceName] = useState('');
  const [workspaceSlug, setWorkspaceSlug] = useState('');
  const [workspaceLogo, setWorkspaceLogo] = useState('');
  const [featureFlags, setFeatureFlags] = useState<Record<string, 'all' | 'owner_only' | 'hidden'>>({});
  const [isSavingInfo, setIsSavingInfo] = useState(false);
  const [memberToRemove, setMemberToRemove] = useState<WorkspaceMemberWithProfile | null>(null);
  const [inviteToDelete, setInviteToDelete] = useState<InviteLink | null>(null);
  const [isDeletingInvite, setIsDeletingInvite] = useState(false);

  // Create Invite Link Modal
  const [isCreateInviteOpen, setIsCreateInviteOpen] = useState(false);
  const [newInviteRole, setNewInviteRole] = useState<'admin' | 'editor' | 'member' | 'viewer' | 'guest'>('member');
  const [newInviteExpiryDays, setNewInviteExpiryDays] = useState(7);
  const [newInviteMaxUses, setNewInviteMaxUses] = useState('');
  const [isCreatingInvite, setIsCreatingInvite] = useState(false);

  const isAdmin = !isSupabaseConfigured || workspaceRole === 'owner' || workspaceRole === 'admin';
  const isOwner = !isSupabaseConfigured || workspaceRole === 'owner';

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
        workspaceAdminService.listWorkspaceActivityLogs(activeWorkspace.id),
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

  const loadPagedActivityLogs = async (
    page = logsPage,
    pageSize = logsPerPage,
    entityFilter = logsEntityFilter
  ) => {
    if (!activeWorkspace?.id || !isAdmin) return;
    setIsLoadingLogsPage(true);
    try {
      const { logs: pageRows, total } = await workspaceAdminService.listWorkspaceActivityLogsPage(
        activeWorkspace.id,
        page,
        pageSize,
        entityFilter
      );
      setPagedLogs(pageRows);
      setLogsTotal(total);
    } catch (err) {
      console.error('Failed to load paginated activity logs:', err);
    } finally {
      setIsLoadingLogsPage(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'activity' && activeWorkspace?.id && isAdmin) {
      loadPagedActivityLogs(logsPage, logsPerPage, logsEntityFilter);
    }
  }, [activeTab, activeWorkspace?.id, isAdmin, logsPage, logsPerPage, logsEntityFilter]);

  const handleSaveGovernanceFlags = async () => {
    if (!activeWorkspace?.id || !isAdmin) return;
    setIsSavingInfo(true);
    try {
      await workspaceAdminService.updateWorkspace(activeWorkspace.id, {
        feature_flags: featureFlags,
      });
      showToast.success('Feature flags & governance saved.');
      loadData();
    } catch (err) {
      console.error(err);
      showToast.error('Failed to save feature flags.');
    } finally {
      setIsSavingInfo(false);
    }
  };

  const handleUpdateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workspaceName.trim() || !workspaceSlug.trim() || !activeWorkspace?.id || !isAdmin) return;

    setIsSavingInfo(true);
    try {
      const updates = {
        name: workspaceName,
        slug: workspaceSlug.toLowerCase().replace(/\s+/g, '-'),
        logo_url: workspaceLogo,
        feature_flags: featureFlags,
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

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace?.id || !isAdmin) return;
    if (!isSupabaseConfigured) {
      showToast.info('Demo mode: Invite links are managed when Supabase is connected.');
      setIsCreateInviteOpen(false);
      return;
    }

    setIsCreatingInvite(true);
    try {
      const expiresAt = new Date(Date.now() + newInviteExpiryDays * 86400000).toISOString();
      const created = await inviteService.createInviteLink({
        workspace_id: activeWorkspace.id,
        invite_type: 'workspace',
        role: newInviteRole,
        expires_at: expiresAt,
        max_uses: newInviteMaxUses ? Number(newInviteMaxUses) : undefined,
        created_by: profile?.id,
      });
      const url = `${getPublicAppOrigin()}/invite/${created.token}`;
      navigator.clipboard?.writeText(url).catch(() => {});
      showToast.success('Invite link created and copied to clipboard.');
      setIsCreateInviteOpen(false);
      setNewInviteMaxUses('');
      loadData();
    } catch (err: any) {
      console.error(err);
      showToast.error(err?.message || 'Failed to create invite link.');
    } finally {
      setIsCreatingInvite(false);
    }
  };

  const handleChangeRole = async (member: WorkspaceMemberWithProfile, newRole: string) => {
    if (!activeWorkspace?.id || !isAdmin) return;
    if (member.user_id === profile?.id) {
      showToast.error('You cannot change your own role here.');
      return;
    }
    if (member.role === 'owner' && !isOwner) {
      showToast.error("Only the owner can change another owner's role.");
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
    if (!isAdmin || !inviteToDelete || isDeletingInvite) return;
    const targetId = inviteToDelete.id;
    setIsDeletingInvite(true);
    try {
      await workspaceAdminService.deleteInviteLink(targetId);
      setInvites((prev) => prev.filter((item) => item.id !== targetId));
      showToast.success('Invite link deleted.');
      setInviteToDelete(null);
      await loadData();
    } catch (err: any) {
      console.error(err);
      showToast.error(err?.message || 'Failed to delete invite link.');
    } finally {
      setIsDeletingInvite(false);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    showToast.success('Link copied to clipboard!');
  };

  if (isLoading) {
    return <WorkspaceAdminSkeleton />;
  }

  if (!isAdmin) {
    return (
      <div className="p-4 sm:p-8 w-full h-full min-h-[calc(100dvh-64px)] flex flex-col items-center justify-center">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 rounded-[16px] p-8 text-center border border-[#EAECEF] dark:border-slate-800">
          <div className="w-12 h-12 bg-[#FEE2E2] text-[#DC2626] rounded-[12px] flex items-center justify-center mx-auto mb-4">
            <ShieldAlert size={24} />
          </div>
          <h2 className="text-[18px] font-bold text-[#14151A] dark:text-white mb-2">Access Denied</h2>
          <p className="text-[13px] text-[#666D7C] dark:text-slate-400 mb-6">
            You do not have permission to view the Workspace Admin area. Only Workspace Owners and Administrators can access this page.
          </p>
          <button
            type="button"
            onClick={() => window.history.back()}
            className="w-full h-[38px] bg-[#18181B] hover:bg-[#27272A] text-white rounded-[8px] text-[13px] font-semibold transition-colors cursor-pointer"
          >
            Go Back
          </button>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="h-full flex flex-col items-center justify-center bg-white dark:bg-slate-950 p-6 text-center min-h-[500px]">
        <ShieldAlert className="w-10 h-10 text-[#DC2626] mb-3" />
        <h3 className="text-[16px] font-bold text-[#14151A] dark:text-white mb-1.5">Error Loading Data</h3>
        <p className="text-[13px] text-[#666D7C] max-w-sm mb-5">{error}</p>
        <button
          type="button"
          onClick={loadData}
          className="h-[36px] px-4 bg-[#18181B] hover:bg-[#27272A] text-white rounded-[8px] text-[12.5px] font-semibold transition-colors cursor-pointer"
        >
          Try Again
        </button>
      </div>
    );
  }

  const ownerMember = members.find((m) => m.role === 'owner');
  const ownerEmail = ownerMember?.profiles?.email || profile?.email || '';
  const pendingInvites = invites.filter((inv) => {
    const isExpired = inv.expires_at ? new Date(inv.expires_at) < new Date() : false;
    return !(inv as any).disabled && !isExpired;
  });

  const tabs = [
    { id: 'overview', label: 'Overview', icon: Building },
    { id: 'members', label: `Members (${members.length})`, icon: Users },
    { id: 'roles', label: 'Roles & Feature Flags', icon: Shield },
    { id: 'invitations', label: `Invitations (${invites.length})`, icon: LinkIcon },
    { id: 'activity', label: 'Activity Log', icon: Activity },
    { id: 'settings', label: 'Workspace Info', icon: Settings },
  ] as const;

  const avatarTones = [
    'bg-[#DBEAFE] text-[#1D4ED8]',
    'bg-[#FCE7F3] text-[#BE185D]',
    'bg-[#FEF3C7] text-[#B45309]',
    'bg-[#DCFCE7] text-[#15803D]',
  ];

  return (
    <div className="mobile-page-canvas flex-1 flex flex-col h-full bg-[#F8F9FB] sm:bg-white dark:bg-slate-950 overflow-hidden relative">
      {/* Main Scrollable Content */}
      <div className="flex-1 overflow-y-auto w-full px-4 sm:px-7 pt-4 sm:pt-6 pb-28 sm:pb-10 bg-[#F8F9FB] sm:bg-white dark:bg-slate-950">
        <div className="w-full space-y-4 sm:space-y-5">
          <PageHeader
            title="Workspace Admin"
            badge={
              <span className="bg-[#EEF2FF] text-[#4338CA] px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wide inline-flex items-center gap-1 leading-none">
                <KeyRound size={11} /> {workspaceRole}
              </span>
            }
            subtitle={`Governance, workspace member roles, permissions, invitations, and activity trails across ${activeWorkspace?.name || 'Workspace'}.`}
            actionsClassName="flex items-center justify-between sm:justify-end gap-2.5 shrink-0 flex-wrap"
            actions={
              <>
              <div className="hidden lg:flex items-center -space-x-1.5 mr-1">
                {members.slice(0, 4).map((m, idx) => (
                  <div
                    key={m.id}
                    className={`w-[30px] h-[30px] rounded-full border-2 border-white dark:border-slate-950 flex items-center justify-center text-[11px] font-bold overflow-hidden ${avatarTones[idx % avatarTones.length]}`}
                    title={m.profiles?.full_name || m.profiles?.email}
                  >
                    {m.profiles?.avatar_url ? (
                      <img src={m.profiles.avatar_url} alt="" className="w-full h-full object-cover" />
                    ) : (
                      (m.profiles?.full_name?.[0] || 'U').toUpperCase()
                    )}
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => setIsCreateInviteOpen(true)}
                  className="w-[30px] h-[30px] rounded-full bg-[#F4F5F7] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 flex items-center justify-center text-[#666D7C] hover:text-[#14151A] cursor-pointer"
                  title="Create invite link"
                >
                  <Plus size={13} />
                </button>
              </div>

              <button
                type="button"
                onClick={loadData}
                className="h-[34px] px-3 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 hover:bg-[#F8F9FB] rounded-[8px] text-[12px] font-semibold text-[#14151A] dark:text-slate-200 transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw size={13} /> Refresh
              </button>
              {activeTab === 'roles' ? (
                <button
                  type="button"
                  onClick={handleSaveGovernanceFlags}
                  disabled={isSavingInfo}
                  className="h-[34px] px-3.5 bg-[#18181B] hover:bg-[#27272A] disabled:opacity-50 text-white rounded-[8px] text-[12.5px] font-semibold transition-colors cursor-pointer"
                >
                  {isSavingInfo ? 'Saving...' : 'Save Governance'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsCreateInviteOpen(true)}
                  className="h-[34px] px-3.5 bg-[#18181B] hover:bg-[#27272A] text-white rounded-[8px] text-[12.5px] font-semibold transition-colors cursor-pointer"
                >
                  Create Invite Link
                </button>
              )}
            </>
            }
          />

          {/* 4 KPI Cards matching Pendev bMSDu */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="rounded-[12px] border border-[#EAECEF] dark:border-slate-800 bg-[#FAFAFB] dark:bg-slate-900 px-[18px] h-[90px] flex flex-col justify-center gap-1">
              <p className="text-[24px] font-bold text-[#14151A] dark:text-white leading-tight tabular-nums">
                {overview?.totalMembers ?? members.length}
              </p>
              <p className="text-[11.5px] font-medium text-[#666D7C]">Total Members</p>
            </div>
            <div className="rounded-[12px] border border-[#EAECEF] dark:border-slate-800 bg-[#FAFAFB] dark:bg-slate-900 px-[18px] h-[90px] flex flex-col justify-center gap-1">
              <p className="text-[24px] font-bold text-[#14151A] dark:text-white leading-tight tabular-nums">
                {overview?.admins ?? members.filter((m) => m.role === 'owner' || m.role === 'admin').length}
              </p>
              <p className="text-[11.5px] font-medium text-[#666D7C]">Admins &amp; Owners</p>
            </div>
            <div className="rounded-[12px] border border-[#EAECEF] dark:border-slate-800 bg-[#FAFAFB] dark:bg-slate-900 px-[18px] h-[90px] flex flex-col justify-center gap-1">
              <p className="text-[24px] font-bold text-[#14151A] dark:text-white leading-tight tabular-nums">
                {overview?.activeCampaigns ?? 0}
              </p>
              <p className="text-[11.5px] font-medium text-[#666D7C]">Active Campaigns</p>
            </div>
            <div className="rounded-[12px] border border-[#EAECEF] dark:border-slate-800 bg-[#FAFAFB] dark:bg-slate-900 px-[18px] h-[90px] flex flex-col justify-center gap-1">
              <p className="text-[24px] font-bold text-[#14151A] dark:text-white leading-tight tabular-nums">
                {overview?.activeInvites ?? pendingInvites.length}
              </p>
              <p className="text-[11.5px] font-medium text-[#666D7C]">Pending Invites</p>
            </div>
          </div>

          {/* Segmented Section Tabs + Owner Pill matching WlHAI / bMSDu */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="overflow-x-auto scrollbar-hide">
              <div className="inline-flex gap-1 p-[3px] rounded-[9px] bg-[#F4F5F7] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 min-w-max">
                {tabs.map((tab) => {
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      type="button"
                      key={tab.id}
                      onClick={() => setActiveTab(tab.id)}
                      className={`px-3 py-1.5 rounded-[7px] text-[12px] transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-white dark:bg-slate-900 text-[#14151A] dark:text-white font-semibold border border-[#EAECEF] dark:border-slate-700'
                          : 'text-[#666D7C] font-medium hover:text-[#14151A] dark:hover:text-slate-300 border border-transparent'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {ownerEmail && (
              <span className="hidden lg:inline-flex items-center px-2.5 py-1 rounded-full bg-[#DCFCE7] text-[#15803D] text-[11px] font-semibold">
                Owner: {ownerEmail}
              </span>
            )}
          </div>

          {/* TAB CONTENT AREA */}
          <div>
            {/* TAB A: OVERVIEW */}
            {activeTab === 'overview' && (
              <AdminSectionCard
                title="Workspace Overview"
                description="General status, active application license, and administrative shortcuts."
              >
                <div className="space-y-6">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="rounded-[12px] border border-[#EAECEF] dark:border-slate-800 bg-[#FAFAFB] dark:bg-slate-800/30 p-4">
                      <p className="text-[11px] text-[#666D7C] uppercase tracking-wider font-semibold mb-1">
                        Workspace ID
                      </p>
                      <p className="text-[13px] font-mono text-[#14151A] dark:text-slate-200 select-all truncate">
                        {activeWorkspace?.id}
                      </p>
                    </div>
                    <div className="rounded-[12px] border border-[#EAECEF] dark:border-slate-800 bg-[#FAFAFB] dark:bg-slate-800/30 p-4">
                      <p className="text-[11px] text-[#666D7C] uppercase tracking-wider font-semibold mb-1">
                        Total Teams
                      </p>
                      <p className="text-[13.5px] font-semibold text-[#14151A] dark:text-slate-200">
                        {overview?.totalTeams || 0} teams registered
                      </p>
                    </div>
                  </div>

                  <div className="pt-5 border-t border-[#EAECEF] dark:border-slate-800">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3.5">
                      <h4 className="text-[13.5px] font-bold text-[#14151A] dark:text-white flex items-center gap-2">
                        <Shield size={15} className="text-[#16A34A]" /> Active Application License
                      </h4>
                      {!isOwnerMode() && (
                        <button
                          type="button"
                          onClick={removeLicense}
                          className="bg-[#FEE2E2] hover:bg-[#FECACA] text-[#DC2626] px-3 py-1.5 rounded-[8px] text-[12px] font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
                        >
                          <Key size={13} /> Change App License
                        </button>
                      )}
                    </div>

                    {isOwnerMode() ? (
                      <div className="bg-[#FAFAFB] dark:bg-slate-800/30 rounded-[12px] border border-[#EAECEF] dark:border-slate-800 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                        <div>
                          <p className="text-[10.5px] text-[#666D7C] uppercase font-semibold tracking-wider mb-1">
                            Customer / Plan
                          </p>
                          <p className="text-[13px] font-semibold text-[#14151A] dark:text-white">System Owner</p>
                          <span className="text-[10px] bg-[#EEF2FF] text-[#4338CA] px-2 py-0.5 rounded-full uppercase font-semibold mt-1 inline-block">
                            UNLIMITED
                          </span>
                        </div>
                        <div>
                          <p className="text-[10.5px] text-[#666D7C] uppercase font-semibold tracking-wider mb-1">
                            License Prefix
                          </p>
                          <p className="text-[13px] font-mono text-[#14151A] dark:text-slate-300">HQ-CENTRAL</p>
                        </div>
                        <div>
                          <p className="text-[10.5px] text-[#666D7C] uppercase font-semibold tracking-wider mb-1">
                            Activated On
                          </p>
                          <p className="text-[13px] text-[#14151A] dark:text-slate-300">System Genesis</p>
                        </div>
                        <div>
                          <p className="text-[10.5px] text-[#666D7C] uppercase font-semibold tracking-wider mb-1">
                            Expiration
                          </p>
                          <p className="text-[13px] font-semibold text-[#15803D]">Never (Lifetime)</p>
                        </div>
                      </div>
                    ) : licenseDetails ? (
                      <div className="bg-[#FAFAFB] dark:bg-slate-800/30 rounded-[12px] border border-[#EAECEF] dark:border-slate-800 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                        <div>
                          <p className="text-[10.5px] text-[#666D7C] uppercase font-semibold tracking-wider mb-1">
                            Customer / Plan
                          </p>
                          <p className="text-[13px] font-semibold text-[#14151A] dark:text-white">
                            {licenseDetails.customer_email || 'Unknown'}
                          </p>
                          <span className="text-[10px] bg-[#EEF2FF] text-[#4338CA] px-2 py-0.5 rounded-full uppercase font-semibold mt-1 inline-block">
                            {licenseDetails.plan}
                          </span>
                        </div>
                        <div>
                          <p className="text-[10.5px] text-[#666D7C] uppercase font-semibold tracking-wider mb-1">
                            License Prefix
                          </p>
                          <p className="text-[13px] font-mono text-[#14151A] dark:text-slate-300">
                            {licenseDetails.license_prefix || 'Hidden'}-****
                          </p>
                        </div>
                        <div>
                          <p className="text-[10.5px] text-[#666D7C] uppercase font-semibold tracking-wider mb-1">
                            Activated On
                          </p>
                          <p className="text-[13px] text-[#14151A] dark:text-slate-300">
                            {licenseDetails.activated_at
                              ? format(parseISO(licenseDetails.activated_at), 'dd MMM yyyy, HH:mm')
                              : '-'}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10.5px] text-[#666D7C] uppercase font-semibold tracking-wider mb-1">
                            Expiration
                          </p>
                          <p className="text-[13px] font-semibold text-[#14151A] dark:text-slate-300">
                            {licenseDetails.expires_at
                              ? format(parseISO(licenseDetails.expires_at), 'dd MMM yyyy')
                              : 'Never (Lifetime)'}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="bg-[#FEF3C7] text-[#B45309] p-4 rounded-[10px] text-[13px]">
                        License details are currently unavailable.
                      </div>
                    )}
                  </div>

                  <div className="pt-5 border-t border-[#EAECEF] dark:border-slate-800">
                    <h4 className="text-[13.5px] font-bold text-[#14151A] dark:text-white mb-3">Quick Actions</h4>
                    <div className="flex flex-wrap gap-2.5">
                      <button
                        type="button"
                        onClick={() => setActiveTab('members')}
                        className="h-[34px] px-3.5 bg-[#F4F5F7] hover:bg-[#EAECEF] dark:bg-slate-800 text-[#14151A] dark:text-slate-200 rounded-[8px] text-[12.5px] font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
                      >
                        <Users size={14} /> Manage Members
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('roles')}
                        className="h-[34px] px-3.5 bg-[#F4F5F7] hover:bg-[#EAECEF] dark:bg-slate-800 text-[#14151A] dark:text-slate-200 rounded-[8px] text-[12.5px] font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
                      >
                        <Shield size={14} /> Roles &amp; Feature Flags
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('invitations')}
                        className="h-[34px] px-3.5 bg-[#F4F5F7] hover:bg-[#EAECEF] dark:bg-slate-800 text-[#14151A] dark:text-slate-200 rounded-[8px] text-[12.5px] font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
                      >
                        <LinkIcon size={14} /> Manage Invitations
                      </button>
                    </div>
                  </div>
                </div>
              </AdminSectionCard>
            )}

            {/* TAB B: MEMBERS GOVERNANCE TABLE matching bMSDu */}
            {activeTab === 'members' && (
              <div className="rounded-[14px] border border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-[#EAECEF] dark:divide-slate-800 overflow-hidden">
                {members.length === 0 ? (
                  <div className="p-10 text-center text-[13px] text-[#666D7C]">No workspace members found.</div>
                ) : (
                  <>
                    {slicePaginated(members, membersPage, membersPageSize).map((member) => {
                    const isSelf = member.user_id === profile?.id;
                    const isRowOwner = member.role === 'owner';
                    const canEdit = isAdmin && !isSelf && (!isRowOwner || isOwner);
                    const joinedLabel = member.created_at
                      ? format(parseISO(member.created_at), 'MMM dd, yyyy')
                      : 'Active';
                    const statusLabel = member.status === 'invited' ? 'Invited' : 'Active';

                    return (
                      <div
                        key={member.id}
                        className="px-5 py-3.5 min-h-[72px] flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FAFAFB] dark:hover:bg-slate-800/30 transition-colors"
                      >
                        {/* Left: Name + Email */}
                        <div className="sm:w-[320px] min-w-0">
                          <p className="text-[13.5px] font-semibold text-[#14151A] dark:text-white flex items-center gap-2 truncate">
                            <span className="truncate">{member.profiles?.full_name || 'Unknown User'}</span>
                            {isSelf && (
                              <span className="text-[10px] bg-[#EEF2FF] text-[#4338CA] px-2 py-0.5 rounded-full font-semibold shrink-0">
                                You
                              </span>
                            )}
                          </p>
                          <p className="text-[11.5px] text-[#666D7C] truncate">
                            {member.profiles?.email || 'No email'}
                          </p>
                        </div>

                        {/* Middle: Role pill/selector */}
                        <div className="flex items-center gap-3">
                          {canEdit ? (
                            <div className="relative">
                              <CustomSelect
                                value={member.role}
                                onChange={(e) => handleChangeRole(member, e.target.value)}
                                className="no-chevron h-[30px] appearance-none bg-[#F4F5F7] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-[7px] pl-3 pr-8 text-[11.5px] font-semibold text-[#14151A] dark:text-white capitalize outline-none cursor-pointer focus:border-[#7C6AF2]"
                              >
                                {isOwner && <option value="owner">Owner</option>}
                                <option value="admin">Admin</option>
                                <option value="editor">Editor</option>
                                <option value="member">Member</option>
                                <option value="viewer">Viewer</option>
                                <option value="guest">Guest</option>
                              </CustomSelect>
                              <ChevronDown
                                size={12}
                                className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[#666D7C]"
                              />
                            </div>
                          ) : (
                            <span className="inline-flex items-center h-[28px] px-2.5 rounded-[7px] bg-[#F4F5F7] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 text-[11.5px] font-semibold text-[#14151A] dark:text-white capitalize">
                              {member.role}
                            </span>
                          )}
                        </div>

                        {/* Right: Date + Status + Optional Delete */}
                        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                          <span className="text-[12px] text-[#666D7C] tabular-nums">
                            {joinedLabel} &nbsp;•&nbsp; {statusLabel}
                          </span>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => setMemberToRemove(member)}
                              className="p-1.5 rounded-[7px] text-[#949BA8] hover:text-[#DC2626] hover:bg-[#FEE2E2]/50 transition-colors cursor-pointer"
                              title="Remove Member"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  <div className="px-5 pb-3.5">
                    <PaginationBar
                      totalItems={members.length}
                      currentPage={membersPage}
                      pageSize={membersPageSize}
                      onPageChange={setMembersPage}
                      onPageSizeChange={setMembersPageSize}
                      pageSizeOptions={[10, 25, 50, 'all']}
                      itemLabel="member"
                    />
                  </div>
                  </>
                )}
              </div>
            )}

            {/* TAB C: ROLES, PENDING INVITES & FEATURE FLAGS matching WlHAI */}
            {activeTab === 'roles' && (
              <div className="space-y-3.5">
                {/* Top 2-Column Matrix Grid */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                  {/* Role Access Matrix Card */}
                  <div className="rounded-[14px] border border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 pb-1">
                      <h3 className="text-[14.5px] font-bold text-[#14151A] dark:text-white">
                        Role Access Matrix
                      </h3>
                      <span className="px-2.5 py-1 rounded-full bg-[#F4F5F7] dark:bg-slate-800 text-[#14151A] dark:text-slate-200 text-[11px] font-semibold">
                        {RBAC_ROLES.length} RBAC Roles
                      </span>
                    </div>
                    <div className="space-y-2">
                      {RBAC_ROLES.map((r) => (
                        <div
                          key={r.role}
                          className="bg-[#F8F9FB] dark:bg-slate-800/40 border border-[#EAECEF] dark:border-slate-800 rounded-[8px] px-3 py-2 flex items-center justify-between gap-2.5"
                        >
                          <span className="text-[11.5px] text-[#666D7C] dark:text-slate-300 leading-snug">
                            {r.desc}
                          </span>
                          <span
                            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0 ${r.badgeClass}`}
                          >
                            {r.role}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Pending Team Invitations Card */}
                  <div className="rounded-[14px] border border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 pb-1">
                      <h3 className="text-[14.5px] font-bold text-[#14151A] dark:text-white">
                        Pending Team Invitations
                      </h3>
                      <button
                        type="button"
                        onClick={() => setIsCreateInviteOpen(true)}
                        className="h-[28px] px-2.5 rounded-[8px] bg-[#18181B] hover:bg-[#27272A] text-white text-[12px] font-semibold cursor-pointer"
                      >
                        + Invite
                      </button>
                    </div>

                    {pendingInvites.length === 0 ? (
                      <div className="bg-[#F8F9FB] dark:bg-slate-800/40 border border-dashed border-[#EAECEF] dark:border-slate-700 rounded-[10px] p-8 text-center text-[12.5px] text-[#666D7C]">
                        No active invitations right now. Click &ldquo;+ Invite&rdquo; to generate an invite link.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {pendingInvites.slice(0, 5).map((inv) => (
                          <div
                            key={inv.id}
                            className="bg-[#F8F9FB] dark:bg-slate-800/40 border border-[#EAECEF] dark:border-slate-800 rounded-[8px] px-3 py-2 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="text-[12px] font-mono font-semibold text-[#14151A] dark:text-white truncate">
                                /invite/{inv.token}
                              </p>
                              <p className="text-[11px] text-[#949BA8] mt-0.5">
                                Uses: {inv.use_count || 0}
                                {inv.max_uses ? ` / ${inv.max_uses}` : ' (Unlimited)'}
                                {inv.expires_at
                                  ? ` • Exp ${format(parseISO(inv.expires_at), 'MMM d')}`
                                  : ''}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="px-2.5 py-1 rounded-full bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-700 text-[11px] font-semibold text-[#14151A] dark:text-slate-200 capitalize">
                                {inv.role}
                              </span>
                              <button
                                type="button"
                                onClick={() => copyToClipboard(`${getPublicAppOrigin()}/invite/${inv.token}`)}
                                className="px-2.5 py-1 rounded-full bg-[#EEF2FF] text-[#4338CA] text-[11px] font-semibold hover:opacity-90 cursor-pointer"
                              >
                                Copy
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Full-Width Feature Visibility Flags Card matching WlHAI */}
                <div className="rounded-[14px] border border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h3 className="text-[14.5px] font-bold text-[#14151A] dark:text-white">
                        Feature Visibility Flags (workspace.feature_flags)
                      </h3>
                      <p className="text-[11.5px] text-[#666D7C] mt-0.5">
                        Controls FeatureGuard routing and Sidebar navigation items across workspace members.
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="px-2.5 py-1 rounded-full bg-[#DCFCE7] text-[#15803D] text-[11px] font-semibold">
                        {AVAILABLE_FEATURES.length} Modules Configured
                      </span>
                      <button
                        type="button"
                        onClick={handleSaveGovernanceFlags}
                        disabled={isSavingInfo}
                        className="h-[30px] px-3 rounded-[8px] bg-[#18181B] hover:bg-[#27272A] disabled:opacity-50 text-white text-[11.5px] font-semibold cursor-pointer"
                      >
                        {isSavingInfo ? 'Saving...' : 'Save Flags'}
                      </button>
                    </div>
                  </div>

                  {/* 3-Column Feature Matrix */}
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                    {AVAILABLE_FEATURES.map((feature) => {
                      const val = featureFlags[feature.id] || 'all';
                      const pillStyle =
                        val === 'all'
                          ? 'bg-[#DCFCE7] text-[#15803D]'
                          : val === 'owner_only'
                            ? 'bg-[#FEF3C7] text-[#B45309]'
                            : 'bg-[#F4F5F7] text-[#666D7C]';
                      return (
                        <div
                          key={feature.id}
                          className="bg-[#F8F9FB] dark:bg-slate-800/40 border border-[#EAECEF] dark:border-slate-800 rounded-[9px] px-3 py-2.5 flex items-center justify-between gap-2"
                        >
                          <span className="text-[11.5px] font-semibold text-[#14151A] dark:text-white truncate">
                            {feature.id} ({feature.label})
                          </span>
                          <div className="relative shrink-0">
                            <CustomSelect
                              value={val}
                              onChange={(e) =>
                                setFeatureFlags((prev) => ({
                                  ...prev,
                                  [feature.id]: e.target.value as 'all' | 'owner_only' | 'hidden',
                                }))
                              }
                              className={`no-chevron appearance-none h-[26px] pl-2.5 pr-6 rounded-full text-[11px] font-semibold outline-none cursor-pointer ${pillStyle}`}
                            >
                              <option value="all">All Members</option>
                              <option value="owner_only">Owner / Admin</option>
                              <option value="hidden">Hidden</option>
                            </CustomSelect>
                            <ChevronDown
                              size={11}
                              className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 opacity-75"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Recent Governance Activity Strip */}
                  <div className="bg-[#F8F9FB] dark:bg-slate-800/30 border border-[#EAECEF] dark:border-slate-800 rounded-[10px] px-3.5 py-3 space-y-2">
                    <p className="text-[10.5px] font-bold tracking-wider uppercase text-[#949BA8]">
                      Recent Governance Activity Log
                    </p>
                    {logs.length === 0 ? (
                      <p className="text-[12px] text-[#666D7C]">No governance updates logged yet.</p>
                    ) : (
                      logs.slice(0, 2).map((log) => (
                        <div
                          key={log.id}
                          className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[8px] px-3 py-2 flex items-center justify-between gap-3"
                        >
                          <span className="text-[12px] font-medium text-[#14151A] dark:text-slate-200 truncate">
                            {log.profiles?.full_name || 'System'} &nbsp;•&nbsp; {log.action}
                          </span>
                          <span className="text-[11px] text-[#949BA8] shrink-0">
                            {log.created_at ? format(parseISO(log.created_at), 'MMM d • HH:mm') : '-'}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Detailed Permissions Reference Table */}
                <AdminSectionCard title="Permissions Reference" description="Capability matrix by workspace role.">
                  <div className="overflow-x-auto border border-[#EAECEF] dark:border-slate-800 rounded-[12px]">
                    <table className="w-full text-left border-collapse text-[12px] min-w-[560px]">
                      <thead>
                        <tr className="bg-[#FAFAFB] dark:bg-slate-800/50 border-b border-[#EAECEF] dark:border-slate-800 text-[#666D7C] font-semibold uppercase tracking-wider text-[10.5px]">
                          <th className="py-3 px-4">Permission</th>
                          <th className="py-3 px-2 text-center">Owner</th>
                          <th className="py-3 px-2 text-center">Admin</th>
                          <th className="py-3 px-2 text-center">Editor</th>
                          <th className="py-3 px-2 text-center">Member</th>
                          <th className="py-3 px-2 text-center">Guest</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EAECEF] dark:divide-slate-800 text-[#14151A] dark:text-slate-300">
                        {[
                          { p: 'Manage Workspace Settings', o: true, a: true, e: false, m: false, g: false },
                          { p: 'Manage Members & Roles', o: true, a: true, e: false, m: false, g: false },
                          { p: 'Create & Delete Campaigns', o: true, a: true, e: true, m: false, g: false },
                          { p: 'Manage All Tasks', o: true, a: true, e: true, m: false, g: false },
                          { p: 'View Shared Campaigns', o: true, a: true, e: true, m: true, g: true },
                          { p: 'Delete Workspace', o: true, a: false, e: false, m: false, g: false },
                        ].map((row) => (
                          <tr key={row.p} className="hover:bg-[#FAFAFB] dark:hover:bg-slate-800/20">
                            <td className="py-2.5 px-4 font-medium">{row.p}</td>
                            <td className="py-2.5 px-2 text-center">
                              {row.o ? (
                                <CheckCircle2 size={15} className="text-[#16A34A] mx-auto" />
                              ) : (
                                <X size={15} className="text-[#D4D6DC] mx-auto" />
                              )}
                            </td>
                            <td className="py-2.5 px-2 text-center">
                              {row.a ? (
                                <CheckCircle2 size={15} className="text-[#16A34A] mx-auto" />
                              ) : (
                                <X size={15} className="text-[#D4D6DC] mx-auto" />
                              )}
                            </td>
                            <td className="py-2.5 px-2 text-center">
                              {row.e ? (
                                <CheckCircle2 size={15} className="text-[#16A34A] mx-auto" />
                              ) : (
                                <X size={15} className="text-[#D4D6DC] mx-auto" />
                              )}
                            </td>
                            <td className="py-2.5 px-2 text-center">
                              {row.m ? (
                                <CheckCircle2 size={15} className="text-[#16A34A] mx-auto" />
                              ) : (
                                <X size={15} className="text-[#D4D6DC] mx-auto" />
                              )}
                            </td>
                            <td className="py-2.5 px-2 text-center">
                              {row.g ? (
                                <CheckCircle2 size={15} className="text-[#16A34A] mx-auto" />
                              ) : (
                                <X size={15} className="text-[#D4D6DC] mx-auto" />
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </AdminSectionCard>
              </div>
            )}

            {/* TAB D: INVITATIONS */}
            {activeTab === 'invitations' && (
              <AdminSectionCard
                title="Invitations"
                description="Create and manage expiring invite links for new workspace members."
                actions={
                  <button
                    type="button"
                    onClick={() => setIsCreateInviteOpen(true)}
                    className="h-[34px] px-3.5 bg-[#18181B] hover:bg-[#27272A] text-white rounded-[8px] text-[12.5px] font-semibold transition-colors cursor-pointer"
                  >
                    + Create Invite Link
                  </button>
                }
              >
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                  {slicePaginated(invites, invitesPage, invitesPageSize).map((inv) => {
                    const isExpired = inv.expires_at ? new Date(inv.expires_at) < new Date() : false;
                    const isDisabled = (inv as any).disabled || isExpired;

                    return (
                      <div
                        key={inv.id}
                        className={`border rounded-[12px] p-4 flex flex-col justify-between gap-3 ${
                          isDisabled
                            ? 'border-[#EAECEF] bg-[#FAFAFB] dark:border-slate-800 dark:bg-slate-900/50'
                            : 'border-[#EAECEF] bg-white dark:border-slate-800 dark:bg-slate-900'
                        }`}
                      >
                        <div>
                          <div className="flex justify-between items-center mb-2">
                            <span
                              className={`text-[10.5px] font-semibold uppercase px-2 py-0.5 rounded-full ${
                                isDisabled ? 'bg-[#F4F5F7] text-[#666D7C]' : 'bg-[#DCFCE7] text-[#15803D]'
                              }`}
                            >
                              {isDisabled ? 'Disabled / Expired' : 'Active'}
                            </span>
                            <span className="text-[11px] font-semibold bg-[#F4F5F7] dark:bg-slate-800 px-2.5 py-0.5 rounded-full capitalize text-[#14151A] dark:text-slate-200">
                              Role: {inv.role}
                            </span>
                          </div>
                          <p className="text-[12.5px] font-mono bg-[#F8F9FB] dark:bg-slate-800 px-3 py-2 rounded-[8px] truncate text-[#14151A] dark:text-slate-300 mb-2 border border-[#EAECEF] dark:border-slate-700">
                            {getPublicAppOrigin()}/invite/{inv.token}
                          </p>
                          <p className="text-[11.5px] text-[#666D7C]">
                            Scope: {inv.invite_type} • Uses: {inv.use_count || 0}{' '}
                            {inv.max_uses ? `/ ${inv.max_uses}` : '(Unlimited)'}
                          </p>
                        </div>

                        <div className="flex gap-2 pt-3 border-t border-[#EAECEF] dark:border-slate-800">
                          <button
                            type="button"
                            onClick={() => copyToClipboard(`${getPublicAppOrigin()}/invite/${inv.token}`)}
                            className="flex-1 h-[32px] bg-[#F4F5F7] hover:bg-[#EAECEF] dark:bg-slate-800 text-[#14151A] dark:text-slate-200 rounded-[8px] text-[12px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <Copy size={13} /> Copy Link
                          </button>
                          {!isDisabled && (
                            <button
                              type="button"
                              onClick={() => handleDisableInvite(inv.id)}
                              className="h-[32px] px-3 bg-[#FEE2E2]/60 hover:bg-[#FEE2E2] text-[#DC2626] rounded-[8px] text-[12px] font-semibold transition-colors cursor-pointer"
                            >
                              Revoke
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setInviteToDelete(inv)}
                            className="h-[32px] px-3 bg-white hover:bg-[#F8F9FB] text-[#666D7C] border border-[#EAECEF] dark:bg-slate-900 dark:border-slate-700 rounded-[8px] text-[12px] font-semibold transition-colors flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 size={13} />
                            Delete
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  {invites.length === 0 && (
                    <div className="col-span-1 lg:col-span-2 text-center py-12 border border-dashed border-[#D4D6DC] dark:border-slate-800 rounded-[12px] text-[#666D7C]">
                      <LinkIcon size={28} className="mx-auto mb-2.5 text-[#949BA8]" />
                      <p className="font-semibold text-[14px] text-[#14151A] dark:text-white">No active invitations</p>
                      <p className="text-[12.5px] mt-1">Create an invite link to add new members.</p>
                    </div>
                  )}
                </div>
                <PaginationBar
                  totalItems={invites.length}
                  currentPage={invitesPage}
                  pageSize={invitesPageSize}
                  onPageChange={setInvitesPage}
                  onPageSizeChange={setInvitesPageSize}
                  pageSizeOptions={[10, 25, 'all']}
                  itemLabel="undangan"
                  className="mt-3"
                />
              </AdminSectionCard>
            )}

            <ConfirmDialog
              open={Boolean(inviteToDelete)}
              title="Delete Invite Link"
              description="This removes the invite link permanently and deletes its acceptance history. Anyone with this link will no longer be able to join."
              detail={inviteToDelete ? `${getPublicAppOrigin()}/invite/${inviteToDelete.token}` : undefined}
              confirmLabel="Delete"
              loadingLabel="Deleting..."
              isLoading={isDeletingInvite}
              variant="danger"
              onConfirm={handleDeleteInvite}
              onCancel={() => {
                if (!isDeletingInvite) setInviteToDelete(null);
              }}
            />

            {/* TAB E: ACTIVITY LOG */}
            {activeTab === 'activity' && (() => {
              const totalPages = Math.max(1, Math.ceil(logsTotal / logsPerPage));
              const safePage = Math.min(logsPage, totalPages);
              const startIdx = logsTotal === 0 ? 0 : (safePage - 1) * logsPerPage + 1;
              const endIdx = Math.min(logsTotal, safePage * logsPerPage);
              const visibleLogs = pagedLogs;

              const pageNumbers: (number | 'ellipsis')[] = [];
              if (totalPages <= 7) {
                for (let i = 1; i <= totalPages; i++) pageNumbers.push(i);
              } else {
                pageNumbers.push(1);
                if (safePage > 3) pageNumbers.push('ellipsis');
                const from = Math.max(2, safePage - 1);
                const to = Math.min(totalPages - 1, safePage + 1);
                for (let i = from; i <= to; i++) pageNumbers.push(i);
                if (safePage < totalPages - 2) pageNumbers.push('ellipsis');
                pageNumbers.push(totalPages);
              }

              return (
                <AdminSectionCard
                  title="Workspace Activity Log"
                  description="Recent administrative and collaboration activities in this workspace."
                  actions={
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative">
                        <CustomSelect
                          value={logsEntityFilter}
                          onChange={(e) => {
                            setLogsEntityFilter(e.target.value);
                            setLogsPage(1);
                          }}
                          className="no-chevron h-[32px] appearance-none pl-3 pr-7 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-700 rounded-[8px] text-[12px] font-medium text-[#14151A] dark:text-white outline-none cursor-pointer"
                          aria-label="Filter entity type"
                        >
                          <option value="all">All Events</option>
                          <option value="task">Tasks</option>
                          <option value="campaign">Campaigns</option>
                          <option value="workspace">Workspace</option>
                          <option value="member">Members</option>
                          <option value="system">System</option>
                        </CustomSelect>
                        <ChevronDown size={12} className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[#666D7C]" />
                      </div>
                      <div className="relative">
                        <CustomSelect
                          value={logsPerPage}
                          onChange={(e) => {
                            setLogsPerPage(Number(e.target.value));
                            setLogsPage(1);
                          }}
                          className="no-chevron h-[32px] appearance-none pl-3 pr-7 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-700 rounded-[8px] text-[12px] font-medium text-[#14151A] dark:text-white outline-none cursor-pointer"
                          aria-label="Rows per page"
                        >
                          <option value={10}>10 / page</option>
                          <option value={25}>25 / page</option>
                          <option value={50}>50 / page</option>
                        </CustomSelect>
                        <ChevronDown size={12} className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[#666D7C]" />
                      </div>
                    </div>
                  }
                >
                  <div className="divide-y divide-[#EAECEF] dark:divide-slate-800 border border-[#EAECEF] dark:border-slate-800 rounded-[12px] overflow-hidden">
                    {isLoadingLogsPage ? (
                      <ListRowsSkeleton rows={5} label="Loading activity logs..." />
                    ) : visibleLogs.length > 0 ? (
                      visibleLogs.map((log) => (
                        <div
                          key={log.id}
                          className="flex items-center justify-between gap-4 px-4 py-3.5 bg-white dark:bg-slate-900 hover:bg-[#FAFAFB] dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-8 h-8 rounded-full bg-[#F4F5F7] dark:bg-slate-800 flex shrink-0 items-center justify-center overflow-hidden">
                              {log.profiles?.avatar_url ? (
                                <img src={log.profiles.avatar_url} alt="actor" className="w-full h-full object-cover" />
                              ) : (
                                <Activity size={14} className="text-[#666D7C]" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-[13px] text-[#666D7C] dark:text-slate-300 truncate">
                                <strong className="text-[#14151A] dark:text-white font-semibold">
                                  {log.profiles?.full_name || 'System'}
                                </strong>{' '}
                                {log.action}
                              </p>
                              <span className="inline-block mt-1 text-[10px] font-semibold uppercase bg-[#F4F5F7] dark:bg-slate-800 px-2 py-0.5 rounded text-[#666D7C]">
                                {log.entity_type}
                              </span>
                            </div>
                          </div>
                          <span className="text-[11.5px] text-[#949BA8] flex items-center gap-1 shrink-0 tabular-nums">
                            <Clock size={12} /> {log.created_at ? format(parseISO(log.created_at), 'MMM d, HH:mm') : '-'}
                          </span>
                        </div>
                      ))
                    ) : (
                      <div className="text-center py-12 text-[#666D7C]">
                        <Activity size={28} className="mx-auto mb-2.5 text-[#949BA8]" />
                        <p className="font-semibold text-[13.5px] text-[#14151A] dark:text-white">
                          No activity recorded yet.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Pagination Bar */}
                  {logsTotal > 0 && (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 mt-4 border-t border-[#EAECEF] dark:border-slate-800">
                      <p className="text-[12px] text-[#666D7C] tabular-nums">
                        Showing <strong className="text-[#14151A] dark:text-white">{startIdx}–{endIdx}</strong> of{' '}
                        <strong className="text-[#14151A] dark:text-white">{logsTotal}</strong> entries
                      </p>

                      <div className="flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          disabled={safePage <= 1 || isLoadingLogsPage}
                          onClick={() => setLogsPage((p) => Math.max(1, p - 1))}
                          className="h-8 px-2.5 rounded-[8px] border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900 text-[12px] font-medium text-[#14151A] dark:text-slate-200 hover:bg-[#F4F5F7] dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 cursor-pointer"
                        >
                          <ChevronLeft size={13} /> Prev
                        </button>

                        {pageNumbers.map((item, idx) =>
                          item === 'ellipsis' ? (
                            <span key={`el-${idx}`} className="px-1.5 text-[12px] text-[#949BA8]">
                              …
                            </span>
                          ) : (
                            <button
                              key={item}
                              type="button"
                              disabled={isLoadingLogsPage}
                              onClick={() => setLogsPage(item)}
                              className={`min-w-[32px] h-8 px-2 rounded-[8px] text-[12px] font-semibold tabular-nums transition-colors cursor-pointer ${
                                safePage === item
                                  ? 'bg-[#18181B] text-white dark:bg-[#7C6AF2]'
                                  : 'border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900 text-[#666D7C] hover:bg-[#F4F5F7] dark:hover:bg-slate-800'
                              }`}
                            >
                              {item}
                            </button>
                          )
                        )}

                        <button
                          type="button"
                          disabled={safePage >= totalPages || isLoadingLogsPage}
                          onClick={() => setLogsPage((p) => Math.min(totalPages, p + 1))}
                          className="h-8 px-2.5 rounded-[8px] border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900 text-[12px] font-medium text-[#14151A] dark:text-slate-200 hover:bg-[#F4F5F7] dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 cursor-pointer"
                        >
                          Next <ChevronRight size={13} />
                        </button>
                      </div>
                    </div>
                  )}
                </AdminSectionCard>
              );
            })()}

            {/* TAB F: WORKSPACE INFO */}
            {activeTab === 'settings' && (
              <AdminSectionCard
                title="Workspace Settings"
                description="Update workspace identity, public slug, and module access flags."
              >
                <div className="space-y-8">
                  <form onSubmit={handleUpdateWorkspace} className="space-y-5 max-w-2xl">
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#666D7C] mb-1.5">
                        Workspace Name
                      </label>
                      <input
                        type="text"
                        value={workspaceName}
                        onChange={(e) => setWorkspaceName(e.target.value)}
                        required
                        className="w-full h-[38px] px-3.5 bg-[#F8F9FB] dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-700 rounded-[9px] text-[#14151A] dark:text-white outline-none focus:border-[#7C6AF2] text-[13px] font-medium"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#666D7C] mb-1.5">
                        Workspace Slug
                      </label>
                      <div className="flex items-center min-w-0">
                        <span className="h-[38px] px-3 bg-[#F4F5F7] dark:bg-slate-800 border border-r-0 border-[#EAECEF] dark:border-slate-700 rounded-l-[9px] text-[#666D7C] text-[12.5px] flex items-center select-none max-w-[52%] truncate shrink-0">
                          {getPublicAppHost()}/
                        </span>
                        <input
                          type="text"
                          value={workspaceSlug}
                          onChange={(e) => setWorkspaceSlug(e.target.value.toLowerCase().replace(/\s+/g, '-'))}
                          required
                          className="flex-1 min-w-0 h-[38px] px-3.5 bg-[#F8F9FB] dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-700 rounded-r-[9px] text-[#14151A] dark:text-white outline-none focus:border-[#7C6AF2] text-[13px] font-mono"
                        />
                      </div>
                      <p className="text-[11.5px] text-[#949BA8] mt-1">URL friendly identifier. Lowercase, no spaces.</p>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#666D7C] mb-1.5">
                        Logo URL (Optional)
                      </label>
                      <input
                        type="url"
                        value={workspaceLogo}
                        onChange={(e) => setWorkspaceLogo(e.target.value)}
                        placeholder="https://example.com/logo.png"
                        className="w-full h-[38px] px-3.5 bg-[#F8F9FB] dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-700 rounded-[9px] text-[#14151A] dark:text-white outline-none focus:border-[#7C6AF2] text-[13px]"
                      />
                    </div>

                    <div className="pt-4 border-t border-[#EAECEF] dark:border-slate-800">
                      <h4 className="text-[13.5px] font-bold text-[#14151A] dark:text-white mb-1">
                        Feature Flags &amp; Module Access
                      </h4>
                      <p className="text-[12px] text-[#666D7C] mb-4">
                        Control which modules are visible across the workspace navigation.
                      </p>

                      <div className="space-y-2.5">
                        {AVAILABLE_FEATURES.map((feature) => (
                          <div
                            key={feature.id}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3.5 rounded-[10px] border border-[#EAECEF] dark:border-slate-800 bg-[#FAFAFB] dark:bg-slate-800/40"
                          >
                            <div>
                              <p className="font-semibold text-[#14151A] dark:text-white text-[13px]">
                                {feature.label}
                              </p>
                              <p className="text-[11.5px] text-[#666D7C]">{feature.desc}</p>
                            </div>
                            <div className="relative shrink-0">
                              <CustomSelect
                                value={featureFlags[feature.id] || 'all'}
                                onChange={(e) =>
                                  setFeatureFlags((prev) => ({
                                    ...prev,
                                    [feature.id]: e.target.value as 'all' | 'owner_only' | 'hidden',
                                  }))
                                }
                                className="no-chevron h-[34px] appearance-none pl-3 pr-8 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-700 rounded-[8px] text-[#14151A] dark:text-white text-[12px] font-semibold outline-none focus:border-[#7C6AF2] min-w-[165px] cursor-pointer"
                              >
                                <option value="all">Available to All</option>
                                <option value="owner_only">Owner/Admin Only</option>
                                <option value="hidden">Disabled / Hidden</option>
                              </CustomSelect>
                              <ChevronDown
                                size={13}
                                className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[#666D7C]"
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div>
                      <button
                        type="submit"
                        disabled={isSavingInfo || !workspaceName.trim() || !workspaceSlug.trim()}
                        className="h-[38px] px-5 bg-[#18181B] hover:bg-[#27272A] disabled:opacity-50 text-white rounded-[8px] text-[13px] font-semibold transition-colors flex items-center gap-2 cursor-pointer"
                      >
                        {isSavingInfo && <Loader2 size={14} className="animate-spin" />}
                        Save Changes
                      </button>
                    </div>
                  </form>

                  <div className="pt-6 border-t border-[#EAECEF] dark:border-slate-800">
                    <h4 className="text-[#DC2626] font-bold text-[13.5px] mb-3 flex items-center gap-1.5">
                      <ShieldAlert size={16} /> Danger Zone
                    </h4>
                    <div className="space-y-3">
                      <div className="bg-[#FEF2F2] dark:bg-rose-950/10 border border-[#FECACA] dark:border-rose-900/50 rounded-[12px] p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                        <div>
                          <p className="font-semibold text-[#14151A] dark:text-white text-[13px]">Delete Workspace</p>
                          <p className="text-[12px] text-[#666D7C] mt-0.5">
                            Permanently remove this workspace and all its data. This cannot be undone.
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled
                          className="shrink-0 h-[32px] px-3.5 bg-[#FCA5A5] text-white rounded-[8px] text-[12px] font-semibold cursor-not-allowed"
                        >
                          Coming Soon
                        </button>
                      </div>
                      <div className="bg-[#FAFAFB] dark:bg-slate-800/30 border border-[#EAECEF] dark:border-slate-800 rounded-[12px] p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                        <div>
                          <p className="font-semibold text-[#14151A] dark:text-white text-[13px]">Transfer Ownership</p>
                          <p className="text-[12px] text-[#666D7C] mt-0.5">
                            Transfer full admin rights to another workspace member.
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled
                          className="shrink-0 h-[32px] px-3.5 bg-[#EAECEF] dark:bg-slate-700 text-[#666D7C] rounded-[8px] text-[12px] font-semibold cursor-not-allowed"
                        >
                          Coming Soon
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </AdminSectionCard>
            )}
          </div>
        </div>
      </div>

      {/* Create Invite Link Modal */}
      {isCreateInviteOpen && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-[14px] max-w-md w-full p-6 border border-[#EAECEF] dark:border-slate-800 relative">
            <button
              type="button"
              onClick={() => setIsCreateInviteOpen(false)}
              className="absolute top-4 right-4 text-[#949BA8] hover:text-[#14151A] cursor-pointer"
            >
              <X size={18} />
            </button>
            <h3 className="text-[16px] font-bold text-[#14151A] dark:text-white mb-1">Create Invite Link</h3>
            <p className="text-[12.5px] text-[#666D7C] mb-5">
              Generate an expiring invitation link to share with new workspace members.
            </p>
            <form onSubmit={handleCreateInvite} className="space-y-4">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#666D7C] mb-1.5">
                  Assigned Role
                </label>
                <div className="relative">
                  <CustomSelect
                    value={newInviteRole}
                    onChange={(e) => setNewInviteRole(e.target.value as any)}
                    className="no-chevron w-full h-[38px] appearance-none pl-3.5 pr-9 bg-[#F8F9FB] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-[9px] text-[13px] font-medium text-[#14151A] dark:text-white outline-none focus:border-[#7C6AF2]"
                  >
                    <option value="admin">Admin</option>
                    <option value="editor">Editor</option>
                    <option value="member">Member</option>
                    <option value="viewer">Viewer</option>
                    <option value="guest">Guest</option>
                  </CustomSelect>
                  <ChevronDown
                    size={14}
                    className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#666D7C]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#666D7C] mb-1.5">
                    Expires In
                  </label>
                  <div className="relative">
                    <CustomSelect
                      value={newInviteExpiryDays}
                      onChange={(e) => setNewInviteExpiryDays(Number(e.target.value))}
                      className="no-chevron w-full h-[38px] appearance-none pl-3.5 pr-8 bg-[#F8F9FB] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-[9px] text-[13px] font-medium text-[#14151A] dark:text-white outline-none"
                    >
                      <option value={1}>24 Hours</option>
                      <option value={7}>7 Days</option>
                      <option value={30}>30 Days</option>
                    </CustomSelect>
                    <ChevronDown
                      size={14}
                      className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[#666D7C]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#666D7C] mb-1.5">
                    Max Uses
                  </label>
                  <input
                    type="number"
                    min={1}
                    placeholder="Unlimited"
                    value={newInviteMaxUses}
                    onChange={(e) => setNewInviteMaxUses(e.target.value)}
                    className="w-full h-[38px] px-3 bg-[#F8F9FB] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-[9px] text-[13px] text-[#14151A] dark:text-white outline-none"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreateInviteOpen(false)}
                  className="h-[36px] px-4 bg-[#F4F5F7] text-[#14151A] rounded-[8px] text-[12.5px] font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreatingInvite}
                  className="h-[36px] px-4 bg-[#18181B] hover:bg-[#27272A] disabled:opacity-50 text-white rounded-[8px] text-[12.5px] font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  {isCreatingInvite && <Loader2 size={13} className="animate-spin" />}
                  Create &amp; Copy
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Eviction Confirm Modal */}
      {memberToRemove && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-[14px] max-w-[95vw] sm:max-w-sm w-full p-6 border border-[#EAECEF] dark:border-slate-800 relative text-center">
            <button
              type="button"
              onClick={() => setMemberToRemove(null)}
              className="absolute top-4 right-4 text-[#949BA8] hover:text-[#14151A] cursor-pointer"
            >
              <X size={18} />
            </button>

            <div className="w-12 h-12 bg-[#FEE2E2] text-[#DC2626] rounded-[12px] flex items-center justify-center mx-auto mb-3.5">
              <ShieldAlert size={24} />
            </div>

            <h3 className="text-[16px] font-bold mb-1.5 text-[#14151A] dark:text-white">Remove Member?</h3>
            <p className="text-[#666D7C] text-[13px] mb-5">
              Are you sure you want to remove <b>{memberToRemove.profiles?.full_name}</b> from the workspace?
            </p>

            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setMemberToRemove(null)}
                className="flex-1 h-[36px] bg-[#F4F5F7] hover:bg-[#EAECEF] text-[#14151A] rounded-[8px] text-[12.5px] font-semibold transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleRemoveMember}
                className="flex-1 h-[36px] bg-[#DC2626] hover:opacity-90 text-white rounded-[8px] text-[12.5px] font-semibold transition-opacity cursor-pointer"
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
