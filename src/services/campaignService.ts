import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { cachedQuery, invalidateQueryCachePrefix } from '../lib/queryCache';
import { Project } from '../types';
import { mockProjects } from '../data/mockData';
import { sectionService } from './sectionService';
import { isTaskFinished } from '../utils/sectionUtils';

function slugifyCampaignName(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/['"]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');
}

function buildCampaignSlug(name: string, seed?: string) {
  const base = slugifyCampaignName(name || 'campaign') || 'campaign';
  const suffix = seed ? `-${seed.slice(0, 8).replace(/[^a-z0-9]/g, '')}` : '';
  return `${base}${suffix}`;
}

export function getCampaignPermalink(project: Pick<Project, 'id' | 'slug'>) {
  return project.slug || project.id;
}

export const campaignService = {
  /**
   * List campaigns accessible to the current user in a workspace.
   * RLS enforces scope: owner/admin/editor see all; member/guest see only invited campaigns.
   * Does NOT fall back to mock data when Supabase is configured.
   */
  listCampaigns: async (workspaceId: string): Promise<any[]> => {
    if (isSupabaseConfigured && supabase) {
      return cachedQuery(`campaigns:${workspaceId}`, async () => {
        const { data, error } = await supabase.rpc('get_my_campaigns', { p_workspace_id: workspaceId }).limit(100);
        if (error) throw error;
        return data || [];
      }, 45_000);
    }
    // Demo mode only — no Supabase configured
    return mockProjects.filter(p => p.workspace_id === workspaceId);
  },

  getCampaignAccessContext: async (campaignKey: string): Promise<any> => {
    if (!isSupabaseConfigured || !supabase) {
      // Mock logic for demo mode
      const campaign = mockProjects.find(p => p.id === campaignKey || p.slug === campaignKey);
      if (!campaign) return { accessible: false };
      return {
        accessible: true,
        campaign,
        workspace: { id: campaign.workspace_id, name: 'Demo Workspace' },
        workspace_role: 'admin',
        campaign_role: 'owner',
        can_manage: true,
        can_create_task: true,
        is_readonly: false
      };
    }
    
    const permalinkResponse = await supabase.rpc('get_campaign_access_context_by_permalink', { p_campaign_permalink: campaignKey });
    if (!permalinkResponse.error) {
      return permalinkResponse.data;
    }

    const legacyResponse = await supabase.rpc('get_campaign_access_context', {
      p_campaign_id: campaignKey
    } as any);
    if (legacyResponse.error) throw permalinkResponse.error;
    return legacyResponse.data;
  },

  listMyCampaigns: async (): Promise<any[]> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.rpc('get_my_workspaces');
      if (error) throw error;
      
      let allCampaigns: any[] = [];
      for (const ws of data || []) {
        const { data: camps } = await supabase.rpc('get_my_campaigns', { p_workspace_id: ws.id }).limit(100);
        if (camps) allCampaigns = [...allCampaigns, ...camps];
      }
      return allCampaigns;
    }
    // Demo mode only — no Supabase configured
    return mockProjects;
  },
  
  createCampaign: async (payload: Partial<Project>): Promise<Project> => {
    if (isSupabaseConfigured && supabase) {
      const campaignSlug = payload.slug || buildCampaignSlug(payload.name || 'Campaign', payload.id || payload.workspace_id || `${Date.now()}`);
      let insertPayload: Record<string, any> = { ...payload, slug: campaignSlug };
      let { data, error } = await supabase
        .from('campaigns')
        .insert([insertPayload])
        .select()
        .single();

      if (error && /slug|column/i.test(error.message || '')) {
        insertPayload = { ...payload };
        const retry = await supabase
          .from('campaigns')
          .insert([insertPayload])
          .select()
          .single();
        data = retry.data;
        error = retry.error;
      }

      if (error) {
        console.error("Supabase insert error details:", error);
        throw new Error(`DB Error: ${error.message} | Payload: ${JSON.stringify(payload)}`);
      }
      
      // Automatically create default sections for the new campaign
      const defaultNames = ['Idea', 'Draft', 'In Design', 'In Review', 'Needs Revision', 'Approved', 'Scheduled', 'Published'];
      const sectionsToInsert = defaultNames.map((name, index) => ({
        campaign_id: data.id,
        workspace_id: payload.workspace_id,
        name,
        position: index
      }));
      
      await supabase.from('sections').insert(sectionsToInsert).throwOnError();
      invalidateQueryCachePrefix('campaigns:');

      return data;
    }
    // Demo mode only
    const newProject = { ...payload, id: `c${Date.now()}` } as Project;
    mockProjects.unshift(newProject);
    return newProject;
  },
  
  updateCampaign: async (id: string, updates: Partial<Project>): Promise<Project> => {
    if (isSupabaseConfigured && supabase) {
      const cleanUpdates: any = {};
      const allowedKeys = [
        'name', 'description', 'campaign_type', 'owner_id', 'status',
        'health', 'priority', 'privacy', 'start_date', 'due_date',
        'progress', 'color', 'icon', 'archived', 'is_public'
      ];
      
      for (const key of allowedKeys) {
        if (key in updates) {
          let val = (updates as any)[key];
          if ((key === 'start_date' || key === 'due_date') && val === '') {
            val = null;
          }
          cleanUpdates[key] = val;
        }
      }

      const { data, error } = await supabase
        .from('campaigns')
        .update(cleanUpdates)
        .eq('id', id)
        .select()
        .single();
        
      if (error) throw error;
      invalidateQueryCachePrefix('campaigns:');
      return data;
    }
    const index = mockProjects.findIndex(p => p.id === id);
    if (index > -1) {
      mockProjects[index] = { ...mockProjects[index], ...updates };
      return mockProjects[index];
    }
    throw new Error('Not found');
  },
  
  deleteCampaign: async (id: string): Promise<void> => {
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase
        .from('campaigns')
        .delete()
        .eq('id', id);
        
      if (error) throw error;
      invalidateQueryCachePrefix('campaigns:');
      return;
    }
    const index = mockProjects.findIndex(p => p.id === id);
    if (index > -1) {
      mockProjects.splice(index, 1);
    }
  },

  recalculateCampaignProgress: async (campaignId: string): Promise<void> => {
    if (isSupabaseConfigured && supabase) {
      try {
        const { data: tasks, error } = await supabase
          .from('content_tasks')
          .select('status, approval_status, section_id')
          .eq('campaign_id', campaignId)
          .eq('archived', false)
          .is('parent_task_id', null);
          
        if (error) throw error;
        
        const total = tasks.length;
        if (total === 0) return;

        const sections = await sectionService.listSections(campaignId).catch(() => []);
        const sectionsMap = new Map<string, any>(sections.map((s) => [s.id, s] as const));
        const completed = tasks.filter((t: any) => isTaskFinished(t, sectionsMap)).length;
        const progress = Math.round((completed / total) * 100);
        
        await supabase
          .from('campaigns')
          .update({ progress })
          .eq('id', campaignId);
        invalidateQueryCachePrefix('campaigns:');
      } catch (err) {
        console.warn('Failed to recalculate campaign progress:', err);
      }
    }
  }
};
