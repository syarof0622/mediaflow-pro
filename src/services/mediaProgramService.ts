import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { cachedQuery, invalidateQueryCachePrefix } from '../lib/queryCache';
import { MediaProgram, MediaProgramCampaign } from '../types';

// In-memory/localStorage fallback for demo mode ONLY (Supabase not configured)
const getLocalPrograms = (workspaceId: string): MediaProgram[] => {
  const data = localStorage.getItem(`media_programs_${workspaceId}`);
  return data ? JSON.parse(data) : [];
};

const saveLocalPrograms = (workspaceId: string, programs: MediaProgram[]) => {
  localStorage.setItem(`media_programs_${workspaceId}`, JSON.stringify(programs));
};

const getLocalLinkages = (): MediaProgramCampaign[] => {
  const data = localStorage.getItem('media_program_campaigns');
  return data ? JSON.parse(data) : [];
};

const saveLocalLinkages = (linkages: MediaProgramCampaign[]) => {
  localStorage.setItem('media_program_campaigns', JSON.stringify(linkages));
};

export const mediaProgramService = {
  listPrograms: async (workspaceId: string): Promise<MediaProgram[]> => {
    if (isSupabaseConfigured && supabase) {
      if (!workspaceId || workspaceId === 'w1') return [];
      return cachedQuery(`programs:${workspaceId}`, async () => {
        const { data, error } = await supabase
          .from('media_programs')
          .select('*')
          .eq('workspace_id', workspaceId)
          .order('created_at', { ascending: false })
          .limit(200);

        if (error) throw new Error(error.message);
        return data || [];
      }, 45_000);
    }
    return getLocalPrograms(workspaceId);
  },

  createProgram: async (payload: Partial<MediaProgram>): Promise<MediaProgram> => {
    if (isSupabaseConfigured && supabase) {
      if (!payload.workspace_id || payload.workspace_id === 'w1') {
        throw new Error('Valid workspace ID is required to create a media program.');
      }
      const { data, error } = await supabase
        .from('media_programs')
        .insert([payload])
        .select()
        .single();
      
      if (error) throw new Error(error.message);
      invalidateQueryCachePrefix('programs:');
      return data;
    }
    const workspaceId = payload.workspace_id || 'w1';
    const local = getLocalPrograms(workspaceId);
    const newProg: MediaProgram = {
      id: `prog-${Date.now()}`,
      workspace_id: workspaceId,
      name: payload.name || '',
      description: payload.description,
      owner_id: payload.owner_id,
      status: payload.status || 'Planning',
      health: payload.health || 'On track',
      start_date: payload.start_date,
      due_date: payload.due_date,
      progress: 0,
      color: payload.color || '#6366f1',
    };
    local.unshift(newProg);
    saveLocalPrograms(workspaceId, local);
    return newProg;
  },

  updateProgram: async (id: string, updates: Partial<MediaProgram>, workspaceId: string): Promise<MediaProgram> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('media_programs')
        .update(updates)
        .eq('id', id)
        .select()
        .single();
      
      if (error) throw new Error(error.message);
      invalidateQueryCachePrefix('programs:');
      return data;
    }
    const local = getLocalPrograms(workspaceId);
    const index = local.findIndex(p => p.id === id);
    if (index > -1) {
      local[index] = { ...local[index], ...updates };
      saveLocalPrograms(workspaceId, local);
      return local[index];
    }
    throw new Error('Program not found');
  },

  deleteProgram: async (id: string, workspaceId: string): Promise<void> => {
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase
        .from('media_programs')
        .delete()
        .eq('id', id);
      
      if (error) throw new Error(error.message);
      invalidateQueryCachePrefix('programs:');
      return;
    }
    const local = getLocalPrograms(workspaceId);
    const filtered = local.filter(p => p.id !== id);
    saveLocalPrograms(workspaceId, filtered);
    
    // Also delete linkages
    const linkages = getLocalLinkages();
    saveLocalLinkages(linkages.filter(l => l.media_program_id !== id));
  },

  // Linkage methods
  listLinkedCampaignIds: async (programId: string): Promise<string[]> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('media_program_campaigns')
        .select('campaign_id')
        .eq('media_program_id', programId);
      
      if (error) throw new Error(error.message);
      return (data || []).map((d: any) => d.campaign_id);
    }
    return getLocalLinkages()
      .filter(l => l.media_program_id === programId)
      .map(l => l.campaign_id);
  },

  linkCampaign: async (programId: string, campaignId: string): Promise<void> => {
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase
        .from('media_program_campaigns')
        .insert([{ media_program_id: programId, campaign_id: campaignId }]);
      if (error) throw new Error(error.message);
      return;
    }
    const linkages = getLocalLinkages();
    if (!linkages.some(l => l.media_program_id === programId && l.campaign_id === campaignId)) {
      linkages.push({
        id: `link-${Date.now()}`,
        media_program_id: programId,
        campaign_id: campaignId
      });
      saveLocalLinkages(linkages);
    }
  },

  unlinkCampaign: async (programId: string, campaignId: string): Promise<void> => {
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase
        .from('media_program_campaigns')
        .delete()
        .eq('media_program_id', programId)
        .eq('campaign_id', campaignId);
      if (error) throw new Error(error.message);
      return;
    }
    const linkages = getLocalLinkages();
    saveLocalLinkages(linkages.filter(l => !(l.media_program_id === programId && l.campaign_id === campaignId)));
  }
};
