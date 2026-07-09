import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { CampaignMember, CampaignTeam } from '../types';

export const campaignAccessService = {
  /**
   * List all individual members granted access to a campaign.
   */
  listCampaignMembers: async (campaignId: string): Promise<CampaignMember[]> => {
    if (!isSupabaseConfigured || !supabase) return [];
    const { data, error } = await supabase
      .from('campaign_members')
      .select('*, profiles(id, full_name, avatar_url)')
      .eq('campaign_id', campaignId);

    if (error) throw error;
    return data;
  },

  /**
   * Add an individual member to a campaign.
   */
  addCampaignMember: async (campaignId: string, userId: string, role: string, workspaceId: string): Promise<CampaignMember> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');
    
    // Use the RPC which atomically adds to workspace_members, campaign_members, notifications, and activity_logs
    const { error } = await supabase.rpc('add_user_to_campaign', {
      p_campaign_id: campaignId,
      p_user_id: userId,
      p_role: role
    });

    if (error) throw error;
    
    // Fetch the newly created record WITH profiles
    const { data: memberData, error: fetchError } = await supabase
      .from('campaign_members')
      .select('*, profiles(id, full_name, avatar_url, email)')
      .eq('campaign_id', campaignId)
      .eq('user_id', userId)
      .single();
      
    if (fetchError) throw fetchError;
    return memberData;
  },

  /**
   * Update a campaign member's role.
   */
  updateCampaignMemberRole: async (campaignMemberId: string, role: string): Promise<CampaignMember> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');
    const { data, error } = await supabase
      .from('campaign_members')
      .update({ role })
      .eq('id', campaignMemberId)
      .select('*, profiles(id, full_name, avatar_url)')
      .single();

    if (error) throw error;
    return data;
  },

  /**
   * Remove a member from a campaign.
   */
  removeCampaignMember: async (campaignMemberId: string): Promise<void> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');
    const { error } = await supabase
      .from('campaign_members')
      .delete()
      .eq('id', campaignMemberId);

    if (error) throw error;
  },

  /**
   * List all teams granted access to a campaign.
   */
  listCampaignTeams: async (campaignId: string): Promise<CampaignTeam[]> => {
    if (!isSupabaseConfigured || !supabase) return [];
    const { data, error } = await supabase
      .from('campaign_teams')
      .select('*, teams(id, name, color)')
      .eq('campaign_id', campaignId);

    if (error) throw error;
    return data;
  },

  /**
   * Link a team to a campaign.
   */
  linkTeamToCampaign: async (campaignId: string, teamId: string, role: string, workspaceId: string): Promise<CampaignTeam> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');
    const { data, error } = await supabase
      .from('campaign_teams')
      .upsert([{ campaign_id: campaignId, team_id: teamId, role, workspace_id: workspaceId }], { onConflict: 'campaign_id,team_id' })
      .select('*, teams(id, name, color)')
      .single();

    if (error) throw error;
    return data;
  },

  /**
   * Unlink a team from a campaign.
   */
  unlinkTeamFromCampaign: async (campaignTeamId: string): Promise<void> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');
    const { error } = await supabase
      .from('campaign_teams')
      .delete()
      .eq('id', campaignTeamId);

    if (error) throw error;
  }
};
