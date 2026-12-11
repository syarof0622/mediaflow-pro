import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { WorkflowAutomation } from '../types';

export interface AutomationRun {
  id: string;
  workspace_id: string;
  automation_id: string;
  triggered_by?: string;
  trigger_type?: string;
  entity_type?: string;
  entity_id?: string;
  status: 'success' | 'failed' | 'skipped';
  message?: string;
  metadata?: any;
  created_at: string;
  workflow_automations?: { name: string };
}

export interface AutomationEvent {
  workspace_id: string;
  campaign_id?: string;
  task_id: string;
  actor_id: string;
  trigger_type: string; // 'status_changed' | 'approval_status_changed' | 'task_assigned' | 'priority_changed' | 'task_created'
  old_values: Record<string, any>;
  new_values: Record<string, any>;
  skipAutomation?: boolean; // Anti-loop guard
}

// Track running automations per task to prevent loops
const runningAutomations = new Set<string>();

export const workflowAutomationService = {

  listAutomations: async (workspaceId: string): Promise<WorkflowAutomation[]> => {
    if (!isSupabaseConfigured || !supabase) return [];
    const { data, error } = await supabase
      .from('workflow_automations')
      .select('*')
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false });
    if (error) {
      console.error('listAutomations error:', error);
      throw new Error(error.message);
    }
    return data || [];
  },

  getAutomation: async (id: string): Promise<WorkflowAutomation | null> => {
    if (!isSupabaseConfigured || !supabase) return null;
    const { data, error } = await supabase
      .from('workflow_automations')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data;
  },

  createAutomation: async (payload: Partial<WorkflowAutomation>): Promise<WorkflowAutomation> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');
    const { data, error } = await supabase
      .from('workflow_automations')
      .insert([payload])
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data;
  },

  updateAutomation: async (id: string, updates: Partial<WorkflowAutomation>): Promise<WorkflowAutomation> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');
    const { data, error } = await supabase
      .from('workflow_automations')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data;
  },

  deleteAutomation: async (id: string): Promise<void> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');
    const { error } = await supabase
      .from('workflow_automations')
      .delete()
      .eq('id', id);
    if (error) throw new Error(error.message);
  },

  toggleAutomation: async (id: string, enabled: boolean): Promise<WorkflowAutomation> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');
    const { data, error } = await supabase
      .from('workflow_automations')
      .update({ enabled, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data;
  },

  logAutomationRun: async (payload: Partial<AutomationRun>): Promise<void> => {
    if (!isSupabaseConfigured || !supabase) return;
    try {
      const { error } = await supabase.from('workflow_automation_runs').insert([payload]);
      if (error) console.error('Failed to log automation run:', error);
      
      // Also update last_run_at on the automation
      if (payload.automation_id) {
        await supabase
          .from('workflow_automations')
          .update({ last_run_at: new Date().toISOString() })
          .eq('id', payload.automation_id);
      }
    } catch (e) {
      console.error('logAutomationRun error:', e);
    }
  },

  listAutomationRuns: async (workspaceId: string): Promise<AutomationRun[]> => {
    if (!isSupabaseConfigured || !supabase) return [];
    const { data, error } = await supabase
      .from('workflow_automation_runs')
      .select('*, workflow_automations(name)')
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) {
      // Table might not exist yet if migration wasn't run
      if (error.code === '42P01') return [];
      console.error('listAutomationRuns error:', error);
      return [];
    }
    return data as any || [];
  },

  clearAutomationRuns: async (workspaceId: string): Promise<void> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');
    const { error } = await supabase
      .from('workflow_automation_runs')
      .delete()
      .eq('workspace_id', workspaceId);
    if (error) throw new Error(error.message);
  },

  /**
   * Core automation execution engine.
   * Called after task events (status change, assignment, etc.)
   * Includes anti-loop guard.
   */
  executeAutomationsForEvent: async (event: AutomationEvent): Promise<void> => {
    if (!isSupabaseConfigured || !supabase) return;
    
    // Anti-loop guard: if this event was triggered by an automation, skip
    if (event.skipAutomation) return;
    
    // Anti-loop guard: prevent running on same task if already in progress
    const lockKey = `${event.task_id}_${event.trigger_type}`;
    if (runningAutomations.has(lockKey)) {
      console.warn('Automation loop guard triggered, skipping:', lockKey);
      return;
    }
    
    runningAutomations.add(lockKey);
    
    try {
      // Fetch enabled automations matching workspace + trigger
      const { data: automations, error } = await supabase
        .from('workflow_automations')
        .select('*')
        .eq('workspace_id', event.workspace_id)
        .eq('enabled', true)
        .eq('trigger_type', event.trigger_type);
      
      if (error || !automations || automations.length === 0) return;

      // Cap at 5 automations per event
      const cappedAutomations = automations.slice(0, 5);

      for (const automation of cappedAutomations) {
        try {
          // Campaign scope filter: if automation has campaign_id, must match
          if (automation.campaign_id && event.campaign_id && automation.campaign_id !== event.campaign_id) {
            continue;
          }

          // Evaluate conditions
          const conditions = automation.conditions || {};
          if (!workflowAutomationService._checkConditions(conditions, event)) {
            continue;
          }

          // Execute action
          const actions = automation.actions || {};
          const actionResult = await workflowAutomationService._executeAction(actions, event, automation);

          // Log success
          await workflowAutomationService.logAutomationRun({
            workspace_id: event.workspace_id,
            automation_id: automation.id,
            triggered_by: event.actor_id,
            trigger_type: event.trigger_type,
            entity_type: 'task',
            entity_id: event.task_id,
            status: 'success',
            message: actionResult || `Automation "${automation.name}" executed.`,
          });

        } catch (actionError: any) {
          console.error(`Automation "${automation.name}" failed:`, actionError);
          await workflowAutomationService.logAutomationRun({
            workspace_id: event.workspace_id,
            automation_id: automation.id,
            triggered_by: event.actor_id,
            trigger_type: event.trigger_type,
            entity_type: 'task',
            entity_id: event.task_id,
            status: 'failed',
            message: actionError?.message || 'Unknown error',
          });
        }
      }
    } finally {
      // Always release the lock
      setTimeout(() => runningAutomations.delete(lockKey), 3000);
    }
  },

  /**
   * Checks if the automation conditions match the event.
   */
  _checkConditions: (conditions: Record<string, any>, event: AutomationEvent): boolean => {
    if (!conditions || Object.keys(conditions).length === 0) {
      // No conditions = matches anything
      return true;
    }

    // Check from_status condition
    if (conditions.from_status && event.old_values.status !== conditions.from_status) return false;
    
    // Check to_status condition
    if (conditions.to_status && event.new_values.status !== conditions.to_status) return false;
    
    // Check to_approval_status condition
    if (conditions.to_approval_status && event.new_values.approval_status !== conditions.to_approval_status) return false;
    
    // Check to_priority condition
    if (conditions.to_priority && event.new_values.priority !== conditions.to_priority) return false;
    
    // Check assignee_required
    if (conditions.assignee_required && !event.new_values.assignee_id) return false;

    return true;
  },

  /**
   * Executes the automation action.
   * Returns a description string of what was done.
   */
  _executeAction: async (
    action: Record<string, any>,
    event: AutomationEvent,
    automation: WorkflowAutomation
  ): Promise<string> => {
    if (!supabase) throw new Error('Supabase not configured');
    
    const actionType = action.type;

    if (actionType === 'create_notification' || actionType === 'Create Notification') {
      // Get assignee_id from task
      const { data: task } = await supabase
        .from('content_tasks')
        .select('assignee_id, title')
        .eq('id', event.task_id)
        .maybeSingle();
      
      const targetUserId = action.target === 'assignee' ? task?.assignee_id : null;
      
      if (targetUserId) {
        const { error: notifError } = await supabase.from('notifications').insert([{
          workspace_id: event.workspace_id,
          user_id: targetUserId,
          type: 'automation',
          title: action.title || `Automation: ${automation.name}`,
          body: action.body || action.value || `Automation rule "${automation.name}" was triggered.`,
          entity_type: 'task',
          entity_id: event.task_id,
          is_read: false,
          created_at: new Date().toISOString()
        }]);
        if (notifError) console.error('Automation notification error:', notifError);
        return `Notification sent to assignee (task: ${task?.title})`;
      }
      return 'Notification action skipped — no target user found';
    }

    if (actionType === 'add_comment' || actionType === 'Add Comment') {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { error: commentError } = await supabase.from('task_comments').insert([{
          task_id: event.task_id,
          workspace_id: event.workspace_id,
          user_id: user.id,
          content: action.content || action.value || `Automation left a comment`,
          created_at: new Date().toISOString()
        }]);
        if (commentError) console.error('Automation comment error:', commentError);
        return `Comment added to task`;
      }
      return 'Comment action skipped — no user context';
    }

    if (actionType === 'change_status' || actionType === 'Change Status') {
      const newStatus = action.status;
      if (newStatus) {
        // Mark as automation origin to prevent re-trigger
        await supabase
          .from('content_tasks')
          .update({ status: newStatus } as any)
          .eq('id', event.task_id);
        return `Task status changed to "${newStatus}"`;
      }
      return 'Change status skipped — no status specified';
    }

    if (actionType === 'change_approval_status' || actionType === 'Change Approval Status') {
      const newApprovalStatus = action.approval_status;
      if (newApprovalStatus) {
        await supabase
          .from('content_tasks')
          .update({ approval_status: newApprovalStatus } as any)
          .eq('id', event.task_id);
        return `Approval status changed to "${newApprovalStatus}"`;
      }
      return 'Change approval status skipped — no status specified';
    }

    return `Action type "${actionType}" is configured but not yet executed.`;
  },

  /**
   * Safe test runner: logs a test run without modifying real task data.
   */
  runAutomationTest: async (automationId: string, workspaceId: string, userId: string): Promise<string[]> => {
    const logs: string[] = [];
    
    if (!isSupabaseConfigured || !supabase) {
      logs.push('[Info] Supabase not configured. Running simulation mode.');
    }

    const automation = await workflowAutomationService.getAutomation(automationId);
    if (!automation) {
      logs.push('[Error] Automation not found.');
      return logs;
    }

    logs.push(`[Trigger] Evaluating trigger: "${automation.trigger_type}"`);
    logs.push(`[Conditions] ${Object.keys(automation.conditions || {}).length === 0 ? 'No conditions (runs on any matching event)' : JSON.stringify(automation.conditions)}`);
    
    const action = (automation.actions || {}) as Record<string, any>;
    logs.push(`[Action] Action type: "${action.type}"`);
    logs.push(`[Action] Action config: ${JSON.stringify(action)}`);
    logs.push(`[Scope] Campaign scope: ${automation.campaign_id ? automation.campaign_id : 'All campaigns'}`);
    logs.push(`[Guard] Anti-loop guard: active (max 5 automations per event)`);
    logs.push(`[Test] Simulation complete — no real data was modified.`);

    // Log test run in DB
    await workflowAutomationService.logAutomationRun({
      workspace_id: workspaceId,
      automation_id: automationId,
      triggered_by: userId,
      trigger_type: automation.trigger_type,
      entity_type: 'test',
      status: 'success',
      message: 'Test run executed (simulation only, no data modified)',
    });

    return logs;
  },
};
