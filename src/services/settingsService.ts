import { clearQueryCache } from '../lib/queryCache';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { UserProfile, Workspace } from '../types';

export interface UserPreferences {
  email_notifications?: boolean;
  in_app_notifications?: boolean;
  campaign_updates?: boolean;
  task_assignments?: boolean;
  review_requests?: boolean;
  comments_mentions?: boolean;
  approval_updates?: boolean;
  weekly_summary?: boolean;
  theme?: string;
  compact_mode?: boolean;
  gemini_api_key?: string;
  gemini_relay_enabled?: boolean;
  gemini_relay_keys?: string[];
  gemini_configured?: boolean;
  gemini_relay_key_count?: number;
}

export const SERVER_MANAGED_GEMINI_KEY = '__server_managed__';

export const settingsService = {
  getAiServiceStatus: async (workspaceId: string): Promise<{ configured: boolean; message?: string }> => {
    if (!isSupabaseConfigured || !supabase) return { configured: false, message: 'Supabase session is unavailable' };
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) return { configured: false, message: 'Not authenticated' };
    try {
      const response = await fetch('/api/ai-proxy.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ workspace_id: workspaceId, operation: 'health' })
      });
      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('json')) {
        return { configured: false, message: 'AI Proxy terhalang proteksi WAF / Cloudflare bot challenge (non-JSON response).' };
      }
      const data = await response.json().catch(() => null);
      if (response.ok && data?.configured === true) return { configured: true };
      if (response.status === 400 && data?.error === 'Invalid request') return { configured: true };
      return { configured: false, message: data?.message || data?.error?.message || data?.error || `HTTP ${response.status}` };
    } catch {
      return { configured: false, message: 'AI proxy is unreachable' };
    }
  },

  getProfile: async (userId: string): Promise<UserProfile | null> => {
    if (!isSupabaseConfigured || !supabase) return null;
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single();
    if (error) {
      console.error('Error fetching profile:', error);
      return null;
    }
    return data;
  },

  updateProfile: async (userId: string, updates: Partial<UserProfile>): Promise<UserProfile | null> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');
    
    // Safety filter out email as it should be readonly
    const { email, ...safeUpdates } = updates as any;
    
    const { data, error } = await supabase
      .from('profiles')
      .update(safeUpdates)
      .eq('id', userId)
      .select()
      .single();

    if (error) throw error;
    clearQueryCache();
    return data;
  },

  getWorkspaceSettings: async (workspaceId: string): Promise<Workspace | null> => {
    if (!isSupabaseConfigured || !supabase) return null;
    const { data, error } = await supabase
      .from('workspaces')
      .select('*')
      .eq('id', workspaceId)
      .maybeSingle();
      
    if (error) throw error;
    clearQueryCache();
    return data;
  },

  updateWorkspaceSettings: async (workspaceId: string, updates: Partial<Workspace>): Promise<Workspace | null> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');
    const { data, error } = await supabase
      .from('workspaces')
      .update(updates)
      .eq('id', workspaceId)
      .select()
      .single();

    if (error) throw error;
    clearQueryCache();
    return data;
  },

  getUserPreferences: async (workspaceId: string): Promise<UserPreferences> => {
    if (!isSupabaseConfigured || !supabase) return {};
    
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const [{ data, error }, { data: geminiStatus, error: geminiStatusError }] = await Promise.all([
      supabase
        .from('user_preferences')
        .select('preferences')
        .eq('user_id', user.id)
        .eq('workspace_id', workspaceId)
        .maybeSingle(),
      supabase.rpc('get_my_gemini_status', { p_workspace_id: workspaceId })
    ]);

    if (error && error.code !== 'PGRST116') {
      console.error('Error fetching preferences:', error);
      return {};
    }
    const preferences = data?.preferences || {};
    if (geminiStatusError) return preferences;
    return {
      ...preferences,
      gemini_api_key: geminiStatus?.configured ? SERVER_MANAGED_GEMINI_KEY : '',
      gemini_configured: Boolean(geminiStatus?.configured),
      gemini_relay_enabled: Boolean(geminiStatus?.relay_enabled),
      gemini_relay_keys: [],
      gemini_relay_key_count: Number(geminiStatus?.relay_key_count || 0)
    };
  },

  updateUserPreferences: async (workspaceId: string, preferences: UserPreferences): Promise<boolean> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const {
      gemini_api_key: geminiApiKey,
      gemini_relay_keys: geminiRelayKeys,
      gemini_configured: geminiConfigured,
      gemini_relay_key_count: geminiRelayKeyCount,
      ...safePreferences
    } = preferences;

    if (geminiApiKey === '' && geminiConfigured) {
      const { error: clearError } = await supabase.rpc('clear_my_gemini_credentials', {
        p_workspace_id: workspaceId
      });
      if (clearError) throw clearError;
    } else if (geminiApiKey && geminiApiKey !== SERVER_MANAGED_GEMINI_KEY) {
      const { error: credentialError } = await supabase.rpc('set_my_gemini_credentials', {
        p_workspace_id: workspaceId,
        p_api_key: geminiApiKey,
        p_relay_keys: geminiRelayKeys || [],
        p_relay_enabled: Boolean(preferences.gemini_relay_enabled)
      });
      if (credentialError) throw credentialError;
    } else if (geminiApiKey === SERVER_MANAGED_GEMINI_KEY) {
      const replacementRelayKeys = (geminiRelayKeys || []).filter(Boolean);
      const { error: credentialError } = await supabase.rpc('set_my_gemini_credentials', {
        p_workspace_id: workspaceId,
        p_api_key: null,
        p_relay_keys: replacementRelayKeys.length > 0 || geminiRelayKeyCount === 0 ? replacementRelayKeys : null,
        p_relay_enabled: Boolean(preferences.gemini_relay_enabled)
      });
      if (credentialError) throw credentialError;
    }

    const { error } = await supabase
      .from('user_preferences')
      .upsert({ 
        user_id: user.id, 
        workspace_id: workspaceId, 
        preferences: safePreferences
      }, { onConflict: 'user_id,workspace_id' });

    if (error) {
       console.error('Update preferences error:', error);
       throw error;
    }
    return true;
  },

  getIntegrationStatus: (preferences?: UserPreferences, aiService?: { configured: boolean; message?: string }) => {
    const isGeminiConfigured = Boolean(preferences?.gemini_configured || preferences?.gemini_api_key);
    const isGeminiReady = isGeminiConfigured && aiService?.configured !== false;
    const relayEnabled = preferences?.gemini_relay_enabled;
    const relayKeyCount = preferences?.gemini_relay_key_count || 0;
    
    return {
      supabase: {
        status: isSupabaseConfigured ? 'Connected' : 'Not configured',
        description: 'Primary database, auth, and realtime backend.'
      },
      gemini: {
        status: isGeminiReady ? 'Connected' : 'Not configured',
        description: !isGeminiConfigured
          ? 'Gemini API key has not been connected.'
          : aiService?.configured === false
          ? `Gemini key is stored, but the cPanel AI proxy is not ready: ${aiService.message || 'server credential missing'}`
          : relayEnabled
          ? `AI Content Assistant (${relayKeyCount} Relay Keys Active)`
          : 'AI Content Assistant (server-managed credentials)'
      },
      realtime: {
        status: isSupabaseConfigured ? 'Connected' : 'Not configured',
        description: 'Multiplayer collaboration and sync.'
      },
      storage: {
        status: isSupabaseConfigured ? 'Connected' : 'Not verified',
        description: 'Media assets and document storage.'
      },
      edgeFunctions: {
        status: isSupabaseConfigured ? 'Configured' : 'Not configured',
        description: 'Background tasks and secure integrations.'
      }
    };
  },

  getCurrentUserWorkspaceRole: async (workspaceId: string): Promise<string> => {
    if (!isSupabaseConfigured || !supabase) return 'member';
    
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return 'member';

    const { data, error } = await supabase
      .from('workspace_members')
      .select('role')
      .eq('user_id', user.id)
      .eq('workspace_id', workspaceId)
      .maybeSingle();
      
    if (error || !data) return 'member';
    return data.role;
  }
};
