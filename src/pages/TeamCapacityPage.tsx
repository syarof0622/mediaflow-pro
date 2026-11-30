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
import { getInitials, formatDate } from '../lib/utils';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';

// ============================================================================
// Styles & Helpers
// ============================================================================
const capacityStyles: Record<string, { bg: string; text: string; border: string; dot: string; barColor: string }> = {
  Available:  { bg: 'bg-emerald-50 dark:bg-emerald-950/20', text: 'text-emerald-700 dark:text-emerald-400', border: 'border-emerald-200 dark:border-emerald-800', dot: 'bg-emerald-500', barColor: 'bg-emerald-500' },
  Balanced:   { bg: 'bg-amber-50 dark:bg-amber-950/20', text: 'text-amber-700 dark:text-amber-400', border: 'border-amber-200 dark:border-amber-800', dot: 'bg-amber-500', barColor: 'bg-amber-500' },
  Overloaded: { bg: 'bg-rose-50 dark:bg-rose-950/20', text: 'text-rose-700 dark:text-rose-400', border: 'border-rose-200 dark:border-rose-800', dot: 'bg-rose-500', barColor: 'bg-rose-500' },
};

const riskBadge: Record<string, string> = {
  None: '',
  Low: 'bg-amber-50 text-amber-600 border-amber-200',
  High: 'bg-rose-50 text-rose-600 border-rose-200',
};

const priorityStyle: Record<string, string> = {
  Urgent: 'bg-rose-50 text-rose-600 dark:bg-rose-950/20 dark:text-rose-400',
  High: 'bg-amber-50 text-amber-600 dark:bg-amber-950/20 dark:text-amber-400',
  Medium: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/20 dark:text-indigo-400',
  Low: 'bg-slate-50 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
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
    return (
      <div className="h-full flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-900/50">
        <Loader2 className="w-10 h-10 animate-spin text-indigo-600 mb-4" />
        <p className="text-slate-500 text-sm font-medium">Loading Team Data...</p>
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
          Retry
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
              <Users size={18} className="text-white" />
            </div>
            Team Capacity & Management
          </h1>
          <p className="text-slate-500 text-xs mt-1.5 ml-[46px]">
            Manage teams, members, workload, and campaign access in one workspace.
          </p>
        </div>
        <div className="page-command-actions flex items-center gap-2 flex-shrink-0 w-full sm:w-auto justify-between sm:justify-start">
          <button type="button" 
            onClick={loadData}
            className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-xl text-sm font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 transition-all flex items-center gap-1.5"
          >
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
        </div>

        {/* Tabs */}
        <div className="px-4 sm:px-6 border-b border-slate-200 dark:border-slate-800 overflow-x-auto scrollbar-hide">
          <div className="flex gap-6 min-w-max">
            <TabButton active={activeTab === 'capacity'} onClick={() => setActiveTab('capacity')} icon={<Activity size={16} />} label="Capacity Overview" />
            <TabButton active={activeTab === 'teams'} onClick={() => setActiveTab('teams')} icon={<Users size={16} />} label="Teams" />
            <TabButton active={activeTab === 'members'} onClick={() => setActiveTab('members')} icon={<UserCheck size={16} />} label="Members" />
            <TabButton active={activeTab === 'invitations'} onClick={() => setActiveTab('invitations')} icon={<Link size={16} />} label="Invitations" />
          </div>
        </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto">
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
  );
}

// ============================================================================
// Tabs
// ============================================================================

