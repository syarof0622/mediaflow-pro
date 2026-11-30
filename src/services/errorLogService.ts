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
  private readonly localStorageKey = 'mediaflow_system_error_logs';

  private readLocalLogs(): SystemErrorLog[] {
    try {
      const raw = localStorage.getItem(this.localStorageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private writeLocalLogs(logs: SystemErrorLog[]) {
    try {
      localStorage.setItem(this.localStorageKey, JSON.stringify(logs.slice(0, 200)));
    } catch {
      // Ignore storage failures; the remote insert may still succeed.
    }
  }

  private appendLocalLog(payload: SystemErrorLog) {
    const next = [payload, ...this.readLocalLogs()].filter((item, index, array) => array.findIndex(entry => entry.id === item.id) === index);
    this.writeLocalLogs(next);
  }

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
    // We try to catch all exceptions here so our logger never crashes the app
    try {
      // If we don't have a workspace, we might try to pull from the store or localStorage as a last resort
      const authState = useAuthStore.getState();
      const finalWorkspaceId = workspaceId || authState.workspace?.id || localStorage.getItem('activeWorkspaceId') || null;
      const finalUserId = userId || authState.profile?.id || null;

      // The hardened RLS policy only accepts attributable logs from active
      // workspace members. Anonymous/error-page failures stay in the console.
      if (!finalWorkspaceId || !finalUserId) return;
      
      const payload = {
        id: crypto.randomUUID(),
        workspace_id: finalWorkspaceId,
        user_id: finalUserId,
        error_message: String(errorMessage).slice(0, 4000),
        stack_trace: stackTrace?.slice(0, 12000),
        url: window.location.href.slice(0, 2000),
        context: context || {}
      };

      if (!isSupabaseConfigured || !supabase) {
        this.appendLocalLog({
          ...payload,
          created_at: new Date().toISOString(),
          resolved: false,
        });
        return;
      }

      // Fire and forget
      supabase.from('system_error_logs').insert([payload]).then(({ error }) => {
        if (error) {
          console.error("Failed to save error log to Supabase:", error);
          this.appendLocalLog({
            ...payload,
            created_at: new Date().toISOString(),
            resolved: false,
          });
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
    const localLogs = this.readLocalLogs().filter(log => log.workspace_id === workspaceId);
    if (!isSupabaseConfigured || !supabase) return localLogs.slice(0, limit);
    
    try {
      const { data, error } = await supabase
        .from('system_error_logs')
        .select('*')
        .eq('workspace_id', workspaceId)
        .order('created_at', { ascending: false })
        .limit(limit);
        
      if (error) throw error;

      const remoteLogs = (data as SystemErrorLog[]) || [];
      const merged = [...remoteLogs, ...localLogs].filter((item, index, array) => array.findIndex(entry => entry.id === item.id) === index);
      return merged.sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()).slice(0, limit);
    } catch {
      return localLogs.slice(0, limit);
    }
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

    try {
      const next = this.readLocalLogs().map(log => log.id === id ? { ...log, resolved: true } : log);
      this.writeLocalLogs(next);
    } catch {
      // ignore local sync issues
    }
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
    try {
      this.writeLocalLogs(this.readLocalLogs().filter(log => log.workspace_id !== workspaceId));
    } catch {
      // ignore local sync issues
    }
  }
}

export const errorLogService = new ErrorLogService();
