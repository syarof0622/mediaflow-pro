import { CustomSelect } from '../components/ui/CustomSelect';
import { isSupabaseConfigured } from '../lib/supabase';
import { useDemoStore } from '../store/demoStore';
import React, { useState, useEffect, useMemo } from 'react';
import { useAuthStore } from '../store/authStore';
import { useAppStore } from '../store/appStore';
import { 
  Users, Loader2, RefreshCw, AlertCircle, Search,
  ChevronDown, ChevronUp, X, Clock, AlertTriangle,
  CheckCircle2, Eye, UserCheck, BarChart3, Activity,
  Calendar, Flag, ArrowRightLeft, Filter, Plus, Link,
  Trash2, Edit2, Shield, Settings, UserPlus
} from 'lucide-react';
import { teamCapacityService, MemberCapacity, TeamCapacitySummary } from '../services/teamCapacityService';
import { teamService } from '../services/teamService';
import { inviteService } from '../services/inviteService';
import { campaignService } from '../services/campaignService';
import { Task, Project, UserProfile, Team, InviteLink, TeamMember } from '../types';
import { showToast } from '../lib/toast';
import { getPublicAppOrigin } from '../lib/runtimeConfig';
import { getInitials, formatDate } from '../lib/utils';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { TeamCapacitySkeleton } from '../components/layout/PageSkeletons';
import { ListRowsSkeleton } from '../components/layout/LoadingSkeleton';
import { PageHeader } from '../components/layout/PageShell';

// ============================================================================
// Styles & Helpers
// ============================================================================
const capacityStyles: Record<string, { bg: string; text: string; barColor: string }> = {
  Available:  { bg: 'bg-[#DCFCE7] dark:bg-emerald-950/30', text: 'text-[#16A34A] dark:text-emerald-400', barColor: 'bg-[#7C6AF2]' },
  Balanced:   { bg: 'bg-[#FFEDD5] dark:bg-amber-950/30', text: 'text-[#EA580C] dark:text-amber-400', barColor: 'bg-[#F59E0B]' },
  Overloaded: { bg: 'bg-[#FEE2E2] dark:bg-rose-950/30', text: 'text-[#DC2626] dark:text-rose-400', barColor: 'bg-[#DC2626]' },
};

const riskBadge: Record<string, string> = {
  None: '',
  Low: 'bg-[#FFEDD5] text-[#EA580C]',
  High: 'bg-[#FEE2E2] text-[#DC2626]',
};

const priorityStyle: Record<string, string> = {
  Urgent: 'bg-[#FEE2E2] text-[#DC2626] dark:bg-rose-950/20 dark:text-rose-400',
  High: 'bg-[#FEE2E2] text-[#DC2626] dark:bg-rose-950/20 dark:text-rose-400',
  Medium: 'bg-[#FFEDD5] text-[#EA580C] dark:bg-amber-950/20 dark:text-amber-400',
  Low: 'bg-[#DCFCE7] text-[#16A34A] dark:bg-emerald-950/20 dark:text-emerald-400',
};

type TabType = 'capacity' | 'teams' | 'members' | 'invitations';

