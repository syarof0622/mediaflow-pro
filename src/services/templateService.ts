import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { ContentTemplate, Task } from '../types';
import { taskService } from './taskService';

export const templateService = {
  listContentTemplates: async (workspaceId: string): Promise<ContentTemplate[]> => {
    if (!isSupabaseConfigured || !supabase) {
      throw new Error("Supabase is not configured. Cannot load content templates.");
    }

    const { data, error } = await supabase
      .from('content_templates')
      .select('*')
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching content templates:', error);
      throw new Error(`Failed to load templates: ${error.message}`);
    }

    return data || [];
  },

  seedDefaultTemplates: async (workspaceId: string, userId: string): Promise<ContentTemplate[]> => {
    if (!isSupabaseConfigured || !supabase) {
      throw new Error("Supabase is not configured. Cannot seed templates.");
    }

    const { defaultContentTemplates } = await import('../data/defaultTemplates');
    
    // Fetch existing templates for this workspace
    const { data: existingTemplates, error: fetchError } = await supabase
      .from('content_templates')
      .select('name')
      .eq('workspace_id', workspaceId);

    if (fetchError) {
      console.error('Error fetching existing templates:', fetchError);
      throw new Error(`Failed to check existing templates: ${fetchError.message}`);
    }

    const existingNames = new Set(existingTemplates?.map(t => t.name) || []);

    const templatesToInsert = defaultContentTemplates
      .filter(t => !existingNames.has(t.name))
      .map(t => ({
        ...t,
        workspace_id: workspaceId,
        created_by: userId
      }));

    if (templatesToInsert.length === 0) {
      return []; // All default templates already exist
    }

    const { data, error } = await supabase
      .from('content_templates')
      .insert(templatesToInsert)
      .select('*');

    if (error) {
      console.error('Error seeding templates:', error);
      throw new Error(`Failed to seed templates: ${error.message}`);
    }

    return data || [];
  },

  getContentTemplate: async (id: string): Promise<ContentTemplate | null> => {
    if (!isSupabaseConfigured || !supabase) {
      throw new Error("Supabase is not configured.");
    }

    const { data, error } = await supabase
      .from('content_templates')
      .select('*')
      .eq('id', id)
      .single();

    if (error) {
      console.error('Error fetching content template:', error);
      throw new Error(`Failed to load template: ${error.message}`);
    }

    return data;
  },

  createContentTemplate: async (payload: Partial<ContentTemplate>): Promise<ContentTemplate> => {
    if (!isSupabaseConfigured || !supabase) {
      throw new Error("Supabase is not configured.");
    }

    const { data, error } = await supabase
      .from('content_templates')
      .insert([payload])
      .select()
      .single();

    if (error) {
      console.error('Error creating content template:', error);
      throw new Error(`Failed to create template: ${error.message}`);
    }

    return data;
  },

  updateContentTemplate: async (id: string, updates: Partial<ContentTemplate>): Promise<ContentTemplate> => {
    if (!isSupabaseConfigured || !supabase) {
      throw new Error("Supabase is not configured.");
    }

    const { data, error } = await supabase
      .from('content_templates')
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      console.error('Error updating content template:', error);
      throw new Error(`Failed to update template: ${error.message}`);
    }

    return data;
  },

  deleteContentTemplate: async (id: string): Promise<void> => {
    if (!isSupabaseConfigured || !supabase) {
      throw new Error("Supabase is not configured.");
    }

    const { error } = await supabase
      .from('content_templates')
      .delete()
      .eq('id', id);

    if (error) {
      console.error('Error deleting content template:', error);
      throw new Error(`Failed to delete template: ${error.message}`);
    }
  },

  duplicateTemplate: async (templateId: string): Promise<ContentTemplate> => {
    const template = await templateService.getContentTemplate(templateId);
    if (!template) {
      throw new Error("Template not found.");
    }

    const payload = {
      ...template,
      name: `${template.name} Copy`,
    };
    delete (payload as any).id;
    delete (payload as any).created_at;
    delete (payload as any).updated_at;

    return await templateService.createContentTemplate(payload);
  },

  useTemplateToCreateTask: async (
    templateId: string,
    options: {
      campaign_id: string;
      section_id: string;
      assignee_id?: string;
      due_date?: string;
      title?: string;
      workspace_id: string;
      creator_id: string;
    }
  ): Promise<Task> => {
    const template = await templateService.getContentTemplate(templateId);
    if (!template) {
      throw new Error("Template not found.");
    }

    const tData = template.template_data || {};
    
    // Convert default_brief + notes + other structured data to task description
    let description = tData.default_brief || '';
    if (tData.default_notes) {
      description += description ? `\n\nNotes:\n${tData.default_notes}` : `Notes:\n${tData.default_notes}`;
    }
    if (tData.default_caption_structure) {
      description += description ? `\n\n**Caption Structure:**\n${tData.default_caption_structure}` : `**Caption Structure:**\n${tData.default_caption_structure}`;
    }
    if (tData.default_hashtags) {
      description += description ? `\n\n**Hashtags:**\n${tData.default_hashtags}` : `**Hashtags:**\n${tData.default_hashtags}`;
    }
    if (tData.required_assets && Array.isArray(tData.required_assets) && tData.required_assets.length > 0) {
      const assetsList = tData.required_assets.map(a => `- ${a}`).join('\n');
      description += description ? `\n\n**Required Assets:**\n${assetsList}` : `**Required Assets:**\n${assetsList}`;
    }
    if (tData.approval_steps && Array.isArray(tData.approval_steps) && tData.approval_steps.length > 0) {
      const stepsList = tData.approval_steps.map((a, i) => `${i+1}. ${a}`).join('\n');
      description += description ? `\n\n**Approval Steps:**\n${stepsList}` : `**Approval Steps:**\n${stepsList}`;
    }

    const taskPayload: Partial<Task> = {
      title: options.title || template.name,
      description: description,
      status: (tData.default_status as any) || 'Idea',
      approval_status: (tData.default_approval_status as any) || 'Draft',
      priority: (tData.default_priority as any) || 'Medium',
      channel: template.channel,
      content_type: template.content_type,
      workspace_id: options.workspace_id,
      project_id: options.campaign_id,
      section_id: options.section_id,
      creator_id: options.creator_id,
      assignee_id: options.assignee_id,
      due_date: options.due_date,
    };

    // Call taskService to create task securely
    const createdTask = await taskService.createTask(taskPayload as any);

    // Create subtasks if default_checklist exists
    if (tData.default_checklist && Array.isArray(tData.default_checklist) && tData.default_checklist.length > 0) {
      // Create subtasks sequentially to maintain position order
      for (const checklistItem of tData.default_checklist) {
        if (!checklistItem.trim()) continue;
        await taskService.createTask({
          title: checklistItem.trim(),
          workspace_id: options.workspace_id,
          project_id: options.campaign_id,
          parent_task_id: createdTask.id,
          section_id: options.section_id,
          creator_id: options.creator_id,
          status: 'Idea'
        } as any);
      }
    }

    return createdTask;
  },

  listTemplatesByChannel: async (workspaceId: string, channel: string): Promise<ContentTemplate[]> => {
    const templates = await templateService.listContentTemplates(workspaceId);
    return templates.filter(t => t.channel === channel);
  },

  listTemplatesByContentType: async (workspaceId: string, contentType: string): Promise<ContentTemplate[]> => {
    const templates = await templateService.listContentTemplates(workspaceId);
    return templates.filter(t => t.content_type === contentType);
  }
};
