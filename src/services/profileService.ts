import { cachedQuery, clearQueryCache } from '../lib/queryCache';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { UserProfile } from '../types';
import { mockUsers } from '../data/mockData';

export const profileService = {
  getProfiles: async (): Promise<UserProfile[]> => {
    if (!isSupabaseConfigured) return [...mockUsers];
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return [];
    return cachedQuery(`profiles:${session.user.id}`, async () => {
      const { data, error } = await supabase.from('profiles').select('*').limit(200);
      if (error) throw error;
      return data || [];
    });
  },
  clearCache: clearQueryCache,

  getProfile: async (id: string): Promise<UserProfile | null> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', id)
        .single();
        
      if (error) {
        if (error.code === 'PGRST116') return null; // Not found
        console.error('Error fetching profile:', error);
        throw error;
      }
      return data;
    }
    
    // Fallback to mock data
    return mockUsers.find(u => u.id === id) || null;
  },
  
  searchUserByEmail: async (email: string): Promise<UserProfile | null> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.rpc('search_user_by_email', { search_email: email });
      if (error) {
        console.error('Error searching profile by email:', error);
        return null;
      }
      return data;
    }
    return mockUsers.find(u => u.email.toLowerCase() === email.toLowerCase()) || null;
  }
};
