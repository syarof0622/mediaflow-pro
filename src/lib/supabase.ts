/// <reference types="vite/client" />
import { createClient, SupabaseClient } from '@supabase/supabase-js';

let supabaseInstance: SupabaseClient | null = null;
export let isSupabaseConfigured = false;

export const initSupabase = (supabaseUrl: string, supabaseAnonKey: string) => {
  if (supabaseUrl && supabaseAnonKey) {
    supabaseInstance = createClient(supabaseUrl, supabaseAnonKey);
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

