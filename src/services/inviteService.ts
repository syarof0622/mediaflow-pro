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
   * Verifies at least one row was deleted via `.select('id')` and falls back to
   * the authenticated `/api/invite-manage.php` endpoint if `invite_links` lacks
   * a client `FOR DELETE` RLS policy on the database.
   */
  deleteInviteLink: async (inviteId: string): Promise<void> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');

    const { data, error } = await supabase
      .from('invite_links')
      .delete()
      .eq('id', inviteId)
      .select('id');

    if (!error && Array.isArray(data) && data.length > 0) {
      return;
    }

    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData?.session?.access_token;
    if (!accessToken) {
      throw error || new Error('You must be signed in to delete an invite link.');
    }

    const { getPublicAppOrigin } = await import('../lib/runtimeConfig');
    const endpoint = `${getPublicAppOrigin()}/api/invite-manage.php`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        action: 'delete_invite',
        invite_id: inviteId,
      }),
    });

    const raw = await response.text();
    let parsed: { success?: boolean; error?: string } | null = null;
    if (raw && !/^\s*</.test(raw)) {
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = null;
      }
    }

    if (response.ok && parsed?.success === true) {
      return;
    }

    throw new Error(
      parsed?.error ||
        error?.message ||
        'Invite link could not be deleted (missing delete permission).'
    );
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
