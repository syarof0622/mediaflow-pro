import { supabase, isSupabaseConfigured } from '../lib/supabase';

type ActivityRecord = {
  id: string;
  workspace_id: string;
  actor_id?: string | null;
  entity_type?: string | null;
  entity_id?: string | null;
  action: string;
  metadata?: Record<string, any>;
  created_at?: string;
  profiles?: {
    id?: string;
    full_name?: string;
    avatar_url?: string;
    email?: string;
  } | null;
};

const LOCAL_ACTIVITY_KEY = 'mediaflow_activity_logs';

function readLocalActivities(): ActivityRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_ACTIVITY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalActivities(logs: ActivityRecord[]) {
  try {
    localStorage.setItem(LOCAL_ACTIVITY_KEY, JSON.stringify(logs.slice(0, 300)));
  } catch {
    // ignore
  }
}

export const activityService = {
  listActivity: async (workspaceId: string): Promise<any[]> => {
    if (isSupabaseConfigured && supabase) {
      try {
        const { data, error } = await supabase
          .from('activity_logs')
          .select(`
            *,
            profiles:actor_id (id, full_name, avatar_url, email)
          `)
          .eq('workspace_id', workspaceId)
          .order('created_at', { ascending: false })
          .limit(100);
          
        if (error) throw error;

        const remote = (data || []) as ActivityRecord[];
        const local = readLocalActivities().filter(log => log.workspace_id === workspaceId);
        return [...remote, ...local].filter((item, index, array) => array.findIndex(entry => entry.id === item.id) === index);
      } catch {
        return readLocalActivities().filter(log => log.workspace_id === workspaceId);
      }
    }
    return readLocalActivities().filter(log => log.workspace_id === workspaceId);
  },
  
  logLocalOnlyActivity: (payload: any): void => {
    const localPayload: ActivityRecord = {
      id: payload.id || crypto.randomUUID(),
      workspace_id: payload.workspace_id,
      actor_id: payload.actor_id || null,
      entity_type: payload.entity_type || null,
      entity_id: payload.entity_id || null,
      action: payload.action,
      metadata: payload.metadata || {},
      created_at: payload.created_at || new Date().toISOString(),
    };

    const next = [localPayload, ...readLocalActivities()].filter((item, index, array) => array.findIndex(entry => entry.id === item.id) === index);
    writeLocalActivities(next);
  },

  logActivity: async (payload: any): Promise<void> => {
    if (isSupabaseConfigured && supabase) {
      try {
        const { error } = await supabase
          .from('activity_logs')
          .insert([payload]);
          
        if (error) throw error;
        return;
      } catch {
        // fall through to local persistence
      }
    }

    const localPayload: ActivityRecord = {
      id: payload.id || crypto.randomUUID(),
      workspace_id: payload.workspace_id,
      actor_id: payload.actor_id || null,
      entity_type: payload.entity_type || null,
      entity_id: payload.entity_id || null,
      action: payload.action,
      metadata: payload.metadata || {},
      created_at: payload.created_at || new Date().toISOString(),
    };

    const next = [localPayload, ...readLocalActivities()].filter((item, index, array) => array.findIndex(entry => entry.id === item.id) === index);
    writeLocalActivities(next);
  }
};
