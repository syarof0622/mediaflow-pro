import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { cachedQuery } from '../lib/queryCache';
import { campaignService } from './campaignService';
import { mediaProgramService } from './mediaProgramService';
import { taskService } from './taskService';
import { teamService } from './teamService';
import { chatService, ChatChannel } from './chatService';
import { generateEncryptionKey } from './encryptionService';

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

    // Fetch details of the entity to name the channel. Creation/reuse happens
    // atomically in the RPC below so concurrent callers cannot create duplicates.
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

    // Create or reuse the context channel atomically.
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

    const encryptionKey = await generateEncryptionKey();
    const { data, error } = await supabase.rpc('get_or_create_context_channel', {
      p_workspace_id: workspaceId,
      p_context_type: contextType,
      p_context_id: contextId,
      p_name: payload.name,
      p_description: payload.description,
      p_channel_type: payload.channel_type,
      p_campaign_id: payload.campaign_id,
      p_team_id: payload.team_id,
      p_encryption_key: encryptionKey
    });

    if (!error && data) return data as ChatChannel;

    const rpcUnavailable = error?.code === 'PGRST202'
      || error?.message?.toLowerCase().includes('get_or_create_context_channel');
    if (!rpcUnavailable) throw error;

    // Backward-compatible fallback for databases that have not applied
    // migration 050 yet. The UI remains usable while deployment is upgraded.
    return chatService.createChannel(payload);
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
    if (!isSupabaseConfigured || !supabase || !entityId) return null;

    return cachedQuery(`linkedEntity:${entityType}:${entityId}`, async () => {
      try {
        if (entityType === 'campaign') {
          const { data, error } = await supabase
            .from('campaigns')
            .select('id, name, status, health, progress, due_date, color')
            .eq('id', entityId)
            .maybeSingle();
          if (error) throw error;
          return data;
        } else if (entityType === 'media_program') {
          const { data, error } = await supabase
            .from('media_programs')
            .select('id, name, description, status')
            .eq('id', entityId)
            .maybeSingle();
          if (error) throw error;
          return data;
        } else if (entityType === 'task') {
          const { data, error } = await supabase
            .from('content_tasks')
            .select('id, title, status, priority, due_date, campaign_id')
            .eq('id', entityId)
            .maybeSingle();
          if (error) throw error;
          return data ? { ...data, project_id: data.campaign_id } : null;
        } else if (entityType === 'meeting') {
          const { data, error } = await supabase
            .from('meetings')
            .select('id, title, meeting_date, start_time, end_time, meeting_type, meeting_url, location, status')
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
    }, 120_000);
  }
};
