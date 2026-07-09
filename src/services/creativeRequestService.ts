import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { CreativeRequest, Task } from '../types';
import { taskService } from './taskService';


export const creativeRequestService = {
  listRequests: async (workspaceId: string): Promise<CreativeRequest[]> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase is not configured');
    const { data, error } = await supabase
      .from('creative_requests')
      .select('*')
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false });
    
    if (error) throw error;
    return data || [];
  },

  listRequestsByCampaign: async (campaignId: string): Promise<CreativeRequest[]> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase is not configured');
    const { data, error } = await supabase
      .from('creative_requests')
      .select('*')
      .eq('campaign_id', campaignId)
      .order('created_at', { ascending: false });
    
    if (error) throw error;
    return data || [];
  },

  getCreativeRequest: async (id: string): Promise<CreativeRequest | null> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase is not configured');
    const { data, error } = await supabase
      .from('creative_requests')
      .select('*')
      .eq('id', id)
      .single();
    
    if (error) throw error;
    return data;
  },

  createRequest: async (payload: Partial<CreativeRequest>): Promise<CreativeRequest> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase is not configured');
    const { data, error } = await supabase
      .from('creative_requests')
      .insert([payload])
      .select()
      .single();
    
    if (error) throw error;
    return data;
  },

  updateRequest: async (id: string, updates: Partial<CreativeRequest>, workspaceId: string): Promise<CreativeRequest> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase is not configured');
    const { data, error } = await supabase
      .from('creative_requests')
      .update(updates)
      .eq('id', id)
      .select()
      .single();
    
    if (error) throw error;
    return data;
  },

  deleteRequest: async (id: string, workspaceId: string): Promise<void> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase is not configured');
    const { error } = await supabase
      .from('creative_requests')
      .delete()
      .eq('id', id);
    
    if (error) throw error;
  },

  convertToTask: async (
    request: CreativeRequest, 
    campaignId: string, 
    sectionId: string, 
    assigneeId?: string,
    creatorId?: string
  ): Promise<void> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase is not configured');
    
    // Create task
    const newTask = await taskService.createTask({
      workspace_id: request.workspace_id,
      project_id: campaignId,
      section_id: sectionId,
      creator_id: creatorId || request.requested_by,
      assignee_id: assigneeId,
      title: request.title,
      description: request.description,
      priority: request.priority as 'Low' | 'Medium' | 'High' | 'Urgent',
      due_date: request.due_date,
      content_type: request.request_type,
      channel: request.channel,
      status: 'Idea'
    });

    // Update request
    await creativeRequestService.updateRequest(request.id, {
      status: 'Converted to Task',
      created_task_id: newTask.id
    }, request.workspace_id);
  }
};
