import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { campaignService } from './campaignService';
import { mediaProgramService } from './mediaProgramService';
import { taskService } from './taskService';
import { teamService } from './teamService';
import { chatService, ChatChannel } from './chatService';

export const chatContextService = {
  listAccessibleCampaignContexts: async (workspaceId: string): Promise<any[]> => {
    return campaignService.listCampaigns(workspaceId);
  },

  listAccessibleProgramContexts: async (workspaceId: string): Promise<any[]> => {
    return mediaProgramService.listPrograms(workspaceId);
  },

  listAccessibleTaskContexts: async (workspaceId: string): Promise<any[]> => {
    return taskService.listTasks(workspaceId);
  },

  listAvailableChatContexts: async (workspaceId: string) => {
    const [campaigns, programs, tasks, teams] = await Promise.all([
      chatContextService.listAccessibleCampaignContexts(workspaceId),
      chatContextService.listAccessibleProgramContexts(workspaceId),
      chatContextService.listAccessibleTaskContexts(workspaceId),
      teamService.listTeams(workspaceId)
    ]);
    return {
      campaigns: campaigns || [],
      programs: programs || [],
      tasks: tasks || [],
      teams: teams || []
    };
  },

  getOrCreateContextChannel: async (
    contextType: string,
    contextId: string,
    workspaceId: string
  ): Promise<ChatChannel> => {
    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Supabase is not configured');
    }

    // 1. Check if channel already exists
    const { data: existing, error: findError } = await supabase
      .from('chat_channels')
      .select('*')
      .eq('workspace_id', workspaceId)
      .eq('context_type', contextType)
      .eq('context_id', contextId)
      .maybeSingle();

    if (findError) {
      console.error('Error finding context channel:', findError);
      throw findError;
    }

    if (existing) {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data: membership } = await supabase
          .from('chat_channel_members')
          .select('id')
          .eq('channel_id', existing.id)
          .eq('user_id', user.id)
          .maybeSingle();
          
        if (!membership) {
          await supabase.from('chat_channel_members').insert([{
            workspace_id: workspaceId,
            channel_id: existing.id,
            user_id: user.id,
            role: 'member'
          }]);
        }
      }
      return existing;
    }

    // 2. Fetch details of the entity to name the channel
    let name = `${contextType}-${contextId.substring(0, 8)}`;
    let description = `Discussion for ${contextType}`;

    try {
      if (contextType === 'campaign') {
        const campaign = await campaignService.getCampaignAccessContext(contextId);
        if (campaign?.campaign) {
          name = `campaign-${campaign.campaign.name}`;
          description = `Context discussion for Campaign: ${campaign.campaign.name}`;
        }
      } else if (contextType === 'media_program') {
        const programs = await mediaProgramService.listPrograms(workspaceId);
        const prog = programs.find((p: any) => p.id === contextId);
        if (prog) {
          name = `program-${prog.name}`;
          description = `Context discussion for Media Program: ${prog.name}`;
        }
      } else if (contextType === 'task') {
        const task = await taskService.getTaskById(contextId);
        if (task) {
          name = `task-${task.title}`;
          description = `Context discussion for Task: ${task.title}`;
        }
      } else if (contextType === 'team') {
        const teams = await teamService.listTeams(workspaceId);
        const team = teams.find((t: any) => t.id === contextId);
        if (team) {
          name = `team-${team.name}`;
          description = `Context discussion for Team: ${team.name}`;
        }
      }
    } catch (err) {
      console.warn(`Could not fetch entity details for context channel naming:`, err);
    }

    // Format the channel name properly (lowercase, slugified)
    name = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');

    // Limit length if too long
    if (name.length > 50) {
      name = name.substring(0, 50);
    }

    // 3. Create the new context channel
    const payload: Partial<ChatChannel> = {
      workspace_id: workspaceId,
      name,
      description,
      channel_type: (contextType === 'campaign' || contextType === 'team') ? contextType as any : 'workspace',
      is_private: false,
      context_type: contextType,
      context_id: contextId,
      campaign_id: contextType === 'campaign' ? contextId : null,
      team_id: contextType === 'team' ? contextId : null
    };

    const newChannel = await chatService.createChannel(payload);
    return newChannel;
  },

  linkEntityToMessage: async (
    messageId: string,
    entityType: string,
    entityId: string
  ): Promise<void> => {
    if (!isSupabaseConfigured || !supabase) return;

    // Get message to get workspace_id and channel_id
    const { data: message, error: msgError } = await supabase
      .from('chat_messages')
      .select('workspace_id, channel_id, sender_id')
      .eq('id', messageId)
      .single();

    if (msgError) {
      console.error('Error finding message for linking:', msgError);
      throw msgError;
    }

    const { error: linkError } = await supabase
      .from('chat_context_links')
      .insert([{
        workspace_id: message.workspace_id,
        channel_id: message.channel_id,
        message_id: messageId,
        entity_type: entityType,
        entity_id: entityId,
        created_by: message.sender_id
      }]);

    if (linkError) {
      console.error('Error linking entity to message:', linkError);
      throw linkError;
    }
  },

  getMessageLinkedEntity: async (entityType: string, entityId: string): Promise<any> => {
    if (!isSupabaseConfigured || !supabase) return null;

    try {
      if (entityType === 'campaign') {
        const { data, error } = await supabase
          .from('campaigns')
          .select('*')
          .eq('id', entityId)
          .maybeSingle();
        if (error) throw error;
        return data;
      } else if (entityType === 'media_program') {
        const { data, error } = await supabase
          .from('media_programs')
          .select('*')
          .eq('id', entityId)
          .maybeSingle();
        if (error) throw error;
        return data;
      } else if (entityType === 'task') {
        const { data, error } = await supabase
          .from('content_tasks')
          .select('*')
          .eq('id', entityId)
          .maybeSingle();
        if (error) throw error;
        return data ? { ...data, project_id: data.campaign_id } : null;
      } else if (entityType === 'meeting') {
        const { data, error } = await supabase
          .from('meetings')
          .select('*')
          .eq('id', entityId)
          .maybeSingle();
        if (error) throw error;
        return data;
      }
    } catch (err) {
      console.error(`Error loading linked entity details (${entityType}:${entityId}):`, err);
      return null;
    }
    return null;
  }
};