// ============================================================================
// Main Page Component
// ============================================================================
export function TeamCapacityPage() {
  const { workspace: authWorkspace, profile: currentUser, initialized } = useAuthStore();
  const { currentWorkspace } = useDemoStore();
  const activeWorkspace = (isSupabaseConfigured ? authWorkspace : currentWorkspace);

  const [activeTab, setActiveTab] = useState<TabType>('capacity');

  const [capacities, setCapacities] = useState<MemberCapacity[]>([]);
  const [campaigns, setCampaigns] = useState<Project[]>([]);
  const [allMembers, setAllMembers] = useState<UserProfile[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [invites, setInvites] = useState<InviteLink[]>([]);
  const [teamMembersMapping, setTeamMembersMapping] = useState<{ team_id: string, user_id: string }[]>([]);
  
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // ---------- Data Loading ----------
  const loadData = async () => {
    if (!activeWorkspace?.id) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const [membersData, tasksData, campsData, teamsData, invitesData, mappingData] = await Promise.all([
        teamCapacityService.listWorkspaceMembersWithProfiles(activeWorkspace.id),
        teamCapacityService.listTasksForCapacity(activeWorkspace.id),
        campaignService.listCampaigns(activeWorkspace.id),
        teamService.listTeams(activeWorkspace.id),
        inviteService.listInviteLinks(activeWorkspace.id).catch(() => []), // Optional if not admin
        teamCapacityService.listWorkspaceTeamMembersMapping(activeWorkspace.id).catch(() => [])
      ]);

      const safeMembers = Array.isArray(membersData) ? membersData : [];
      const safeTasks = Array.isArray(tasksData) ? tasksData : [];
      
      setAllMembers(safeMembers);
      setCampaigns(Array.isArray(campsData) ? campsData : []);
      setTeams(Array.isArray(teamsData) ? teamsData : []);
      setInvites(Array.isArray(invitesData) ? invitesData : []);
      setTeamMembersMapping(Array.isArray(mappingData) ? mappingData : []);

      const caps = safeMembers.map(m => teamCapacityService.calculateMemberCapacity(m, safeTasks));
      setCapacities(caps);
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Failed to load team data.');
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

  // ---------- Render Shell ----------
  if (isLoading) {
    return <TeamCapacitySkeleton />;
  }

  if (error) {
    return (
      <div className="h-full flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-900/50 p-6 text-center">
        <AlertCircle className="w-12 h-12 text-rose-500 mb-4" />
        <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-2">Error Loading Data</h3>
        <p className="text-slate-500 max-w-sm mb-6">{error}</p>
        <button type="button" onClick={loadData} className="px-5 py-2.5 bg-[#18181B] hover:bg-[#27272A] text-white rounded-xl font-semibold transition-colors">
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="mobile-page-canvas flex-1 flex flex-col h-full bg-[#F8F9FB] sm:bg-white dark:bg-slate-950 overflow-hidden relative">
      <div className="flex-1 overflow-y-auto px-4 sm:px-7 pt-4 sm:pt-6 pb-28 sm:pb-10 space-y-4 sm:space-y-5">
        <PageHeader
          title="Team Capacity"
          subtitle="Monitor individual bandwidth, active assignments, teams, and workspace invitations."
          actionsClassName="page-command-actions flex items-center gap-2 flex-shrink-0 w-full sm:w-auto"
          actions={
            <>
              <button type="button" 
                onClick={loadData}
                className="min-h-9 px-3 py-1.5 bg-white dark:bg-slate-800 text-[#14151A] dark:text-slate-200 border border-[#EAECEF] dark:border-slate-700 rounded-lg text-[12.5px] font-medium hover:bg-[#F4F5F7] transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw size={13} /> Refresh
              </button>
              <button type="button" 
                onClick={() => setActiveTab('invitations')}
                className="min-h-9 px-3.5 py-1.5 bg-[#18181B] hover:bg-[#27272A] text-white rounded-lg text-[12.5px] font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <Plus size={14} /> Invite Member
              </button>
            </>
          }
        />

        {/* Segmented Tabs (.pen w6QyWy style) */}
        <div className="overflow-x-auto scrollbar-hide">
          <div className="inline-flex gap-1 p-1 rounded-xl bg-[#F4F5F7] dark:bg-slate-800 min-w-max">
            <TabButton active={activeTab === 'capacity'} onClick={() => setActiveTab('capacity')} icon={<Activity size={13} />} label="Capacity Overview" />
            <TabButton active={activeTab === 'teams'} onClick={() => setActiveTab('teams')} icon={<Users size={13} />} label={`Teams (${teams.length})`} />
            <TabButton active={activeTab === 'members'} onClick={() => setActiveTab('members')} icon={<UserCheck size={13} />} label={`Members (${allMembers.length})`} />
            <TabButton active={activeTab === 'invitations'} onClick={() => setActiveTab('invitations')} icon={<Link size={13} />} label="Invitations" />
          </div>
        </div>

        {/* Tab Content */}
        <div>
        {activeTab === 'capacity' && (
          <CapacityTab 
            capacities={capacities} 
            campaigns={campaigns} 
            allMembers={allMembers} 
            teams={teams}
            teamMembersMapping={teamMembersMapping}
            onReassign={() => loadData()}
            onNavigate={(tab) => setActiveTab(tab)}
          />
        )}
        {activeTab === 'teams' && (
          <TeamsTab 
            teams={teams}
            workspaceId={activeWorkspace?.id!}
            userId={currentUser?.id!}
            allMembers={allMembers}
            onRefresh={loadData}
          />
        )}
        {activeTab === 'members' && (
          <MembersTab 
            allMembers={allMembers}
            capacities={capacities}
          />
        )}
        {activeTab === 'invitations' && (
          <InvitationsTab 
            invites={invites}
            workspaceId={activeWorkspace?.id!}
            teams={teams}
            campaigns={campaigns}
            onRefresh={loadData}
          />
        )}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// Tabs
// ============================================================================

function TabButton({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button type="button"
      onClick={onClick}
      className={`min-h-8 px-3 py-1 rounded-lg flex items-center gap-1.5 text-[12.5px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
        active 
          ? 'bg-white dark:bg-slate-900 text-[#14151A] dark:text-white font-semibold shadow-xs border border-[#EAECEF] dark:border-slate-700' 
          : 'text-[#666D7C] hover:text-[#14151A] dark:text-slate-400 dark:hover:text-slate-200 border border-transparent'
      }`}
    >
      <span className={active ? 'text-[#7C6AF2]' : 'text-[#949BA8]'}>{icon}</span>
      {label}
    </button>
  );
}

// ---------- Capacity Tab ----------
function CapacityTab({ capacities, campaigns, allMembers, teams, teamMembersMapping, onReassign, onNavigate }: { capacities: MemberCapacity[], campaigns: Project[], allMembers: UserProfile[], teams: Team[], teamMembersMapping: { team_id: string, user_id: string }[], onReassign: () => void, onNavigate: (tab: TabType) => void }) {
  const [selectedTeamId, setSelectedTeamId] = useState<string>('all');
  
  const filteredCapacities = useMemo(() => {
    if (selectedTeamId === 'all') return capacities;
    const teamUserIds = new Set(teamMembersMapping.filter(m => m.team_id === selectedTeamId).map(m => m.user_id));
    return capacities.filter(c => teamUserIds.has(c.member.id));
  }, [capacities, selectedTeamId, teamMembersMapping]);

  const summary: TeamCapacitySummary = useMemo(() => teamCapacityService.getTeamCapacitySummary(filteredCapacities), [filteredCapacities]);
  const [drawerMember, setDrawerMember] = useState<MemberCapacity | null>(null);

  const handleReassign = async (taskId: string, newAssigneeId: string) => {
    try {
      await teamCapacityService.reassignTask(taskId, newAssigneeId || null);
      showToast.success('Task reassigned.');
      onReassign();
      if (drawerMember) {
        const updated = { ...drawerMember };
        updated.active_tasks = updated.active_tasks.filter(t => t.id !== taskId);
        updated.active_tasks_count -= 1;
        setDrawerMember(updated);
      }
    } catch (err: any) {
      showToast.error('Failed to reassign task.');
    }
  };

  const getCampaignName = (task: Task) => {
    const campId = task.project_id || (task as any).campaign_id;
    if (!campId) return 'No campaign';
    const safeCamps = Array.isArray(campaigns) ? campaigns : [];
    return safeCamps.find(c => c.id === campId)?.name || 'Unknown campaign';
  };

  return (
    <div className="space-y-4">
      {/* Clean Neutral .pen Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <MiniCard label="Total Members" value={summary.total_members} accent="text-[#14151A]" caption="Workspace team" icon={<Users size={14} />} />
        <MiniCard label="Available" value={summary.available_members} accent="text-[#16A34A]" caption="Ready for assignments" icon={<CheckCircle2 size={14} />} />
        <MiniCard label="Balanced / At Cap" value={summary.balanced_members + summary.overloaded_members} accent="text-[#EA580C]" caption={`${summary.overloaded_members} overloaded`} icon={<Activity size={14} />} />
        <MiniCard label="Active Assignments" value={summary.total_active_assignments} accent="text-[#7C6AF2]" caption={`${summary.total_overdue_assignments} overdue`} icon={<BarChart3 size={14} />} />
      </div>

      {/* Team Filter Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <span className="text-[13.5px] font-semibold text-[#14151A] dark:text-white">Member Bandwidth</span>
        <div className="flex flex-wrap gap-2 items-center w-full sm:w-auto">
          <CustomSelect 
            value={selectedTeamId}
            onChange={(e) => setSelectedTeamId(e.target.value)}
            className="w-full sm:w-auto max-w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-700 rounded-lg text-[12.5px] font-medium text-[#14151A] dark:text-slate-200 outline-none cursor-pointer"
          >
            <option value="all">All Workspace Members</option>
            {teams.map(t => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </CustomSelect>
          <button type="button" onClick={() => onNavigate('teams')} className="px-3 py-1.5 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-700 rounded-lg text-[12.5px] font-medium text-[#14151A] dark:text-slate-300 hover:bg-[#F4F5F7] transition-colors">
            Manage Teams
          </button>
        </div>
      </div>

      {/* .pen Clean Bordered Capacity List (w6QyWy) */}
      <div className="border border-[#EAECEF] dark:border-slate-800 rounded-2xl bg-white dark:bg-slate-900 divide-y divide-[#EAECEF] dark:divide-slate-800 overflow-hidden">
        {filteredCapacities.length === 0 && (
          <div className="py-12 text-center text-[#666D7C] text-[13px]">
            No members found in this team.
          </div>
        )}
        {filteredCapacities.map((cap) => {
          const cs = capacityStyles[cap.capacity_status] || capacityStyles.Available;
          const member = cap.member;

          return (
            <div
              key={member.id}
              onClick={() => setDrawerMember(cap)}
              className="px-4 sm:px-5 py-4 flex flex-col md:grid md:grid-cols-[260px_minmax(0,1fr)_240px] md:items-center gap-3 md:gap-6 hover:bg-[#FAFAFB] dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
            >
              {/* Left: Member Identity */}
              <div className="flex items-center gap-3 min-w-0">
                {member.avatar_url ? (
                  <img src={member.avatar_url} alt={member.full_name} className="w-9 h-9 rounded-full object-cover border border-[#EAECEF] shrink-0" />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-[#18181B] flex items-center justify-center text-white font-bold text-xs shrink-0">
                    {getInitials(member.full_name)}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="font-semibold text-[13.5px] text-[#14151A] dark:text-white truncate">{member.full_name}</p>
                  <p className="text-[11.5px] text-[#666D7C] dark:text-slate-400 truncate capitalize">
                    {member.job_title || member.role || 'Member'} · {cap.active_tasks_count} tasks{cap.overdue_count > 0 ? ` · ${cap.overdue_count} overdue` : ''}
                  </p>
                </div>
              </div>

              {/* Center: Horizontal Bandwidth Bar (fixed grid track alignment across all rows) */}
              <div className="w-full min-w-0">
                <div className="flex items-center justify-between text-[11px] mb-1.5">
                  <span className="text-[#666D7C]">Weekly Bandwidth</span>
                  <span className="font-semibold text-[#14151A] dark:text-slate-200 tabular-nums">{cap.workload_percentage}%</span>
                </div>
                <div className="w-full h-1.5 bg-[#EAECEF] dark:bg-slate-700 rounded-full overflow-hidden">
                  <div className={`h-full rounded-full transition-all duration-500 ${cs.barColor}`} style={{ width: `${cap.workload_percentage}%` }} />
                </div>
              </div>

              {/* Right: Status Badge + View Action */}
              <div className="flex items-center justify-between md:justify-end gap-2 shrink-0">
                <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-semibold ${cs.bg} ${cs.text}`}>
                  {cap.capacity_status}
                </span>
                {cap.risk_level !== 'None' && (
                  <span className={`px-2 py-0.5 rounded-md text-[10.5px] font-semibold ${riskBadge[cap.risk_level]}`}>
                    {cap.risk_level} Risk
                  </span>
                )}
                <span className="text-[11.5px] font-semibold text-[#7C6AF2] hover:underline ml-1">
                  View ({cap.active_tasks_count})
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {drawerMember && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={() => setDrawerMember(null)} />
          <div className="relative w-[85vw] sm:max-w-lg bg-white dark:bg-slate-800 shadow-2xl border-l border-slate-100 dark:border-slate-700 flex flex-col h-full overflow-hidden">
            <div className="flex-shrink-0 px-6 py-4 border-b border-slate-100 dark:border-slate-700">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3 min-w-0">
                  {drawerMember.member.avatar_url ? (
                    <img src={drawerMember.member.avatar_url} alt="" className="w-10 h-10 rounded-full border shadow-sm object-cover" />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-[#7C6AF2] flex items-center justify-center text-white font-bold text-sm shadow-sm">
                      {getInitials(drawerMember.member.full_name)}
                    </div>
                  )}
                  <div className="min-w-0">
                    <h3 className="font-bold text-slate-900 dark:text-white text-sm truncate">{drawerMember.member.full_name}</h3>
                    <p className="text-[11px] text-slate-400">{drawerMember.active_tasks_count} active assignments</p>
                  </div>
                </div>
                <button type="button" onClick={() => setDrawerMember(null)} className="p-2 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg text-slate-400 hover:text-slate-600 transition-colors">
                  <X size={18} />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {(Array.isArray(drawerMember.active_tasks) ? drawerMember.active_tasks : []).map(task => (
                <div key={task.id} className="bg-slate-50 dark:bg-slate-900/50 rounded-xl p-4 border border-slate-100 dark:border-slate-700/40">
                  <h4 className="font-semibold text-slate-800 dark:text-slate-200 text-sm mb-2">{task.title}</h4>
                  <div className="flex items-center justify-between text-[10px] text-slate-400 mb-3">
                    <span>{task.due_date || 'No due date'}</span>
                    <span className="truncate">{getCampaignName(task)}</span>
                  </div>
                  <div className="flex items-center gap-2 pt-2.5 border-t border-slate-100 dark:border-slate-700/40">
                    <ArrowRightLeft size={11} className="text-slate-400 flex-shrink-0" />
                    <span className="text-[10px] font-semibold text-slate-400 flex-shrink-0">Reassign:</span>
                    <CustomSelect
                      value={task.assignee_id || ''}
                      onChange={(e) => handleReassign(task.id, e.target.value)}
                      className="flex-1 px-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-[11px] font-semibold outline-none"
                    >
                      <option value="">Unassigned</option>
                      {allMembers.map(m => (
                        <option key={m.id} value={m.id}>{m.full_name}</option>
                      ))}
                    </CustomSelect>
                  </div>
                </div>
              ))}
              {drawerMember.active_tasks.length === 0 && (
                <p className="text-center text-slate-500 text-sm py-10">No active assignments.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------- Teams Tab ----------
function TeamsTab({ teams, workspaceId, userId, allMembers, onRefresh }: { teams: Team[], workspaceId: string, userId: string, allMembers: UserProfile[], onRefresh: () => void }) {
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingTeam, setEditingTeam] = useState<Team | null>(null);
  
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState('#6366f1');
  const [isSaving, setIsSaving] = useState(false);

  // Member Management State
  const [managingTeam, setManagingTeam] = useState<Team | null>(null);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [isLoadingMembers, setIsLoadingMembers] = useState(false);
  const [newMemberId, setNewMemberId] = useState('');
  const [newMemberRole, setNewMemberRole] = useState('member');

  const openManageMembers = async (team: Team) => {
    setManagingTeam(team);
    setIsLoadingMembers(true);
    try {
      const members = await teamService.listTeamMembers(team.id);
      setTeamMembers(members);
    } catch (err: any) {
      showToast.error('Failed to load team members');
    } finally {
      setIsLoadingMembers(false);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!managingTeam || !newMemberId) return;
    try {
      await teamService.addMemberToTeam(managingTeam.id, newMemberId, newMemberRole, workspaceId);
      showToast.success('Member added to team');
      // Refresh list
      const members = await teamService.listTeamMembers(managingTeam.id);
      setTeamMembers(members);
      setNewMemberId('');
      onRefresh(); // To update counts
    } catch (err: any) {
      showToast.error('Failed to add member');
    }
  };

  const handleRemoveMember = async (teamMemberId: string) => {
    if (!managingTeam) return;
    try {
      await teamService.removeMemberFromTeam(teamMemberId);
      showToast.success('Member removed');
      setTeamMembers(prev => prev.filter(m => m.id !== teamMemberId));
      onRefresh(); // To update counts
    } catch (err: any) {
      showToast.error('Failed to remove member');
    }
  };

  const handleOpenCreate = () => {
    setEditingTeam(null);
    setName('');
    setDescription('');
    setColor('#6366f1');
    setIsFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setIsSaving(true);
    try {
      if (editingTeam) {
        await teamService.updateTeam(editingTeam.id, { name, description, color });
        showToast.success('Team updated.');
      } else {
        await teamService.createTeam({ workspace_id: workspaceId, created_by: userId, name, description, color });
        showToast.success('Team created.');
      }
      setIsFormOpen(false);
      onRefresh();
    } catch (err: any) {
      showToast.error('Failed to save team.');
    } finally {
      setIsSaving(false);
    }
  };

  const [confirmState, setConfirmState] = useState<{ isOpen: boolean; idToDelete: string | null }>({ isOpen: false, idToDelete: null });

  const handleDeleteClick = (id: string) => {
    setConfirmState({ isOpen: true, idToDelete: id });
  };

  const confirmDelete = async () => {
    const id = confirmState.idToDelete;
    if (!id) return;
    try {
      await teamService.deleteTeam(id);
      showToast.success('Team deleted.');
      onRefresh();
    } catch (err: any) {
      showToast.error('Failed to delete team.');
    } finally {
      setConfirmState({ isOpen: false, idToDelete: null });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-[14.5px] font-bold text-[#14151A] dark:text-white">Workspace Teams</h3>
          <p className="text-[12px] text-[#666D7C] dark:text-slate-400">Organize contributors into specialized creative squads.</p>
        </div>
        <button type="button" onClick={handleOpenCreate} className="min-h-9 px-3.5 py-1.5 bg-[#18181B] hover:bg-[#27272A] text-white rounded-lg text-[12.5px] font-semibold transition-colors flex items-center gap-1.5 cursor-pointer self-start sm:self-auto">
          <Plus size={14} /> Create Team
        </button>
      </div>

      {teams.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-10 text-center">
          <Users size={30} className="text-[#949BA8] mx-auto mb-3.5" />
          <h3 className="text-[15px] font-bold text-[#14151A] dark:text-white mb-1.5">No teams yet</h3>
          <p className="text-[#666D7C] text-[12.5px] max-w-sm mx-auto mb-5">Organize your workspace members into functional teams like Design, Copywriting, or Video.</p>
          <button type="button" onClick={handleOpenCreate} className="px-4 py-2 bg-[#18181B] hover:bg-[#27272A] text-white rounded-lg text-[12.5px] font-semibold transition-colors cursor-pointer">Create First Team</button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {teams.map(team => (
            <div key={team.id} className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl overflow-hidden group hover:border-[#D5D9E2] transition-colors">
              <div className="h-1 w-full" style={{ backgroundColor: team.color || '#7C6AF2' }} />
              <div className="p-5">
                <div className="flex items-start justify-between mb-2">
                  <h4 className="font-bold text-[#14151A] dark:text-white text-[14.5px]">{team.name}</h4>
                  <div className="flex gap-1 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity">
                    <button type="button" onClick={() => { setEditingTeam(team); setName(team.name); setDescription(team.description||''); setColor(team.color||''); setIsFormOpen(true); }} className="p-1.5 text-[#949BA8] hover:text-[#7C6AF2] rounded-md hover:bg-[#F4F5F7] cursor-pointer"><Edit2 size={14} /></button>
                    <button type="button" onClick={() => handleDeleteClick(team.id)} className="p-1.5 text-[#949BA8] hover:text-[#DC2626] rounded-md hover:bg-[#FEE2E2]/50 cursor-pointer"><Trash2 size={14} /></button>
                  </div>
                </div>
                {team.description && <p className="text-[12px] text-[#666D7C] dark:text-slate-400 mb-4 line-clamp-2">{team.description}</p>}
                
                <div className="flex items-center gap-4 text-[11.5px] font-medium text-[#666D7C] mb-4">
                  <div className="flex items-center gap-1.5"><Users size={13}/> {team._count?.members || 0} members</div>
                  <div className="flex items-center gap-1.5"><Flag size={13}/> {team._count?.campaigns || 0} campaigns</div>
                </div>
                <button type="button" onClick={() => openManageMembers(team)} className="w-full py-2 bg-[#F4F1FE] dark:bg-indigo-950/30 text-[#7C6AF2] font-semibold text-[12px] rounded-xl hover:bg-[#ECE8FD] transition-colors cursor-pointer">
                  Manage Members
                </button>
                <div className="mt-4 pt-3 border-t border-[#EAECEF] dark:border-slate-800 flex items-center justify-between">
                  <span className="text-[11.5px] text-[#949BA8]">Team Lead</span>
                  <span className="text-[11.5px] font-semibold text-[#14151A] dark:text-slate-300">{team._lead?.full_name || 'Unassigned'}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Form Modal */}
      {isFormOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-800 rounded-2xl max-w-[95vw] sm:max-w-md w-full shadow-2xl p-4 sm:p-6 max-h-[90dvh] overflow-y-auto">
            <h3 className="text-lg font-bold mb-4">{editingTeam ? 'Edit Team' : 'Create Team'}</h3>
            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Name</label>
                <input required type="text" value={name} onChange={e => setName(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl outline-none" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Description</label>
                <textarea value={description} onChange={e => setDescription(e.target.value)} rows={3} className="w-full px-3 py-2 border border-slate-200 rounded-xl outline-none" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Theme Color</label>
                <input type="color" value={color} onChange={e => setColor(e.target.value)} className="h-10 w-full rounded-xl cursor-pointer" />
              </div>
              <div className="flex gap-3 pt-2">
                <button type="submit" disabled={isSaving} className="flex-1 py-2 bg-[#7C6AF2] text-white rounded-xl font-semibold hover:bg-[#27272A] disabled:opacity-50">Save Team</button>
                <button type="button" onClick={() => setIsFormOpen(false)} className="px-4 py-2 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl font-semibold hover:bg-slate-200 dark:hover:bg-slate-600">Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manage Members Modal */}
      {managingTeam && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-800 rounded-2xl max-w-[95vw] sm:max-w-lg w-full shadow-2xl p-4 sm:p-6 max-h-[90dvh] overflow-y-auto relative">
            <button onClick={() => setManagingTeam(null)} className="absolute top-4 right-4 p-2 text-slate-400 hover:bg-slate-100 rounded-full">
              <X size={18} />
            </button>
            <h3 className="text-lg font-bold mb-1">Manage Members: {managingTeam.name}</h3>
            <p className="text-xs text-slate-500 mb-6">Add or remove members from this team.</p>
            
            <form onSubmit={handleAddMember} className="flex flex-col sm:flex-row gap-2 mb-6 p-3.5 sm:p-4 bg-slate-50 dark:bg-slate-900/50 rounded-xl border border-slate-100">
              <CustomSelect required value={newMemberId} onChange={e => setNewMemberId(e.target.value)} className="w-full sm:flex-1 px-3 py-2 border border-slate-200 rounded-xl text-sm outline-none">
                <option value="">Select Workspace Member...</option>
                {allMembers.filter(m => !teamMembers.find(tm => tm.user_id === m.id)).map(m => (
                  <option key={m.id} value={m.id}>{m.full_name}</option>
                ))}
              </CustomSelect>
              <div className="flex gap-2">
                <CustomSelect value={newMemberRole} onChange={e => setNewMemberRole(e.target.value)} className="flex-1 sm:flex-none px-3 py-2 border border-slate-200 rounded-xl text-sm outline-none">
                  <option value="member">Member</option>
                  <option value="lead">Lead</option>
                </CustomSelect>
                <button type="submit" className="px-4 py-2 bg-[#7C6AF2] text-white font-semibold rounded-xl text-sm hover:bg-[#27272A] shrink-0">Add</button>
              </div>
            </form>

            <div className="space-y-2 max-h-[40dvh] overflow-y-auto pr-2">
              {isLoadingMembers ? (
                <ListRowsSkeleton rows={3} label="Loading members..." />
              ) : teamMembers.length === 0 ? (
                <div className="py-8 text-center text-slate-500 text-sm">No members in this team.</div>
              ) : (
                teamMembers.map(tm => {
                  const profile = tm.profiles || allMembers.find(m => m.id === tm.user_id);
                  return (
                    <div key={tm.id} className="flex items-center justify-between p-3 border border-slate-100 dark:border-slate-700 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-colors">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-[#ECE8FD] text-[#7C6AF2] flex items-center justify-center text-xs font-bold">
                          {profile ? getInitials(profile.full_name) : '?'}
                        </div>
                        <div>
                          <p className="text-sm font-bold text-slate-900 dark:text-white">{profile?.full_name || 'Unknown'}</p>
                          <p className="text-[10px] text-slate-500 uppercase">{tm.role}</p>
                        </div>
                      </div>
                      <button type="button" onClick={() => handleRemoveMember(tm.id)} className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg">
                        <Trash2 size={16} />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmState.isOpen}
        title="Delete Team"
        description="Are you sure you want to delete this team? All memberships will be removed."
        confirmLabel="Delete"
        onConfirm={confirmDelete}
        onCancel={() => setConfirmState({ isOpen: false, idToDelete: null })}
      />
    </div>
  );
}

// ---------- Members Tab (.pen w6QyWy / bMSDu Reference) ----------
function MembersTab({ allMembers, capacities }: { allMembers: UserProfile[], capacities: MemberCapacity[] }) {
  const [searchQuery, setSearchQuery] = useState('');

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return allMembers;
    return allMembers.filter(
      (m) =>
        (m.full_name || '').toLowerCase().includes(q) ||
        (m.email || '').toLowerCase().includes(q) ||
        (m.role || '').toLowerCase().includes(q)
    );
  }, [allMembers, searchQuery]);

  return (
    <div className="space-y-4">
      {/* Compact Header & Search Toolbar matching .pen */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h3 className="text-[14.5px] font-bold text-[#14151A] dark:text-white">Workspace Members</h3>
          <span className="px-2 py-0.5 rounded-full bg-[#F4F5F7] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 text-[11px] font-semibold text-[#666D7C] tabular-nums">
            {filteredMembers.length}
          </span>
        </div>
        <div className="relative w-full sm:w-64">
          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#949BA8]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter members by name or role..."
            className="w-full h-9 pl-8 pr-3 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900 text-[12.5px] text-[#14151A] dark:text-white placeholder:text-[#949BA8] outline-none"
          />
        </div>
      </div>

      {/* Reference-Aligned Open Divided Rows */}
      <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl divide-y divide-[#EAECEF] dark:divide-slate-800 overflow-hidden">
        {filteredMembers.length === 0 ? (
          <div className="py-12 text-center text-[13px] text-[#666D7C]">
            No workspace members match your filter.
          </div>
        ) : (
          filteredMembers.map((m) => {
            const cap = capacities.find((c) => c.member.id === m.id);
            const status = cap ? cap.capacity_status : 'Available';
            const cs = capacityStyles[status] || capacityStyles.Available;
            const loadPct = cap ? Math.min(100, Math.max(0, cap.workload_percentage)) : 0;
            const activeTasks = cap?.active_tasks_count || 0;

            return (
              <div
                key={m.id}
                className="px-4 sm:px-5 py-3.5 sm:py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 hover:bg-[#FAFAFB] dark:hover:bg-slate-800/30 transition-colors"
              >
                {/* Left: Avatar + Name + Role/Email/Active Tasks */}
                <div className="flex items-center gap-3 min-w-0 lg:w-[36%]">
                  {m.avatar_url ? (
                    <img
                      src={m.avatar_url}
                      alt={m.full_name || 'Member'}
                      className="w-9 h-9 rounded-full object-cover border border-[#EAECEF] dark:border-slate-700 shrink-0"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-full bg-[#ECE8FD] text-[#7C6AF2] flex items-center justify-center font-bold text-[11.5px] shrink-0">
                      {getInitials(m.full_name || m.email || 'MF')}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-[13.5px] font-semibold text-[#14151A] dark:text-white truncate leading-tight">
                      {m.full_name || m.email || 'Workspace Member'}
                    </p>
                    <p className="text-[11.5px] text-[#666D7C] dark:text-slate-400 truncate mt-0.5">
                      {m.email ? `${m.email} • ` : ''}
                      {activeTasks} active {activeTasks === 1 ? 'task' : 'tasks'}
                    </p>
                  </div>
                </div>

                {/* Middle: Weekly Bandwidth Meter */}
                <div className="flex-1 max-w-md space-y-1.5">
                  <div className="flex items-center justify-between text-[11.5px]">
                    <span className="text-[#666D7C] dark:text-slate-400 font-medium">Weekly Bandwidth</span>
                    <span className="font-semibold text-[#14151A] dark:text-slate-200 tabular-nums">{loadPct}%</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-[#F4F5F7] dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${cs.barColor}`}
                      style={{ width: `${loadPct}%` }}
                    />
                  </div>
                </div>

                {/* Right: Role Pill + Capacity Status Badge */}
                <div className="flex items-center gap-2 shrink-0 lg:justify-end">
                  <span className="px-2.5 py-0.5 rounded-full bg-[#F4F5F7] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 text-[11px] font-semibold text-[#14151A] dark:text-slate-200 capitalize">
                    {m.role || 'member'}
                  </span>
                  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${cs.bg} ${cs.text}`}>
                    {status}
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

// ---------- Invitations Tab ----------
function InvitationsTab({ invites, workspaceId, teams, campaigns, onRefresh }: { invites: InviteLink[], workspaceId: string, teams: Team[], campaigns: Project[], onRefresh: () => void }) {
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [inviteType, setInviteType] = useState('workspace');
  const [role, setRole] = useState('member');
  const [teamId, setTeamId] = useState('');
  const [campaignId, setCampaignId] = useState('');

  const [generatedLink, setGeneratedLink] = useState('');

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setGeneratedLink('');
    try {
      const payload: Partial<InviteLink> = {
        workspace_id: workspaceId,
        invite_type: inviteType,
        role,
        require_login: true
      };
      if (inviteType === 'team') payload.team_id = teamId || undefined;
      if (inviteType === 'campaign') payload.campaign_id = campaignId || undefined;

      const created = await inviteService.createInviteLink(payload);
      setGeneratedLink(`${getPublicAppOrigin()}/invite/${created.token}`);
      onRefresh();
    } catch (err: any) {
      showToast.error('Failed to generate invite link.');
    } finally {
      setIsSaving(false);
    }
  };

  const [confirmState, setConfirmState] = useState<{
    isOpen: boolean;
    id: string | null;
    action: 'revoke' | 'delete';
    token?: string;
  }>({ isOpen: false, id: null, action: 'revoke' });
  const [isSubmittingConfirm, setIsSubmittingConfirm] = useState(false);

  const handleRevokeClick = (id: string) => {
    setConfirmState({ isOpen: true, id, action: 'revoke' });
  };

  const handleDeleteClick = (invite: InviteLink) => {
    setConfirmState({ isOpen: true, id: invite.id, action: 'delete', token: invite.token });
  };

  const confirmRevoke = async () => {
    const id = confirmState.id;
    if (!id || isSubmittingConfirm) return;
    setIsSubmittingConfirm(true);
    try {
      await inviteService.disableInviteLink(id);
      showToast.success('Invite revoked.');
      setConfirmState({ isOpen: false, id: null, action: 'revoke' });
      onRefresh();
    } catch (err: any) {
      showToast.error(err?.message || 'Failed to revoke link.');
    } finally {
      setIsSubmittingConfirm(false);
    }
  };

  const confirmDelete = async () => {
    const id = confirmState.id;
    if (!id || isSubmittingConfirm) return;
    setIsSubmittingConfirm(true);
    try {
      await inviteService.deleteInviteLink(id);
      showToast.success('Invite deleted.');
      setConfirmState({ isOpen: false, id: null, action: 'revoke' });
      onRefresh();
    } catch (err: any) {
      showToast.error(err?.message || 'Failed to delete link.');
    } finally {
      setIsSubmittingConfirm(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-[14.5px] font-bold text-[#14151A] dark:text-white">Invite Links</h3>
          <p className="text-[12px] text-[#666D7C] dark:text-slate-400">Share expiring onboarding links scoped to workspace, team, or campaign.</p>
        </div>
        <button type="button" onClick={() => { setIsFormOpen(true); setGeneratedLink(''); }} className="min-h-9 px-3.5 py-1.5 bg-[#18181B] hover:bg-[#27272A] text-white rounded-lg text-[12.5px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer self-start sm:self-auto">
          <Link size={14} /> Generate Link
        </button>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl divide-y divide-[#EAECEF] dark:divide-slate-800 overflow-hidden">
        {invites.length === 0 ? (
          <p className="text-[#666D7C] text-[13px] text-center py-12">No active invite links.</p>
        ) : (
          invites.map(inv => (
            <div key={inv.id} className={`px-4 sm:px-5 py-3.5 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${inv.disabled ? 'bg-[#FEE2E2]/25' : 'hover:bg-[#FAFAFB] dark:hover:bg-slate-800/30'}`}>
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="font-mono text-xs bg-[#F4F5F7] dark:bg-slate-800 px-2 py-0.5 rounded text-[#14151A] dark:text-slate-200">{inv.token.substring(0,8)}...</span>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#7C6AF2]">{inv.invite_type}</span>
                  {inv.disabled && <span className="text-[10px] font-bold bg-[#FEE2E2] text-[#DC2626] px-2 py-0.5 rounded-full">REVOKED</span>}
                </div>
                <p className="text-xs text-[#666D7C]">
                  Role: <b className="text-[#14151A] dark:text-white">{inv.role}</b> • Uses: <b className="text-[#14151A] dark:text-white">{inv.use_count}</b>
                  {inv.teams?.name && ` • Team: ${inv.teams.name}`}
                  {inv.campaigns?.name && ` • Campaign: ${inv.campaigns.name}`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => { navigator.clipboard.writeText(`${getPublicAppOrigin()}/invite/${inv.token}`); showToast.success('Copied!'); }} className="px-3 py-1.5 bg-[#F4F5F7] hover:bg-[#EAECEF] text-xs font-semibold rounded-lg text-[#14151A] transition-colors cursor-pointer">Copy URL</button>
                {!inv.disabled && (
                  <button type="button" onClick={() => handleRevokeClick(inv.id)} className="px-3 py-1.5 bg-[#FEE2E2]/60 hover:bg-[#FEE2E2] text-xs font-semibold rounded-lg text-[#DC2626] transition-colors cursor-pointer">Revoke</button>
                )}
                <button type="button" onClick={() => handleDeleteClick(inv)} className="px-3 py-1.5 bg-white hover:bg-[#F8F9FB] border border-[#EAECEF] text-xs font-semibold rounded-lg text-[#666D7C] hover:text-[#14151A] transition-colors flex items-center gap-1.5 cursor-pointer">
                  <Trash2 size={13} />
                  Delete
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {isFormOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-800 rounded-2xl max-w-[95vw] sm:max-w-md w-full shadow-2xl p-4 sm:p-6 max-h-[90dvh] overflow-y-auto border border-[#EAECEF]">
            <h3 className="text-lg font-bold mb-4 text-[#14151A] dark:text-white">Create Invite Link</h3>
            
            {generatedLink ? (
              <div className="space-y-4">
                <div className="bg-[#DCFCE7]/50 border border-[#BBF7D0] p-4 rounded-xl text-center">
                  <CheckCircle2 className="w-8 h-8 text-[#16A34A] mx-auto mb-2" />
                  <p className="text-sm font-bold text-[#14151A] mb-2">Link Generated!</p>
                  <input readOnly value={generatedLink} className="w-full text-xs font-mono p-2 rounded-lg border border-[#EAECEF] bg-white text-center outline-none" />
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => { navigator.clipboard.writeText(generatedLink); showToast.success('Copied!'); }} className="flex-1 py-2 bg-[#18181B] text-white rounded-xl font-semibold text-xs cursor-pointer">Copy Link</button>
                  <button type="button" onClick={() => { setIsFormOpen(false); setGeneratedLink(''); }} className="flex-1 py-2 bg-[#F4F5F7] text-[#14151A] rounded-xl font-semibold text-xs cursor-pointer">Done</button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleCreate} className="space-y-4 text-sm font-medium">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Invite Type</label>
                  <CustomSelect value={inviteType} onChange={e => setInviteType(e.target.value)} className="w-full p-2 border border-slate-200 rounded-xl outline-none">
                    <option value="workspace">Workspace Member</option>
                    <option value="team">Team Member</option>
                    <option value="campaign">Campaign Member</option>
                  </CustomSelect>
                </div>

                {inviteType === 'team' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">Select Team</label>
                    <CustomSelect required value={teamId} onChange={e => setTeamId(e.target.value)} className="w-full p-2 border border-slate-200 rounded-xl outline-none">
                      <option value="">-- Choose Team --</option>
                      {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </CustomSelect>
                  </div>
                )}

                {inviteType === 'campaign' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">Select Campaign</label>
                    <CustomSelect required value={campaignId} onChange={e => setCampaignId(e.target.value)} className="w-full p-2 border border-slate-200 rounded-xl outline-none">
                      <option value="">-- Choose Campaign --</option>
                      {campaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </CustomSelect>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Role to Grant</label>
                  <CustomSelect value={role} onChange={e => setRole(e.target.value)} className="w-full p-2 border border-slate-200 rounded-xl outline-none">
                    <option value="member">Member</option>
                    <option value="editor">Editor</option>
                    <option value="viewer">Viewer</option>
                  </CustomSelect>
                </div>

                <div className="flex gap-3 pt-4">
                  <button type="submit" disabled={isSaving} className="flex-1 py-2 bg-[#7C6AF2] text-white rounded-xl font-semibold disabled:opacity-50">Generate Link</button>
                  <button type="button" onClick={() => setIsFormOpen(false)} className="px-4 py-2 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl font-semibold hover:bg-slate-200 dark:hover:bg-slate-600">Cancel</button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmState.isOpen}
        title={confirmState.action === 'delete' ? 'Delete Invite Link' : 'Revoke Invite Link'}
        description={confirmState.action === 'delete'
          ? 'This removes the invite link permanently and deletes its acceptance history. Anyone with this link will no longer be able to join.'
          : 'Are you sure you want to revoke this invite link? It will no longer work for new members.'}
        detail={confirmState.action === 'delete' && confirmState.token ? `${getPublicAppOrigin()}/invite/${confirmState.token}` : undefined}
        confirmLabel={confirmState.action === 'delete' ? 'Delete' : 'Revoke'}
        loadingLabel={confirmState.action === 'delete' ? 'Deleting...' : 'Revoking...'}
        isLoading={isSubmittingConfirm}
        variant="danger"
        onConfirm={confirmState.action === 'delete' ? confirmDelete : confirmRevoke}
        onCancel={() => {
          if (!isSubmittingConfirm) {
            setConfirmState({ isOpen: false, id: null, action: 'revoke' });
          }
        }}
      />
    </div>
  );
}

// ---------- Helpers ----------
function MiniCard({ label, value, icon, accent, caption }: { label: string; value: number; icon: React.ReactNode; accent: string; caption?: string }) {
  return (
    <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-4 flex flex-col justify-between">
      <div className="flex items-center justify-between gap-2 text-[#666D7C]">
        <span className="text-[11.5px] font-medium truncate">{label}</span>
        <span className="text-[#949BA8] shrink-0">{icon}</span>
      </div>
      <div className="flex items-baseline justify-between gap-2 mt-2.5">
        <span className="text-2xl font-bold text-[#14151A] dark:text-white tabular-nums leading-none">{value}</span>
        {caption && <span className={`text-[10.5px] font-semibold truncate ${accent}`}>{caption}</span>}
      </div>
    </div>
  );
}
