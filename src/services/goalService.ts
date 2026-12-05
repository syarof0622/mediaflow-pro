import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { cachedQuery, invalidateQueryCachePrefix } from '../lib/queryCache';
import { PublicationGoal } from '../types';
import { taskService } from './taskService';

// Goal type and status constants
export const GOAL_TYPES = [
  'Content Output',
  'Campaign Progress',
  'Approval Speed',
  'Publishing Consistency',
  'Engagement Target',
  'Documentation Target',
  'Report Completion',
] as const;

export const GOAL_STATUSES = [
  'Not Started',
  'On Track',
  'At Risk',
  'Completed',
  'Missed',
] as const;

// In-memory/localStorage fallback for demo mode ONLY (Supabase not configured)
const getLocalGoals = (workspaceId: string): PublicationGoal[] => {
  const data = localStorage.getItem(`publication_goals_${workspaceId}`);
  return data ? JSON.parse(data) : [];
};

const saveLocalGoals = (workspaceId: string, goals: PublicationGoal[]) => {
  localStorage.setItem(`publication_goals_${workspaceId}`, JSON.stringify(goals));
};

export const goalService = {
  listGoals: async (workspaceId: string): Promise<PublicationGoal[]> => {
    if (isSupabaseConfigured && supabase) {
      return cachedQuery(`goals:${workspaceId}`, async () => {
        const { data, error } = await supabase
          .from('publication_goals')
          .select('*')
          .eq('workspace_id', workspaceId)
          .order('created_at', { ascending: false });

        if (error) throw new Error(error.message);
        return data || [];
      }, 45_000);
    }
    return getLocalGoals(workspaceId);
  },

  getGoal: async (id: string): Promise<PublicationGoal | null> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('publication_goals')
        .select('*')
        .eq('id', id)
        .single();
      
      if (error) throw new Error(error.message);
      invalidateQueryCachePrefix('goals:');
      return data;
    }
    return null;
  },

  createGoal: async (payload: Partial<PublicationGoal>): Promise<PublicationGoal> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('publication_goals')
        .insert([payload])
        .select()
        .single();
      
      if (error) throw new Error(error.message);
      invalidateQueryCachePrefix('goals:');
      return data;
    }
    const workspaceId = payload.workspace_id || 'w1';
    const local = getLocalGoals(workspaceId);
    const newGoal: PublicationGoal = {
      id: `goal-${Date.now()}`,
      workspace_id: workspaceId,
      campaign_id: payload.campaign_id,
      owner_id: payload.owner_id,
      title: payload.title || '',
      description: payload.description,
      goal_type: payload.goal_type || 'Content Output',
      target_value: payload.target_value || 10,
      current_value: payload.current_value || 0,
      unit: payload.unit || 'contents',
      status: payload.status || 'Not Started',
      start_date: payload.start_date,
      due_date: payload.due_date,
    };
    local.unshift(newGoal);
    saveLocalGoals(workspaceId, local);
    return newGoal;
  },

  updateGoal: async (id: string, updates: Partial<PublicationGoal>, workspaceId: string): Promise<PublicationGoal> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('publication_goals')
        .update({ ...updates, updated_at: new Date().toISOString() })
        .eq('id', id)
        .select()
        .single();
      
      if (error) throw new Error(error.message);
      invalidateQueryCachePrefix('goals:');
      return data;
    }
    const local = getLocalGoals(workspaceId);
    const index = local.findIndex(g => g.id === id);
    if (index > -1) {
      local[index] = { ...local[index], ...updates, updated_at: new Date().toISOString() };
      saveLocalGoals(workspaceId, local);
      return local[index];
    }
    throw new Error('Goal not found');
  },

  deleteGoal: async (id: string, workspaceId: string): Promise<void> => {
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase
        .from('publication_goals')
        .delete()
        .eq('id', id);
      
      if (error) throw new Error(error.message);
      invalidateQueryCachePrefix('goals:');
      return;
    }
    const local = getLocalGoals(workspaceId);
    const filtered = local.filter(g => g.id !== id);
    saveLocalGoals(workspaceId, filtered);
  },

  /**
   * Calculate goal progress percentage, clamped between 0 and 100.
   * Safe against division by zero and null values.
   */
  calculateGoalProgress: (goal: PublicationGoal): number => {
    const target = Number(goal.target_value) || 0;
    const current = Number(goal.current_value) || 0;
    if (target <= 0) return 0;
    return Math.min(Math.max(Math.round((current / target) * 100), 0), 100);
  },

  /**
   * Auto-calculate current_value from published tasks ('Content Output')
   * or aggregated Reach / Views from social_post_metrics ('Engagement Target').
   * Falls back to the existing current_value if calculation fails.
   */
  autoCalculateGoalProgress: async (goal: PublicationGoal): Promise<number> => {
    try {
      if (goal.goal_type === 'Engagement Target') {
        if (isSupabaseConfigured && supabase) {
          let query = supabase
            .from('social_post_metrics')
            .select('reach,views')
            .eq('workspace_id', goal.workspace_id);
          if (goal.campaign_id) {
            query = query.eq('campaign_id', goal.campaign_id);
          }
          const { data, error } = await query.limit(1000);
          if (!error && Array.isArray(data)) {
            return data.reduce((sum, row: any) => sum + Number(row.reach || row.views || 0), 0);
          }
        }
        return goal.current_value || 0;
      }

      if (!goal.campaign_id) return goal.current_value || 0;
      const tasks = await taskService.listTasksByCampaign(goal.campaign_id);
      const safeTasks = Array.isArray(tasks) ? tasks : [];
      const publishedCount = safeTasks.filter(
        t => t.status === 'Published' || (t as any).approval_status === 'Published'
      ).length;
      return publishedCount;
    } catch (err) {
      console.error("Failed to auto-calculate goal progress:", err);
      return goal.current_value || 0;
    }
  }
};
