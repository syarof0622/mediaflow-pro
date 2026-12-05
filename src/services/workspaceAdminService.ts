import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { UserProfile, Workspace, InviteLink } from '../types';

export interface WorkspaceMemberWithProfile {
  id: string;
  workspace_id: string;
  user_id: string;
  role: string;
  status: string;
  created_at: string;
  profiles?: UserProfile;
}

export interface ActivityLog {
  id: string;
  workspace_id: string;
  actor_id: string;
  entity_type: string;
  entity_id: string;
  action: string;
  metadata: any;
  created_at: string;
  profiles?: UserProfile;
}

export const workspaceAdminService = {
  getWorkspaceAdminOverview: async (workspaceId: string) => {
    if (!isSupabaseConfigured || !supabase) return null;

    try {
      // Run multiple count queries in parallel
      const [
        membersRes,
        adminsRes,
        guestsRes,
        invitesRes,
        campaignsRes,
        teamsRes
      ] = await Promise.all([
        supabase.from('workspace_members').select('*', { count: 'exact', head: true }).eq('workspace_id', workspaceId),
        supabase.from('workspace_members').select('*', { count: 'exact', head: true }).eq('workspace_id', workspaceId).in('role', ['admin', 'owner']),
        supabase.from('workspace_members').select('*', { count: 'exact', head: true }).eq('workspace_id', workspaceId).eq('role', 'guest'),
        supabase.from('invite_links').select('*', { count: 'exact', head: true }).eq('workspace_id', workspaceId).gt('expires_at', new Date().toISOString()).is('disabled', false),
        supabase.from('campaigns').select('*', { count: 'exact', head: true }).eq('workspace_id', workspaceId).neq('status', 'Archived').neq('status', 'Completed'),
        supabase.from('teams').select('*', { count: 'exact', head: true }).eq('workspace_id', workspaceId)
      ]);

      return {
        totalMembers: membersRes.count || 0,
        admins: adminsRes.count || 0,
        guests: guestsRes.count || 0,
        activeInvites: invitesRes.count || 0,
        activeCampaigns: campaignsRes.count || 0,
        totalTeams: teamsRes.count || 0,
      };
    } catch (err) {
      console.error('Error fetching admin overview:', err);
      throw new Error('Failed to load admin overview.');
    }
  },

  updateWorkspace: async (workspaceId: string, updates: Partial<Workspace>) => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');
    
    const { data, error } = await supabase
      .from('workspaces')
      .update(updates)
      .eq('id', workspaceId)
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  listWorkspaceMembers: async (workspaceId: string): Promise<WorkspaceMemberWithProfile[]> => {
    if (!isSupabaseConfigured || !supabase) return [];

    const { data, error } = await supabase
      .from('workspace_members')
      .select(`
        *,
        profiles (
          id,
          full_name,
          email,
          avatar_url,
          role
        )
      `)
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return data as any;
  },

  updateWorkspaceMemberRole: async (memberId: string, role: string, workspaceId: string) => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');

    const { error } = await supabase
      .from('workspace_members')
      .update({ role })
      .eq('user_id', memberId)
      .eq('workspace_id', workspaceId);

    if (error) throw error;

    // [SECURITY] Do NOT sync role to profiles.role — workspace_members.role is the
    // source of truth per workspace. Syncing globally would cause permission
    // escalation/de-escalation across unrelated workspaces.
    
    return true;
  },

  removeWorkspaceMember: async (memberId: string, workspaceId: string) => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');

    const { error } = await supabase
      .from('workspace_members')
      .delete()
      .eq('user_id', memberId)
      .eq('workspace_id', workspaceId);

    if (error) throw error;
    return true;
  },

  listWorkspaceInvites: async (workspaceId: string): Promise<InviteLink[]> => {
    if (!isSupabaseConfigured || !supabase) return [];

    const { data, error } = await supabase
      .from('invite_links')
      .select('*')
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false });

    if (error) {
      if (error.code === '42P01') {
        // invite_links table doesn't exist, which might happen depending on migration state, return [] gracefully
        return [];
      }
      throw error;
    }
    return data as InviteLink[];
  },

  disableInviteLink: async (inviteId: string) => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');

    const { error } = await supabase
      .from('invite_links')
      .update({ disabled: true }) // we might not have a disabled column. If not, we can set expires_at to past.
      .eq('id', inviteId);
      
    if (error) {
      // fallback if disabled column doesn't exist
      const { error: err2 } = await supabase
        .from('invite_links')
        .update({ expires_at: new Date(0).toISOString() })
        .eq('id', inviteId);
      if (err2) throw err2;
    }
    return true;
  },

  deleteInviteLink: async (inviteId: string) => {
    const { inviteService } = await import('./inviteService');
    await inviteService.deleteInviteLink(inviteId);
    return true;
  },

  listWorkspaceActivityLogs: async (workspaceId: string): Promise<ActivityLog[]> => {
    if (!isSupabaseConfigured || !supabase) return [];

    const { data, error } = await supabase
      .from('activity_logs')
      .select(`
        *,
        profiles (
          id,
          full_name,
          email,
          avatar_url
        )
      `)
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) {
      if (error.code === '42P01') return [];
      throw error;
    }
    return data as any;
  },

  listWorkspaceActivityLogsPage: async (
    workspaceId: string,
    page: number = 1,
    pageSize: number = 15,
    entityType: string = 'all'
  ): Promise<{ logs: ActivityLog[]; total: number }> => {
    if (!isSupabaseConfigured || !supabase) return { logs: [], total: 0 };

    const safePage = Math.max(1, page);
    const safeSize = Math.max(5, Math.min(100, pageSize));
    const from = (safePage - 1) * safeSize;
    const to = from + safeSize - 1;

    let query = supabase
      .from('activity_logs')
      .select(
        `
        *,
        profiles (
          id,
          full_name,
          email,
          avatar_url
        )
      `,
        { count: 'exact' }
      )
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false })
      .range(from, to);

    if (entityType && entityType !== 'all') {
      query = query.eq('entity_type', entityType);
    }

    const { data, count, error } = await query;

    if (error) {
      if (error.code === '42P01') return { logs: [], total: 0 };
      throw error;
    }

    const rows = (data as any[]) || [];
    return {
      logs: rows,
      total: typeof count === 'number' ? count : rows.length,
    };
  }
};
