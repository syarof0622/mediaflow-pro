import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { UserProfile } from '../types';
import { mockUsers } from '../data/mockData';

// Simple in-memory cache
let profilesCache: UserProfile[] | null = null;
let profilesCacheTime = 0;
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

export const profileService = {
  getProfiles: async (): Promise<UserProfile[]> => {
    // Return from cache if valid
    if (profilesCache && Date.now() - profilesCacheTime < CACHE_TTL) {
      return [...profilesCache];
    }

    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .limit(200);
        
      if (error) {
        console.error('Error fetching profiles:', error);
        throw error;
      }
      
      profilesCache = data;
      profilesCacheTime = Date.now();
      return data;
    }
    
    // Fallback to mock data
    profilesCache = mockUsers;
    profilesCacheTime = Date.now();
    return mockUsers;
  },
  
  // Clear cache utility if needed
  clearCache: () => {
    profilesCache = null;
    profilesCacheTime = 0;
  },
  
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
