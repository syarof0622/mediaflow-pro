/// <reference types="vite/client" />
import { createClient, SupabaseClient } from '@supabase/supabase-js';

let supabaseInstance: SupabaseClient | null = null;
let supabaseBaseUrl = '';
export let isSupabaseConfigured = false;

/** Base URL of the configured Supabase project (no trailing slash), or '' before init. */
export const getSupabaseUrl = (): string => supabaseBaseUrl;

export const initSupabase = (supabaseUrl: string, supabaseAnonKey: string) => {
  if (supabaseUrl && supabaseAnonKey) {
    supabaseInstance = createClient(supabaseUrl, supabaseAnonKey);
    supabaseBaseUrl = supabaseUrl.replace(/\/+$/, '');
    isSupabaseConfigured = true;
  }
};

// Export a Proxy so all existing imports of `supabase` don't need to be refactored
export const supabase = new Proxy({} as SupabaseClient, {
  get(target, prop) {
    if (!supabaseInstance) {
      console.warn("Supabase client accessed before initialization");
      return undefined;
    }
    return (supabaseInstance as any)[prop];
  }
});

