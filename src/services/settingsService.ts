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
}

export const settingsService = {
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
    return data;
  },

  getUserPreferences: async (workspaceId: string): Promise<UserPreferences> => {
    if (!isSupabaseConfigured || !supabase) return {};
    
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const { data, error } = await supabase
      .from('user_preferences')
      .select('preferences')
      .eq('user_id', user.id)
      .eq('workspace_id', workspaceId)
      .maybeSingle();

    if (error && error.code !== 'PGRST116') {
      console.error('Error fetching preferences:', error);
      return {};
    }
    return data?.preferences || {};
  },

  updateUserPreferences: async (workspaceId: string, preferences: UserPreferences): Promise<boolean> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const { error } = await supabase
      .from('user_preferences')
      .upsert({ 
        user_id: user.id, 
        workspace_id: workspaceId, 
        preferences 
      }, { onConflict: 'user_id,workspace_id' });

    if (error) {
       console.error('Update preferences error:', error);
       throw error;
    }
    return true;
  },

  getIntegrationStatus: (preferences?: UserPreferences) => {
    const isGeminiConfigured = preferences?.gemini_api_key ? true : !!import.meta.env.VITE_GEMINI_API_KEY;
    const relayEnabled = preferences?.gemini_relay_enabled;
    const relayKeys = preferences?.gemini_relay_keys || [];
    
    return {
      supabase: {
        status: isSupabaseConfigured ? 'Connected' : 'Not configured',
        description: 'Primary database, auth, and realtime backend.'
      },
      gemini: {
        status: isGeminiConfigured ? 'Connected' : 'Not configured',
        description: relayEnabled 
          ? `AI Content Assistant (${relayKeys.length} Relay Keys Active)` 
          : 'AI Content Assistant (Secured via Supabase Preferences)'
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
