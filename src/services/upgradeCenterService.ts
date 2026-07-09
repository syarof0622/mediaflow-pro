import { supabase, isSupabaseConfigured } from '../lib/supabase';

export interface UpgradeNotice {
  id: string;
  workspace_id: string;
  title: string;
  description?: string;
  notice_type: 'app_update' | 'database_upgrade' | 'supabase_upgrade' | 'security_update' | 'maintenance' | 'feature_update' | 'announcement';
  priority: 'low' | 'medium' | 'high' | 'critical';
  target_scope: 'workspace' | 'all_workspace_users' | 'admins_only' | 'selected_role';
  target_role?: string;
  app_version?: string;
  required_app_version?: string;
  database_version?: string;
  required_database_version?: string;
  sql_instructions?: string;
  manual_steps?: string;
  cta_label?: string;
  cta_url?: string;
  deadline_at?: string;
  countdown_enabled?: boolean;
  mandatory?: boolean;
  dismissible?: boolean;
  status: 'draft' | 'active' | 'archived';
  created_by?: string;
  created_at: string;
  updated_at: string;
}

export interface UpgradeNoticeRead {
  id: string;
  notice_id: string;
  workspace_id: string;
  user_id: string;
  dismissed: boolean;
  dismissed_at?: string;
  acknowledged: boolean;
  acknowledged_at?: string;
}

export interface AppConnectionSettings {
  id: string;
  workspace_id: string;
  app_id: string;
  app_key: string;
  verified_domain: string;
  server_url: string;
  app_version: string;
  database_version: string;
  connection_status: 'not_connected' | 'connected' | 'invalid_key' | 'domain_mismatch' | 'server_unreachable';
  last_checked_at?: string;
  metadata?: {
    smtp?: {
      host: string;
      port: string;
      user: string;
      pass: string;
      fromName: string;
      fromEmail: string;
      secure: boolean;
    };
    [key: string]: any;
  };
}

export const upgradeCenterService = {
  // Notices
  async getNotices(workspaceId: string): Promise<UpgradeNotice[]> {
    if (!isSupabaseConfigured || !supabase) return [];
    
    const { data, error } = await supabase
      .from('upgrade_notices')
      .select('*')
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false });
      
    if (error) throw error;
    return data || [];
  },

  async getActiveNoticesForUser(workspaceId: string, userId: string, userRole: string): Promise<UpgradeNotice[]> {
    if (!isSupabaseConfigured || !supabase) return [];

    const { data: notices, error: noticeError } = await supabase
      .from('upgrade_notices')
      .select('*')
      .eq('workspace_id', workspaceId)
      .eq('status', 'active');
      
    if (noticeError) throw noticeError;
    if (!notices || notices.length === 0) return [];

    const { data: reads, error: readsError } = await supabase
      .from('upgrade_notice_reads')
      .select('*')
      .eq('workspace_id', workspaceId)
      .eq('user_id', userId);
      
    if (readsError) throw readsError;

    const readMap = new Map(reads?.map(r => [r.notice_id, r]) || []);

    return notices.filter(notice => {
      // Check role targeting
      if (notice.target_scope === 'admins_only' && userRole !== 'admin' && userRole !== 'owner') return false;
      if (notice.target_scope === 'selected_role' && notice.target_role && userRole !== notice.target_role) return false;
      
      const readState = readMap.get(notice.id);
      
      // If mandatory, show regardless of dismissed state (unless fully acknowledged/action completed if we add that later)
      if (notice.mandatory && readState?.acknowledged) return false;
      if (notice.mandatory) return true;
      
      // If not mandatory, hide if dismissed
      if (readState?.dismissed) return false;
      if (readState?.acknowledged) return false;

      return true;
    });
  },

  async createNotice(notice: Partial<UpgradeNotice>): Promise<UpgradeNotice> {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');
    
    const { data, error } = await supabase
      .from('upgrade_notices')
      .insert([notice])
      .select()
      .single();
      
    if (error) throw error;
    return data;
  },

  async updateNotice(id: string, updates: Partial<UpgradeNotice>): Promise<UpgradeNotice> {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');
    
    const { data, error } = await supabase
      .from('upgrade_notices')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single();
      
    if (error) throw error;
    return data;
  },

  async deleteNotice(id: string): Promise<void> {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');
    
    const { error } = await supabase
      .from('upgrade_notices')
      .delete()
      .eq('id', id);
      
    if (error) throw error;
  },

  async markNoticeDismissed(noticeId: string, workspaceId: string, userId: string): Promise<void> {
    if (!isSupabaseConfigured || !supabase) return;
    
    const { error } = await supabase
      .from('upgrade_notice_reads')
      .upsert({
        notice_id: noticeId,
        workspace_id: workspaceId,
        user_id: userId,
        dismissed: true,
        dismissed_at: new Date().toISOString()
      }, { onConflict: 'notice_id,user_id' });
      
    if (error) throw error;
  },

  async markNoticeAcknowledged(noticeId: string, workspaceId: string, userId: string): Promise<void> {
    if (!isSupabaseConfigured || !supabase) return;
    
    const { error } = await supabase
      .from('upgrade_notice_reads')
      .upsert({
        notice_id: noticeId,
        workspace_id: workspaceId,
        user_id: userId,
        acknowledged: true,
        acknowledged_at: new Date().toISOString()
      }, { onConflict: 'notice_id,user_id' });
      
    if (error) throw error;
  },

  async getNoticeReads(noticeId: string): Promise<any[]> {
    if (!isSupabaseConfigured || !supabase) return [];
    
    const { data, error } = await supabase
      .from('upgrade_notice_reads')
      .select(`
        *,
        profiles!user_id (id, full_name, email, avatar_url)
      `)
      .eq('notice_id', noticeId);
      
    if (error) throw error;
    return data || [];
  },

  // App Connection Settings
  async getAppConnectionSettings(workspaceId: string): Promise<AppConnectionSettings | null> {
    if (!isSupabaseConfigured || !supabase) return null;
    
    const { data, error } = await supabase
      .from('app_connection_settings')
      .select('*')
      .eq('workspace_id', workspaceId)
      .maybeSingle();
      
    if (error && error.code !== 'PGRST116') throw error;
    return data || null;
  },

  async saveAppConnectionSettings(workspaceId: string, settings: Partial<AppConnectionSettings>): Promise<AppConnectionSettings> {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');
    
    const existing = await this.getAppConnectionSettings(workspaceId);
    
    if (existing) {
      const { data, error } = await supabase
        .from('app_connection_settings')
        .update({ ...settings, updated_at: new Date().toISOString() })
        .eq('id', existing.id)
        .select()
        .single();
      if (error) throw error;
      return data;
    } else {
      const { data, error } = await supabase
        .from('app_connection_settings')
        .insert([{ ...settings, workspace_id: workspaceId }])
        .select()
        .single();
      if (error) throw error;
      return data;
    }
  },

  async testConnection(serverUrl: string, appId: string, appKey: string): Promise<boolean> {
    try {
      if (!serverUrl) return false;
      
      // We will try to fetch the base URL or a health check endpoint.
      // Since we don't know if the license server has a /ping endpoint, 
      // we'll just check if the server is reachable and doesn't timeout.
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      
      const response = await fetch(serverUrl, {
        method: 'GET',
        signal: controller.signal,
        mode: 'no-cors' // Use no-cors to avoid CORS errors just for a reachability ping
      });
      
      clearTimeout(timeoutId);
      
      // no-cors mode returns an opaque response where type is 'opaque' and ok is false,
      // but if we got a response at all, it means the server is reachable!
      return true;
    } catch {
      return false;
    }
  }
};
