import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { Team, TeamMember, UserProfile } from '../types';
import { profileService } from './profileService';

export const teamService = {
  /**
   * List all teams in a workspace.
   */
  listTeams: async (workspaceId: string): Promise<Team[]> => {
    if (!isSupabaseConfigured || !supabase) return [];
    const { data, error } = await supabase
      .from('teams')
      .select('*, _lead:profiles!teams_created_by_fkey(id, full_name, avatar_url)')
      .eq('workspace_id', workspaceId)
      .order('name', { ascending: true });

    if (error) throw error;

    // Fetch counts (members and campaigns) manually to avoid complex subqueries
    const [membersData, campaignsData] = await Promise.all([
      supabase.from('team_members').select('team_id').eq('workspace_id', workspaceId),
      supabase.from('campaign_teams').select('team_id').eq('workspace_id', workspaceId)
    ]);

    return data.map((t: any) => ({
      ...t,
      _count: {
        members: membersData.data?.filter(m => m.team_id === t.id).length || 0,
        campaigns: campaignsData.data?.filter(c => c.team_id === t.id).length || 0,
      }
    }));
  },

  /**
   * Get a single team by ID.
   */
  getTeam: async (teamId: string): Promise<Team> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');
    const { data, error } = await supabase
      .from('teams')
      .select('*, _lead:profiles!teams_created_by_fkey(id, full_name, avatar_url)')
      .eq('id', teamId)
      .single();

    if (error) throw error;
    return data;
  },

  /**
   * Create a new team.
   */
  createTeam: async (payload: Partial<Team>): Promise<Team> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');
    const { data, error } = await supabase
      .from('teams')
      .insert([payload])
      .select()
      .single();

    if (error) throw error;

    // Auto-add creator as team lead
    if (payload.created_by && payload.workspace_id && data.id) {
      await teamService.addMemberToTeam(data.id, payload.created_by, 'lead', payload.workspace_id);
    }

    return data;
  },

  /**
   * Update an existing team.
   */
  updateTeam: async (teamId: string, updates: Partial<Team>): Promise<Team> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');
    const { data, error } = await supabase
      .from('teams')
      .update(updates)
      .eq('id', teamId)
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  /**
   * Delete a team.
   */
  deleteTeam: async (teamId: string): Promise<void> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');
    const { error } = await supabase
      .from('teams')
      .delete()
      .eq('id', teamId);

    if (error) throw error;
  },

  /**
   * List members of a team.
   */
  listTeamMembers: async (teamId: string): Promise<TeamMember[]> => {
    if (!isSupabaseConfigured || !supabase) return [];
    const { data, error } = await supabase
      .from('team_members')
      .select('*, profiles(id, full_name, avatar_url, role)')
      .eq('team_id', teamId);

    if (error) throw error;
    return data;
  },

  /**
   * Add a user to a team.
   */
  addMemberToTeam: async (teamId: string, userId: string, role: string, workspaceId: string): Promise<TeamMember> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');
    // Upsert gracefully handles if they are already in the team
    const { data, error } = await supabase
      .from('team_members')
      .upsert([{ team_id: teamId, user_id: userId, role, workspace_id: workspaceId }], { onConflict: 'team_id,user_id' })
      .select('*, profiles(id, full_name, avatar_url, role)')
      .single();

    if (error) throw error;
    return data;
  },

  /**
   * Update a team member's role.
   */
  updateTeamMemberRole: async (teamMemberId: string, role: string): Promise<TeamMember> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');
    const { data, error } = await supabase
      .from('team_members')
      .update({ role })
      .eq('id', teamMemberId)
      .select('*, profiles(id, full_name, avatar_url, role)')
      .single();

    if (error) throw error;
    return data;
  },

  /**
   * Remove a member from a team.
   */
  removeMemberFromTeam: async (teamMemberId: string): Promise<void> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');
    const { error } = await supabase
      .from('team_members')
      .delete()
      .eq('id', teamMemberId);

    if (error) throw error;
  },

  /**
   * List all workspace members (using existing join strategy).
   */
  listWorkspaceMembers: async (workspaceId: string): Promise<UserProfile[]> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('workspace_members')
        .select('user_id, role, profiles!workspace_members_user_id_fkey(id, full_name, email, avatar_url, role)')
        .eq('workspace_id', workspaceId);

      if (!error && data) {
        return data
          .filter((d: any) => d.profiles)
          .map((d: any) => ({
            id: d.profiles.id || d.user_id,
            full_name: d.profiles.full_name || 'Unknown Member',
            email: d.profiles.email || '',
            avatar_url: d.profiles.avatar_url,
            role: d.role || d.profiles.role || 'member',
          }));
      }
    }
    const profiles = await profileService.getProfiles();
    return Array.isArray(profiles) ? profiles : [];
  }
};
