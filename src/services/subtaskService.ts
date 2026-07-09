import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { Subtask } from '../types';

// Legacy checklist service. Current UI uses content_tasks.parent_task_id for nested tasks.
export const subtaskService = {
  /**
   * List all subtasks for a task, ordered by position and creation date.
   * Joins the profile of the assignee.
   */
  listSubtasks: async (taskId: string): Promise<Subtask[]> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('task_subtasks')
        .select('*, profiles:assignee_id(id, full_name, avatar_url)')
        .eq('task_id', taskId)
        .order('position', { ascending: true })
        .order('created_at', { ascending: true });
        
      if (error) throw error;
      return data || [];
    }
    // Demo Mode fallback
    return [];
  },

  /**
   * Create a new subtask. Automatically calculates the position.
   */
  createSubtask: async (payload: Partial<Subtask>): Promise<Subtask> => {
    if (!payload.workspace_id || !payload.campaign_id || !payload.task_id) {
      throw new Error('Missing required fields: workspace_id, campaign_id, or task_id');
    }

    if (isSupabaseConfigured && supabase) {
      // 1. Get the current user
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Unauthenticated user trying to create subtask');

      // 2. Fetch last position to calculate next position
      const { data: lastSubtask } = await supabase
        .from('task_subtasks')
        .select('position')
        .eq('task_id', payload.task_id)
        .order('position', { ascending: false })
        .limit(1)
        .maybeSingle();

      const nextPosition = lastSubtask ? (lastSubtask.position + 1) : 0;

      // 3. Insert new subtask row
      const dbPayload = {
        workspace_id: payload.workspace_id,
        campaign_id: payload.campaign_id,
        task_id: payload.task_id,
        title: payload.title || 'New Subtask',
        description: payload.description || null,
        completed: false,
        status: 'todo',
        assignee_id: payload.assignee_id || null,
        due_date: payload.due_date || null,
        position: nextPosition,
        created_by: user.id
      };

      const { data, error } = await supabase
        .from('task_subtasks')
        .insert([dbPayload])
        .select('*, profiles:assignee_id(id, full_name, avatar_url)')
        .single();

      if (error) throw error;
      return data;
    }
    
    throw new Error('Supabase not configured');
  },

  /**
   * Update subtask attributes.
   */
  updateSubtask: async (subtaskId: string, updates: Partial<Subtask>): Promise<Subtask> => {
    if (isSupabaseConfigured && supabase) {
      const dbUpdates: any = {};
      const allowedKeys = [
        'title', 'description', 'completed', 'status', 'assignee_id', 
        'due_date', 'position', 'completed_by', 'completed_at'
      ];

      for (const key of allowedKeys) {
        if (key in updates) {
          let val = (updates as any)[key];
          if (key === 'due_date' && val === '') {
            val = null;
          }
          dbUpdates[key] = val;
        }
      }

      const { data, error } = await supabase
        .from('task_subtasks')
        .update(dbUpdates)
        .eq('id', subtaskId)
        .select('*, profiles:assignee_id(id, full_name, avatar_url)')
        .single();

      if (error) throw error;
      return data;
    }

    throw new Error('Supabase not configured');
  },

  /**
   * Toggles completion status of a subtask.
   * Auto fills completed_by and completed_at columns when checked.
   */
  toggleSubtaskComplete: async (subtaskId: string, completed: boolean): Promise<Subtask> => {
    if (isSupabaseConfigured && supabase) {
      const { data: { user } } = await supabase.auth.getUser();
      
      const updates = {
        completed,
        status: completed ? 'done' : 'todo',
        completed_by: completed ? (user?.id || null) : null,
        completed_at: completed ? new Date().toISOString() : null
      };

      return subtaskService.updateSubtask(subtaskId, updates);
    }

    throw new Error('Supabase not configured');
  },

  /**
   * Delete a subtask.
   */
  deleteSubtask: async (subtaskId: string): Promise<void> => {
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase
        .from('task_subtasks')
        .delete()
        .eq('id', subtaskId);

      if (error) throw error;
      return;
    }

    throw new Error('Supabase not configured');
  },

  /**
   * Batch update positions for subtasks.
   */
  reorderSubtasks: async (taskId: string, orderedIds: string[]): Promise<void> => {
    if (isSupabaseConfigured && supabase) {
      await Promise.all(
        orderedIds.map((id, index) =>
          supabase
            .from('task_subtasks')
            .update({ position: index })
            .eq('id', id)
        )
      );
      return;
    }
  },

  /**
   * Calculate completed, total and progress percentage of subtasks.
   */
  getSubtaskProgress: async (taskId: string): Promise<{ completed: number; total: number; percentage: number }> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('task_subtasks')
        .select('completed')
        .eq('task_id', taskId);

      if (error) throw error;
      const total = data.length;
      const completed = data.filter(d => d.completed).length;
      const percentage = total === 0 ? 0 : Math.round((completed / total) * 100);

      return { completed, total, percentage };
    }

    return { completed: 0, total: 0, percentage: 0 };
  }
};
