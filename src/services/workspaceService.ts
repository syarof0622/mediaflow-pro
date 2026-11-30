import { cachedQuery, clearQueryCache } from '../lib/queryCache';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { useAuthStore } from '../store/authStore';

export const workspaceService = {
  /**
   * List all workspaces the current user is a member of.
   * Does NOT use hardcoded IDs or mock data when Supabase is configured.
   */
  listMyWorkspaces: async (): Promise<any[]> => {
    if (!isSupabaseConfigured || !supabase) return [];
    try {
      const { data, error } = await supabase.rpc('get_my_workspaces');
      if (error) throw error;
      return data || [];
    } catch (err) {
      console.error('Error fetching workspaces:', err);
      return [];
    }
  },

  /**
   * Get a single workspace by ID.
   * Only returns data if the current user is a member.
   */
  getWorkspace: async (id: string) => {
    if (!isSupabaseConfigured || !supabase) return null;
    const { data, error } = await supabase
      .from('workspaces')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (error) {
      console.error('Error fetching workspace:', error);
      return null;
    }
    return data;
  },

  /**
   * Get workspace members with profiles for the given workspace.
   * Returns empty array if user is not admin/editor in the workspace.
   */
  getWorkspaceMembers: async (workspaceId: string) => {
    if (!isSupabaseConfigured || !supabase) return [];
    const userId = useAuthStore.getState().profile?.id;
    if (!userId) return [];
    return cachedQuery(`members:${userId}:${workspaceId}`, async () => {
    const { data, error } = await supabase
      .from('workspace_members')
      .select('*, profiles(id, full_name, email, avatar_url, role)')
      .eq('workspace_id', workspaceId)
      .eq('status', 'active');

    if (error) {
      throw error;
    }
    return data || [];
    });
  },

  /**
   * Transfer ownership to a new member
   */
  transferOwnership: async (workspaceId: string, newOwnerId: string): Promise<void> => {
    if (!isSupabaseConfigured || !supabase) return;
    const { error } = await supabase.rpc('transfer_workspace_ownership', {
      workspace_uuid: workspaceId,
      new_owner_uuid: newOwnerId
    });
    if (error) throw error;
    clearQueryCache();
  },

  /**
   * Completely delete a workspace and all its associated physical storage data.
   * Relational data is cascaded automatically by Postgres.
   */
  deleteWorkspace: async (workspaceId: string): Promise<void> => {
    if (!isSupabaseConfigured || !supabase) return;
    const { error } = await supabase.rpc('delete_workspace_data', {
      target_workspace_id: workspaceId
    });
    if (error) throw error;
  }
};