function TabButton({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button type="button"
      onClick={onClick}
      className={`flex items-center gap-2 py-4 border-b-2 text-sm font-semibold transition-colors whitespace-nowrap ${
        active 
          ? 'border-indigo-600 text-indigo-600 dark:border-indigo-500 dark:text-indigo-400' 
          : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
      }`}
    >
      {icon} {label}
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
    <div className="p-6">
      {/* Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5 mb-6">
        <MiniCard label="Total Members" value={summary.total_members} icon={<Users size={14} />} color="slate" />
        <MiniCard label="Available" value={summary.available_members} icon={<CheckCircle2 size={14} />} color="emerald" />
        <MiniCard label="Balanced" value={summary.balanced_members} icon={<Activity size={14} />} color="amber" />
        <MiniCard label="Overloaded" value={summary.overloaded_members} icon={<AlertTriangle size={14} />} color="rose" />
        <MiniCard label="Active Tasks" value={summary.total_active_assignments} icon={<BarChart3 size={14} />} color="indigo" />
        <MiniCard label="Overdue" value={summary.total_overdue_assignments} icon={<Clock size={14} />} color="red" />
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
        <h3 className="text-lg font-bold text-slate-900 dark:text-white">Workload Distribution</h3>
        <div className="flex flex-wrap gap-2 items-center">
          <select 
            value={selectedTeamId}
            onChange={(e) => setSelectedTeamId(e.target.value)}
            className="px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-medium outline-none cursor-pointer"
          >
            <option value="all">All Workspace Members</option>
            {teams.map(t => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
          <button type="button" onClick={() => onNavigate('teams')} className="px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 transition-colors">
            Manage Teams
          </button>
          <button type="button" onClick={() => onNavigate('invitations')} className="px-3 py-1.5 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-400 rounded-lg text-xs font-semibold hover:bg-indigo-100 transition-colors">
            Invite Members
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filteredCapacities.length === 0 && (
          <div className="col-span-full py-10 text-center text-slate-500">
            No members found in this team.
          </div>
        )}
        {filteredCapacities.map((cap) => {
          const cs = capacityStyles[cap.capacity_status] || capacityStyles.Available;
          const member = cap.member;

          return (
            <div key={member.id} className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700/60 rounded-2xl shadow-sm hover:shadow-md transition-all overflow-hidden group">
              <div className={`h-1 ${cs.barColor}`} />
              <div className="p-5">
                <div className="flex items-start justify-between mb-4">
                  <div className="flex items-center gap-3 min-w-0">
                    {member.avatar_url ? (
                      <img src={member.avatar_url} alt={member.full_name} className="w-11 h-11 rounded-full border-2 border-white shadow-sm object-cover flex-shrink-0" />
                    ) : (
                      <div className="w-11 h-11 rounded-full bg-indigo-600 flex items-center justify-center text-white font-bold text-sm shadow-sm flex-shrink-0">
                        {getInitials(member.full_name)}
                      </div>
                    )}
                    <div className="min-w-0">
                      <h3 className="font-bold text-slate-900 dark:text-white text-sm truncate">{member.full_name}</h3>
                      <p className="text-[11px] text-slate-400 capitalize">{member.role || 'Team Member'}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${cs.bg} ${cs.text} ${cs.border}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${cs.dot}`} />
                      {cap.capacity_status}
                    </span>
                    {cap.risk_level !== 'None' && (
                      <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold border ${riskBadge[cap.risk_level]}`}>
                        {cap.risk_level === 'High' ? '⚠ High Risk' : '⚡ Risk'}
                      </span>
                    )}
                  </div>
                </div>

                <div className="mb-4">
                  <div className="flex items-center justify-between text-[10px] font-bold mb-1">
                    <span className="text-slate-400 uppercase tracking-wider">Workload</span>
                    <span className="text-slate-600 dark:text-slate-300">{cap.workload_percentage}%</span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden">
                    <div className={`h-full transition-all duration-500 rounded-full ${cs.barColor}`} style={{ width: `${cap.workload_percentage}%` }} />
                  </div>
                </div>

                <div className="grid grid-cols-5 gap-1.5 mb-4">
                  <StatPill label="Active" value={cap.active_tasks_count} color="indigo" />
                  <StatPill label="Today" value={cap.due_today_count} color="amber" />
                  <StatPill label="Overdue" value={cap.overdue_count} color="rose" />
                  <StatPill label="Review" value={cap.pending_review_count} color="violet" />
                  <StatPill label="Done" value={cap.published_this_week_count} color="emerald" />
                </div>

                <button type="button" onClick={() => setDrawerMember(cap)} className="w-full py-2 bg-slate-50 dark:bg-slate-900/50 hover:bg-indigo-50 dark:hover:bg-indigo-950/20 text-slate-600 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 border border-slate-100 dark:border-slate-700/50 hover:border-indigo-200 dark:hover:border-indigo-800">
                  <Eye size={12} /> View Assignments ({cap.active_tasks_count})
                </button>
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
                    <div className="w-10 h-10 rounded-full bg-indigo-600 flex items-center justify-center text-white font-bold text-sm shadow-sm">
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
                    <select
                      value={task.assignee_id || ''}
                      onChange={(e) => handleReassign(task.id, e.target.value)}
                      className="flex-1 px-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-[11px] font-semibold outline-none"
                    >
                      <option value="">Unassigned</option>
                      {allMembers.map(m => (
                        <option key={m.id} value={m.id}>{m.full_name}</option>
                      ))}
                    </select>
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
    <div className="p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <h3 className="text-lg font-bold text-slate-900 dark:text-white">Workspace Teams</h3>
        <button type="button" onClick={handleOpenCreate} className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-sm font-semibold hover:bg-indigo-700 transition-all flex items-center gap-1.5 shadow-sm shadow-indigo-600/20">
          <Plus size={16} /> Create Team
        </button>
      </div>

      {teams.length === 0 ? (
        <div className="max-w-md mx-auto bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-3xl p-10 text-center shadow-sm">
          <Users size={36} className="text-slate-300 mx-auto mb-4" />
          <h3 className="text-lg font-bold mb-2">No teams yet</h3>
          <p className="text-slate-500 text-sm mb-6">Organize your workspace members into functional teams like Design, Copywriting, or Video.</p>
          <button type="button" onClick={handleOpenCreate} className="px-5 py-2.5 bg-indigo-600 text-white rounded-xl font-semibold transition-colors">Create First Team</button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {teams.map(team => (
            <div key={team.id} className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-2xl shadow-sm overflow-hidden group">
              <div className="h-1.5 w-full" style={{ backgroundColor: team.color || '#6366f1' }} />
              <div className="p-5">
                <div className="flex items-start justify-between mb-2">
                  <h4 className="font-bold text-slate-900 dark:text-white text-base">{team.name}</h4>
                  <div className="flex gap-1 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity">
                    <button type="button" onClick={() => { setEditingTeam(team); setName(team.name); setDescription(team.description||''); setColor(team.color||''); setIsFormOpen(true); }} className="p-1.5 text-slate-400 hover:text-indigo-600 rounded-md hover:bg-slate-50"><Edit2 size={14} /></button>
                    <button type="button" onClick={() => handleDeleteClick(team.id)} className="p-1.5 text-slate-400 hover:text-rose-600 rounded-md hover:bg-slate-50"><Trash2 size={14} /></button>
                  </div>
                </div>
                {team.description && <p className="text-sm text-slate-500 mb-4 line-clamp-2">{team.description}</p>}
                
                <div className="flex items-center gap-4 text-xs font-medium text-slate-500 mb-4">
                  <div className="flex items-center gap-1.5"><Users size={14}/> {team._count?.members || 0} members</div>
                  <div className="flex items-center gap-1.5"><Flag size={14}/> {team._count?.campaigns || 0} campaigns</div>
                </div>
                <button type="button" onClick={() => openManageMembers(team)} className="w-full py-2 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-400 font-semibold text-xs rounded-xl hover:bg-indigo-100 transition-colors">
                  Manage Members
                </button>
                <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-700 flex items-center justify-between">
                  <span className="text-xs text-slate-400">Team Lead:</span>
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">{team._lead?.full_name || 'None'}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Form Modal */}
      {isFormOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-800 rounded-2xl max-w-[95vw] sm:max-w-md w-full shadow-2xl p-4 sm:p-6 max-h-[90vh] overflow-y-auto">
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
                <button type="submit" disabled={isSaving} className="flex-1 py-2 bg-indigo-600 text-white rounded-xl font-semibold hover:bg-indigo-700 disabled:opacity-50">Save Team</button>
                <button type="button" onClick={() => setIsFormOpen(false)} className="px-4 py-2 bg-slate-100 text-slate-700 rounded-xl font-semibold hover:bg-slate-200">Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manage Members Modal */}
      {managingTeam && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-800 rounded-2xl max-w-[95vw] sm:max-w-lg w-full shadow-2xl p-4 sm:p-6 max-h-[90vh] overflow-y-auto relative">
            <button onClick={() => setManagingTeam(null)} className="absolute top-4 right-4 p-2 text-slate-400 hover:bg-slate-100 rounded-full">
              <X size={18} />
            </button>
            <h3 className="text-lg font-bold mb-1">Manage Members: {managingTeam.name}</h3>
            <p className="text-xs text-slate-500 mb-6">Add or remove members from this team.</p>
            
            <form onSubmit={handleAddMember} className="flex gap-2 mb-6 p-4 bg-slate-50 dark:bg-slate-900/50 rounded-xl border border-slate-100">
              <select required value={newMemberId} onChange={e => setNewMemberId(e.target.value)} className="flex-1 px-3 py-2 border border-slate-200 rounded-xl text-sm outline-none">
                <option value="">Select Workspace Member...</option>
                {allMembers.filter(m => !teamMembers.find(tm => tm.user_id === m.id)).map(m => (
                  <option key={m.id} value={m.id}>{m.full_name}</option>
                ))}
              </select>
              <select value={newMemberRole} onChange={e => setNewMemberRole(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-xl text-sm outline-none">
                <option value="member">Member</option>
                <option value="lead">Lead</option>
              </select>
              <button type="submit" className="px-4 py-2 bg-indigo-600 text-white font-semibold rounded-xl text-sm hover:bg-indigo-700">Add</button>
            </form>

            <div className="space-y-2 max-h-[40vh] overflow-y-auto pr-2">
              {isLoadingMembers ? (
                <div className="py-8 text-center text-slate-500 text-sm">Loading members...</div>
              ) : teamMembers.length === 0 ? (
                <div className="py-8 text-center text-slate-500 text-sm">No members in this team.</div>
              ) : (
                teamMembers.map(tm => {
                  const profile = tm.profiles || allMembers.find(m => m.id === tm.user_id);
                  return (
                    <div key={tm.id} className="flex items-center justify-between p-3 border border-slate-100 rounded-xl hover:bg-slate-50 transition-colors">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-xs font-bold">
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

// ---------- Members Tab ----------
function MembersTab({ allMembers, capacities }: { allMembers: UserProfile[], capacities: MemberCapacity[] }) {
  return (
    <div className="p-6">
      <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-6">Workspace Members</h3>
      <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-2xl shadow-sm overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[500px]">
          <thead>
            <tr className="bg-slate-50 dark:bg-slate-900/50 border-b border-slate-100 dark:border-slate-700 text-xs font-bold text-slate-500 uppercase tracking-wider">
              <th className="p-4">Member</th>
              <th className="p-4">Role</th>
              <th className="p-4 text-center">Active Tasks</th>
              <th className="p-4 text-center">Capacity</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
            {allMembers.map(m => {
              const cap = capacities.find(c => c.member.id === m.id);
              const status = cap ? cap.capacity_status : 'Available';
              const cs = capacityStyles[status] || capacityStyles.Available;
              return (
                <tr key={m.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/20 transition-colors">
                  <td className="p-4 flex items-center gap-3">
                    {m.avatar_url ? (
                      <img src={m.avatar_url} className="w-8 h-8 rounded-full" alt="" />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center font-bold text-xs">{getInitials(m.full_name)}</div>
                    )}
                    <span className="font-semibold text-sm text-slate-900 dark:text-white">{m.full_name}</span>
                  </td>
                  <td className="p-4 text-sm text-slate-500 capitalize">{m.role || 'Member'}</td>
                  <td className="p-4 text-center font-bold text-sm">{cap?.active_tasks_count || 0}</td>
                  <td className="p-4 text-center">
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${cs.bg} ${cs.text} ${cs.border}`}>
                      {status}
                    </span>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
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
      setGeneratedLink(`${window.location.origin}/invite/${created.token}`);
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

  const handleRevokeClick = (id: string) => {
    setConfirmState({ isOpen: true, id, action: 'revoke' });
  };

  const handleDeleteClick = (invite: InviteLink) => {
    setConfirmState({ isOpen: true, id: invite.id, action: 'delete', token: invite.token });
  };

  const confirmRevoke = async () => {
    const id = confirmState.id;
    if (!id) return;
    try {
      await inviteService.disableInviteLink(id);
      showToast.success('Invite revoked.');
      onRefresh();
    } catch (err: any) {
      showToast.error('Failed to revoke link.');
    } finally {
      setConfirmState({ isOpen: false, id: null, action: 'revoke' });
    }
  };

  const confirmDelete = async () => {
    const id = confirmState.id;
    if (!id) return;
    try {
      await inviteService.deleteInviteLink(id);
      showToast.success('Invite deleted.');
      onRefresh();
    } catch (err: any) {
      showToast.error('Failed to delete link.');
    } finally {
      setConfirmState({ isOpen: false, id: null, action: 'revoke' });
    }
  };

  return (
    <div className="p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <h3 className="text-lg font-bold text-slate-900 dark:text-white">Invite Links</h3>
        <button type="button" onClick={() => { setIsFormOpen(true); setGeneratedLink(''); }} className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-sm font-semibold hover:bg-indigo-700 flex items-center gap-1.5 shadow-sm">
          <Link size={16} /> Generate Link
        </button>
      </div>

      <div className="space-y-4">
        {invites.length === 0 ? (
          <p className="text-slate-500 text-sm text-center py-10 bg-white dark:bg-slate-800 rounded-2xl border border-slate-100 dark:border-slate-700">No active invite links.</p>
        ) : (
          invites.map(inv => (
            <div key={inv.id} className={`bg-white dark:bg-slate-800 border ${inv.disabled ? 'border-rose-200 bg-rose-50/50' : 'border-slate-100'} rounded-xl p-4 flex items-center justify-between`}>
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="font-mono text-xs bg-slate-100 px-2 py-0.5 rounded text-slate-600">{inv.token.substring(0,8)}...</span>
                  <span className="text-xs font-bold uppercase tracking-wider text-indigo-600">{inv.invite_type}</span>
                  {inv.disabled && <span className="text-[10px] font-bold bg-rose-100 text-rose-600 px-1.5 py-0.5 rounded">REVOKED</span>}
                </div>
                <p className="text-xs text-slate-500">
                  Role: <b>{inv.role}</b> • Uses: <b>{inv.use_count}</b>
                  {inv.teams?.name && ` • Team: ${inv.teams.name}`}
                  {inv.campaigns?.name && ` • Campaign: ${inv.campaigns.name}`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => { navigator.clipboard.writeText(`${window.location.origin}/invite/${inv.token}`); showToast.success('Copied!'); }} className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-xs font-semibold rounded-lg text-slate-700 transition-colors">Copy URL</button>
                {!inv.disabled && (
                  <button type="button" onClick={() => handleRevokeClick(inv.id)} className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-xs font-semibold rounded-lg text-rose-600 transition-colors">Revoke</button>
                )}
                <button type="button" onClick={() => handleDeleteClick(inv)} className="px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-xs font-semibold rounded-lg text-slate-700 transition-colors flex items-center gap-1.5">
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
          <div className="bg-white dark:bg-slate-800 rounded-2xl max-w-[95vw] sm:max-w-md w-full shadow-2xl p-4 sm:p-6 max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-bold mb-4 text-slate-900">Create Invite Link</h3>
            
            {generatedLink ? (
              <div className="space-y-4">
                <div className="bg-emerald-50 border border-emerald-200 p-4 rounded-xl text-center">
                  <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                  <p className="text-sm font-bold text-emerald-800 mb-2">Link Generated!</p>
                  <input readOnly value={generatedLink} className="w-full text-xs font-mono p-2 rounded border border-emerald-200 bg-white text-center outline-none" />
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => { navigator.clipboard.writeText(generatedLink); showToast.success('Copied!'); }} className="flex-1 py-2 bg-indigo-600 text-white rounded-xl font-semibold">Copy Link</button>
                  <button type="button" onClick={() => { setIsFormOpen(false); setGeneratedLink(''); }} className="flex-1 py-2 bg-slate-100 text-slate-700 rounded-xl font-semibold">Done</button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleCreate} className="space-y-4 text-sm font-medium">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Invite Type</label>
                  <select value={inviteType} onChange={e => setInviteType(e.target.value)} className="w-full p-2 border border-slate-200 rounded-xl outline-none">
                    <option value="workspace">Workspace Member</option>
                    <option value="team">Team Member</option>
                    <option value="campaign">Campaign Member</option>
                  </select>
                </div>

                {inviteType === 'team' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">Select Team</label>
                    <select required value={teamId} onChange={e => setTeamId(e.target.value)} className="w-full p-2 border border-slate-200 rounded-xl outline-none">
                      <option value="">-- Choose Team --</option>
                      {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                  </div>
                )}

                {inviteType === 'campaign' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">Select Campaign</label>
                    <select required value={campaignId} onChange={e => setCampaignId(e.target.value)} className="w-full p-2 border border-slate-200 rounded-xl outline-none">
                      <option value="">-- Choose Campaign --</option>
                      {campaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Role to Grant</label>
                  <select value={role} onChange={e => setRole(e.target.value)} className="w-full p-2 border border-slate-200 rounded-xl outline-none">
                    <option value="member">Member</option>
                    <option value="editor">Editor</option>
                    <option value="viewer">Viewer</option>
                  </select>
                </div>

                <div className="flex gap-3 pt-4">
                  <button type="submit" disabled={isSaving} className="flex-1 py-2 bg-indigo-600 text-white rounded-xl font-semibold disabled:opacity-50">Generate Link</button>
                  <button type="button" onClick={() => setIsFormOpen(false)} className="px-4 py-2 bg-slate-100 text-slate-700 rounded-xl font-semibold">Cancel</button>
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
          ? `Delete ${confirmState.token ? `${window.location.origin}/invite/${confirmState.token}` : 'this generated invite link'}? This removes it permanently.`
          : 'Are you sure you want to revoke this invite link? It will no longer work for new members.'}
        confirmLabel={confirmState.action === 'delete' ? 'Delete' : 'Revoke'}
        variant="danger"
        onConfirm={confirmState.action === 'delete' ? confirmDelete : confirmRevoke}
        onCancel={() => setConfirmState({ isOpen: false, id: null, action: 'revoke' })}
      />
    </div>
  );
}

// ---------- Helpers ----------
function MiniCard({ label, value, icon, color }: { label: string; value: number; icon: React.ReactNode; color: string }) {
  const colorMap: Record<string, string> = {
    slate: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700',
    emerald: 'bg-emerald-50 dark:bg-emerald-950/20 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800',
    amber: 'bg-amber-50 dark:bg-amber-950/20 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-800',
    rose: 'bg-rose-50 dark:bg-rose-950/20 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-800',
    indigo: 'bg-indigo-50 dark:bg-indigo-950/20 text-indigo-600 dark:text-indigo-400 border-indigo-200 dark:border-indigo-800',
    red: 'bg-red-50 dark:bg-red-950/20 text-red-600 dark:text-red-400 border-red-200 dark:border-red-800',
  };
  return (
    <div className={`rounded-xl px-3 py-2.5 border ${colorMap[color] || colorMap.slate} text-center`}>
      <div className="flex items-center justify-center mb-1 opacity-70">{icon}</div>
      <p className="text-lg font-extrabold leading-tight">{value}</p>
      <p className="text-[9px] font-semibold opacity-60 uppercase tracking-wider">{label}</p>
    </div>
  );
}

function StatPill({ label, value, color }: { label: string; value: number; color: string }) {
  const colors: Record<string, string> = {
    indigo: 'text-indigo-600 dark:text-indigo-400',
    amber: 'text-amber-600 dark:text-amber-400',
    rose: 'text-rose-600 dark:text-rose-400',
    violet: 'text-violet-600 dark:text-violet-400',
    emerald: 'text-emerald-600 dark:text-emerald-400',
  };
  return (
    <div className="bg-slate-50 dark:bg-slate-900/50 rounded-lg py-1.5 px-1 text-center border border-slate-100/60 dark:border-slate-700/40">
      <p className={`text-sm font-extrabold ${colors[color] || 'text-slate-600'}`}>{value}</p>
      <p className="text-[8px] font-bold text-slate-400 uppercase tracking-wider">{label}</p>
    </div>
  );
}
