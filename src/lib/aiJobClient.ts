import { isSupabaseConfigured, supabase } from './supabase';

export interface AiJobApiResult<T = any> {
  supported: boolean;
  ok: boolean;
  status: number;
  data: T | null;
  error?: string;
}

/**
 * Calls the server-side PHP background job controller (/api/ai-job.php).
 * Returns `supported: false` when running offline or without PHP backend so
 * callers can gracefully fall back to client-side checkpointing.
 */
export async function callAiJobApi<T = any>(body: Record<string, any>): Promise<AiJobApiResult<T>> {
  if (!isSupabaseConfigured || !supabase) {
    return { supported: false, ok: false, status: 0, data: null, error: 'Supabase not configured' };
  }

  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.access_token) {
      return { supported: false, ok: false, status: 401, data: null, error: 'Not authenticated' };
    }

    const res = await fetch('/api/ai-job.php', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify(body),
    });

    const contentType = res.headers.get('content-type') || '';
    const raw = await res.text();
    if (/^\s*</.test(raw) || !contentType.includes('json')) {
      return { supported: false, ok: false, status: res.status, data: null, error: 'Background AI endpoint unavailable' };
    }

    const parsed = raw ? JSON.parse(raw) : null;
    if (!res.ok) {
      return {
        supported: res.status !== 404 && res.status !== 405,
        ok: false,
        status: res.status,
        data: parsed,
        error: parsed?.error?.message || parsed?.error || `HTTP ${res.status}`,
      };
    }

    return { supported: true, ok: true, status: res.status, data: parsed };
  } catch (err: any) {
    return { supported: false, ok: false, status: 0, data: null, error: err?.message || 'Network error' };
  }
}
