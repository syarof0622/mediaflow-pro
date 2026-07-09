import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { Project } from '../types';

export const campaignService = {
  /**
   * List campaigns accessible to the current user in a workspace.
   * RLS enforces scope: owner/admin/editor see all; member/guest see only invited campaigns.
   * Does NOT fall back to mock data when Supabase is configured.
   */
  listCampaigns: async (workspaceId: string): Promise<any[]> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.rpc('get_my_campaigns', { p_workspace_id: workspaceId }).limit(100);
      if (error) throw error;
      return data || [];
    }
    // Demo mode only — no Supabase configured
    const { mockProjects } = await import('../data/mockData');
    return mockProjects.filter(p => p.workspace_id === workspaceId);
  },

  getCampaignAccessContext: async (campaignId: string): Promise<any> => {
    if (!isSupabaseConfigured || !supabase) {
      // Mock logic for demo mode
      const { mockProjects } = await import('../data/mockData');
      const campaign = mockProjects.find(p => p.id === campaignId);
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
    
    const { data, error } = await supabase.rpc('get_campaign_access_context', { p_campaign_id: campaignId });
    if (error) throw error;
    return data;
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
    const { mockProjects } = await import('../data/mockData');
    return mockProjects;
  },
  
  createCampaign: async (payload: Partial<Project>): Promise<Project> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('campaigns')
        .insert([payload])
        .select()
        .single();
        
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
      
      return data;
    }
    // Demo mode only
    const { mockProjects } = await import('../data/mockData');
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
        'progress', 'color', 'icon', 'archived'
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
      return data;
    }
    const { mockProjects } = await import('../data/mockData');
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
      return;
    }
    const { mockProjects } = await import('../data/mockData');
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
          .select('status, approval_status')
          .eq('campaign_id', campaignId)
          .eq('archived', false)
          .is('parent_task_id', null);
          
        if (error) throw error;
        
        const total = tasks.length;
        if (total === 0) return;
        
        const completed = tasks.filter(t => t.status === 'Published' || t.approval_status === 'Published').length;
        const progress = Math.round((completed / total) * 100);
        
        await supabase
          .from('campaigns')
          .update({ progress })
          .eq('id', campaignId);
      } catch (err) {
        console.warn('Failed to recalculate campaign progress:', err);
      }
    }
  }
};
