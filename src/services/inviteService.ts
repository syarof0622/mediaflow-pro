import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { InviteLink } from '../types';
import { generateSecureToken } from '../lib/cryptoUtils';

export const inviteService = {
  /**
   * Generate a secure random token.
   */
  generateToken: (): string => {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      return crypto.randomUUID().replace(/-/g, '');
    }
    return generateSecureToken(16);
  },

  /**
   * Create a new invite link.
   */
  createInviteLink: async (payload: Partial<InviteLink>): Promise<InviteLink> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');
    
    const token = inviteService.generateToken();
    
    const { data, error } = await supabase
      .from('invite_links')
      .insert([{ ...payload, token }])
      .select('*, teams(name), campaigns(name), profiles(full_name)')
      .single();

    if (error) throw error;
    return data;
  },

  /**
   * List all invite links for a workspace.
   */
  listInviteLinks: async (workspaceId: string): Promise<InviteLink[]> => {
    if (!isSupabaseConfigured || !supabase) return [];
    
    const { data, error } = await supabase
      .from('invite_links')
      .select('*, teams(name), campaigns(name), profiles(full_name)')
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return data;
  },

  /**
   * Disable/revoke an invite link.
   */
  disableInviteLink: async (inviteId: string): Promise<void> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');
    
    const { error } = await supabase
      .from('invite_links')
      .update({ disabled: true })
      .eq('id', inviteId);

    if (error) throw error;
  },

  /**
   * Permanently delete an invite link.
   */
  deleteInviteLink: async (inviteId: string): Promise<void> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');

    const { error } = await supabase
      .from('invite_links')
      .delete()
      .eq('id', inviteId);

    if (error) throw error;
  },

  validateInviteToken: async (token: string): Promise<any> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');
    
    const { data, error } = await supabase.rpc('validate_invite_token_rpc', { p_token: token });
    
    if (error) throw error;
    return data;
  },

  /**
   * Accept an invite and process all cascading access grants.
   */
  acceptInvite: async (token: string, userId: string): Promise<any> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');
    
    // Call the RPC to handle atomicity securely
    const { data, error } = await supabase.rpc('accept_invite_rpc', { p_token: token });
    
    if (error) {
      console.error('Accept invite error:', error);
      throw new Error(error.message || 'Failed to accept invite.');
    }
    
    return data;
  }
};
