import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { Workspace, CampaignMember, Task } from '../types';
import { decryptMessage, encryptMessage, generateEncryptionKey } from './encryptionService';
import {
  ChatProfileSummary,
  extractChatMentionTargets,
  extractNameFromProfile,
  resolvePrivateChannelPartnerName,
} from '../lib/chatDisplayHelpers';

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
  last_delivered_at?: string | null;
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
  /** Client-only: 'sending' = clock (uploading / waiting for internet), 'failed' = could not be sent. */
  _status?: 'sending' | 'failed';
}

function normalizePrivateChannel(channel: ChatChannel, userId?: string): ChatChannel {
  if (channel.channel_type !== 'private' || !userId) return channel;
  const participantIds = Array.isArray(channel.metadata?.dm_user_ids) ? channel.metadata.dm_user_ids : [];
  const partnerId = participantIds.find((participantId: string) => participantId !== userId);
  return partnerId
    ? { ...channel, metadata: { ...channel.metadata, dm_partner_id: partnerId } }
    : channel;
}

function extractChatAttachmentPath(attachment: any): string | null {
  if (typeof attachment?.storagePath === 'string' && attachment.storagePath) return attachment.storagePath;
  if (typeof attachment?.url !== 'string') return null;
  const match = attachment.url.match(/\/object\/(?:public|sign)\/chat-attachments\/([^?]+)/)
    || attachment.url.match(/chat-attachments\/([^?]+)/);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

async function resolveChatAttachment(message: ChatMessage): Promise<ChatMessage> {
  const attachment = message.metadata?.attachment;
  if (!attachment) return message;
  // Skip signing for cPanel / external URLs to save Supabase Storage API calls
  if (typeof attachment.url === 'string' && !attachment.url.includes('supabase.co') && !attachment.storagePath) {
    return message;
  }
  const storagePath = extractChatAttachmentPath(attachment);
  if (!storagePath || !supabase) return message;
  if (typeof attachment.url === 'string' && !attachment.url.includes('supabase.co')) {
    return message;
  }

  const { data, error } = await supabase.storage
    .from('chat-attachments')
    .createSignedUrl(storagePath, 60 * 60);
  if (error || !data?.signedUrl) return message;

  return {
    ...message,
    metadata: {
      ...message.metadata,
      attachment: { ...attachment, storagePath, url: data.signedUrl }
    }
  };
}

async function fetchWorkspaceDirectoryInternal(workspaceId: string): Promise<ChatProfileSummary[]> {
  if (!isSupabaseConfigured || !supabase || !workspaceId) return [];

  const { data: rpcData, error: rpcError } = await supabase.rpc('list_workspace_directory', {
    p_workspace_id: workspaceId,
  });

  if (!rpcError && Array.isArray(rpcData)) {
    return rpcData.map((row: any) => ({
      id: row.id,
      full_name: row.full_name,
      email: row.email,
      avatar_url: row.avatar_url,
    }));
  }

  const { data: membersData } = await supabase
    .from('workspace_members')
    .select('profiles:user_id(id, full_name, email, avatar_url)')
    .eq('workspace_id', workspaceId)
    .eq('status', 'active');

  return (membersData || []).map((m: any) => m.profiles).filter(Boolean);
}

interface DispatchChatNotificationParams {
  workspaceId?: string | null;
  channelId: string;
  channelName?: string | null;
  channelType?: string | null;
  isPrivate?: boolean | null;
  channelMetadata?: Record<string, any> | null;
  senderUser: { id?: string | null; email?: string | null; user_metadata?: Record<string, any> } | null;
  content: string;
  parentId?: string | null;
  attachmentName?: string | null;
}

async function dispatchChatNotifications({
  workspaceId,
  channelId,
  channelName,
  channelType,
  isPrivate,
  channelMetadata,
  senderUser,
  content,
  parentId,
  attachmentName,
}: DispatchChatNotificationParams): Promise<void> {
  if (!supabase || !workspaceId || !senderUser?.id) return;

  try {
    const trimmed = (content || '').trim();
    const previewBase = trimmed || (attachmentName ? `Mengirim lampiran: ${attachmentName}` : 'Mengirim pesan baru');
    const previewBody = previewBase.length > 90 ? `${previewBase.slice(0, 87)}...` : previewBase;
    const isDmOrPrivate = channelType === 'private' || Boolean(isPrivate);

    const [{ data: senderProfile }, channelMembersRes, directoryProfiles] = await Promise.all([
      supabase.from('profiles').select('id, full_name, email').eq('id', senderUser.id).maybeSingle(),
      supabase.from('chat_channel_members').select('user_id, muted, profiles:user_id(id, full_name, email, avatar_url)').eq('channel_id', channelId),
      fetchWorkspaceDirectoryInternal(workspaceId),
    ]);

    const senderName =
      extractNameFromProfile(senderProfile) ||
      extractNameFromProfile({
        full_name: senderUser.user_metadata?.full_name,
        email: senderUser.email,
      }) ||
      'Rekan tim';

    const channelMembers = (channelMembersRes.data || []) as Array<{
      user_id: string;
      muted?: boolean;
      profiles?: ChatProfileSummary | null;
    }>;

    // Merge directory + channel member profiles for mention matching
    const profileMap = new Map<string, ChatProfileSummary>();
    for (const p of directoryProfiles) {
      if (p?.id) profileMap.set(p.id, p);
    }
    for (const m of channelMembers) {
      if (m.user_id && m.profiles && !profileMap.has(m.user_id)) {
        profileMap.set(m.user_id, m.profiles);
      }
    }

    const notificationsToInsert: Array<{
      workspace_id: string;
      user_id: string;
      type: 'chat_mention' | 'chat_reply' | 'direct_message';
      title: string;
      body: string;
      entity_type: 'chat_channel';
      entity_id: string;
    }> = [];
    const notifiedUserIds = new Set<string>([senderUser.id]);

    // 1. @Mentions (highest priority)
    if (trimmed.includes('@')) {
      const mentioned = extractChatMentionTargets(trimmed, senderUser.id, Array.from(profileMap.values()));
      for (const target of mentioned) {
        if (!target.id || notifiedUserIds.has(target.id)) continue;
        notifiedUserIds.add(target.id);
        notificationsToInsert.push({
          workspace_id: workspaceId,
          user_id: target.id,
          type: 'chat_mention',
          title: isDmOrPrivate ? `${senderName} menyebut Anda` : `${senderName} menyebut Anda di #${channelName || 'chat'}`,
          body: previewBody,
          entity_type: 'chat_channel',
          entity_id: channelId,
        });
      }
    }

    // 2. Thread Reply recipient
    if (parentId) {
      const { data: parentMsg } = await supabase
        .from('chat_messages')
        .select('sender_id')
        .eq('id', parentId)
        .maybeSingle();

      const parentSenderId = parentMsg?.sender_id;
      if (parentSenderId && !notifiedUserIds.has(parentSenderId)) {
        notifiedUserIds.add(parentSenderId);
        notificationsToInsert.push({
          workspace_id: workspaceId,
          user_id: parentSenderId,
          type: 'chat_reply',
          title: isDmOrPrivate
            ? `${senderName} membalas pesan Anda`
            : `${senderName} membalas di #${channelName || 'chat'}`,
          body: previewBody,
          entity_type: 'chat_channel',
          entity_id: channelId,
        });
      }
    }

    // 3. Direct Message / Private Channel recipients
    if (isDmOrPrivate) {
      const privateRecipientIds = new Set<string>();
      for (const m of channelMembers) {
        if (m.user_id && !m.muted && m.user_id !== senderUser.id) {
          privateRecipientIds.add(m.user_id);
        }
      }
      if (Array.isArray(channelMetadata?.dm_user_ids)) {
        for (const id of channelMetadata.dm_user_ids) {
          if (typeof id === 'string' && id && id !== senderUser.id) {
            privateRecipientIds.add(id);
          }
        }
      }

      for (const recipientId of privateRecipientIds) {
        if (notifiedUserIds.has(recipientId)) continue;
        notifiedUserIds.add(recipientId);
        notificationsToInsert.push({
          workspace_id: workspaceId,
          user_id: recipientId,
          type: 'direct_message',
          title: `Pesan baru dari ${senderName}`,
          body: previewBody,
          entity_type: 'chat_channel',
          entity_id: channelId,
        });
      }
    }

    if (notificationsToInsert.length === 0) return;

    const { error: rpcError } = await supabase.rpc('create_chat_notifications', {
      p_workspace_id: workspaceId,
      p_channel_id: channelId,
      p_notifications: notificationsToInsert,
    });

    if (rpcError) {
      const { error: insertError } = await supabase.from('notifications').insert(notificationsToInsert);
      if (insertError) {
        console.error('Failed to insert chat notifications:', insertError);
      }
    }
  } catch (err) {
    console.error('Unexpected error dispatching chat notifications:', err);
  }
}

export const chatService = {
  listWorkspaceDirectory: fetchWorkspaceDirectoryInternal,
  resolveMessageAttachment: resolveChatAttachment,
  listChatChannels: async (workspaceId: string): Promise<ChatChannel[]> => {
    if (!isSupabaseConfigured || !supabase) return [];
    
    const { data: { user } } = await supabase.auth.getUser();
    
    const { data, error } = await supabase
      .from('chat_channels')
      .select('*, chat_channel_members(user_id, last_read_at)')
      .eq('workspace_id', workspaceId)
      .order('updated_at', { ascending: false });
    
    if (error) {
      console.error('Error fetching chat channels:', error);
      throw error;
    }
    
    if (!data) return [];
    
    const visibleChannels = data.filter((c: any) => {
      const isMember = c.chat_channel_members && c.chat_channel_members.some((m: any) => m.user_id === user?.id);
      
      // Always include if user is a member
      if (isMember) return true;
      
      // Include non-private workspace/campaign channels
      if (!c.is_private && (c.channel_type === 'workspace' || c.channel_type === 'campaign')) return true;
      
      return false;
    }).map((channel: ChatChannel) => normalizePrivateChannel(channel, user?.id));

    const privatePartners = new Set<string>();
    const deduped = visibleChannels.filter(channel => {
      if (channel.channel_type !== 'private') return true;
      const partnerId = channel.metadata?.dm_partner_id;
      if (!partnerId) return true;
      if (privatePartners.has(partnerId)) return false;
      privatePartners.add(partnerId);
      return true;
    });

    // Hydrate unread counts and latest message timestamp in one lightweight projection query
    if (deduped.length > 0 && user?.id) {
      const lastReadByChannel = new Map<string, string | null>();
      for (const ch of deduped as any[]) {
        const selfMember = (ch.chat_channel_members || []).find((m: any) => m.user_id === user.id);
        lastReadByChannel.set(ch.id, selfMember?.last_read_at || null);
      }
      const { data: recentMsgs } = await supabase
        .from('chat_messages')
        .select('channel_id, sender_id, created_at')
        .in('channel_id', deduped.map((c) => c.id))
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(300);

      if (recentMsgs && recentMsgs.length > 0) {
        const unreadMap = new Map<string, number>();
        const latestAtMap = new Map<string, string>();
        for (const m of recentMsgs) {
          if (!latestAtMap.has(m.channel_id)) {
            latestAtMap.set(m.channel_id, m.created_at);
          }
          if (m.sender_id && m.sender_id !== user.id) {
            const lastRead = lastReadByChannel.get(m.channel_id);
            if (!lastRead || new Date(m.created_at).getTime() > new Date(lastRead).getTime()) {
              unreadMap.set(m.channel_id, (unreadMap.get(m.channel_id) || 0) + 1);
            }
          }
        }
        for (const ch of deduped) {
          const latestAt = latestAtMap.get(ch.id);
          if (latestAt && (!ch.updated_at || new Date(latestAt).getTime() > new Date(ch.updated_at).getTime())) {
            ch.updated_at = latestAt;
          }
          ch.unreads = unreadMap.get(ch.id) || 0;
        }
        deduped.sort((a, b) => {
          const ta = new Date(a.updated_at || a.created_at || 0).getTime();
          const tb = new Date(b.updated_at || b.created_at || 0).getTime();
          return tb - ta;
        });
      }
    }

    return deduped;
  },

  getOrCreateCampaignChannel: async (workspaceId: string, campaignId: string, campaignName: string): Promise<ChatChannel> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase is not configured');
    
    // Import chatContextService lazily to avoid circular imports
    const { chatContextService } = await import('./chatContextService');
    return chatContextService.getOrCreateContextChannel('campaign', campaignId, workspaceId);
  },

  getChannel: async (channelId: string): Promise<ChatChannel | null> => {
    if (!isSupabaseConfigured || !supabase) return null;
    const { data: { user } } = await supabase.auth.getUser();
    const { data, error } = await supabase
      .from('chat_channels')
      .select('*')
      .eq('id', channelId)
      .maybeSingle();

    if (error) {
      console.error('Error fetching chat channel:', error);
      throw error;
    }
    return data ? normalizePrivateChannel(data, user?.id) : null;
  },

  createChannel: async (payload: Partial<ChatChannel>): Promise<ChatChannel> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase is not configured');
    
    const { data: { user } } = await supabase.auth.getUser();
    
    // Generate E2EE symmetric key for this channel
    const encryptionKey = await generateEncryptionKey();
    
    const channelData = {
      ...payload,
      created_by: user?.id,
      is_private: payload.is_private ?? false,
      channel_type: payload.channel_type || 'workspace',
      context_type: payload.context_type || (payload.campaign_id ? 'campaign' : (payload.team_id ? 'team' : null)),
      context_id: payload.context_id || payload.campaign_id || payload.team_id || null,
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
      const { error: memberError } = await supabase.from('chat_channel_members').insert([{
        workspace_id: data.workspace_id,
        channel_id: data.id,
        user_id: user.id,
        role: 'owner'
      }]);
      if (memberError) {
        // Avoid returning a channel the creator cannot subsequently open.
        await supabase.from('chat_channels').delete().eq('id', data.id);
        throw memberError;
      }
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

  /**
   * Newest messages first from the database, returned oldest -> newest.
   * `before` (a created_at value) pages backwards: only messages older than it are returned.
   */
  listMessages: async (
    channelId: string,
    options: { limit?: number; before?: string | null } = {},
  ): Promise<ChatMessage[]> => {
    if (!isSupabaseConfigured || !supabase) return [];
    let query = supabase
      .from('chat_messages')
      .select('*, sender:sender_id(id, full_name, email, avatar_url), chat_message_reactions(*, profile:user_id(id, full_name))')
      .eq('channel_id', channelId);
    if (options.before) query = query.lt('created_at', options.before);
    const { data, error } = await query
      .order('created_at', { ascending: false })
      .limit(options.limit ?? 120);

    if (error) {
      console.error('Error fetching chat messages:', error);
      throw error;
    }
    const chronological = [...(data || [])].reverse();
    return Promise.all(chronological.map((message: ChatMessage) => resolveChatAttachment(message)));
  },

  getMessageReactions: async (messageId: string): Promise<ChatMessageReaction[]> => {
    if (!isSupabaseConfigured || !supabase || !messageId) return [];
    const { data, error } = await supabase
      .from('chat_message_reactions')
      .select('*, profile:user_id(id, full_name)')
      .eq('message_id', messageId);
    if (error) return [];
    return (data || []) as ChatMessageReaction[];
  },

  sendMessage: async (channelId: string, content: string, metadata = {}, parentId?: string | null): Promise<ChatMessage> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase is not configured');
    
    const { data: { user } } = await supabase.auth.getUser();
    
    // Get channel info
    const { data: channel } = await supabase
      .from('chat_channels')
      .select('workspace_id, name, channel_type, is_private, metadata')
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

    if (data && channel) {
      await dispatchChatNotifications({
        workspaceId: channel.workspace_id,
        channelId,
        channelName: channel.name,
        channelType: channel.channel_type,
        isPrivate: channel.is_private,
        channelMetadata: channel.metadata,
        senderUser: user,
        content,
        parentId,
      });
    }

    return data;
  },

  getOrCreatePrivateChannel: async (workspaceId: string, targetUserId: string): Promise<ChatChannel> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase is not configured');
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    const encryptionKey = await generateEncryptionKey();
    const { data, error } = await supabase.rpc('get_or_create_private_channel', {
      p_workspace_id: workspaceId,
      p_target_user_id: targetUserId,
      p_encryption_key: encryptionKey
    });

    if (error) {
      const rpcUnavailable = error.code === 'PGRST202' || error.message?.toLowerCase().includes('get_or_create_private_channel');
      if (!rpcUnavailable) {
        console.error('Error creating private channel:', error);
        throw error;
      }

      const { data: membership } = await supabase
        .from('workspace_members')
        .select('role')
        .eq('workspace_id', workspaceId)
        .eq('user_id', user.id)
        .eq('status', 'active')
        .maybeSingle();

      if (!membership || !['owner', 'admin', 'editor'].includes(membership.role)) {
        throw new Error('Private chat needs the database migration 049_private_chat_membership_rpc.sql.');
      }

      const { data: existingChannel, error: existingChannelError } = await supabase
        .from('chat_channels')
        .select('*')
        .eq('workspace_id', workspaceId)
        .eq('channel_type', 'private')
        .contains('metadata', { dm_user_ids: [user.id, targetUserId] })
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();
      if (existingChannelError) throw existingChannelError;
      if (existingChannel) return normalizePrivateChannel(existingChannel, user.id);

      const [{ data: targetProfile }, { data: myProfile }] = await Promise.all([
        supabase.from('profiles').select('full_name').eq('id', targetUserId).maybeSingle(),
        supabase.from('profiles').select('full_name').eq('id', user.id).maybeSingle()
      ]);
      const targetName = targetProfile?.full_name || 'User';
      const myName = myProfile?.full_name || 'Me';
      const fallbackChannel = await chatService.createChannel({
        workspace_id: workspaceId,
        name: `${myName.split(' ')[0]} & ${targetName.split(' ')[0]}`,
        description: 'Direct message thread',
        channel_type: 'private',
        is_private: true,
        metadata: { dm_user_ids: [user.id, targetUserId], encryption_key: encryptionKey }
      });
      const { error: memberError } = await supabase.from('chat_channel_members').insert([{
        workspace_id: workspaceId,
        channel_id: fallbackChannel.id,
        user_id: targetUserId,
        role: 'member'
      }]);
      if (memberError) {
        console.error('Error adding private chat recipient:', memberError);
        throw new Error('Could not add the recipient to the private chat. Apply migration 049_private_chat_membership_rpc.sql.');
      }
      return normalizePrivateChannel(fallbackChannel, user.id);
    }

    const channel = (Array.isArray(data) ? data[0] : data) as ChatChannel | undefined;
    if (!channel) throw new Error('Private channel was not returned');
    return normalizePrivateChannel(channel, user.id);
  },

  subscribeToMyChannelMemberships: (workspaceId: string, userId: string, callback: () => void) => {
    if (!isSupabaseConfigured || !supabase) return null;
    const handleMembershipChange = (payload: any) => {
      if ((payload.new as any)?.workspace_id === workspaceId || (payload.old as any)?.workspace_id === workspaceId) {
        callback();
      }
    };
    return supabase
      .channel(`chat-memberships-${workspaceId}-${userId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'chat_channel_members', filter: `user_id=eq.${userId}` },
        handleMembershipChange
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'chat_channel_members', filter: `user_id=eq.${userId}` },
        handleMembershipChange
      )
      .subscribe();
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
    const { data: msg } = await supabase.from('chat_messages').select('workspace_id, metadata').eq('id', messageId).single();
    if (msg?.metadata?.attachment) {
      const storagePath = extractChatAttachmentPath(msg.metadata.attachment);
      if (storagePath) await supabase.storage.from('chat-attachments').remove([storagePath]);
      else if (msg.metadata.attachment.url) {
        const { storageService: storage } = await import('./storageService');
        await storage.deleteFromCpanel(msg.metadata.attachment.url, msg.workspace_id).catch(() => false);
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

    const { error } = await supabase.rpc('hide_chat_channel_history', {
      p_channel_id: channelId
    });
    if (error) throw error;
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

  /** Opening a chat: stamps last_read_at (blue ticks for the sender) and clears its inbox notifications. */
  markChannelAsRead: async (channelId: string): Promise<void> => {
    if (!isSupabaseConfigured || !supabase) return;
    const { error } = await supabase.rpc('chat_mark_read', { p_channel_id: channelId });
    if (error) console.warn('chat_mark_read failed:', error.message);
  },

  /** The app received a message: stamps last_delivered_at (two grey ticks for the sender). */
  markChannelDelivered: async (channelId?: string | null): Promise<void> => {
    if (!isSupabaseConfigured || !supabase) return;
    const { error } = await supabase.rpc('chat_mark_delivered', { p_channel_id: channelId ?? null });
    if (error) console.warn('chat_mark_delivered failed:', error.message);
  },

  /** Live read/delivery updates of the other members, so the sender's ticks change without reloading. */
  subscribeToChannelMembers: (channelId: string, callback: (member: ChatChannelMember) => void) => {
    if (!isSupabaseConfigured || !supabase) return null;
    return supabase
      .channel(`chat-members-${channelId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'chat_channel_members', filter: `channel_id=eq.${channelId}` },
        (payload) => callback(payload.new as ChatChannelMember),
      )
      .subscribe();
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
          if (
            ['chat_mention', 'direct_message', 'chat_reply'].includes(payload.new.type) &&
            payload.new.workspace_id === workspaceId
          ) {
            callback(payload.new);
          }
        }
      )
      .subscribe();

    return channel;
  },

  subscribeToAllWorkspaceMessages: (workspaceId: string, userId: string, callback: (message: any) => void) => {
    if (!isSupabaseConfigured || !supabase) return null;

    const profileCache = new Map<string, { id: string; full_name?: string; email?: string }>();
    const channelCache = new Map<string, { name?: string; channel_type?: string; metadata?: any }>();
    // Chats this user muted never notify. Loaded once; a failure just means nothing is treated as muted.
    const mutedChannelIds = new Set<string>();
    void Promise.resolve(
      supabase.from('chat_channel_members').select('channel_id').eq('user_id', userId).eq('muted', true),
    ).then(({ data }) => {
      for (const row of data || []) mutedChannelIds.add((row as any).channel_id);
    }).catch(() => {});

    // Listen to all new messages in the workspace where sender != currentUser
    const channel = supabase
      .channel(`workspace-messages-${workspaceId}-${userId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'chat_messages', filter: `workspace_id=eq.${workspaceId}` },
        async (payload) => {
          const newMsg = payload.new;
          if (newMsg.sender_id !== userId && newMsg.message_type !== 'system') {
            let senderProfile = newMsg.sender_id ? profileCache.get(newMsg.sender_id) || null : null;
            let channelDetails = newMsg.channel_id ? channelCache.get(newMsg.channel_id) || null : null;

            const queries: Promise<void>[] = [];
            if (!senderProfile && newMsg.sender_id) {
              queries.push(
                Promise.resolve(
                  supabase
                    .from('profiles')
                    .select('id, full_name, email')
                    .eq('id', newMsg.sender_id)
                    .maybeSingle()
                ).then(({ data }) => {
                  if (data) {
                    senderProfile = data;
                    profileCache.set(newMsg.sender_id, data);
                  }
                })
              );
            }
            if (!channelDetails && newMsg.channel_id) {
              queries.push(
                Promise.resolve(
                  supabase
                    .from('chat_channels')
                    .select('name, channel_type, metadata')
                    .eq('id', newMsg.channel_id)
                    .maybeSingle()
                ).then(({ data }) => {
                  if (data) {
                    channelDetails = data;
                    channelCache.set(newMsg.channel_id, data);
                  }
                })
              );
            }
            if (queries.length > 0) await Promise.all(queries);

            const resolvedSender =
              extractNameFromProfile(senderProfile) ||
              (channelDetails?.channel_type === 'private'
                ? resolvePrivateChannelPartnerName(channelDetails as any, { id: userId }, [])
                : null) ||
              'Rekan tim';

            // Direct chats are end-to-end encrypted with the channel key: decrypt for the notification preview.
            let previewText: string = newMsg.content || '';
            const encryptionKey = (channelDetails?.metadata as any)?.encryption_key;
            if (encryptionKey && previewText) {
              try {
                previewText = await decryptMessage(previewText, encryptionKey);
              } catch {
                previewText = '';
              }
            }

            callback({
              ...newMsg,
              sender_name: resolvedSender,
              channel_name: channelDetails?.name || 'chat',
              channel_type: channelDetails?.channel_type,
              preview_text: previewText,
              muted: mutedChannelIds.has(newMsg.channel_id),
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
      .select('workspace_id, name, channel_type, is_private, metadata')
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

    if (data && channel) {
      await dispatchChatNotifications({
        workspaceId: channel.workspace_id,
        channelId,
        channelName: channel.name || 'contextual chat',
        channelType: channel.channel_type,
        isPrivate: channel.is_private,
        channelMetadata: channel.metadata,
        senderUser: user,
        content,
      });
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
  uploadFileAttachment: async (
    file: File, 
    workspaceId: string, 
    channelId: string,
    onProgress?: (percent: number) => void
  ): Promise<{ url: string; storagePath?: string; name: string; size: number; mimeType: string }> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    const { storageService: storage } = await import('./storageService');
    const { url, storagePath } = await storage.uploadFile(file, workspaceId, `chat/${channelId}/${user.id}`, onProgress);
    return { url, storagePath, name: file.name, size: file.size, mimeType: file.type };
  },

  sendMessageWithAttachment: async (
    channelId: string,
    content: string,
    attachment: { url: string; storagePath?: string; name: string; size: number; mimeType: string },
    parentId?: string | null,
    extraMetadata: Record<string, unknown> = {},
  ): Promise<ChatMessage> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');

    const { data: { user } } = await supabase.auth.getUser();
    const { data: channel } = await supabase
      .from('chat_channels')
      .select('workspace_id, name, channel_type, is_private, metadata')
      .eq('id', channelId)
      .single();

    let finalContent = content || '';
    const encryptionKey = (channel?.metadata as any)?.encryption_key;
    if (encryptionKey && finalContent) {
      finalContent = await encryptMessage(finalContent, encryptionKey);
    }

    const mime = (attachment.mimeType || '').toLowerCase();
    const attachmentType = mime.startsWith('image/')
      ? 'image'
      : mime.startsWith('video/')
      ? 'video'
      : mime.startsWith('audio/')
      ? 'audio'
      : mime === 'application/pdf' || attachment.name?.toLowerCase().endsWith('.pdf')
      ? 'pdf'
      : 'file';

    const { data, error } = await supabase
      .from('chat_messages')
      .insert([{
        workspace_id: channel?.workspace_id,
        channel_id: channelId,
        sender_id: user?.id,
        content: finalContent,
        message_type: 'attachment',
        metadata: { ...extraMetadata, attachment: { ...attachment, attachmentType } },
        parent_id: parentId || null
      }])
      .select('*, sender:sender_id(id, full_name, email, avatar_url)')
      .single();

    if (error) {
      console.error('Error sending message with attachment:', error);
      if (attachment.storagePath) {
        await supabase.storage.from('chat-attachments').remove([attachment.storagePath]).catch(() => null);
      } else if (attachment.url && channel?.workspace_id) {
        const { storageService: storage } = await import('./storageService');
        await storage.deleteFromCpanel(attachment.url, channel.workspace_id).catch(() => false);
      }
      throw error;
    }

    if (data && channel) {
      await dispatchChatNotifications({
        workspaceId: channel.workspace_id,
        channelId,
        channelName: channel.name,
        channelType: channel.channel_type,
        isPrivate: channel.is_private,
        channelMetadata: channel.metadata,
        senderUser: user,
        content,
        parentId,
        attachmentName: attachment.name,
      });
    }

    return data;
  },

  removeAttachmentFromMessage: async (messageId: string, currentMetadata: any = {}, workspaceId?: string): Promise<void> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');
    
    // Delete file from storage bucket if it exists
    if (currentMetadata?.attachment) {
      const attachmentUrl = currentMetadata.attachment.url;
      const storagePath = extractChatAttachmentPath(currentMetadata.attachment);

      if (storagePath) {
        await supabase.storage.from('chat-attachments').remove([storagePath]);
      } else if (attachmentUrl) {
        let resolvedWorkspaceId = workspaceId;
        if (!resolvedWorkspaceId) {
          const { data: msgRow } = await supabase
            .from('chat_messages')
            .select('workspace_id')
            .eq('id', messageId)
            .maybeSingle();
          resolvedWorkspaceId = msgRow?.workspace_id || undefined;
        }
        const { storageService: storage } = await import('./storageService');
        if (storage.isCpanelDeleteConfigured()) {
          await storage.deleteFromCpanel(attachmentUrl, resolvedWorkspaceId).catch(() => false);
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
