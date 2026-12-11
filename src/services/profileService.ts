import { cachedQuery, clearQueryCache } from '../lib/queryCache';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { UserProfile } from '../types';
import { mockUsers } from '../data/mockData';

const PROFILE_PUBLIC_COLUMNS =
  'id,full_name,email,avatar_url,role,job_title,department,is_super_admin';

export const profileService = {
  getProfiles: async (): Promise<UserProfile[]> => {
    if (!isSupabaseConfigured) return [...mockUsers];
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return [];
    return cachedQuery(`profiles:${session.user.id}`, async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select(PROFILE_PUBLIC_COLUMNS)
        .limit(200);
      if (error) throw error;
      return (data || []) as UserProfile[];
    });
  },
  clearCache: clearQueryCache,

  getProfile: async (id: string): Promise<UserProfile | null> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('profiles')
        .select(PROFILE_PUBLIC_COLUMNS)
        .eq('id', id)
        .single();
        
      if (error) {
        if (error.code === 'PGRST116') return null; // Not found
        console.error('Error fetching profile:', error);
        throw error;
      }
      return data as UserProfile;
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
