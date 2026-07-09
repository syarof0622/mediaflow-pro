import { supabase, isSupabaseConfigured } from '../lib/supabase';

export const activityService = {
  listActivity: async (workspaceId: string): Promise<any[]> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('activity_logs')
        .select(`
          *,
          profiles:actor_id (id, full_name, avatar_url)
        `)
        .eq('workspace_id', workspaceId)
        .order('created_at', { ascending: false })
        .limit(100);
        
      if (error) throw error;
      return data;
    }
    return [];
  },
  
  logActivity: async (payload: any): Promise<void> => {
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase
        .from('activity_logs')
        .insert([payload]);
        
      if (error) throw error;
      return;
    }
  }
};
