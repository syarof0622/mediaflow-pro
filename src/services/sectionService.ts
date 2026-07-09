import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { Section } from '../types';
import { mockSections } from '../data/mockData';

export const sectionService = {
  listSections: async (campaignId: string): Promise<Section[]> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('sections')
        .select('*')
        .eq('campaign_id', campaignId)
        .order('position', { ascending: true });
        
      if (error) throw error;
      
      // Map to old project_id format if needed
      return data.map(s => ({...s, project_id: s.campaign_id}));
    }
    return mockSections.filter(s => s.project_id === campaignId).sort((a,b) => a.position - b.position);
  },
  
  createSection: async (payload: Partial<Section>): Promise<Section> => {
    if (isSupabaseConfigured && supabase) {
      // Convert project_id to campaign_id for DB
      const dbPayload = { 
        ...payload, 
        campaign_id: payload.project_id || (payload as any).campaign_id 
      };
      delete dbPayload.project_id;
      
      const { data, error } = await supabase
        .from('sections')
        .insert([dbPayload])
        .select()
        .single();
        
      if (error) throw error;
      return {...data, project_id: data.campaign_id};
    }
    const newSection = { ...payload, id: `s${Date.now()}` } as Section;
    mockSections.push(newSection);
    return newSection;
  },

  createSections: async (payloads: Partial<Section>[]): Promise<Section[]> => {
    if (isSupabaseConfigured && supabase) {
      const dbPayloads = payloads.map(payload => {
        const dbPayload = { 
          ...payload, 
          campaign_id: payload.project_id || (payload as any).campaign_id 
        };
        delete dbPayload.project_id;
        return dbPayload;
      });
      
      const { data, error } = await supabase
        .from('sections')
        .insert(dbPayloads)
        .select();
        
      if (error) throw error;
      return data.map(s => ({...s, project_id: s.campaign_id}));
    }
    const newSections = payloads.map((payload, idx) => ({ ...payload, id: `s${Date.now() + idx}` } as Section));
    mockSections.push(...newSections);
    return newSections;
  },
  
  updateSection: async (id: string, updates: Partial<Section>): Promise<Section> => {
    if (isSupabaseConfigured && supabase) {
      const dbUpdates = { ...updates };
      if (dbUpdates.project_id) {
        (dbUpdates as any).campaign_id = dbUpdates.project_id;
        delete dbUpdates.project_id;
      }
      
      const { data, error } = await supabase
        .from('sections')
        .update(dbUpdates)
        .eq('id', id)
        .select()
        .single();
        
      if (error) throw error;
      return {...data, project_id: data.campaign_id};
    }
    const index = mockSections.findIndex(s => s.id === id);
    if (index > -1) {
      mockSections[index] = { ...mockSections[index], ...updates };
      return mockSections[index];
    }
    throw new Error('Not found');
  },
  
  deleteSection: async (id: string): Promise<void> => {
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase
        .from('sections')
        .delete()
        .eq('id', id);
        
      if (error) throw error;
      return;
    }
    const index = mockSections.findIndex(s => s.id === id);
    if (index > -1) {
      mockSections.splice(index, 1);
    }
  }
};
