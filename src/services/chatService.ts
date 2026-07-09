import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { Workspace, CampaignMember, Task } from '../types';
import { decryptMessage, encryptMessage, generateEncryptionKey } from './encryptionService';
import { generateSecureFileName } from '../lib/cryptoUtils';

export interface ChatChannel {
  id: string;
  workspace_id: string;
  campaign_id?: string | null;
  team_id?: string | null;
  name: string;
  description?: string;
  channel_type: 'workspace' | 'campaign' | 'team' | 'private';
  is_private: boolean;
  created_by?: string;
  created_at: string;
  updated_at: string;
  unreads?: number;
  last_message?: string;
  context_type?: string | null;
  context_id?: string | null;
  metadata?: Record<string, any> | null;
}

export interface ChatChannelMember {
  id: string;
  workspace_id: string;
  channel_id: string;
  user_id: string;
  role: string;
  muted: boolean;
  last_read_at?: string;
  created_at: string;
  profiles?: {
    id: string;
    full_name: string;
    email: string;
    avatar_url: string;
  };
}

export interface ChatMessageReaction {
  id: string;
  message_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
  profile?: {
    id: string;
    full_name: string;
  };
}

export interface ChatMessage {
  id: string;
  workspace_id: string;
  channel_id: string;
  sender_id?: string | null;
  content: string;
  message_type: 'text' | 'system' | 'attachment';
  metadata: any;
  edited_at?: string | null;
  deleted_at?: string | null;
  created_at: string;
  sender?: {
    id: string;
    full_name: string;
    email: string;
    avatar_url: string;
  } | null;
  chat_message_reactions?: ChatMessageReaction[];
  context_type?: string | null;
  context_id?: string | null;
  linked_entity_type?: string | null;
  linked_entity_id?: string | null;
  parent_id?: string | null;
}

