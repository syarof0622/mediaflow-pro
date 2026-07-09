import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { useAuthStore } from '../store/authStore';

export interface SystemErrorLog {
  id: string;
  workspace_id: string;
  user_id?: string;
  error_message: string;
  stack_trace?: string;
  url?: string;
  context?: Record<string, any>;
  created_at?: string;
  resolved?: boolean;
}

class ErrorLogService {
  /**
   * Logs an error to the database. Uses fire-and-forget to avoid blocking the UI or causing recursive error loops.
   */
  public logError(
    errorMessage: string,
    stackTrace?: string,
    workspaceId?: string,
    userId?: string,
    context?: Record<string, any>
  ) {
    if (!isSupabaseConfigured || !supabase) return;
    
    // We try to catch all exceptions here so our logger never crashes the app
    try {
      // If we don't have a workspace, we might try to pull from the store or localStorage as a last resort
      const authState = useAuthStore.getState();
      const finalWorkspaceId = workspaceId || authState.workspace?.id || localStorage.getItem('activeWorkspaceId') || null;
      const finalUserId = userId || authState.profile?.id || null;
      
      const payload = {
        workspace_id: finalWorkspaceId,
        user_id: finalUserId,
        error_message: errorMessage,
        stack_trace: stackTrace,
        url: window.location.href,
        context: context || {}
      };

      // Fire and forget
      supabase.from('system_error_logs').insert([payload]).then(({ error }) => {
        if (error) {
          console.error("Failed to save error log to Supabase:", error);
        }
      });
    } catch (e) {
      console.error("Error logger crashed:", e);
    }
  }

  /**
   * Fetches error logs for a specific workspace. Only accessible to workspace owners/admins via RLS.
   */
  public async getLogs(workspaceId: string, limit = 100): Promise<SystemErrorLog[]> {
    if (!isSupabaseConfigured || !supabase) return [];
    
    const { data, error } = await supabase
      .from('system_error_logs')
      .select('*')
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false })
      .limit(limit);
      
    if (error) throw error;
    return data as SystemErrorLog[];
  }
  
  /**
   * Mark a log as resolved
   */
  public async resolveLog(id: string): Promise<void> {
    if (!isSupabaseConfigured || !supabase) return;
    
    const { error } = await supabase
      .from('system_error_logs')
      .update({ resolved: true })
      .eq('id', id);
      
    if (error) throw error;
  }
  /**
   * Clear all logs for a workspace
   */
  public async clearLogs(workspaceId: string): Promise<void> {
    if (!isSupabaseConfigured || !supabase) return;
    
    const { error } = await supabase
      .from('system_error_logs')
      .delete()
      .eq('workspace_id', workspaceId);
      
    if (error) throw error;
  }
}

export const errorLogService = new ErrorLogService();