export const chatService = {
  listChatChannels: async (workspaceId: string): Promise<ChatChannel[]> => {
    if (!isSupabaseConfigured || !supabase) return [];
    
    const { data: { user } } = await supabase.auth.getUser();
    
    const { data, error } = await supabase
      .from('chat_channels')
      .select('*, chat_channel_members(user_id)')
      .eq('workspace_id', workspaceId)
      .order('name', { ascending: true });
    
    if (error) {
      console.error('Error fetching chat channels:', error);
      throw error;
    }
    
    if (!data) return [];
    
    return data.filter((c: any) => {
      const isMember = c.chat_channel_members && c.chat_channel_members.some((m: any) => m.user_id === user?.id);
      
      // Always include if user is a member
      if (isMember) return true;
      
      // If user is not a member, ONLY include the 'general' workspace channel by default
      if (!c.is_private && c.name === 'general' && c.channel_type === 'workspace') return true;
      
      return false;
    });
  },

  getChannel: async (channelId: string): Promise<ChatChannel | null> => {
    if (!isSupabaseConfigured || !supabase) return null;
    const { data, error } = await supabase
      .from('chat_channels')
      .select('*')
      .eq('id', channelId)
      .maybeSingle();

    if (error) {
      console.error('Error fetching chat channel:', error);
      throw error;
    }
    return data;
  },

  createChannel: async (payload: Partial<ChatChannel>): Promise<ChatChannel> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase is not configured');
    
    const { data: { user } } = await supabase.auth.getUser();
    
    // Generate E2EE symmetric key for this channel
    const encryptionKey = await generateEncryptionKey();
    
    const channelData = {
      ...payload,
      created_by: user?.id,
      metadata: {
        ...(payload.metadata || {}),
        encryption_key: encryptionKey
      }
    };

    const { data, error } = await supabase
      .from('chat_channels')
      .insert([channelData])
      .select()
      .single();

    if (error) {
      console.error('Error creating chat channel:', error);
      throw error;
    }

    // Automatically join creator as owner/admin of this channel
    if (data && user?.id) {
      await supabase.from('chat_channel_members').insert([{
        workspace_id: data.workspace_id,
        channel_id: data.id,
        user_id: user.id,
        role: 'owner'
      }]);
    }

    return data;
  },

  updateChannel: async (channelId: string, updates: Partial<ChatChannel>): Promise<ChatChannel> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase is not configured');
    const { data, error } = await supabase
      .from('chat_channels')
      .update(updates)
      .eq('id', channelId)
      .select()
      .single();

    if (error) {
      console.error('Error updating chat channel:', error);
      throw error;
    }
    return data;
  },

  deleteChannel: async (channelId: string): Promise<void> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase is not configured');
    const { error } = await supabase
      .from('chat_channels')
      .delete()
      .eq('id', channelId);

    if (error) {
      console.error('Error deleting chat channel:', error);
      throw error;
    }
  },

  listChannelMembers: async (channelId: string): Promise<ChatChannelMember[]> => {
    if (!isSupabaseConfigured || !supabase) return [];
    const { data, error } = await supabase
      .from('chat_channel_members')
      .select('*, profiles:user_id(id, full_name, email, avatar_url)')
      .eq('channel_id', channelId);

    if (error) {
      console.error('Error fetching channel members:', error);
      throw error;
    }
    return (data || []) as any[];
  },

  addChannelMember: async (channelId: string, userId: string, role = 'member'): Promise<ChatChannelMember> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase is not configured');
    
    // Fetch workspace_id of channel
    const { data: channel } = await supabase
      .from('chat_channels')
      .select('workspace_id')
      .eq('id', channelId)
      .single();

    const { data, error } = await supabase
      .from('chat_channel_members')
      .insert([{
        workspace_id: channel?.workspace_id,
        channel_id: channelId,
        user_id: userId,
        role
      }])
      .select()
      .single();

    if (error) {
      console.error('Error adding channel member:', error);
      throw error;
    }
    return data;
  },

  removeChannelMember: async (channelMemberId: string): Promise<void> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase is not configured');
    const { error } = await supabase
      .from('chat_channel_members')
      .delete()
      .eq('id', channelMemberId);

    if (error) {
      console.error('Error removing channel member:', error);
      throw error;
    }
  },

  leaveChannel: async (channelId: string): Promise<void> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase is not configured');
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const { error } = await supabase
      .from('chat_channel_members')
      .delete()
      .eq('channel_id', channelId)
      .eq('user_id', user.id);

    if (error) {
      console.error('Error leaving channel:', error);
      throw error;
    }
  },

  listMessages: async (channelId: string): Promise<ChatMessage[]> => {
    if (!isSupabaseConfigured || !supabase) return [];
    const { data, error } = await supabase
      .from('chat_messages')
      .select('*, sender:sender_id(id, full_name, email, avatar_url), chat_message_reactions(*, profile:user_id(id, full_name))')
      .eq('channel_id', channelId)
      .order('created_at', { ascending: true })
      .limit(500);

    if (error) {
      console.error('Error fetching chat messages:', error);
      throw error;
    }
    return data || [];
  },

  sendMessage: async (channelId: string, content: string, metadata = {}, parentId?: string | null): Promise<ChatMessage> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase is not configured');
    
    const { data: { user } } = await supabase.auth.getUser();
    
    // Get channel info
    const { data: channel } = await supabase
      .from('chat_channels')
      .select('workspace_id, name, metadata')
      .eq('id', channelId)
      .single();

    let finalContent = content;
    const encryptionKey = (channel?.metadata as any)?.encryption_key;
    if (encryptionKey) {
      finalContent = await encryptMessage(content, encryptionKey);
    }

    const { data, error } = await supabase
      .from('chat_messages')
      .insert([{
        workspace_id: channel?.workspace_id,
        channel_id: channelId,
        sender_id: user?.id,
        content: finalContent,
        message_type: 'text',
        metadata,
        parent_id: parentId || null
      }])
      .select('*, sender:sender_id(id, full_name, email, avatar_url)')
      .single();

    if (error) {
      console.error('Error sending chat message:', error);
      throw error;
    }

    // Mentions MVP: Check if message contains '@'
    if (data && content.includes('@')) {
      // Fetch sender name from profiles
      const { data: senderProfile } = await supabase
        .from('profiles')
        .select('full_name')
        .eq('id', user?.id)
        .single();
      const senderName = senderProfile?.full_name || user?.user_metadata?.full_name || 'A teammate';

      const { data: members } = await supabase
        .from('workspace_members')
        .select('profiles(id, full_name, email)')
        .eq('workspace_id', channel?.workspace_id);
        
      const profiles = (members || []).map(m => m.profiles).filter(Boolean) as any[];
      if (profiles && profiles.length > 0) {
        for (const p of profiles) {
          if (p.id === user?.id) continue;
          
          const fullNameLower = p.full_name ? p.full_name.toLowerCase() : '';
          const firstNameLower = p.full_name ? p.full_name.split(' ')[0].toLowerCase() : '';
          const emailPrefixLower = p.email ? p.email.split('@')[0].toLowerCase() : '';
          const contentLower = content.toLowerCase();

          const matchesFullName = fullNameLower && contentLower.includes(`@${fullNameLower}`);
          const matchesFirstName = firstNameLower && (
            contentLower.includes(`@${firstNameLower} `) || 
            contentLower.endsWith(`@${firstNameLower}`) ||
            contentLower.includes(`@${firstNameLower},`) ||
            contentLower.includes(`@${firstNameLower}.`)
          );
          const matchesEmail = emailPrefixLower && contentLower.includes(`@${emailPrefixLower}`);

          if (matchesFullName || matchesFirstName || matchesEmail) {
            // Trigger a 'chat_mention' notification row
            await supabase.from('notifications').insert([{
              workspace_id: channel?.workspace_id,
              user_id: p.id,
              type: 'chat_mention',
              title: `Mentioned in #${channel?.name || 'chat'}`,
              body: `${senderName} mentioned you: "${content.substring(0, 50)}${content.length > 50 ? '...' : ''}"`,
              entity_type: 'chat_channel',
              entity_id: channelId
            }]);
          }
        }
      }
    }

    return data;
  },

  getOrCreatePrivateChannel: async (workspaceId: string, targetUserId: string): Promise<ChatChannel> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase is not configured');
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    // 1. Find if a private channel exists between these two users
    const { data: myPrivateChannels, error: listError } = await supabase
      .from('chat_channel_members')
      .select('channel_id, chat_channels!inner(id, channel_type, workspace_id)')
      .eq('user_id', user.id)
      .eq('chat_channels.channel_type', 'private')
      .eq('chat_channels.workspace_id', workspaceId);

    if (listError) {
      console.error('Error listing private channels:', listError);
      throw listError;
    }

    const channelIds = myPrivateChannels?.map(m => m.channel_id) || [];

    if (channelIds.length > 0) {
      const { data: sharedChannel, error: checkError } = await supabase
        .from('chat_channel_members')
        .select('channel_id, chat_channels(*)')
        .in('channel_id', channelIds)
        .eq('user_id', targetUserId)
        .maybeSingle();

      if (checkError) {
        console.error('Error checking shared channels:', checkError);
        throw checkError;
      }

      if (sharedChannel && sharedChannel.chat_channels) {
        return sharedChannel.chat_channels as any;
      }
    }

    // 2. If no private channel exists, create one
    const { data: targetProfile } = await supabase
      .from('profiles')
      .select('full_name')
      .eq('id', targetUserId)
      .single();

    const { data: myProfile } = await supabase
      .from('profiles')
      .select('full_name')
      .eq('id', user.id)
      .single();

    const targetName = targetProfile?.full_name || 'User';
    const myName = myProfile?.full_name || 'Me';

    const newChan = await chatService.createChannel({
      workspace_id: workspaceId,
      name: `${myName.split(' ')[0]} & ${targetName.split(' ')[0]}`,
      description: `Direct message thread between ${myName} and ${targetName}`,
      channel_type: 'private',
      is_private: true,
      metadata: { dm_user_ids: [user.id, targetUserId], dm_partner_id: targetUserId }
    } as any);

    // Add target user as member
    await supabase.from('chat_channel_members').insert([{
      workspace_id: workspaceId,
      channel_id: newChan.id,
      user_id: targetUserId,
      role: 'member'
    }]);

    return newChan;
  },

  editMessage: async (messageId: string, content: string): Promise<ChatMessage> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase is not configured');

    const { data: msg } = await supabase
      .from('chat_messages')
      .select('channel_id')
      .eq('id', messageId)
      .single();

    let finalContent = content;
    if (msg?.channel_id) {
      const { data: channel } = await supabase
        .from('chat_channels')
        .select('metadata')
        .eq('id', msg.channel_id)
        .single();
      const encryptionKey = (channel?.metadata as any)?.encryption_key;
      if (encryptionKey) {
        finalContent = await encryptMessage(content, encryptionKey);
      }
    }

    const { data, error } = await supabase
      .from('chat_messages')
      .update({
        content: finalContent,
        edited_at: new Date().toISOString()
      })
      .eq('id', messageId)
      .select('*, sender:sender_id(id, full_name, email, avatar_url)')
      .single();

    if (error) {
      console.error('Error editing chat message:', error);
      throw error;
    }
    return data;
  },

  deleteMessage: async (messageId: string): Promise<ChatMessage> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase is not configured');

    // Check and remove attachment from storage if exists
    const { data: msg } = await supabase.from('chat_messages').select('metadata').eq('id', messageId).single();
    if (msg?.metadata?.attachment?.url) {
      const urlMatches = msg.metadata.attachment.url.match(/chat-attachments\/(.+)$/);
      if (urlMatches && urlMatches[1]) {
        await supabase.storage.from('chat-attachments').remove([urlMatches[1]]);
      }
    }

    const { data, error } = await supabase
      .from('chat_messages')
      .update({
        content: 'This message was deleted.',
        deleted_at: new Date().toISOString(),
        metadata: { deleted: true }
      })
      .eq('id', messageId)
      .select('*, sender:sender_id(id, full_name, email, avatar_url)')
      .single();

    if (error) {
      console.error('Error deleting chat message:', error);
      throw error;
    }
    return data;
  },

  deleteMessageForMe: async (messageId: string, currentMetadata: any = {}): Promise<void> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase is not configured');
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const { error } = await supabase.rpc('hide_chat_message', {
      p_message_id: messageId
    });

    if (error) {
      console.error('Error deleting message for user:', error);
      throw error;
    }
  },

  clearChatHistory: async (channelId: string): Promise<void> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase is not configured');
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const { data: messages, error: fetchError } = await supabase
      .from('chat_messages')
      .select('id, metadata')
      .eq('channel_id', channelId);

    if (fetchError) throw fetchError;
    if (!messages || messages.length === 0) return;

    const messagesToUpdate = messages.filter(msg => {
      const deletedFor = Array.isArray(msg.metadata?.deleted_for) ? msg.metadata.deleted_for : [];
      return !deletedFor.includes(user.id);
    });

    if (messagesToUpdate.length === 0) return;

    await Promise.all(messagesToUpdate.map(async (msg) => {
      return supabase.rpc('hide_chat_message', {
        p_message_id: msg.id
      });
    }));
  },

  addReaction: async (messageId: string, emoji: string): Promise<ChatMessageReaction> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase is not configured');
    const { data: { user } } = await supabase.auth.getUser();
    
    const { data, error } = await supabase
      .from('chat_message_reactions')
      .insert([{
        message_id: messageId,
        user_id: user?.id,
        emoji
      }])
      .select()
      .single();

    if (error) {
      console.error('Error adding reaction:', error);
      throw error;
    }
    return data;
  },

  removeReaction: async (messageId: string, emoji: string): Promise<void> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase is not configured');
    const { data: { user } } = await supabase.auth.getUser();

    const { error } = await supabase
      .from('chat_message_reactions')
      .delete()
      .match({
        message_id: messageId,
        user_id: user?.id,
        emoji
      });

    if (error) {
      console.error('Error removing reaction:', error);
      throw error;
    }
  },

  markChannelAsRead: async (channelId: string): Promise<void> => {
    if (!isSupabaseConfigured || !supabase) return;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    await supabase
      .from('chat_channel_members')
      .update({ last_read_at: new Date().toISOString() })
      .match({ channel_id: channelId, user_id: user.id });
  },

  subscribeToChannelMessages: (channelId: string, callback: (payload: any) => void) => {
    if (!isSupabaseConfigured || !supabase) return null;

    const channel = supabase
      .channel(`chat-channel-${channelId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'chat_messages', filter: `channel_id=eq.${channelId}` },
        (payload) => {
          callback({ table: 'chat_messages', ...payload });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'chat_message_reactions' },
        (payload) => {
          callback({ table: 'chat_message_reactions', ...payload });
        }
      )
      .subscribe();

    return channel;
  },

  subscribeToMyChatNotifications: (workspaceId: string, userId: string, callback: (notification: any) => void) => {
    if (!isSupabaseConfigured || !supabase) return null;

    const channel = supabase
      .channel(`chat-notifications-${userId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
        (payload) => {
          if (payload.new.type === 'chat_mention' && payload.new.workspace_id === workspaceId) {
            callback(payload.new);
          }
        }
      )
      .subscribe();

    return channel;
  },

  subscribeToAllWorkspaceMessages: (workspaceId: string, userId: string, callback: (message: any) => void) => {
    if (!isSupabaseConfigured || !supabase) return null;

    // Listen to all new messages in the workspace where sender != currentUser
    const channel = supabase
      .channel(`workspace-messages-${workspaceId}-${userId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'chat_messages', filter: `workspace_id=eq.${workspaceId}` },
        async (payload) => {
          const newMsg = payload.new;
          if (newMsg.sender_id !== userId && newMsg.message_type !== 'system') {
            // Fetch sender details
            const { data: senderProfile } = await supabase
              .from('profiles')
              .select('full_name')
              .eq('id', newMsg.sender_id)
              .single();
            
            const { data: channelDetails } = await supabase
              .from('chat_channels')
              .select('name')
              .eq('id', newMsg.channel_id)
              .single();

            callback({
              ...newMsg,
              sender_name: senderProfile?.full_name || 'Someone',
              channel_name: channelDetails?.name || 'chat'
            });
          }
        }
      )
      .subscribe();

    return channel;
  },

  sendContextMessage: async (
    channelId: string,
    content: string,
    contextType: string,
    contextId: string,
    linkedEntity?: { type: string; id: string } | null
  ): Promise<ChatMessage> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase is not configured');
    
    const { data: { user } } = await supabase.auth.getUser();
    
    // Get channel info to find workspace_id and encryption_key
    const { data: channel } = await supabase
      .from('chat_channels')
      .select('workspace_id, metadata')
      .eq('id', channelId)
      .single();

    let finalContent = content;
    const encryptionKey = (channel?.metadata as any)?.encryption_key;
    if (encryptionKey) {
      finalContent = await encryptMessage(content, encryptionKey);
    }

    const insertPayload = {
      workspace_id: channel?.workspace_id,
      channel_id: channelId,
      sender_id: user?.id,
      content: finalContent,
      message_type: 'text' as const,
      context_type: contextType,
      context_id: contextId,
      linked_entity_type: linkedEntity?.type || null,
      linked_entity_id: linkedEntity?.id || null
    };

    const { data, error } = await supabase
      .from('chat_messages')
      .insert([insertPayload])
      .select('*, sender:sender_id(id, full_name, email, avatar_url)')
      .single();

    if (error) {
      console.error('Error sending context chat message:', error);
      throw error;
    }

    // Mentions check
    if (data && content.includes('@')) {
      const { data: senderProfile } = await supabase
        .from('profiles')
        .select('full_name')
        .eq('id', user?.id)
        .single();
      const senderName = senderProfile?.full_name || user?.user_metadata?.full_name || 'A teammate';

      const { data: profiles } = await supabase.from('profiles').select('id, full_name, email');
      if (profiles) {
        for (const p of profiles) {
          if (p.id === user?.id) continue;
          
          const fullNameLower = p.full_name ? p.full_name.toLowerCase() : '';
          const firstNameLower = p.full_name ? p.full_name.split(' ')[0].toLowerCase() : '';
          const emailPrefixLower = p.email ? p.email.split('@')[0].toLowerCase() : '';
          const contentLower = content.toLowerCase();

          const matchesFullName = fullNameLower && contentLower.includes(`@${fullNameLower}`);
          const matchesFirstName = firstNameLower && (
            contentLower.includes(`@${firstNameLower} `) || 
            contentLower.endsWith(`@${firstNameLower}`) ||
            contentLower.includes(`@${firstNameLower},`) ||
            contentLower.includes(`@${firstNameLower}.`)
          );
          const matchesEmail = emailPrefixLower && contentLower.includes(`@${emailPrefixLower}`);

          if (matchesFullName || matchesFirstName || matchesEmail) {
            await supabase.from('notifications').insert([{
              workspace_id: channel?.workspace_id,
              user_id: p.id,
              type: 'chat_mention',
              title: `Mentioned in contextual chat`,
              body: `${senderName} mentioned you: "${content.substring(0, 50)}${content.length > 50 ? '...' : ''}"`,
              entity_type: 'chat_channel',
              entity_id: channelId
            }]);
          }
        }
      }
    }

    return data;
  },

  listMessagesByContext: async (contextType: string, contextId: string): Promise<ChatMessage[]> => {
    if (!isSupabaseConfigured || !supabase) return [];
    const { data, error } = await supabase
      .from('chat_messages')
      .select('*, sender:sender_id(id, full_name, email, avatar_url), chat_message_reactions(*, profile:user_id(id, full_name))')
      .eq('context_type', contextType)
      .eq('context_id', contextId)
      .order('created_at', { ascending: true })
      .limit(500);

    if (error) {
      console.error('Error fetching messages by context:', error);
      throw error;
    }
    return data || [];
  },

  createContextChannel: async (payload: Partial<ChatChannel>): Promise<ChatChannel> => {
    return chatService.createChannel(payload);
  },

  subscribeToContextMessages: (contextType: string, contextId: string, callback: (payload: any) => void) => {
    if (!isSupabaseConfigured || !supabase) return null;

    const channel = supabase
      .channel(`chat-context-${contextType}-${contextId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'chat_messages', filter: `context_id=eq.${contextId}` },
        (payload) => {
          callback({ table: 'chat_messages', ...payload });
        }
      )
      .subscribe();

    return channel;
  },

  // ─── File Attachment Upload ────────────────────────────────────────────────
  uploadFileAttachment: async (file: File, workspaceId: string): Promise<{ url: string; name: string; size: number; mimeType: string }> => {
    const { storageService: storage } = await import('./storageService');
    
    if (storage.isCpanelStorageConfigured()) {
      const publicUrl = await storage.uploadToCpanel(file, `comments/${workspaceId}`);
      return { url: publicUrl, name: file.name, size: file.size, mimeType: file.type };
    }

    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');

    const ext = file.name.split('.').pop() || 'bin';
    const uniqueName = generateSecureFileName(Date.now().toString(), ext);
    const path = `${workspaceId}/${uniqueName}`;

    const { error: uploadError } = await supabase.storage
      .from('chat-attachments')
      .upload(path, file, { contentType: file.type, upsert: false });

    if (uploadError) {
      console.error('Storage upload error:', uploadError);
      throw uploadError;
    }

    const { data: urlData } = supabase.storage
      .from('chat-attachments')
      .getPublicUrl(path);

    return { url: urlData.publicUrl, name: file.name, size: file.size, mimeType: file.type };
  },

  sendMessageWithAttachment: async (
    channelId: string,
    content: string,
    attachment: { url: string; name: string; size: number; mimeType: string },
    parentId?: string | null
  ): Promise<ChatMessage> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');

    const { data: { user } } = await supabase.auth.getUser();
    const { data: channel } = await supabase
      .from('chat_channels')
      .select('workspace_id, metadata')
      .eq('id', channelId)
      .single();

    let finalContent = content || '';
    const encryptionKey = (channel?.metadata as any)?.encryption_key;
    if (encryptionKey && finalContent) {
      finalContent = await encryptMessage(finalContent, encryptionKey);
    }

    const attachmentType = attachment.mimeType.startsWith('image/') ? 'image' : 'pdf';

    const { data, error } = await supabase
      .from('chat_messages')
      .insert([{
        workspace_id: channel?.workspace_id,
        channel_id: channelId,
        sender_id: user?.id,
        content: finalContent,
        message_type: 'attachment',
        metadata: { attachment: { ...attachment, attachmentType } },
        parent_id: parentId || null
      }])
      .select('*, sender:sender_id(id, full_name, email, avatar_url)')
      .single();

    if (error) {
      console.error('Error sending message with attachment:', error);
      throw error;
    }
    return data;
  },

  removeAttachmentFromMessage: async (messageId: string, currentMetadata: any = {}): Promise<void> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');
    
    // Delete file from storage bucket if it exists
    if (currentMetadata?.attachment?.url) {
      const attachmentUrl = currentMetadata.attachment.url;
      const urlMatches = attachmentUrl.match(/chat-attachments\/(.+)$/);
      
      if (urlMatches && urlMatches[1]) {
        await supabase.storage.from('chat-attachments').remove([urlMatches[1]]);
      } else {
        // Might be a cPanel upload
        const { storageService: storage } = await import('./storageService');
        if (storage.isCpanelDeleteConfigured()) {
          await storage.deleteFromCpanel(attachmentUrl);
        }
      }
    }

    // Create new metadata without the attachment
    const newMetadata = { ...currentMetadata };
    delete newMetadata.attachment;

    // We can't safely change the message_type back to text easily without breaking UI that depends on it,
    // but the attachment itself will be nullified.
    const { error } = await supabase
      .from('chat_messages')
      .update({
        metadata: newMetadata
      })
      .eq('id', messageId);

    if (error) {
      console.error('Error removing attachment:', error);
      throw error;
    }
  }
};
