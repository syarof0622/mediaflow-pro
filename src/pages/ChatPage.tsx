import { CustomSelect } from '../components/ui/CustomSelect';
import { useDemoStore } from '../store/demoStore';
import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import {
  getChatNotificationPermission,
  requestChatNotificationPermission,
  type ChatNotificationPermission,
} from '../lib/chatNotifier';
import { useAppStore } from '../store/appStore';
import { 
  MessageSquare, MessageSquarePlus, Plus, Trash2, Edit2, Send, Users, Info, 
  Hash, Briefcase, Shield, Lock, Volume2, VolumeX, LogOut, 
  Loader2, X, Smile, Bell, AlertCircle, RefreshCw, ChevronRight, CornerUpLeft, ArrowLeft,
  Calendar, Video, MapPin, Clock, Check, CheckCheck, CheckCircle, XCircle, HelpCircle, AlertTriangle, ExternalLink,
  Paperclip, FileText, Image, Download, ZoomIn, Menu, EyeOff, Search, Pin, SlidersHorizontal,
  PanelLeftClose, PanelLeftOpen, Copy, Forward, Star, Link2, ChevronDown, CheckSquare
} from 'lucide-react';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { chatService, ChatChannel, ChatChannelMember, ChatMessage } from '../services/chatService';
import { AttachmentBubble } from '../components/chat/ChatAttachmentBubble';
import { EntityCard } from '../components/chat/ChatEntityCard';
import { WhatsAppChatRow } from '../components/chat/WhatsAppChatRow';
import { ChatMessageContextMenu, MessageContextMenuState } from '../components/chat/ChatMessageContextMenu';
import { safeDifferenceInSeconds, safeFormat } from '../components/chat/chatDateHelpers';
import {
  formatChannelWhatsAppTitle,
  formatChatDateDivider,
  formatWhatsAppTimestamp,
  getChannelSubtitle,
  resolveChatSenderName,
  resolveDmPartnerProfile,
  resolvePrivateChannelPartnerName,
} from '../lib/chatDisplayHelpers';
import { decryptMessage } from '../services/encryptionService';
import { ChatForwardModal } from '../components/chat/ChatForwardModal';
import { ChatMessageInfoModal } from '../components/chat/ChatMessageInfoModal';
import {
  computeReceipts,
  describeLink,
  extractFirstUrl,
  formatMessagesForCopy,
  getReplySnippet,
  getTickState,
  getFileKind,
  FILE_KIND_TILE,
  isNetworkError,
  loadIds,
  pinnedKey,
  starredKey,
  toggleId,
} from '../components/chat/chatMessageFeatures';
import { campaignService } from '../services/campaignService';
import { teamService } from '../services/teamService';
import { chatContextService } from '../services/chatContextService';
import { meetingService } from '../services/meetingService';
import { mediaProgramService } from '../services/mediaProgramService';
import { taskService } from '../services/taskService';
import { notificationService } from '../services/notificationService';
import { showToast } from '../lib/toast';
import { PageHeader } from '../components/layout/PageShell';
import { SkeletonBlock } from '../components/layout/LoadingSkeleton';
import { ChatMessagesSkeleton } from '../components/layout/PageSkeletons';
import { format, formatDistanceToNow, parseISO, differenceInSeconds } from 'date-fns';
import { getInitials } from '../lib/utils';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

/** Messages loaded when a chat opens and per scroll-up page; older history loads on demand. */
const CHAT_PAGE_SIZE = 30;

export const ChatPage = ({ isWidget = false }: { isWidget?: boolean }) => {
  const [searchParams, setSearchParamsOriginal] = useSearchParams();
  const navigate = useNavigate();
  const { workspace: authWorkspace, profile, session, workspaceRole } = useAuthStore();
  const currentUserId = session?.user?.id || profile?.id || null;
  const { currentWorkspace: mockWorkspace } = useDemoStore();
  const activeWorkspace = (isSupabaseConfigured ? authWorkspace : mockWorkspace);

  const [widgetChannelId, setWidgetChannelId] = useState<string>('');
  const currentChannelId = isWidget ? widgetChannelId : (searchParams.get('channel') || '');
  // loadChannels runs from long-lived callbacks (realtime membership events): it must read the channel that is open NOW.
  const openChannelIdRef = useRef(currentChannelId);
  openChannelIdRef.current = currentChannelId;

  const setSearchParams = (params: any, opts?: any) => {
    if (isWidget) {
      setWidgetChannelId(params?.channel || '');
    } else {
      setSearchParamsOriginal(params, opts);
    }
  };

  // Data State
  const [channels, setChannels] = useState<ChatChannel[]>([]);
  const [activeChannel, setActiveChannel] = useState<ChatChannel | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [channelMembers, setChannelMembers] = useState<ChatChannelMember[]>([]);
  const [workspaceProfiles, setWorkspaceProfiles] = useState<any[]>([]);
  const activeChannelRef = useRef<ChatChannel | null>(null);
  const messagesRef = useRef<ChatMessage[]>([]);
  const channelMembersRef = useRef<ChatChannelMember[]>([]);
  const workspaceProfilesRef = useRef<any[]>([]);
  useEffect(() => { activeChannelRef.current = activeChannel; }, [activeChannel]);
  useEffect(() => { messagesRef.current = messages; }, [messages]);
  useEffect(() => { channelMembersRef.current = channelMembers; }, [channelMembers]);
  useEffect(() => { workspaceProfilesRef.current = workspaceProfiles; }, [workspaceProfiles]);
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [teams, setTeams] = useState<any[]>([]);

  // UI State
  const [isLoadingChannels, setIsLoadingChannels] = useState(true);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showDetailsPanel, setShowDetailsPanel] = useState(false);
  const [messageInput, setMessageInput] = useState('');
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editInput, setEditInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isChatListCollapsed, setIsChatListCollapsed] = useState<boolean>(() => {
    if (isWidget) return false;
    try {
      return localStorage.getItem('mfp:chat_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const toggleChatListCollapsed = () => {
    setIsChatListCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('mfp:chat_sidebar_collapsed', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };
  const showCompactDesktopRail = !isWidget && isChatListCollapsed;

  // Create Channel Form State
  const [newChannelName, setNewChannelName] = useState('');
  const [newChannelDesc, setNewChannelDesc] = useState('');
  const [newChannelType, setNewChannelType] = useState<'workspace' | 'campaign' | 'team' | 'private'>('workspace');
  const [newChannelCampaignId, setNewChannelCampaignId] = useState('');
  const [newChannelTeamId, setNewChannelTeamId] = useState('');
  const [newChannelIsPrivate, setNewChannelIsPrivate] = useState(false);
  const [isCreatingChannel, setIsCreatingChannel] = useState(false);

  // Add Member State
  const [selectedUserIdToAdd, setSelectedUserIdToAdd] = useState('');
  const [isAddingMember, setIsAddingMember] = useState(false);

  // References for scrolling & instant per-channel cache
  const channelCacheRef = useRef<
    Map<
      string,
      {
        channel: ChatChannel;
        messages: ChatMessage[];
        members: ChatChannelMember[];
        hasMore: boolean;
      }
    >
  >(new Map());
  const messagesContentRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const shouldStickToBottomRef = useRef<boolean>(true);
  const isInitialScrollingRef = useRef<boolean>(true);
  const realtimeSubRef = useRef<any>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messageInputRef = useRef<HTMLInputElement>(null);

  // File Attachment States
  const [pendingFile, setPendingFile] = useState<{ file: File; previewUrl: string; type: 'image' | 'file' } | null>(null);
  // Lightbox state for image preview
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const isAdmin = workspaceRole === 'owner' || workspaceRole === 'admin';

  // Collapsible Categories state for hierarchy
  const [collapsedCampaigns, setCollapsedCampaigns] = useState<Record<string, boolean>>({});
  const [collapsedTeams, setCollapsedTeams] = useState<Record<string, boolean>>({});

  // Mentions & WhatsApp List Filter State
  const [mentionQuery, setMentionQuery] = useState('');
  const [showMentionDropdown, setShowMentionDropdown] = useState(false);
  const [mentionSearch, setMentionSearch] = useState('');
  const [privateChatSearch, setPrivateChatSearch] = useState('');
  const [chatFilter, setChatFilter] = useState<'all' | 'unread' | 'direct' | 'groups'>('all');
  const [showContextBar, setShowContextBar] = useState(false);
  const [showNewDmModal, setShowNewDmModal] = useState(false);
  const [activeMentionIndex, setActiveMentionIndex] = useState(0);

  // Contextual Chat States
  const [selectedContextType, setSelectedContextType] = useState<string>('workspace');
  const [selectedEntityId, setSelectedEntityId] = useState<string>('');
  const [programs, setPrograms] = useState<any[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);

  // Attachment States
  const [showAttachModal, setShowAttachModal] = useState(false);
  const [attachType, setAttachType] = useState<'campaign' | 'media_program' | 'task'>('campaign');
  const [attachEntityId, setAttachEntityId] = useState('');
  const [attachedEntity, setAttachedEntity] = useState<{ type: string; id: string; title: string } | null>(null);

  // Meeting Scheduling States
  const [showMeetingModal, setShowMeetingModal] = useState(false);

  // Typing works right away: the message box is focused when a chat opens (and after a message is sent),
  // and a key pressed while nothing is focused goes into it. Skipped on touch devices so the on-screen
  // keyboard does not pop up by itself.
  const anyChatModalOpen = showCreateModal || showNewDmModal || showAttachModal || showMeetingModal;
  useEffect(() => {
    if (!activeChannel || anyChatModalOpen) return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches) return;
    const t = window.setTimeout(() => messageInputRef.current?.focus(), 60);
    return () => window.clearTimeout(t);
  }, [activeChannel?.id, anyChatModalOpen]);

  useEffect(() => {
    if (!activeChannel || anyChatModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      if (e.key.length !== 1) return; // printable characters only (no arrows, Tab, Escape, ...)
      if (document.querySelector('[role="dialog"]')) return; // an image preview or modal is open
      const el = document.activeElement as HTMLElement | null;
      if (el && el !== document.body) {
        if (el.matches('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return;
        if (e.key === ' ' && el.matches('button, a, summary, [role="button"]')) return; // keep Space = click
      }
      const input = messageInputRef.current;
      if (!input || input.disabled) return;
      input.focus(); // the typed character then lands in the box
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [activeChannel?.id, anyChatModalOpen]);

  // Older history loads only when the user scrolls near the top of the conversation.
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const messagesScrollRef = useRef<HTMLDivElement>(null);
  const scrollRestoreRef = useRef<{ height: number; top: number } | null>(null);
  const loadingOlderRef = useRef(false);

  const loadOlderMessages = async () => {
    const channelId = activeChannelRef.current?.id;
    const oldest = messages[0]?.created_at;
    if (!channelId || !oldest || loadingOlderRef.current || !hasMoreMessages) return;
    loadingOlderRef.current = true; // state updates are async; the ref stops a second scroll event from refetching
    setIsLoadingOlder(true);
    try {
      const older = await chatService.listMessages(channelId, { limit: CHAT_PAGE_SIZE, before: oldest });
      if (activeChannelRef.current?.id !== channelId) return; // switched chats meanwhile
      setHasMoreMessages(older.length >= CHAT_PAGE_SIZE);
      if (older.length === 0) return;
      const key = (activeChannelRef.current?.metadata as any)?.encryption_key;
      const readable = key
        ? await Promise.all(older.map(async (m) => ({ ...m, content: await decryptMessage(m.content, key) })))
        : older;
      const el = messagesScrollRef.current;
      scrollRestoreRef.current = el ? { height: el.scrollHeight, top: el.scrollTop } : null;
      setMessages((prev) => {
        const seen = new Set(prev.map((m) => m.id));
        return [...readable.filter((m) => !seen.has(m.id)), ...prev];
      });
    } catch (err) {
      console.error('Error loading earlier messages:', err);
    } finally {
      loadingOlderRef.current = false;
      setIsLoadingOlder(false);
    }
  };

  // Keep the reader where they were after older messages are added above.
  useLayoutEffect(() => {
    const restore = scrollRestoreRef.current;
    const el = messagesScrollRef.current;
    if (!restore || !el) return;
    el.scrollTop = el.scrollHeight - restore.height + restore.top;
    scrollRestoreRef.current = null;
  }, [messages]);

  // If the newest page does not fill the screen there is nothing to scroll: fetch the next page.
  useEffect(() => {
    const el = messagesScrollRef.current;
    if (!el || isLoadingMessages || isLoadingOlder || !hasMoreMessages) return;
    if (el.scrollHeight <= el.clientHeight + 40) void loadOlderMessages();
  }, [messages.length, hasMoreMessages, isLoadingMessages, isLoadingOlder]);

  // ── WhatsApp-style message tools: star, pin, forward, info, select ──
  const myUserId = currentUserId || '';
  const [starredIds, setStarredIds] = useState<string[]>([]);
  const [pinnedIds, setPinnedIds] = useState<string[]>([]);
  const [pinCursor, setPinCursor] = useState(0);
  const [forwardMessages, setForwardMessages] = useState<ChatMessage[] | null>(null);
  const [isForwarding, setIsForwarding] = useState(false);
  const [infoMessage, setInfoMessage] = useState<ChatMessage | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  useEffect(() => {
    setStarredIds(myUserId ? loadIds(starredKey(myUserId)) : []);
  }, [myUserId]);
  useEffect(() => {
    setPinnedIds(myUserId && currentChannelId ? loadIds(pinnedKey(myUserId, currentChannelId)) : []);
    setPinCursor(0);
    setSelectMode(false);
    setSelectedIds([]);
  }, [myUserId, currentChannelId]);

  const handleToggleStar = (msg: ChatMessage) => {
    if (!myUserId) return;
    const next = toggleId(starredKey(myUserId), msg.id);
    setStarredIds(next);
    showToast.success(next.includes(msg.id) ? 'Pesan diberi bintang' : 'Bintang dihapus');
  };

  const handleTogglePin = (msg: ChatMessage) => {
    if (!myUserId || !currentChannelId) return;
    const next = toggleId(pinnedKey(myUserId, currentChannelId), msg.id);
    setPinnedIds(next);
    setPinCursor(Math.max(0, next.length - 1));
    showToast.success(next.includes(msg.id) ? 'Pesan disematkan (hanya terlihat oleh Anda)' : 'Sematan dilepas');
  };

  const toggleSelected = (id: string) =>
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((v) => v !== id) : [...prev, id]));

  const startSelect = (msg: ChatMessage) => {
    setSelectMode(true);
    setSelectedIds([msg.id]);
  };

  const exitSelect = () => {
    setSelectMode(false);
    setSelectedIds([]);
  };

  const selectedMessages = () => messages.filter((m) => selectedIds.includes(m.id) && !m.deleted_at);

  const handleCopyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast.success('Disalin');
    } catch {
      showToast.error('Gagal menyalin');
    }
  };

  const handleCopySelected = async () => {
    const picked = selectedMessages().map((m) => ({ ...m, _sender: getMessageSenderName(m) }));
    if (picked.length === 0) return;
    await handleCopyText(formatMessagesForCopy(picked));
    exitSelect();
  };

  const handleDeleteSelectedForMe = async () => {
    const picked = selectedMessages();
    if (picked.length === 0) return;
    try {
      await Promise.all(picked.map((m) => chatService.deleteMessageForMe(m.id, m.metadata)));
      const ids = new Set(picked.map((m) => m.id));
      setMessages((prev) =>
        prev.map((m) => (ids.has(m.id) ? { ...m, metadata: { ...m.metadata, deleted_for: [...(m.metadata?.deleted_for || []), myUserId] } } : m)),
      );
      showToast.success(`${picked.length} pesan disembunyikan untuk Anda`);
      exitSelect();
    } catch (err: any) {
      showToast.error(err?.message || 'Gagal menghapus pesan');
    }
  };

  const handleForward = async (channelIds: string[]) => {
    const list = [...(forwardMessages || [])].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
    if (list.length === 0 || channelIds.length === 0) return;
    setIsForwarding(true);
    let sent = 0;
    let failed = 0;
    for (const channelId of channelIds) {
      for (const m of list) {
        try {
          const att = m.metadata?.attachment;
          if (m.message_type === 'attachment' && att) {
            // Only the link is copied (no storagePath): removing the forward never deletes the original file.
            await chatService.sendMessageWithAttachment(
              channelId,
              m.content || '',
              { url: att.url, name: att.name, size: att.size, mimeType: att.mimeType },
              null,
              { forwarded: true },
            );
          } else {
            await chatService.sendMessage(channelId, m.content, { forwarded: true });
          }
          sent += 1;
        } catch (err) {
          console.error('Forward failed:', err);
          failed += 1;
        }
      }
    }
    setIsForwarding(false);
    setForwardMessages(null);
    if (selectMode) exitSelect();
    if (failed === 0) showToast.success(`Diteruskan ke ${channelIds.length} chat`);
    else showToast.error(`${sent} terkirim, ${failed} gagal diteruskan`);
  };

  useEffect(() => {
    if (!selectMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('[role="dialog"]')) exitSelect();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [selectMode]);

  const forwardTargets = () =>
    channels
      .filter((c) => !!c.id)
      .map((c) => ({
        id: c.id,
        title: getChannelDisplayTitle(c),
        subtitle: c.id === currentChannelId ? 'Chat ini' : c.channel_type === 'private' ? 'Pesan langsung' : 'Grup',
      }));

  const messageById = (id: string) => messages.find((m) => m.id === id) || null;
  const livePinned = pinnedIds.map(messageById).filter((m): m is ChatMessage => !!m && !m.deleted_at);
  const otherMembersForReceipts = channelMembers as any[];
  const [isSchedulingMeeting, setIsSchedulingMeeting] = useState(false);
  const [meetingTitle, setMeetingTitle] = useState('');
  const [meetingDesc, setMeetingDesc] = useState('');
  const [meetingAgenda, setMeetingAgenda] = useState('');
  const [meetingDate, setMeetingDate] = useState('');
  const [meetingStartTime, setMeetingStartTime] = useState('');
  const [meetingEndTime, setMeetingEndTime] = useState('');
  const [meetingTimezone, setMeetingTimezone] = useState('Asia/Jakarta');
  const [meetingContextType, setMeetingContextType] = useState('workspace');
  const [meetingContextId, setMeetingContextId] = useState('');
  const [meetingParticipants, setMeetingParticipants] = useState<string[]>([]);
  const [meetingUrl, setMeetingUrl] = useState('');
  const [meetingLocation, setMeetingLocation] = useState('');

  // Custom Chat States
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; channel: any } | null>(null);
  const [messageContextMenu, setMessageContextMenu] = useState<MessageContextMenuState | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const [isClearChatModalOpen, setIsClearChatModalOpen] = useState(false);
  const [genericConfirm, setGenericConfirm] = useState<{
    open: boolean;
    title: string;
    description: string;
    confirmLabel: string;
    onConfirm: () => void;
  }>({
    open: false,
    title: '',
    description: '',
    confirmLabel: '',
    onConfirm: () => {}
  });
  const [clearedChats, setClearedChats] = useState<Record<string, string>>(() => {
    try { return JSON.parse(localStorage.getItem('clearedChats') || '{}'); } catch { return {}; }
  });
  const [pinnedChannels, setPinnedChannels] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('pinnedChannels') || '[]'); } catch { return []; }
  });
  const [hiddenChannels, setHiddenChannels] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('hiddenChannels') || '[]'); } catch { return []; }
  });


  const toggleCampaignCollapse = (camId: string) => {
    setCollapsedCampaigns(prev => ({ ...prev, [camId]: !prev[camId] }));
  };

  const toggleTeamCollapse = (teamId: string) => {
    setCollapsedTeams(prev => ({ ...prev, [teamId]: !prev[teamId] }));
  };

  const handleInputChange = (val: string) => {
    setMessageInput(val);
    const lastWord = val.split(/\s+/).pop() || '';
    if (lastWord.startsWith('@')) {
      const query = lastWord.slice(1);
      setMentionQuery(query);
      setShowMentionDropdown(true);
      setActiveMentionIndex(0);
    } else {
      setShowMentionDropdown(false);
    }
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showMentionDropdown) return;

    const extendedProfiles = [{ id: 'all', full_name: 'all' }, ...workspaceProfiles];
    const filtered = extendedProfiles.filter(p => 
      p.full_name?.toLowerCase().includes(mentionQuery.toLowerCase())
    );

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveMentionIndex(prev => (prev + 1) % Math.max(1, filtered.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveMentionIndex(prev => (prev - 1 + filtered.length) % Math.max(1, filtered.length));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filtered[activeMentionIndex]) {
        selectMention(filtered[activeMentionIndex]);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setShowMentionDropdown(false);
    }
  };

  const selectMention = (profileItem: any) => {
    const lastIndex = messageInput.lastIndexOf('@');
    if (lastIndex !== -1) {
      const baseText = messageInput.slice(0, lastIndex);
      const newText = `${baseText}@${profileItem.full_name} `;
      setMessageInput(newText);
    }
    setShowMentionDropdown(false);
  };

  // Quick Messaging State for Clickable Mentions
  const [selectedMemberForMsg, setSelectedMemberForMsg] = useState<any | null>(null);
  const [messageText, setMessageText] = useState('');
  const [messageType, setMessageType] = useState<'direct_message' | 'mention'>('direct_message');
  const [isSendingMsg, setIsSendingMsg] = useState(false);

  // Message Reply Thread State
  const [replyingToMessage, setReplyingToMessage] = useState<ChatMessage | null>(null);

  // File Upload Progress State

  const handleOpenDirectMessage = async (targetUserId: string) => {
    if (!activeWorkspace?.id) return;
    try {
      const channel = await chatService.getOrCreatePrivateChannel(activeWorkspace.id, targetUserId);
      await loadChannels();
      setSearchParams({ channel: channel.id });
    } catch (err) {
      console.error('Failed to open private chat:', err);
      showToast.error(err instanceof Error ? err.message : 'Could not open private chat.');
    }
  };

  const handleSendMessageToUser = async () => {
    if (!selectedMemberForMsg || !messageText.trim() || !activeWorkspace?.id) return;
    setIsSendingMsg(true);
    try {
      const payload = {
        workspace_id: activeWorkspace.id,
        user_id: selectedMemberForMsg.id,
        type: messageType,
        title: messageType === 'mention' 
          ? `You were mentioned by ${profile?.full_name || 'a teammate'}`
          : `New message from ${profile?.full_name || 'a teammate'}`,
        body: messageText,
        entity_type: 'workspace',
        entity_id: activeWorkspace.id
      };
      
      await notificationService.createNotification(payload);
      showToast.success(
        messageType === 'mention' 
          ? `Mention sent to ${selectedMemberForMsg.full_name || 'User'} successfully!`
          : `Direct message sent to ${selectedMemberForMsg.full_name || 'User'} successfully!`
      );
      setSelectedMemberForMsg(null);
      setMessageText('');
    } catch (err: any) {
      console.error(err);
      showToast.error(`Failed to send message: ${err?.message || err}`);
    } finally {
      setIsSendingMsg(false);
    }
  };

  // Helper: parse **bold** in a plain text segment
  const parseBold = (text: string, baseKey: string): React.ReactNode[] => {
    const result: React.ReactNode[] = [];
    const boldRx = /\*\*(.+?)\*\*/g;
    let idx = 0;
    let m;
    while ((m = boldRx.exec(text)) !== null) {
      if (m.index > idx) result.push(text.substring(idx, m.index));
      result.push(<strong key={`${baseKey}-b${m.index}`}>{m[1]}</strong>);
      idx = m.index + m[0].length;
    }
    if (idx < text.length) result.push(text.substring(idx));
    return result.length ? result : [text];
  };

  const renderMessageContent = (content: string, isOwn = false) => {
    if (!content) return '';

    const hasMentions = content.includes('@');
    const hasBold = content.includes('**');

    // No special syntax — return plain string
    if (!hasMentions && !hasBold) return content;

    // Bold only — skip expensive mention logic
    if (!hasMentions && hasBold) {
      return parseBold(content, 'root');
    }

    const extendedProfiles = [{ id: 'all', full_name: 'all' }, ...workspaceProfiles];
    const sortedProfiles = [...extendedProfiles].sort((a, b) =>
      (b.full_name || '').length - (a.full_name || '').length
    );
    const escapedNames = sortedProfiles
      .map(p => p.full_name ? p.full_name.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&') : '')
      .filter(Boolean);

    if (escapedNames.length === 0) {
      return hasBold ? parseBold(content, 'root') : content;
    }

    const parts: React.ReactNode[] = [];
    let currentIndex = 0;
    const regex = new RegExp(`@(${escapedNames.join('|')})\\b`, 'gi');
    let match;

    while ((match = regex.exec(content)) !== null) {
      const matchIndex = match.index;
      const matchedName = match[1];

      if (matchIndex > currentIndex) {
        const segment = content.substring(currentIndex, matchIndex);
        parts.push(...parseBold(segment, `seg-${currentIndex}`));
      }

      const matchedProfile = sortedProfiles.find(p =>
        p.full_name?.toLowerCase() === matchedName.toLowerCase()
      );

      if (matchedProfile) {
        if (matchedProfile.id === 'all') {
          parts.push(
            <span
              key={matchIndex}
              className={isOwn
                ? 'font-bold text-[#7C6AF2] dark:text-indigo-300'
                : 'font-bold text-[#7C6AF2] dark:text-indigo-300'
              }
            >
              @{matchedProfile.full_name}
            </span>
          );
        } else {
          parts.push(
            <span
              key={matchIndex}
              onClick={() => handleOpenDirectMessage(matchedProfile.id)}
              className={isOwn
                ? 'font-bold text-[#7C6AF2] dark:text-indigo-300 underline cursor-pointer hover:opacity-80'
                : 'font-bold text-[#7C6AF2] dark:text-indigo-300 cursor-pointer hover:underline'
              }
            >
              @{matchedProfile.full_name}
            </span>
          );
        }
      } else {
        parts.push(`@${matchedName}`);
      }

      currentIndex = matchIndex + match[0].length;
    }

    if (currentIndex < content.length) {
      parts.push(...parseBold(content.substring(currentIndex), `tail-${currentIndex}`));
    }

    return parts;
  };

  // Load basic lists
  useEffect(() => {
    if (!activeWorkspace?.id) return;
    const fetchAuxiliary = async () => {
      try {
        const [cList, tList, pList, tskList] = await Promise.all([
          campaignService.listCampaigns(activeWorkspace.id),
          teamService.listTeams(activeWorkspace.id),
          mediaProgramService.listPrograms(activeWorkspace.id),
          taskService.listTasks(activeWorkspace.id)
        ]);
        setCampaigns(cList || []);
        setTeams(tList || []);
        setPrograms(pList || []);
        setTasks(tskList || []);

        if (isSupabaseConfigured) {
          const directoryProfiles = await chatService.listWorkspaceDirectory(activeWorkspace.id);
          if (directoryProfiles.length > 0) {
            setWorkspaceProfiles(directoryProfiles);
          }
        }
      } catch (err) {
        console.error('Error loading aux lists:', err);
      }
    };
    fetchAuxiliary();
  }, [activeWorkspace?.id]);

  // Handle URL Query Params for Context/Meetings
  useEffect(() => {
    const handleQueryParams = async () => {
      if (!activeWorkspace?.id) return;
      const contextType = searchParams.get('context');
      const contextId = searchParams.get('id');
      const meetingId = searchParams.get('meeting');

      if (contextType && contextId) {
        setIsLoadingMessages(true);
        try {
          const chan = await chatContextService.getOrCreateContextChannel(contextType, contextId, activeWorkspace.id);
          if (chan && chan.id !== currentChannelId) {
            setSearchParams({ channel: chan.id }, { replace: true });
          }
        } catch (err) {
          console.error("Failed to load context channel from query params:", err);
          showToast.error("You do not have access to this chat context.");
        } finally {
          setIsLoadingMessages(false);
        }
      } else if (meetingId) {
        setIsLoadingMessages(true);
        try {
          const meeting = await meetingService.getMeeting(meetingId);
          if (meeting && meeting.channel_id) {
            if (meeting.channel_id !== currentChannelId) {
              setSearchParams({ channel: meeting.channel_id }, { replace: true });
            }
          } else {
            showToast.error("Meeting context not found or access denied.");
          }
        } catch (err) {
          console.error("Failed to load meeting context from query params:", err);
        } finally {
          setIsLoadingMessages(false);
        }
      }
    };
    handleQueryParams();
  }, [searchParams, activeWorkspace?.id, currentChannelId]);

  // Load Channels
  const loadChannels = async (options?: { silent?: boolean }) => {
    if (!activeWorkspace?.id) return;
    const shouldShowSkeleton = !options?.silent && channels.length === 0;
    if (shouldShowSkeleton) setIsLoadingChannels(true);
    setError(null);
    try {
      const data = await chatService.listChatChannels(activeWorkspace.id);
      
      // Filter out manually hidden channels
      const hiddenLocal = (() => {
        try { return JSON.parse(localStorage.getItem('hiddenChannels') || '[]'); } catch { return []; }
      })();
      const visibleChannels = (data || []).filter(c => !hiddenLocal.includes(c.id));
      
      setChannels(visibleChannels);

      // If no channels exist, check if we should auto-create general channel
      if ((!data || data.length === 0) && isAdmin) {
        const generalChan = await chatService.createChannel({
          workspace_id: activeWorkspace.id,
          name: 'general',
          description: 'Company-wide discussion and announcements',
          channel_type: 'workspace',
          is_private: false
        });
        setChannels([generalChan]);
        if (!isWidget) {
          setSearchParams({ channel: generalChan.id });
        }
      } else if (data && data.length > 0 && !openChannelIdRef.current && !isWidget) {
        // Auto-select first channel on full page desktop view; widget starts cleanly on WhatsApp Chat List
        setSearchParams({ channel: data[0].id });
      }
    } catch (err: any) {
      console.error(err);
      setError('Failed to load chat channels.');
    } finally {
      setIsLoadingChannels(false);
    }
  };

  useEffect(() => {
    loadChannels();
  }, [activeWorkspace?.id]);

  useEffect(() => {
    if (!activeWorkspace?.id || !profile?.id) return;
    const subscription = chatService.subscribeToMyChannelMemberships(
      activeWorkspace.id,
      profile.id,
      () => void loadChannels({ silent: true })
    );
    return () => {
      void subscription?.unsubscribe();
    };
  }, [activeWorkspace?.id, profile?.id]);

  // Load messages & members for the active channel
  useEffect(() => {
    // Reset per-channel draft/composer states so replies, edits, and pending files never leak across channels
    setReplyingToMessage(null);
    setEditingMessageId(null);
    setEditInput('');
    setAttachedEntity(null);
    setPendingFile((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });

    if (!currentChannelId) {
      setActiveChannel(null);
      setMessages([]);
      setChannelMembers([]);
      return;
    }

    let cancelled = false;

    const cached = channelCacheRef.current.get(currentChannelId);
    const knownChannel = cached?.channel || channels.find((c) => c.id === currentChannelId) || null;
    if (knownChannel) {
      setActiveChannel(knownChannel);
    }
    if (cached) {
      setMessages(cached.messages);
      setChannelMembers(cached.members);
      setHasMoreMessages(cached.hasMore);
      shouldStickToBottomRef.current = true;
      isInitialScrollingRef.current = true;
      setIsLoadingMessages(false);
    }

    const loadChannelData = async () => {
      if (!cached) setIsLoadingMessages(true);
      try {
        const [chan, msgList, memList] = await Promise.all([
          chatService.getChannel(currentChannelId),
          chatService.listMessages(currentChannelId, { limit: CHAT_PAGE_SIZE }),
          chatService.listChannelMembers(currentChannelId)
        ]);
        if (cancelled) return;

        if (chan) {
          setActiveChannel(chan);
          
          let finalMsgs = msgList || [];
          const encryptionKey = (chan.metadata as any)?.encryption_key;
          if (encryptionKey && finalMsgs.length > 0) {
            finalMsgs = await Promise.all(finalMsgs.map(async (msg) => ({
              ...msg,
              content: await decryptMessage(msg.content, encryptionKey)
            })));
          }
          if (cancelled) return;
          
          const hasMore = (msgList || []).length >= CHAT_PAGE_SIZE;
          setMessages(finalMsgs);
          setHasMoreMessages(hasMore);
          setChannelMembers(memList || []);
          channelCacheRef.current.set(currentChannelId, {
            channel: chan,
            messages: finalMsgs,
            members: memList || [],
            hasMore,
          });
          const memberProfiles = (memList || []).map((m) => m.profiles).filter(Boolean);
          if (memberProfiles.length > 0) {
            setWorkspaceProfiles((prev) => {
              const seen = new Set(prev.map((p) => p.id));
              const additions = memberProfiles.filter((mp) => mp && !seen.has(mp.id));
              return additions.length > 0 ? [...prev, ...additions] : prev;
            });
          }
          chatService.markChannelAsRead(currentChannelId);
          setChannels((prev) => prev.map((c) => (c.id === currentChannelId ? { ...c, unreads: 0 } : c)));
        }
      } catch (err) {
        if (!cancelled) console.error('Error loading channel data:', err);
      } finally {
        if (!cancelled) {
          if (!cached) {
            shouldStickToBottomRef.current = true;
            isInitialScrollingRef.current = true;
          }
          setIsLoadingMessages(false);
        }
      }
    };

    loadChannelData();

    // Setup Realtime Subscription
    if (realtimeSubRef.current) {
      realtimeSubRef.current.unsubscribe();
    }

    const handleRealtimeMessage = async (payload: any) => {
      if (cancelled) return;
      if (payload.table === 'chat_messages') {
        if (payload.eventType === 'INSERT') {
          let senderInfo: any =
            channelMembersRef.current.find((m) => m.user_id === payload.new.sender_id)?.profiles ||
            workspaceProfilesRef.current.find((p) => p.id === payload.new.sender_id) ||
            null;
          if (!senderInfo && payload.new.sender_id && isSupabaseConfigured && supabase) {
            const { data: profileObj } = await supabase
              .from('profiles')
              .select('id, full_name, email, avatar_url')
              .eq('id', payload.new.sender_id)
              .maybeSingle();
            senderInfo = profileObj || null;
          }
          if (cancelled) return;
          
          let finalContent = payload.new.content;
          const currentChan = activeChannelRef.current?.id === currentChannelId
            ? activeChannelRef.current
            : await chatService.getChannel(currentChannelId);
          if (cancelled) return;
          const encryptionKey = (currentChan?.metadata as any)?.encryption_key;
          if (encryptionKey) {
            finalContent = await decryptMessage(finalContent, encryptionKey);
          }

          let formattedMessage: ChatMessage = {
            ...payload.new,
            content: finalContent,
            sender: senderInfo,
            chat_message_reactions: []
          };
          if (formattedMessage.metadata?.attachment) {
            formattedMessage = await chatService.resolveMessageAttachment(formattedMessage);
          }
          if (cancelled) return;

          setMessages(prev => {
            if (prev.some(m => m.id === formattedMessage.id)) return prev;
            return [...prev, formattedMessage];
          });
          if (shouldStickToBottomRef.current) {
            window.requestAnimationFrame(() => scrollToBottom('smooth'));
          }
          // You are looking at this chat: the message counts as read right away (blue ticks for the sender).
          if (
            payload.new.sender_id !== useAuthStore.getState().profile?.id &&
            document.visibilityState === 'visible'
          ) {
            void chatService.markChannelAsRead(currentChannelId);
          }
        } else if (payload.eventType === 'UPDATE') {
          let finalContent = payload.new.content;
          const currentChan = activeChannelRef.current?.id === currentChannelId
            ? activeChannelRef.current
            : await chatService.getChannel(currentChannelId);
          if (cancelled) return;
          const encryptionKey = (currentChan?.metadata as any)?.encryption_key;
          if (encryptionKey) {
            finalContent = await decryptMessage(finalContent, encryptionKey);
          }
          if (cancelled) return;
          // Safely merge only the relevant fields (including deleted_at) without destroying nested sender/reactions
          setMessages(prev => prev.map(m => m.id === payload.new.id ? {
            ...m,
            content: finalContent,
            edited_at: payload.new.edited_at,
            deleted_at: payload.new.deleted_at,
            metadata: payload.new.metadata
          } : m));
        } else if (payload.eventType === 'DELETE') {
          setMessages(prev => prev.filter(m => m.id !== payload.old.id));
        }
      } else if (payload.table === 'chat_message_reactions') {
        // Only query the single message whose reactions changed (skip unrelated channels & avoid 500-msg refetch)
        const targetMsgId = String(payload.new?.message_id || payload.old?.message_id || '');
        if (!targetMsgId || !messagesRef.current.some((m) => m.id === targetMsgId)) {
          return;
        }
        try {
          const freshReactions = await chatService.getMessageReactions(targetMsgId);
          if (cancelled) return;
          setMessages((prev) =>
            prev.map((m) => (m.id === targetMsgId ? { ...m, chat_message_reactions: freshReactions } : m))
          );
        } catch (err) {
          console.error(err);
        }
      }
    };

    realtimeSubRef.current = chatService.subscribeToChannelMessages(currentChannelId, handleRealtimeMessage);

    // The other members' read/delivered stamps drive the tick marks on your own messages.
    const membersSub = chatService.subscribeToChannelMembers(currentChannelId, (member) => {
      if (cancelled) return;
      setChannelMembers((prev) =>
        prev.map((m) =>
          m.user_id === member.user_id
            ? { ...m, last_read_at: member.last_read_at, last_delivered_at: member.last_delivered_at }
            : m,
        ),
      );
    });

    // Coming back to this tab means everything received meanwhile has now been seen.
    const markReadWhenVisible = () => {
      if (document.visibilityState === 'visible') void chatService.markChannelAsRead(currentChannelId);
    };
    document.addEventListener('visibilitychange', markReadWhenVisible);
    window.addEventListener('focus', markReadWhenVisible);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', markReadWhenVisible);
      window.removeEventListener('focus', markReadWhenVisible);
      membersSub?.unsubscribe();
      if (realtimeSubRef.current) {
        realtimeSubRef.current.unsubscribe();
      }
    };
  }, [currentChannelId]);

  const scrollToBottom = (behavior: 'auto' | 'smooth' = 'auto') => {
    const el = messagesScrollRef.current;
    if (el) {
      if (behavior === 'smooth') {
        el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
      } else {
        el.scrollTop = el.scrollHeight;
      }
      return;
    }
    messagesEndRef.current?.scrollIntoView({ behavior });
  };

  useEffect(() => {
    if (!currentChannelId || !activeChannel || activeChannel.id !== currentChannelId || isLoadingMessages) return;
    channelCacheRef.current.set(currentChannelId, {
      channel: activeChannel,
      messages,
      members: channelMembers,
      hasMore: hasMoreMessages,
    });
  }, [currentChannelId, activeChannel, messages, channelMembers, hasMoreMessages, isLoadingMessages]);

  useEffect(() => {
    shouldStickToBottomRef.current = true;
    isInitialScrollingRef.current = true;
  }, [currentChannelId]);

  useLayoutEffect(() => {
    if (isLoadingMessages || messages.length === 0 || !isInitialScrollingRef.current) return;
    scrollToBottom('auto');
    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      scrollToBottom('auto');
      raf2 = window.requestAnimationFrame(() => {
        if (shouldStickToBottomRef.current) {
          scrollToBottom('auto');
        }
        isInitialScrollingRef.current = false;
      });
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
    };
  }, [currentChannelId, isLoadingMessages, messages.length]);

  useEffect(() => {
    const contentEl = messagesContentRef.current;
    if (!contentEl || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (shouldStickToBottomRef.current && !scrollRestoreRef.current && !loadingOlderRef.current) {
        scrollToBottom('auto');
      }
    });
    observer.observe(contentEl);
    return () => observer.disconnect();
  }, [currentChannelId, isLoadingMessages]);

  const handleCreateChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChannelName.trim() || !activeWorkspace?.id) return;

    setIsCreatingChannel(true);
    try {
      const payload: Partial<ChatChannel> = {
        workspace_id: activeWorkspace.id,
        name: newChannelName.toLowerCase().replace(/\s+/g, '-'),
        description: newChannelDesc,
        channel_type: newChannelType,
        is_private: newChannelIsPrivate,
        campaign_id: newChannelType === 'campaign' ? newChannelCampaignId || null : null,
        team_id: newChannelType === 'team' ? newChannelTeamId || null : null
      };

      const result = await chatService.createChannel(payload);
      showToast.success(`Channel #${result.name} created successfully.`);
      setShowCreateModal(false);
      setNewChannelName('');
      setNewChannelDesc('');
      setNewChannelCampaignId('');
      setNewChannelTeamId('');
      setNewChannelIsPrivate(false);
      
      // Reload channels list & select new channel
      await loadChannels();
      setSearchParams({ channel: result.id });
    } catch (err: any) {
      console.error(err);
      showToast.error(err.message || 'Failed to create channel.');
    } finally {
      setIsCreatingChannel(false);
    }
  };

  const handleOpenContextChat = async () => {
    if (!activeWorkspace?.id) return;
    if (selectedContextType === 'workspace') {
      const general = channels.find(c => c.name === 'general');
      if (general) {
        setSearchParams({ channel: general.id });
      }
    } else {
      if (!selectedEntityId) {
        showToast.error("Please select an item.");
        return;
      }
      try {
        const chan = await chatContextService.getOrCreateContextChannel(selectedContextType, selectedEntityId, activeWorkspace.id);
        setSearchParams({ channel: chan.id });
        showToast.success(`Opened context chat: #${chan.name}`);
      } catch (err) {
        console.error(err);
        showToast.error("Failed to open context chat. You might not have access.");
      }
    }
  };

  const handleCreateMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!meetingTitle.trim() || !meetingDate || !meetingStartTime || !meetingEndTime || !activeWorkspace?.id) {
      showToast.error("Please fill in all required fields.");
      return;
    }

    const startISO = `${meetingDate}T${meetingStartTime}:00`;
    const endISO = `${meetingDate}T${meetingEndTime}:00`;

    if (new Date(endISO) <= new Date(startISO)) {
      showToast.error("End time must be after start time.");
      return;
    }

    setIsSchedulingMeeting(true);
    try {
      const meetingPayload = {
        workspace_id: activeWorkspace.id,
        campaign_id: meetingContextType === 'campaign' ? meetingContextId || null : null,
        media_program_id: meetingContextType === 'media_program' ? meetingContextId || null : null,
        task_id: meetingContextType === 'task' ? meetingContextId || null : null,
        channel_id: currentChannelId || null,
        title: meetingTitle.trim(),
        description: meetingDesc.trim() || null,
        agenda: meetingAgenda.trim() || null,
        start_time: new Date(startISO).toISOString(),
        end_time: new Date(endISO).toISOString(),
        timezone: meetingTimezone,
        meeting_url: meetingUrl.trim() || null,
        location: meetingLocation.trim() || null
      };

      const meeting = await meetingService.createMeeting(meetingPayload);

      // Add participants
      for (const userId of meetingParticipants) {
        if (userId !== currentUserId) {
          await meetingService.addMeetingParticipant(meeting.id, userId);
        }
      }

      // Create notifications
      await meetingService.createMeetingNotifications(meeting.id);

      // Send context message with meeting card
      const msgContent = `Scheduled a meeting: **${meeting.title}**`;
      const contextType = activeChannel?.context_type || 'workspace';
      const contextId = activeChannel?.context_id || activeChannel?.id;
      
      const sentMsg = await chatService.sendContextMessage(
        currentChannelId,
        msgContent,
        contextType,
        contextId,
        { type: 'meeting', id: meeting.id }
      );

      // Link meeting to message context
      await chatContextService.linkEntityToMessage(sentMsg.id, 'meeting', meeting.id);

      setMessages(prev => {
        if (prev.some(m => m.id === sentMsg.id)) return prev;
        return [...prev, sentMsg];
      });

      showToast.success("Meeting scheduled successfully!");
      setShowMeetingModal(false);
      
      // Reset fields
      setMeetingTitle('');
      setMeetingDesc('');
      setMeetingAgenda('');
      setMeetingDate('');
      setMeetingStartTime('');
      setMeetingEndTime('');
      setMeetingParticipants([]);
      setMeetingUrl('');
      setMeetingLocation('');
      
      shouldStickToBottomRef.current = true;
      window.requestAnimationFrame(() => scrollToBottom('smooth'));
    } catch (err: any) {
      console.error(err);
      showToast.error(err.message || "Failed to schedule meeting.");
    } finally {
      setIsSchedulingMeeting(false);
    }
  };

  // ---- Sending (optimistic, WhatsApp style) -------------------------------------------------------------
  // The message appears at once with a clock; the network work happens in the background. While offline it
  // waits in the outbox and is retried when the connection returns. A real server error marks it as failed.
  type OutboxItem = {
    tempId: string;
    channelId: string;
    workspaceId: string;
    kind: 'text' | 'file' | 'entity';
    content: string;
    parentId: string | null;
    file?: File;
    blobUrl?: string;
    entity?: { type: string; id: string };
    contextType?: string;
    contextId?: string;
  };
  const [notifPermission, setNotifPermission] = useState<ChatNotificationPermission>(() => getChatNotificationPermission());
  const [notifBannerDismissed, setNotifBannerDismissed] = useState(
    () => typeof localStorage !== 'undefined' && localStorage.getItem('mfp:chat:notif-banner-dismissed') === '1',
  );
  const outboxRef = useRef<OutboxItem[]>([]);
  const failedRef = useRef<Map<string, OutboxItem>>(new Map());
  const flushingRef = useRef(false);
  const currentChannelIdRef = useRef(currentChannelId);
  useEffect(() => { currentChannelIdRef.current = currentChannelId; }, [currentChannelId]);

  const deliverOutboxItem = async (item: OutboxItem): Promise<ChatMessage> => {
    if (item.kind === 'file' && item.file) {
      const meta = await chatService.uploadFileAttachment(item.file, item.workspaceId, item.channelId);
      return chatService.sendMessageWithAttachment(item.channelId, item.content, meta, item.parentId);
    }
    if (item.kind === 'entity' && item.entity) {
      const sent = await chatService.sendContextMessage(
        item.channelId, item.content, item.contextType || 'workspace', item.contextId || item.channelId, item.entity,
      );
      await chatContextService.linkEntityToMessage(sent.id, item.entity.type, item.entity.id);
      return sent;
    }
    return chatService.sendMessage(item.channelId, item.content, {}, item.parentId);
  };

  const applySentMessage = (item: OutboxItem, real: ChatMessage) => {
    if (item.blobUrl) {
      const url = item.blobUrl;
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    }
    if (currentChannelIdRef.current !== item.channelId) return;
    setMessages((prev) => {
      const temp = prev.find((m) => m.id === item.tempId);
      const withoutTemp = prev.filter((m) => m.id !== item.tempId);
      // Plaintext goes back into the message so encrypted chats do not flash ciphertext.
      const merged: ChatMessage = { ...real, content: item.content, sender: real.sender ?? temp?.sender ?? null };
      if (withoutTemp.some((m) => m.id === real.id)) {
        return withoutTemp.map((m) => (m.id === real.id ? { ...m, content: item.content } : m));
      }
      const at = prev.findIndex((m) => m.id === item.tempId);
      if (at === -1) return [...withoutTemp, merged];
      const next = [...withoutTemp];
      next.splice(Math.min(at, next.length), 0, merged);
      return next;
    });
  };

  const markOutboxFailed = (item: OutboxItem, err: unknown) => {
    console.error('Chat send failed:', err);
    failedRef.current.set(item.tempId, item);
    setMessages((prev) => prev.map((m) => (m.id === item.tempId ? { ...m, _status: 'failed' } : m)));
    const detail = err instanceof Error ? err.message : '';
    showToast.error(detail ? `Pesan gagal terkirim: ${detail}` : 'Pesan gagal terkirim.');
  };

  const flushOutbox = async () => {
    if (flushingRef.current) return;
    flushingRef.current = true;
    try {
      while (outboxRef.current.length > 0) {
        const item = outboxRef.current[0];
        try {
          const real = await deliverOutboxItem(item);
          outboxRef.current.shift();
          applySentMessage(item, real);
        } catch (err) {
          if (isNetworkError(err)) break; // keep the clock, try again when the connection is back
          outboxRef.current.shift();
          markOutboxFailed(item, err);
        }
      }
    } finally {
      flushingRef.current = false;
    }
  };
  const flushOutboxRef = useRef(flushOutbox);
  flushOutboxRef.current = flushOutbox;

  useEffect(() => {
    const retry = () => void flushOutboxRef.current();
    window.addEventListener('online', retry);
    const timer = window.setInterval(() => {
      if (outboxRef.current.length > 0 && navigator.onLine !== false) retry();
    }, 8000);
    return () => {
      window.removeEventListener('online', retry);
      window.clearInterval(timer);
    };
  }, []);

  const retryFailedMessage = (tempId: string) => {
    const item = failedRef.current.get(tempId);
    if (!item) return;
    failedRef.current.delete(tempId);
    outboxRef.current.push(item);
    setMessages((prev) => prev.map((m) => (m.id === tempId ? { ...m, _status: 'sending' } : m)));
    void flushOutbox();
  };

  const discardFailedMessage = (tempId: string) => {
    const item = failedRef.current.get(tempId);
    if (item?.blobUrl) URL.revokeObjectURL(item.blobUrl);
    failedRef.current.delete(tempId);
    setMessages((prev) => prev.filter((m) => m.id !== tempId));
  };

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    const content = messageInput.trim();
    const file = pendingFile;
    if (!content && !file && !attachedEntity) return;
    if (!currentChannelId || !activeWorkspace?.id) return;

    const tempId = `tmp-${typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Date.now() + Math.random().toString(16).slice(2)}`;
    const parentId = replyingToMessage?.id || null;
    const item: OutboxItem = {
      tempId,
      channelId: currentChannelId,
      workspaceId: activeWorkspace.id,
      kind: file ? 'file' : attachedEntity ? 'entity' : 'text',
      content,
      parentId,
      file: file?.file,
      blobUrl: file?.previewUrl,
      entity: !file && attachedEntity ? { type: attachedEntity.type, id: attachedEntity.id } : undefined,
      contextType: activeChannel?.context_type || 'workspace',
      contextId: activeChannel?.context_id || activeChannel?.id,
    };

    const me = workspaceProfiles.find((p) => p.id === currentUserId) || profile;
    const tempMessage: ChatMessage = {
      id: tempId,
      workspace_id: activeWorkspace.id,
      channel_id: currentChannelId,
      sender_id: currentUserId,
      content,
      message_type: file ? 'attachment' : 'text',
      metadata: file
        ? {
            attachment: {
              url: file.previewUrl,
              name: file.file.name,
              size: file.file.size,
              mimeType: file.file.type,
              attachmentType: file.type === 'image' ? 'image' : 'file',
            },
          }
        : {},
      created_at: new Date().toISOString(),
      parent_id: parentId,
      sender: me ? ({ id: me.id, full_name: (me as any).full_name, email: (me as any).email, avatar_url: (me as any).avatar_url } as any) : null,
      chat_message_reactions: [],
      _status: 'sending',
    };

    setMessages((prev) => [...prev, tempMessage]);
    // The composer is free again immediately, so the next message can be typed while this one is sent.
    setMessageInput('');
    setPendingFile(null);
    setReplyingToMessage(null);
    setAttachedEntity(null);
    shouldStickToBottomRef.current = true;
    window.requestAnimationFrame(() => scrollToBottom('smooth'));

    outboxRef.current.push(item);
    void flushOutbox();
  };

  const handleEditMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMessageId || !editInput.trim()) return;

    // Enforce 3-minute edit window
    const originalMsg = messages.find(m => m.id === editingMessageId);
    if (originalMsg) {
      const elapsed = safeDifferenceInSeconds(originalMsg.created_at);
      if (elapsed >= 3 * 60) {
        showToast.error('You can only edit messages within 3 minutes of sending.');
        return;
      }
    }

    try {
      const updatedMsg = await chatService.editMessage(editingMessageId, editInput);
      setMessages(prev => prev.map(m => m.id === updatedMsg.id ? { ...updatedMsg, content: editInput } : m));
      setEditingMessageId(null);
      setEditInput('');
    } catch (err) {
      console.error(err);
      showToast.error('Failed to edit message.');
    }
  };

  const handleDeleteMessageForMe = async (msg: any) => {
    try {
      await chatService.deleteMessageForMe(msg.id, msg.metadata);
      setMessages(prev => prev.map(m => m.id === msg.id ? { ...m, metadata: { ...m.metadata, deleted_for: [...(m.metadata?.deleted_for || []), currentUserId || profile?.id] } } : m));
      showToast.success('Message hidden for you');
    } catch (err: any) {
      console.error(err);
      showToast.error(err.message || 'Failed to hide message');
    }
  };

  const handleRemoveAttachment = async (msg: any) => {
    setGenericConfirm({
      open: true,
      title: 'Remove Attachment',
      description: 'Remove attachment from this message?',
      confirmLabel: 'Remove',
      onConfirm: async () => {
        try {
          await chatService.removeAttachmentFromMessage(msg.id, msg.metadata, msg.workspace_id || activeWorkspace?.id);
          setMessages(prev => prev.map(m => m.id === msg.id ? { ...m, metadata: { ...m.metadata, attachment: undefined } } : m));
          showToast.success('Attachment removed successfully');
        } catch (err: any) {
          console.error(err);
          showToast.error(err.message || 'Failed to remove attachment');
        } finally {
          setGenericConfirm(prev => ({ ...prev, open: false }));
        }
      }
    });
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    // Reset so same file can be re-selected
    e.target.value = '';

    const isImage = file.type.startsWith('image/');
    if (file.size > 20 * 1024 * 1024) {
      showToast.error('Maximum file size is 20 MB.');
      return;
    }
    const previewUrl = URL.createObjectURL(file);
    setPendingFile((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return { file, previewUrl, type: isImage ? 'image' : 'file' };
    });
    // The file dialog hands focus back to the paperclip button, where Enter would open the dialog again.
    // Put the cursor in the message box so Enter sends the file straight away (not on touch devices).
    if (!window.matchMedia?.('(pointer: coarse)').matches) {
      window.setTimeout(() => messageInputRef.current?.focus(), 0);
    }
  };

  const handleClearChat = async () => {
    if (!currentChannelId) return;
    setIsClearChatModalOpen(true);
  };

  const confirmClearChat = async () => {
    if (!currentChannelId) return;
    const newCleared = { ...clearedChats, [currentChannelId]: new Date().toISOString() };
    setClearedChats(newCleared);
    localStorage.setItem('clearedChats', JSON.stringify(newCleared));
    setMessages([]);
    setIsClearChatModalOpen(false);
    try {
      await chatService.clearChatHistory(currentChannelId);
    } catch {
      // Keep local clear state if server RPC is unavailable
    }
    showToast.success('Chat history cleared for you.');
  };

  const handleDeleteMessage = async (messageId: string) => {
    try {
      const deletedMsg = await chatService.deleteMessage(messageId);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? {
                ...m,
                content: 'This message was deleted.',
                deleted_at: deletedMsg?.deleted_at || new Date().toISOString(),
                metadata: { deleted: true },
              }
            : m
        )
      );
      showToast.success('Message deleted.');
    } catch (err) {
      console.error(err);
      showToast.error('Failed to delete message.');
    }
  };

  useEffect(() => {
    if (!contextMenu && !messageContextMenu) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setContextMenu(null);
        setMessageContextMenu(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [contextMenu, messageContextMenu]);

  const openMessageContextMenuAt = (
    clientX: number,
    clientY: number,
    msg: ChatMessage,
    isOwn: boolean,
    canEdit: boolean,
    editSecondsLeft: number
  ) => {
    if (msg._status) return; // still sending / failed: nothing to act on yet
    const menuWidth = 228;
    const menuHeight = isOwn ? 470 : 400;
    const clampedX = Math.max(12, Math.min(clientX, window.innerWidth - menuWidth - 12));
    const clampedY = Math.max(12, Math.min(clientY, window.innerHeight - menuHeight - 12));
    setContextMenu(null);
    setMessageContextMenu({
      x: clampedX,
      y: clampedY,
      msg,
      isOwn,
      canEdit,
      editSecondsLeft,
    });
  };

  const handleMessageContextMenu = (
    e: React.MouseEvent,
    msg: ChatMessage,
    isOwn: boolean,
    canEdit: boolean,
    editSecondsLeft: number
  ) => {
    if (selectMode || msg.deleted_at || editingMessageId === msg.id) return;
    e.preventDefault();
    e.stopPropagation();
    openMessageContextMenuAt(e.clientX, e.clientY, msg, isOwn, canEdit, editSecondsLeft);
  };

  const handleMessageTouchStart = (
    e: React.TouchEvent,
    msg: ChatMessage,
    isOwn: boolean,
    canEdit: boolean,
    editSecondsLeft: number
  ) => {
    if (selectMode || msg.deleted_at || editingMessageId === msg.id) return;
    const touch = e.touches[0];
    if (!touch) return;
    const { clientX, clientY } = touch;
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
    }
    longPressTimerRef.current = window.setTimeout(() => {
      openMessageContextMenuAt(clientX, clientY, msg, isOwn, canEdit, editSecondsLeft);
      longPressTimerRef.current = null;
    }, 500);
  };

  const cancelMessageLongPress = () => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleAddReaction = async (messageId: string, emoji: string) => {
    try {
      // Check if user already added this emoji to this message
      const msg = messages.find(m => m.id === messageId);
      const userReaction = msg?.chat_message_reactions?.find(r => r.user_id === profile?.id && r.emoji === emoji);
      
      if (userReaction) {
        await chatService.removeReaction(messageId, emoji);
      } else {
        await chatService.addReaction(messageId, emoji);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentChannelId || !selectedUserIdToAdd) return;

    setIsAddingMember(true);
    try {
      await chatService.addChannelMember(currentChannelId, selectedUserIdToAdd);
      showToast.success('Member added to channel.');
      setSelectedUserIdToAdd('');
      
      // Refresh members list
      const mems = await chatService.listChannelMembers(currentChannelId);
      setChannelMembers(mems || []);
    } catch (err: any) {
      console.error(err);
      showToast.error(err.message || 'Failed to add member.');
    } finally {
      setIsAddingMember(false);
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    try {
      await chatService.removeChannelMember(memberId);
      showToast.success('Member removed from channel.');
      setChannelMembers(prev => prev.filter(m => m.id !== memberId));
    } catch (err) {
      console.error(err);
      showToast.error('Failed to remove member.');
    }
  };

  const handleLeaveChannel = async () => {
    if (!currentChannelId || !profile?.id) return;
    const self = channelMembers.find(m => m.user_id === profile.id);
    if (!self) return;

    try {
      await chatService.removeChannelMember(self.id);
      showToast.success('You left the channel.');
      setShowDetailsPanel(false);
      
      // Reload channels list
      await loadChannels();
    } catch (err) {
      console.error(err);
      showToast.error('Failed to leave channel.');
    }
  };

  // Group channels by type
  const workspaceChans = channels.filter(c => c.channel_type === 'workspace');
  const campaignChans = channels.filter(c => c.channel_type === 'campaign');
  const teamChans = channels.filter(c => c.channel_type === 'team');
  const privateChans = channels.filter(c => c.channel_type === 'private');

  // Group campaign channels by campaign
  const campaignChannelsGrouped = campaigns.map(cam => {
    const chans = campaignChans.filter(c => c.campaign_id === cam.id);
    return {
      campaignName: cam.name,
      campaignId: cam.id,
      channels: chans
    };
  }).filter(g => g.channels.length > 0);

  const otherCampaignChans = campaignChans.filter(c => 
    !campaigns.some(cam => cam.id === c.campaign_id)
  );

  // Group team channels by team
  const teamChannelsGrouped = teams.map(t => {
    const chans = teamChans.filter(c => c.team_id === t.id);
    return {
      teamName: t.name,
      teamId: t.id,
      color: t.color || '#6366f1',
      channels: chans
    };
  }).filter(g => g.channels.length > 0);

  const otherTeamChans = teamChans.filter(c => 
    !teams.some(t => t.id === c.team_id)
  );

  const currentViewerProfile = profile || (session?.user ? {
    id: session.user.id,
    full_name: session.user.user_metadata?.full_name,
    email: session.user.email,
  } : null);

  const SENDER_COLORS = ['#C2255C', '#7C6AF2', '#0B8A6B', '#D9730D', '#1C7ED6', '#9C36B5'];
  const senderColor = (id?: string | null) => {
    let h = 0;
    for (const ch of id || '') h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return SENDER_COLORS[h % SENDER_COLORS.length];
  };

  const scrollToMessage = (id: string) =>
    document.getElementById(`msg-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });

  const openMenuFromButton = (
    e: React.MouseEvent,
    msg: ChatMessage,
    isOwn: boolean,
    canEdit: boolean,
    editSecondsLeft: number,
  ) => {
    e.stopPropagation();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    openMessageContextMenuAt(isOwn ? r.right - 228 : r.left, r.bottom + 4, msg, isOwn, canEdit, editSecondsLeft);
  };

  /** Quoted message inside a reply: coloured bar, sender, two-line snippet; tap jumps to the original. */
  const renderQuote = (parent: ChatMessage) => {
    const mine = parent.sender_id === currentUserId;
    const color = mine ? '#06A884' : senderColor(parent.sender_id);
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          scrollToMessage(parent.id);
        }}
        className="mb-1.5 w-full text-left rounded-md bg-black/[0.06] dark:bg-black/25 overflow-hidden flex cursor-pointer"
      >
        <span className="w-1 shrink-0" style={{ background: color }} />
        <span className="px-2.5 py-1.5 min-w-0 flex flex-col">
          <span className="text-[12px] font-semibold truncate" style={{ color }}>
            {mine ? 'Anda' : getMessageSenderName(parent)}
          </span>
          <span className="text-[12.5px] text-[#54656F] dark:text-slate-300 line-clamp-2 break-words">{getReplySnippet(parent)}</span>
        </span>
      </button>
    );
  };

  /** Link card for the first URL of a message (label and host only: no page is fetched). */
  const renderLinkCard = (msg: ChatMessage) => {
    const url = extractFirstUrl(msg.content);
    const d = url ? describeLink(url) : null;
    if (!d) return null;
    return (
      <a
        href={d.url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
        className="mb-1.5 flex items-center gap-2.5 rounded-lg bg-black/[0.06] dark:bg-black/25 px-3 py-2.5 hover:bg-black/10 transition-colors"
      >
        <Link2 size={16} className="shrink-0 text-[#54656F] dark:text-slate-300" />
        <span className="min-w-0">
          <span className="block text-[13px] font-semibold text-[#111B21] dark:text-white truncate">{d.label}</span>
          <span className="block text-[11.5px] text-[#54656F] dark:text-slate-400 truncate">{d.host}</span>
        </span>
      </a>
    );
  };

  /** Hover affordances: reaction + forward buttons beside the bubble, chevron inside it. */
  const renderSideTools = (msg: ChatMessage, isOwn: boolean, canEdit: boolean, editSecondsLeft: number) => (
    <div
      className={`absolute top-1 ${isOwn ? 'right-full mr-2' : 'left-full ml-2'} hidden sm:flex items-center gap-1.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity z-10`}
    >
      <button
        type="button"
        aria-label="Beri reaksi"
        onClick={(e) => openMenuFromButton(e, msg, isOwn, canEdit, editSecondsLeft)}
        className="w-8 h-8 rounded-full bg-white/95 dark:bg-slate-800 border border-black/5 dark:border-white/10 shadow-sm flex items-center justify-center text-[#54656F] dark:text-slate-300 hover:bg-white cursor-pointer"
      >
        <Smile size={17} />
      </button>
      <button
        type="button"
        aria-label="Teruskan pesan"
        onClick={(e) => {
          e.stopPropagation();
          setForwardMessages([msg]);
        }}
        className="w-8 h-8 rounded-full bg-white/95 dark:bg-slate-800 border border-black/5 dark:border-white/10 shadow-sm flex items-center justify-center text-[#54656F] dark:text-slate-300 hover:bg-white cursor-pointer"
      >
        <Forward size={16} />
      </button>
    </div>
  );

  const renderChevron = (msg: ChatMessage, isOwn: boolean, canEdit: boolean, editSecondsLeft: number) => (
    <button
      type="button"
      aria-label="Menu pesan"
      onClick={(e) => openMenuFromButton(e, msg, isOwn, canEdit, editSecondsLeft)}
      className="absolute top-0.5 right-0.5 z-10 w-6 h-6 rounded-full hidden sm:flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 text-[#54656F] dark:text-slate-200 bg-inherit cursor-pointer transition-opacity"
    >
      <ChevronDown size={17} />
    </button>
  );

  /** WhatsApp ticks: clock = sending / waiting for internet, ✓ sent, ✓✓ delivered, blue ✓✓ read. */
  const renderTicks = (msg: ChatMessage) => {
    const state = getTickState(msg, otherMembersForReceipts);
    const grey = 'text-[#667781] dark:text-slate-400';
    if (state === 'sending') return <Clock size={12} className={grey} aria-label="Mengirim" />;
    if (state === 'failed') return <AlertCircle size={14} className="text-red-500" aria-label="Gagal terkirim" />;
    if (state === 'sent') return <Check size={15} className={grey} aria-label="Terkirim" />;
    if (state === 'delivered') return <CheckCheck size={15} className={grey} aria-label="Diterima" />;
    return <CheckCheck size={15} className="text-[#53BDEB]" aria-label="Dibaca" />;
  };

  const renderSelectBox = (id: string) => (
    <span
      className={`self-center mr-1 w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
        selectedIds.includes(id) ? 'bg-[#00A884] border-[#00A884] text-white' : 'border-[#8696A0] bg-white/70 dark:bg-slate-800'
      }`}
      aria-hidden="true"
    >
      {selectedIds.includes(id) && <Check size={12} strokeWidth={3} />}
    </span>
  );

  const getChannelDisplayTitle = (chan: ChatChannel) =>
    formatChannelWhatsAppTitle(chan, currentViewerProfile, workspaceProfiles, campaigns, teams);

  const getMessageSenderName = (msg: ChatMessage, channelOverride?: ChatChannel | null) =>
    resolveChatSenderName({
      sender: msg.sender,
      senderId: msg.sender_id,
      channel: channelOverride ?? activeChannel,
      currentUser: currentViewerProfile,
      knownProfiles: workspaceProfiles,
      channelMembers,
    });

  const getChannelIcon = (type: string) => {
    switch (type) {
      case 'campaign': return Briefcase;
      case 'team': return Shield;
      case 'private': return Lock;
      default: return Hash;
    }
  };

  const getChannelAvatarInfo = (chan: ChatChannel) => {
    const partner = resolveDmPartnerProfile(chan, currentUserId, workspaceProfiles);
    const title = getChannelDisplayTitle(chan);
    const palette =
      chan.channel_type === 'campaign'
        ? 'bg-[#7C6AF2]/15 text-[#7C6AF2] dark:bg-indigo-950/60 dark:text-indigo-300'
        : chan.channel_type === 'team'
          ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
          : chan.channel_type === 'workspace'
            ? 'bg-[#ECE8FD] text-[#7C6AF2] dark:bg-indigo-950/60 dark:text-indigo-300'
            : 'bg-[#ECE8FD] text-[#7C6AF2] dark:bg-indigo-950/60 dark:text-indigo-300';
    return { partner, title, palette };
  };

  const unreadCountTotal = channels.reduce((sum, c) => sum + (c.unreads || 0), 0);

  const unifiedWhatsAppChats = [...channels]
    .sort((a, b) => {
      const aPinned = pinnedChannels.includes(a.id) ? 1 : 0;
      const bPinned = pinnedChannels.includes(b.id) ? 1 : 0;
      if (aPinned !== bPinned) return bPinned - aPinned;
      const aTime = new Date(a.updated_at || a.created_at || 0).getTime();
      const bTime = new Date(b.updated_at || b.created_at || 0).getTime();
      return bTime - aTime;
    })
    .filter((chan) => {
      if (chatFilter === 'unread' && !(chan.unreads && chan.unreads > 0)) return false;
      if (chatFilter === 'direct' && chan.channel_type !== 'private') return false;
      if (chatFilter === 'groups' && chan.channel_type === 'private') return false;
      if (!privateChatSearch.trim()) return true;
      const q = privateChatSearch.trim().toLowerCase();
      const title = getChannelDisplayTitle(chan).toLowerCase();
      const subtitle = getChannelSubtitle(chan).toLowerCase();
      return title.includes(q) || subtitle.includes(q);
    });

  const directChatUsersToStart = workspaceProfiles
    .filter((p) => p.id && p.id !== (currentUserId || profile?.id))
    .filter((p) => !privateChans.some((c) => (c as any).metadata?.dm_partner_id === p.id))
    .filter((p) => {
      if (!privateChatSearch.trim()) return false;
      const q = privateChatSearch.trim().toLowerCase();
      return (p.full_name || '').toLowerCase().includes(q) || (p.email || '').toLowerCase().includes(q);
    });

  return (
    <div className={`flex flex-col overflow-hidden bg-[#F8F9FB] dark:bg-slate-950 relative ${isWidget ? 'h-full w-full' : 'mobile-page-canvas flex-1 h-full'}`}>
      
      {!isWidget && (
        // Phones: the top bar already says "Team Chat" and the chat list has its own New Chat button,
        // so the header only appears there when the admin-only New Group action is needed.
        <div className={`flex-shrink-0 px-4 sm:px-7 pt-2.5 sm:pt-5 pb-2 sm:pb-3 bg-white dark:bg-slate-900 border-b border-[#EAECEF] dark:border-slate-800 flex-col gap-2 z-10 relative ${isAdmin ? 'flex' : 'hidden sm:flex'}`}>
          <PageHeader
            hideTextOnMobile
            className="flex-row! items-center! justify-end sm:justify-between"
            title="Team Chat"
            subtitle="Direct messages, campaign groups, and team discussions."
            subtitleClassName="hidden sm:block truncate"
            actions={
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewDmModal(true)}
                  className="shrink-0 hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F4F1FE] hover:bg-[#ECE8FD] text-[#7C6AF2] dark:bg-indigo-950/50 dark:text-indigo-300 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <MessageSquarePlus size={14} /> <span className="hidden sm:inline">New Chat</span>
                </button>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(true)}
                    className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#18181B] hover:bg-[#27272A] dark:bg-[#7C6AF2] dark:hover:bg-[#6D5AE6] text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Plus size={14} /> <span>New Group</span>
                  </button>
                )}
              </div>
            }
            actionsClassName="flex items-center gap-2 shrink-0"
          />
        </div>
      )}

      <div className="flex flex-1 overflow-hidden relative">
      {/* Mobile Sidebar Backdrop */}
      {isMobileSidebarOpen && (
        <div 
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-40 md:hidden"
          onClick={() => setIsMobileSidebarOpen(false)}
        />
      )}

      {/* 1. LEFT SIDEBAR: WHATSAPP UNIFIED CHAT LIST */}
      <aside className={`
        absolute md:relative z-50 md:z-10 h-full w-full ${showCompactDesktopRail ? 'md:w-[64px] lg:w-[64px]' : 'md:w-[340px] lg:w-[360px]'} flex-shrink-0 border-r border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col transform transition-[width,transform] duration-200 ease-out
        ${isMobileSidebarOpen || (isWidget && !currentChannelId) || (!isWidget && !currentChannelId) ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}
        ${isWidget && currentChannelId ? 'hidden' : ''}
        ${isWidget ? 'md:w-full lg:w-full border-r-0' : ''}
      `}>
        {/* List Header: Title + Expand/Collapse + New Chat / Group + Search + Filter Pills */}
        {showCompactDesktopRail ? (
          <div className="h-[56px] shrink-0 border-b border-[#EAECEF] dark:border-slate-800 flex items-center justify-center bg-white dark:bg-slate-900">
            <button
              type="button"
              onClick={toggleChatListCollapsed}
              className="w-9 h-9 rounded-xl flex items-center justify-center text-[#666D7C] hover:text-[#14151A] hover:bg-[#F4F5F7] dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 transition-colors cursor-pointer"
              title="Expand chats sidebar"
              aria-label="Expand chats sidebar"
            >
              <PanelLeftOpen size={17} />
            </button>
          </div>
        ) : (
        <div className="px-3.5 pt-3 pb-2.5 border-b border-[#EAECEF] dark:border-slate-800 space-y-2.5 bg-white dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <h2 className="text-[19px] font-bold tracking-tight text-[#14151A] dark:text-white">
              Chats
            </h2>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setShowNewDmModal(true)}
                className="p-1.5 rounded-full text-[#666D7C] hover:text-[#7C6AF2] hover:bg-[#F4F5F7] dark:text-slate-300 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                title="Start direct chat"
                aria-label="Start direct chat"
              >
                <MessageSquarePlus size={18} />
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setShowCreateModal(true)}
                  className="p-1.5 rounded-full bg-[#18181B] hover:bg-[#27272A] dark:bg-[#7C6AF2] dark:hover:bg-[#6D5AE6] text-white transition-colors cursor-pointer"
                  title="Create group channel"
                  aria-label="Create group channel"
                >
                  <Plus size={16} />
                </button>
              )}
              {!isWidget && (
                <button
                  type="button"
                  onClick={toggleChatListCollapsed}
                  className="hidden md:inline-flex p-1.5 rounded-full text-[#666D7C] hover:text-[#7C6AF2] hover:bg-[#F4F5F7] dark:text-slate-300 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  title="Collapse chats sidebar"
                  aria-label="Collapse chats sidebar"
                >
                  <PanelLeftClose size={17} />
                </button>
              )}
            </div>
          </div>

          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#666D7C] dark:text-slate-400" size={14} />
            <input
              type="text"
              placeholder="Search chats, campaigns, or people..."
              value={privateChatSearch}
              onChange={(e) => setPrivateChatSearch(e.target.value)}
              className="w-full pl-9 pr-8 py-2 bg-[#F4F5F7] dark:bg-slate-800 rounded-full text-[13px] outline-none focus:ring-2 focus:ring-[#7C6AF2]/25 text-[#14151A] dark:text-slate-100 placeholder-[#667085] dark:placeholder-slate-400 transition-all"
            />
            {privateChatSearch && (
              <button
                type="button"
                onClick={() => setPrivateChatSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-full text-[#666D7C] hover:text-[#14151A] dark:hover:text-white cursor-pointer"
                aria-label="Clear search"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {/* Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'unread', label: unreadCountTotal > 0 ? `Unread (${unreadCountTotal})` : 'Unread' },
                { id: 'direct', label: 'Direct' },
                { id: 'groups', label: 'Groups' },
              ] as const
            ).map((pill) => {
              const active = chatFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setChatFilter(pill.id)}
                  className={`px-3 py-1 rounded-full text-[12px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#F4F1FE] text-[#7C6AF2] dark:bg-indigo-950/60 dark:text-indigo-300'
                      : 'bg-[#F4F5F7] text-[#666D7C] hover:bg-[#EAECEF] dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
        </div>
        )}

        {/* Unified Flat Chat List */}
        <div className="flex-1 overflow-y-auto divide-y divide-[#EAECEF]/70 dark:divide-slate-800/60">
          {isLoadingChannels ? (
            <div className="p-3 space-y-2.5" role="status" aria-label="Loading chats...">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className={`flex items-center ${showCompactDesktopRail ? 'justify-center py-1' : 'gap-3 p-2'}`}>
                  <SkeletonBlock className="w-11 h-11 rounded-full shrink-0" />
                  {!showCompactDesktopRail && (
                    <div className="flex-1 space-y-2">
                      <SkeletonBlock className="h-3.5 w-32 rounded" />
                      <SkeletonBlock className="h-3 w-48 rounded" />
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : showCompactDesktopRail ? (
            <div className="py-2.5 flex flex-col items-center gap-1 divide-y-0">
              {unifiedWhatsAppChats.map((chan) => {
                const { partner, title, palette } = getChannelAvatarInfo(chan);
                const isActive = currentChannelId === chan.id;
                const hasUnreads = Boolean(chan.unreads && chan.unreads > 0);
                return (
                  <button
                    key={chan.id}
                    type="button"
                    onClick={() => {
                      setSearchParams({ channel: chan.id });
                      setIsMobileSidebarOpen(false);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setMessageContextMenu(null);
                      setContextMenu({ x: e.clientX, y: e.clientY, channel: chan });
                    }}
                    title={title}
                    aria-label={title}
                    className="relative w-full py-1.5 flex items-center justify-center group cursor-pointer"
                  >
                    {isActive && (
                      <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-r-full bg-[#7C6AF2]" />
                    )}
                    <div className="relative">
                      <div
                        className={`w-9 h-9 rounded-full flex items-center justify-center font-semibold text-xs overflow-hidden transition-all ${
                          partner?.avatar_url ? '' : palette
                        } ${
                          isActive
                            ? 'ring-2 ring-[#7C6AF2] ring-offset-2 ring-offset-white dark:ring-offset-slate-900'
                            : 'opacity-85 group-hover:opacity-100 group-hover:scale-105'
                        }`}
                      >
                        {partner?.avatar_url ? (
                          <img src={partner.avatar_url} alt="" className="w-full h-full object-cover" />
                        ) : chan.channel_type === 'private' ? (
                          getInitials(title)
                        ) : (
                          React.createElement(getChannelIcon(chan.channel_type), { size: 15 })
                        )}
                      </div>
                      {hasUnreads && (
                        <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#7C6AF2] ring-2 ring-white dark:ring-slate-900" />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <>
              {unifiedWhatsAppChats.map((chan) => {
                const { partner, title, palette } = getChannelAvatarInfo(chan);
                const isPinned = pinnedChannels.includes(chan.id);
                const subtitle = getChannelSubtitle(chan);
                const timestamp = formatWhatsAppTimestamp(chan.updated_at || chan.created_at);
                return (
                  <WhatsAppChatRow
                    key={chan.id}
                    chan={chan}
                    title={title}
                    subtitle={subtitle}
                    timestamp={timestamp}
                    avatarUrl={partner?.avatar_url}
                    avatarFallbackClass={palette}
                    isPinned={isPinned}
                    isActive={currentChannelId === chan.id}
                    onClick={() => {
                      setSearchParams({ channel: chan.id });
                      setIsMobileSidebarOpen(false);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setContextMenu({ x: e.clientX, y: e.clientY, channel: chan });
                    }}
                  />
                );
              })}

              {/* Quick Start DM Matches when searching */}
              {directChatUsersToStart.length > 0 && (
                <div className="pt-2 pb-1">
                  <p className="px-4 py-1.5 text-[11px] font-bold uppercase tracking-wider text-[#7C6AF2] dark:text-indigo-300">
                    Start New Chat
                  </p>
                  {directChatUsersToStart.map((p) => (
                    <button
                      type="button"
                      key={p.id}
                      onClick={() => {
                        setPrivateChatSearch('');
                        void handleOpenDirectMessage(p.id);
                      }}
                      className="w-full px-3.5 py-2.5 flex items-center gap-3 hover:bg-[#F8F9FB] dark:hover:bg-slate-800/60 transition-colors cursor-pointer text-left"
                    >
                      <div className="w-11 h-11 rounded-full overflow-hidden bg-[#ECE8FD] text-[#7C6AF2] dark:bg-indigo-950/60 dark:text-indigo-300 flex items-center justify-center font-bold text-sm shrink-0">
                        {p.avatar_url ? (
                          <img src={p.avatar_url} alt="" className="w-full h-full object-cover" />
                        ) : (
                          getInitials(p.full_name || p.email || 'U')
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[14px] font-semibold text-[#14151A] dark:text-white truncate">
                          {p.full_name || p.email}
                        </p>
                        <p className="text-[12px] text-[#7C6AF2] dark:text-indigo-300 font-medium truncate">
                          Tap to start direct message
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {unifiedWhatsAppChats.length === 0 && directChatUsersToStart.length === 0 && (
                <div className="px-6 py-12 text-center space-y-2.5">
                  <div className="w-12 h-12 rounded-full bg-[#F4F5F7] dark:bg-slate-800 text-[#666D7C] flex items-center justify-center mx-auto">
                    <MessageSquare size={20} />
                  </div>
                  <p className="text-[13.5px] font-semibold text-[#14151A] dark:text-white">
                    {chatFilter === 'unread' ? 'No unread chats' : 'No matching chats'}
                  </p>
                  <p className="text-xs text-[#666D7C] dark:text-slate-400">
                    {privateChatSearch
                      ? 'Try another name or start a new direct chat.'
                      : 'Start a direct conversation with a teammate.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowNewDmModal(true)}
                    className="touch-hit inline-flex items-center gap-1.5 px-3.5 py-2 min-h-9 rounded-full bg-[#18181B] hover:bg-[#27272A] dark:bg-[#7C6AF2] dark:hover:bg-[#6D5AE6] text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <MessageSquarePlus size={13} /> New Chat
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Compact Rail Footer: New Chat Action */}
        {showCompactDesktopRail && (
          <div className="h-[58px] shrink-0 border-t border-[#EAECEF] dark:border-slate-800 flex items-center justify-center bg-white dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setShowNewDmModal(true)}
              className="touch-hit w-10 h-10 sm:w-9 sm:h-9 rounded-xl bg-[#18181B] hover:bg-[#27272A] dark:bg-[#7C6AF2] dark:hover:bg-[#6D5AE6] text-white flex items-center justify-center shadow-xs transition-colors cursor-pointer"
              title="Start direct chat"
              aria-label="Start direct chat"
            >
              <MessageSquarePlus size={16} />
            </button>
          </div>
        )}
      </aside>

      {/* 2. CENTER PANEL: WHATSAPP CONVERSATION THREAD */}
      <main className={`flex-1 flex flex-col h-full min-w-0 bg-[#F8F9FB] dark:bg-slate-950 relative ${isWidget && !currentChannelId ? 'hidden' : ''}`}>
        {activeChannel ? (
          <>
            {/* Active Conversation Header */}
            {(() => {
              const { partner, title, palette } = getChannelAvatarInfo(activeChannel);
              const headerSubtitle =
                activeChannel.channel_type === 'private'
                  ? 'Direct message'
                  : activeChannel.description && !activeChannel.description.startsWith('Direct message thread between')
                    ? activeChannel.description
                    : `${activeChannel.channel_type === 'campaign' ? 'Campaign group' : activeChannel.channel_type === 'team' ? 'Team group' : 'Workspace group'} · ${channelMembers.length || 1} members`;
              return (
                <div className="min-h-[56px] flex-shrink-0 px-3 sm:px-5 py-2 border-b border-[#EAECEF] dark:border-slate-800 bg-[#F4F5F7] dark:bg-slate-800 flex items-center justify-between gap-2 z-10">
                  <div className="min-w-0 flex-1 flex items-center gap-2.5">
                    {isWidget ? (
                      <button
                        type="button"
                        onClick={() => setWidgetChannelId('')}
                        className="p-1.5 -ml-1 text-[#666D7C] dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10 rounded-full shrink-0 flex items-center cursor-pointer"
                        title="Back to chats"
                        aria-label="Back to chats"
                      >
                        <ArrowLeft size={19} />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setIsMobileSidebarOpen(true)}
                        className="md:hidden p-1.5 -ml-1 text-[#666D7C] dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10 rounded-full transition-colors shrink-0 cursor-pointer"
                        title="Back to chats"
                        aria-label="Back to chats"
                      >
                        <ArrowLeft size={19} />
                      </button>
                    )}

                    <div
                      onClick={() => setShowDetailsPanel(!showDetailsPanel)}
                      className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-xs shrink-0 overflow-hidden cursor-pointer ${partner?.avatar_url ? '' : palette}`}
                    >
                      {partner?.avatar_url ? (
                        <img src={partner.avatar_url} alt="" className="w-full h-full object-cover" />
                      ) : activeChannel.channel_type === 'private' ? (
                        getInitials(title)
                      ) : (
                        React.createElement(getChannelIcon(activeChannel.channel_type), { size: 16 })
                      )}
                    </div>

                    <div
                      onClick={() => setShowDetailsPanel(!showDetailsPanel)}
                      className="min-w-0 flex-1 cursor-pointer"
                    >
                      <h3 className="text-[14.5px] sm:text-[15px] font-bold text-[#14151A] dark:text-white truncate leading-tight">
                        {title}
                      </h3>
                      <p className="text-[11px] sm:text-[11.5px] text-[#666D7C] dark:text-slate-400 truncate leading-tight mt-0.5">
                        {headerSubtitle}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {!isWidget && (
                      <button
                        type="button"
                        onClick={() => setShowContextBar((v) => !v)}
                        className={`p-2 rounded-full transition-colors cursor-pointer ${showContextBar ? 'bg-[#F4F1FE] text-[#7C6AF2] dark:bg-indigo-950/60 dark:text-indigo-300' : 'text-[#666D7C] dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10'}`}
                        title="Jump to campaign / task / team chat"
                      >
                        <SlidersHorizontal size={17} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleClearChat}
                      className="p-2 rounded-full text-[#666D7C] dark:text-slate-300 hover:text-rose-600 hover:bg-rose-50 dark:hover:text-rose-400 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
                      title="Clear Chat (For me only)"
                    >
                      <Trash2 size={17} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowDetailsPanel(!showDetailsPanel)}
                      className={`p-2 rounded-full transition-colors cursor-pointer ${showDetailsPanel ? 'bg-[#F4F1FE] text-[#7C6AF2] dark:bg-indigo-950/60 dark:text-indigo-300' : 'text-[#666D7C] dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10'}`}
                      title="Chat info & members"
                    >
                      <Info size={18} />
                    </button>
                  </div>
                </div>
              );
            })()}

            {/* Collapsible Context Switcher Bar (hidden by default so conversation feels clean like WhatsApp) */}
            {!isWidget && showContextBar && (
              <div className="bg-white dark:bg-slate-900 border-b border-[#EAECEF] dark:border-slate-800 px-3 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs z-10">
                <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap min-w-0 max-w-full">
                  <span className="font-semibold text-[#666D7C] dark:text-slate-400">Jump to:</span>
                  <CustomSelect
                    value={selectedContextType}
                    onChange={(e) => {
                      setSelectedContextType(e.target.value);
                      setSelectedEntityId('');
                    }}
                    className="bg-[#F4F5F7] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-lg px-2.5 py-1.5 font-semibold text-[#14151A] dark:text-white outline-none focus:border-[#7C6AF2] cursor-pointer"
                  >
                    <option value="workspace">Workspace General</option>
                    <option value="campaign">Campaign</option>
                    <option value="media_program">Media Program</option>
                    <option value="task">Assignment / Task</option>
                    <option value="team">Team</option>
                  </CustomSelect>

                  {selectedContextType !== 'workspace' && (
                    <CustomSelect
                      value={selectedEntityId}
                      onChange={(e) => setSelectedEntityId(e.target.value)}
                      className="bg-[#F4F5F7] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-lg px-2.5 py-1.5 font-semibold text-[#14151A] dark:text-white outline-none focus:border-[#7C6AF2] max-w-[200px] cursor-pointer"
                    >
                      <option value="">Select Item...</option>
                      {selectedContextType === 'campaign' && campaigns.map(c => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                      {selectedContextType === 'media_program' && programs.map(p => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                      {selectedContextType === 'task' && tasks.map(t => (
                        <option key={t.id} value={t.id}>{t.title}</option>
                      ))}
                      {selectedContextType === 'team' && teams.map(t => (
                        <option key={t.id} value={t.id}>{t.name}</option>
                      ))}
                    </CustomSelect>
                  )}

                  <button
                    type="button"
                    onClick={handleOpenContextChat}
                    className="px-3 py-1.5 bg-[#18181B] hover:bg-[#27272A] dark:bg-[#7C6AF2] dark:hover:bg-[#6D5AE6] text-white rounded-lg font-bold transition-all shadow-sm flex items-center gap-1 cursor-pointer"
                  >
                    Open Chat
                  </button>
                </div>
              </div>
            )}

            {selectMode && (
              <div className="flex items-center gap-1 px-3 py-2 bg-[#008069] text-white z-10">
                <button type="button" onClick={exitSelect} aria-label="Batal memilih" className="p-2 rounded-full hover:bg-white/15 cursor-pointer">
                  <X size={18} />
                </button>
                <span className="flex-1 text-[14px] font-semibold">{selectedIds.length} dipilih</span>
                <button type="button" disabled={selectedIds.length === 0} onClick={handleCopySelected} aria-label="Salin" title="Salin" className="p-2 rounded-full hover:bg-white/15 disabled:opacity-40 cursor-pointer">
                  <Copy size={18} />
                </button>
                <button type="button" disabled={selectedIds.length === 0} onClick={() => setForwardMessages(selectedMessages())} aria-label="Teruskan" title="Teruskan" className="p-2 rounded-full hover:bg-white/15 disabled:opacity-40 cursor-pointer">
                  <Forward size={18} />
                </button>
                <button type="button" disabled={selectedIds.length === 0} onClick={handleDeleteSelectedForMe} aria-label="Hapus untuk saya" title="Hapus untuk saya" className="p-2 rounded-full hover:bg-white/15 disabled:opacity-40 cursor-pointer">
                  <Trash2 size={18} />
                </button>
              </div>
            )}

            {!selectMode && livePinned.length > 0 && (() => {
              const shown = livePinned[pinCursor % livePinned.length];
              return (
                <div className="collapse-on-keyboard flex items-center gap-2 px-3 py-2 bg-white dark:bg-slate-900 border-b border-black/5 dark:border-slate-800 z-10">
                  <Pin size={14} className="text-[#7C6AF2] shrink-0" />
                  <button
                    type="button"
                    onClick={() => {
                      scrollToMessage(shown.id);
                      setPinCursor((pinCursor + 1) % livePinned.length);
                    }}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <span className="block text-[11px] font-semibold text-[#7C6AF2]">
                      Pesan tersemat{livePinned.length > 1 ? ` (${(pinCursor % livePinned.length) + 1}/${livePinned.length})` : ''}
                    </span>
                    <span className="block text-[12.5px] text-[#14151A] dark:text-slate-200 truncate">{getReplySnippet(shown)}</span>
                  </button>
                  <button type="button" onClick={() => handleTogglePin(shown)} aria-label="Lepas sematan" className="p-1.5 rounded-full hover:bg-[#F4F5F7] dark:hover:bg-slate-800 text-[#666D7C] cursor-pointer">
                    <X size={14} />
                  </button>
                </div>
              );
            })()}

            {notifPermission === 'default' && !notifBannerDismissed && !selectMode && (
              <div className="collapse-on-keyboard flex items-center gap-2 px-3 py-1.5 bg-[#FFF8E1] dark:bg-amber-950/30 border-b border-amber-200/60 dark:border-amber-900/40 text-[12px] text-[#6B4E00] dark:text-amber-200 z-10">
                <Bell size={14} className="shrink-0" />
                <span className="flex-1 min-w-0">Aktifkan notifikasi pesan baru</span>
                <button
                  type="button"
                  onClick={async () => setNotifPermission(await requestChatNotificationPermission())}
                  className="px-2.5 h-7 rounded-md bg-[#18181B] text-white text-[11.5px] font-semibold cursor-pointer shrink-0"
                >
                  Aktifkan
                </button>
                <button
                  type="button"
                  aria-label="Tutup"
                  onClick={() => { localStorage.setItem('mfp:chat:notif-banner-dismissed', '1'); setNotifBannerDismissed(true); }}
                  className="p-1 rounded-full hover:bg-black/5 cursor-pointer shrink-0"
                >
                  <X size={14} />
                </button>
              </div>
            )}

            {/* Message Thread Scroll Box (WhatsApp Wallpaper) */}
            <div
              ref={messagesScrollRef}
              onScroll={(e) => {
                const el = e.currentTarget;
                const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
                shouldStickToBottomRef.current = distanceFromBottom < 96;
                if (!isInitialScrollingRef.current && el.scrollTop < 160) {
                  void loadOlderMessages();
                }
              }}
              className="flex-1 overflow-y-auto py-3 px-1 sm:px-3 chat-wallpaper"
            >
              <div ref={messagesContentRef} className="min-h-full flex flex-col justify-end">
              {isLoadingOlder && (
                <div className="flex items-center justify-center gap-2 py-2 text-[11.5px] text-[#666D7C] dark:text-slate-400" role="status">
                  <Loader2 size={13} className="animate-spin" /> Memuat pesan sebelumnya…
                </div>
              )}
              {isLoadingMessages ? (
                <ChatMessagesSkeleton />
              ) : messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-[#666D7C] dark:text-slate-400 px-4 text-center">
                  <div className="bg-white dark:bg-slate-900 border border-black/5 dark:border-white/5 rounded-2xl px-6 py-5 shadow-xs max-w-xs">
                    <MessageSquare size={28} className="mx-auto mb-2.5 text-[#7C6AF2] dark:text-indigo-300" />
                    <p className="font-semibold text-[13.5px] text-[#14151A] dark:text-white break-words">
                      {getChannelDisplayTitle(activeChannel)}
                    </p>
                    <p className="text-[12px] text-[#666D7C] dark:text-slate-400 mt-1">
                      Messages are ready. Say hello to start the conversation.
                    </p>
                  </div>
                </div>
              ) : (
                messages
                  .filter(msg => !msg.metadata?.deleted_for?.includes(currentUserId || profile?.id))
                  .filter(msg => {
                    const clearedAt = currentChannelId ? clearedChats[currentChannelId] : null;
                    if (!clearedAt) return true;
                    return new Date(msg.created_at) > new Date(clearedAt);
                  })
                  .map((msg, idx, filteredList) => {
                  const isOwnMessage = !!currentUserId && msg.sender_id === currentUserId;
                  const isDeleted = !!msg.deleted_at;
                  const parentMsg = msg.parent_id ? messages.find(m => m.id === msg.parent_id) : null;
                  const secondsSinceSent = safeDifferenceInSeconds(msg.created_at);
                  const EDIT_WINDOW_SECS = 3 * 60;
                  const canEdit = isOwnMessage && !isDeleted && secondsSinceSent < EDIT_WINDOW_SECS;
                  const editSecondsLeft = Math.max(0, EDIT_WINDOW_SECS - secondsSinceSent);

                  const prevMsg = idx > 0 ? filteredList[idx - 1] : null;
                  const msgDateLabel = formatChatDateDivider(msg.created_at);
                  const prevDateLabel = prevMsg ? formatChatDateDivider(prevMsg.created_at) : '';
                  const showDateDivider = msgDateLabel && msgDateLabel !== prevDateLabel;
                  const isFirstInGroup = !prevMsg || prevMsg.sender_id !== msg.sender_id || !!showDateDivider;
                  const isStarred = starredIds.includes(msg.id);
                  const showGroupSenderName =
                    !isOwnMessage &&
                    activeChannel.channel_type !== 'private' &&
                    (!prevMsg || prevMsg.sender_id !== msg.sender_id || showDateDivider);
                  const timeHm = safeFormat(msg.created_at, 'HH:mm', '');

                  const dateDividerNode = showDateDivider ? (
                    <div className="flex justify-center my-2.5">
                      <span className="px-3 py-1 rounded-lg bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 text-[11px] font-medium text-[#666D7C] dark:text-slate-300 shadow-xs">
                        {msgDateLabel}
                      </span>
                    </div>
                  ) : null;

                  if (isOwnMessage) {
                    return (
                      <React.Fragment key={msg.id}>
                        {dateDividerNode}
                        <div
                          id={`msg-${msg.id}`}
                          onClick={selectMode ? () => toggleSelected(msg.id) : undefined}
                          className={`group flex items-end gap-1.5 px-2.5 sm:px-4 ${isFirstInGroup ? 'pt-1.5' : 'pt-0.5'} pb-0.5 justify-end ${selectMode ? 'cursor-pointer' : ''} ${selectedIds.includes(msg.id) ? 'bg-[#00A884]/15' : ''}`}
                        >
                          {selectMode && <span className="mr-auto self-center">{renderSelectBox(msg.id)}</span>}
                          <div
                            onContextMenu={(e) => handleMessageContextMenu(e, msg, true, canEdit, editSecondsLeft)}
                            onTouchStart={(e) => handleMessageTouchStart(e, msg, true, canEdit, editSecondsLeft)}
                            onTouchMove={cancelMessageLongPress}
                            onTouchEnd={cancelMessageLongPress}
                            onTouchCancel={cancelMessageLongPress}
                            className="relative flex flex-col items-end max-w-[82%] sm:max-w-[68%]"
                          >
                            {!selectMode && !isDeleted && renderSideTools(msg, true, canEdit, editSecondsLeft)}
                            <div
                              className={`relative chat-bubble chat-bubble-own ${isFirstInGroup ? 'chat-bubble-tail rounded-tr-none' : ''} group/bubble text-[14px] rounded-lg px-2.5 py-1.5 leading-snug ${
                              isDeleted
                                ? 'bg-[#D9FDD3]/70 dark:bg-[#005C4B]/60 text-[#667781] dark:text-slate-400 italic'
                                : 'bg-[#D9FDD3] dark:bg-[#005C4B] text-[#111B21] dark:text-[#E9EDEF]'
                            }`}>
                              {!selectMode && !isDeleted && renderChevron(msg, true, canEdit, editSecondsLeft)}
                              {msg.metadata?.forwarded && !isDeleted && (
                                <p className="mb-1 flex items-center gap-1 text-[11.5px] italic text-[#667781] dark:text-slate-400"><Forward size={12} /> Diteruskan</p>
                              )}
                              {parentMsg && renderQuote(parentMsg)}

                              {editingMessageId === msg.id ? (
                                <form onSubmit={handleEditMessage} className="flex items-center gap-2 w-full max-w-full min-w-[160px]">
                                  <input
                                    type="text"
                                    value={editInput}
                                    onChange={(e) => setEditInput(e.target.value)}
                                    className="flex-1 min-w-0 px-2.5 py-1 text-sm bg-white/90 dark:bg-slate-900 text-[#14151A] dark:text-white border border-[#7C6AF2] rounded-lg outline-none"
                                  />
                                  <button type="submit" className="px-2.5 py-1 bg-[#18181B] text-white rounded-lg text-xs font-semibold hover:bg-[#27272A] dark:bg-[#7C6AF2] dark:hover:bg-[#6D5AE6] transition-colors cursor-pointer">
                                    Save
                                  </button>
                                </form>
                              ) : (
                                <div>
                                  {!isDeleted && msg.message_type === 'attachment' && msg.metadata?.attachment && (
                                    <AttachmentBubble metadata={msg.metadata} isOwn embedded />
                                  )}
                                  {!isDeleted && msg.message_type !== 'attachment' && renderLinkCard(msg)}
                                  <p className={`whitespace-pre-wrap break-words ${msg.message_type === 'attachment' && !msg.content?.trim() ? 'hidden' : ''}`}>
                                    {renderMessageContent(msg.content, true)}
                                  </p>
                                  <div className="flex items-center justify-end gap-1 mt-0.5 text-[10px] text-[#667085] dark:text-slate-400 select-none">
                                    {msg.edited_at && !isDeleted && <span>Edited</span>}
                                    {isStarred && <Star size={11} className="fill-amber-400 text-amber-400" />}
                                    <span>{timeHm}</span>
                                    {renderTicks(msg)}
                                  </div>
                                  {msg._status === 'failed' && (
                                    <div className="mt-0.5 flex items-center justify-end gap-2 text-[11px] font-medium text-red-600 dark:text-red-400">
                                      <span>Gagal terkirim</span>
                                      <button type="button" onClick={() => retryFailedMessage(msg.id)} className="underline cursor-pointer">Coba lagi</button>
                                      <button type="button" onClick={() => discardFailedMessage(msg.id)} className="underline cursor-pointer">Hapus</button>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>

                            {!isDeleted && msg.linked_entity_type && msg.linked_entity_id && (
                              <EntityCard
                                entityType={msg.linked_entity_type}
                                entityId={msg.linked_entity_id}
                                activeWorkspace={activeWorkspace}
                                currentUserId={currentUserId}
                                isOwn
                              />
                            )}

                            {!isDeleted && (msg.chat_message_reactions?.length || 0) > 0 && (
                              <div className="flex flex-wrap gap-1 mt-1 justify-end">
                                {Object.entries(
                                  (msg.chat_message_reactions || []).reduce((acc: any, curr) => {
                                    acc[curr.emoji] = (acc[curr.emoji] || 0) + 1;
                                    return acc;
                                  }, {})
                                ).map(([emoji, count]: [string, any]) => {
                                  const didReact = msg.chat_message_reactions?.some(r => r.user_id === (currentUserId || profile?.id) && r.emoji === emoji);
                                  return (
                                    <button type="button"
                                      key={emoji}
                                      onClick={() => handleAddReaction(msg.id, emoji)}
                                      className={`px-1.5 py-0.5 rounded-full border text-[10px] flex items-center gap-1 transition-all select-none ${didReact ? 'bg-[#F4F1FE] border-[#E5DEFC] text-[#7C6AF2] dark:bg-indigo-950/50 dark:border-indigo-800 dark:text-indigo-300' : 'bg-white border-black/10 text-[#666D7C] dark:bg-slate-900 dark:border-slate-700 dark:text-slate-300'}`}
                                    >
                                      <span>{emoji}</span>
                                      <span className="font-semibold text-[9px]">{count}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </div>
                      </React.Fragment>
                    );
                  } else {
                    const senderDisplayName = getMessageSenderName(msg);
                    return (
                      <React.Fragment key={msg.id}>
                        {dateDividerNode}
                        <div
                          id={`msg-${msg.id}`}
                          onClick={selectMode ? () => toggleSelected(msg.id) : undefined}
                          className={`group flex items-end gap-2 px-2.5 sm:px-4 ${isFirstInGroup ? 'pt-1.5' : 'pt-0.5'} pb-0.5 justify-start ${selectMode ? 'cursor-pointer' : ''} ${selectedIds.includes(msg.id) ? 'bg-[#00A884]/15' : ''}`}
                        >
                          {selectMode && renderSelectBox(msg.id)}
                          {activeChannel.channel_type !== 'private' && (
                            <div
                              onClick={() => msg.sender_id && handleOpenDirectMessage(msg.sender_id)}
                              className="w-7 h-7 rounded-full bg-white dark:bg-slate-900 text-[#7C6AF2] dark:text-indigo-300 font-bold flex items-center justify-center text-[11px] shrink-0 overflow-hidden select-none cursor-pointer shadow-xs self-start mt-0.5"
                              title={`Chat with ${senderDisplayName}`}
                            >
                              {msg.sender?.avatar_url ? (
                                <img src={msg.sender.avatar_url} alt="avatar" className="w-full h-full object-cover" />
                              ) : (
                                getInitials(senderDisplayName)
                              )}
                            </div>
                          )}

                          <div
                            onContextMenu={(e) => handleMessageContextMenu(e, msg, false, false, 0)}
                            onTouchStart={(e) => handleMessageTouchStart(e, msg, false, false, 0)}
                            onTouchMove={cancelMessageLongPress}
                            onTouchEnd={cancelMessageLongPress}
                            onTouchCancel={cancelMessageLongPress}
                            className="relative flex flex-col items-start max-w-[82%] sm:max-w-[68%]"
                          >
                            {!selectMode && !isDeleted && renderSideTools(msg, false, false, 0)}
                            <div className={`relative chat-bubble chat-bubble-other ${isFirstInGroup ? 'chat-bubble-tail rounded-tl-none' : ''} text-[14px] rounded-lg px-2.5 py-1.5 leading-snug bg-white dark:bg-[#202C33] text-[#111B21] dark:text-[#E9EDEF] ${isDeleted ? 'text-[#667781] italic' : ''}`}>
                              {!selectMode && !isDeleted && renderChevron(msg, false, false, 0)}
                              {msg.metadata?.forwarded && !isDeleted && (
                                <p className="mb-1 flex items-center gap-1 text-[11.5px] italic text-[#667781] dark:text-slate-400"><Forward size={12} /> Diteruskan</p>
                              )}
                              {showGroupSenderName && (
                                <button
                                  type="button"
                                  onClick={() => msg.sender_id && handleOpenDirectMessage(msg.sender_id)}
                                  className="block text-left font-bold text-[12px] text-[#7C6AF2] dark:text-indigo-300 hover:underline mb-0.5 cursor-pointer"
                                >
                                  {senderDisplayName}
                                </button>
                              )}

                              {parentMsg && renderQuote(parentMsg)}

                              {!isDeleted && msg.message_type === 'attachment' && msg.metadata?.attachment && (
                                <AttachmentBubble metadata={msg.metadata} isOwn={false} embedded />
                              )}
                              {!isDeleted && msg.message_type !== 'attachment' && renderLinkCard(msg)}
                              <p className={`whitespace-pre-wrap break-words ${msg.message_type === 'attachment' && !msg.content?.trim() ? 'hidden' : ''}`}>
                                {renderMessageContent(msg.content)}
                              </p>
                              <div className="flex items-center justify-end gap-1 mt-0.5 text-[10px] text-[#667085] dark:text-slate-400 select-none">
                                {msg.edited_at && !isDeleted && <span>Edited</span>}
                                    {isStarred && <Star size={11} className="fill-amber-400 text-amber-400" />}
                                <span>{timeHm}</span>
                              </div>
                            </div>

                            {!isDeleted && msg.linked_entity_type && msg.linked_entity_id && (
                              <EntityCard
                                entityType={msg.linked_entity_type}
                                entityId={msg.linked_entity_id}
                                activeWorkspace={activeWorkspace}
                                currentUserId={currentUserId}
                                isOwn={false}
                              />
                            )}

                            {!isDeleted && (msg.chat_message_reactions?.length || 0) > 0 && (
                              <div className="flex flex-wrap gap-1 mt-1 justify-start">
                                {Object.entries(
                                  (msg.chat_message_reactions || []).reduce((acc: any, curr) => {
                                    acc[curr.emoji] = (acc[curr.emoji] || 0) + 1;
                                    return acc;
                                  }, {})
                                ).map(([emoji, count]: [string, any]) => {
                                  const didReact = msg.chat_message_reactions?.some(r => r.user_id === (currentUserId || profile?.id) && r.emoji === emoji);
                                  return (
                                    <button type="button"
                                      key={emoji}
                                      onClick={() => handleAddReaction(msg.id, emoji)}
                                      className={`px-1.5 py-0.5 rounded-full border text-[10px] flex items-center gap-1 transition-all select-none ${didReact ? 'bg-[#F4F1FE] border-[#E5DEFC] text-[#7C6AF2] dark:bg-indigo-950/50 dark:border-indigo-800 dark:text-indigo-300' : 'bg-white border-black/10 text-[#666D7C] dark:bg-slate-900 dark:border-slate-700 dark:text-slate-300'}`}
                                    >
                                      <span>{emoji}</span>
                                      <span className="font-semibold text-[9px]">{count}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </div>
                      </React.Fragment>
                    );
                  }
                })
              )}
              <div ref={messagesEndRef} />
              </div>
            </div>

            {/* WhatsApp-Style Chat Composer */}
            <div className="px-3 sm:px-4 py-2.5 border-t border-black/5 dark:border-slate-800 bg-[#F4F5F7] dark:bg-slate-800 z-10 relative">
              {replyingToMessage && (
                <div className="mb-2 bg-white dark:bg-slate-900 border-l-4 border-[#7C6AF2] rounded-xl px-3 py-2 flex items-center justify-between shadow-xs">
                  <div className="min-w-0 flex-1">
                    <span className="block text-[11px] font-bold text-[#7C6AF2] dark:text-indigo-300">
                      {getMessageSenderName(replyingToMessage)}
                    </span>
                    <span className="block text-xs text-[#666D7C] dark:text-slate-300 truncate">
                      {replyingToMessage.content}
                    </span>
                  </div>
                  <button type="button"
                    onClick={() => setReplyingToMessage(null)}
                    className="p-1 hover:bg-[#F4F5F7] dark:hover:bg-slate-700 rounded-full text-[#666D7C] cursor-pointer"
                  >
                    <X size={14} />
                  </button>
                </div>
              )}
              {attachedEntity && (
                <div className="mb-2 bg-white dark:bg-slate-900 border border-[#E5DEFC] dark:border-indigo-800/60 rounded-xl p-2.5 flex items-center justify-between shadow-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <Plus size={15} className="text-[#7C6AF2] shrink-0" />
                    <div className="text-left min-w-0">
                      <p className="text-[10px] uppercase font-bold text-[#7C6AF2]">Attached {attachedEntity.type}</p>
                      <p className="text-xs font-semibold text-[#14151A] dark:text-white truncate">{attachedEntity.title}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAttachedEntity(null)}
                    className="p-1 hover:bg-[#F4F5F7] dark:hover:bg-slate-700 rounded-full text-[#666D7C] cursor-pointer"
                  >
                    <X size={15} />
                  </button>
                </div>
              )}
              {pendingFile && (
                <div className="mb-2 flex">
                  <div
                    className={`relative rounded-xl bg-white dark:bg-slate-900 border border-black/10 dark:border-slate-700 shadow-xs overflow-hidden ${
                      pendingFile.type === 'image' ? 'w-[220px] max-w-full' : 'w-[260px] max-w-full'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => { URL.revokeObjectURL(pendingFile.previewUrl); setPendingFile(null); }}
                      aria-label="Batalkan lampiran"
                      className="absolute top-1.5 right-1.5 z-10 w-7 h-7 rounded-full bg-black/55 hover:bg-black/70 text-white flex items-center justify-center cursor-pointer backdrop-blur-sm"
                    >
                      <X size={15} />
                    </button>

                    {pendingFile.type === 'image' ? (
                      <>
                        <a href={pendingFile.previewUrl} target="_blank" rel="noopener noreferrer" title="Buka pratinjau penuh" className="block bg-[#F4F5F7] dark:bg-slate-800">
                          <img
                            src={pendingFile.previewUrl}
                            alt={`Pratinjau ${pendingFile.file.name}`}
                            className="w-full max-h-[200px] object-contain block"
                          />
                        </a>
                      </>
                    ) : (
                      <div className="flex items-center gap-3 p-2.5 pr-10 min-w-0">
                        <div className={`w-11 h-11 border rounded-lg flex flex-col items-center justify-center shrink-0 ${FILE_KIND_TILE[getFileKind(pendingFile.file.name).kind]}`}>
                          <FileText size={18} />
                          <span className="text-[8px] font-bold leading-none mt-0.5">{getFileKind(pendingFile.file.name).ext}</span>
                        </div>
                        <div className="text-left min-w-0">
                          <p className="text-[12px] font-semibold text-[#14151A] dark:text-white truncate">{pendingFile.file.name}</p>
                          <p className="text-[10.5px] text-[#666D7C]">{getFileKind(pendingFile.file.name).ext} · {pendingFile.file.size >= 1048576 ? `${(pendingFile.file.size / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(pendingFile.file.size / 1024))} KB`}</p>
                        </div>
                      </div>
                    )}

                  </div>
                </div>
              )}
              {showMentionDropdown && (
                <div className="absolute bottom-full left-4 mb-2 max-h-48 w-64 overflow-y-auto bg-white dark:bg-slate-900 border border-black/10 dark:border-slate-700 rounded-xl shadow-lg z-50 flex flex-col p-1">
                  {[{ id: 'all', full_name: 'all' }, ...workspaceProfiles]
                    .filter(p => p.full_name?.toLowerCase().includes(mentionQuery.toLowerCase()))
                    .map((p, idx) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => selectMention(p)}
                        className={`flex items-center gap-2 px-3 py-2 text-left text-xs rounded-lg font-medium transition-colors cursor-pointer ${idx === activeMentionIndex ? 'bg-[#F4F1FE] dark:bg-indigo-950/60 text-[#7C6AF2] dark:text-indigo-300' : 'text-[#14151A] dark:text-slate-200 hover:bg-[#F4F5F7] dark:hover:bg-slate-800'}`}
                      >
                        <div className="w-5 h-5 rounded-full bg-[#F4F5F7] dark:bg-slate-700 text-[#666D7C] dark:text-slate-200 flex items-center justify-center text-[10px] font-bold overflow-hidden">
                          {p.id === 'all' ? <Users size={12} /> : (p.avatar_url ? <img src={p.avatar_url} className="w-full h-full object-cover" /> : getInitials(p.full_name))}
                        </div>
                        <span className="truncate">{p.full_name}</span>
                      </button>
                    ))}
                  {[{ id: 'all', full_name: 'all' }, ...workspaceProfiles].filter(p => p.full_name?.toLowerCase().includes(mentionQuery.toLowerCase())).length === 0 && (
                    <p className="p-2 text-xs text-slate-400 italic text-center">No matches found</p>
                  )}
                </div>
              )}

              <form onSubmit={handleSendMessage} className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,video/*,audio/*,application/pdf,.doc,.docx,.dot,.dotx,.docm,.xls,.xlsx,.xlsm,.xlsb,.xlt,.xltx,.ppt,.pptx,.pps,.ppsx,.pot,.potx,.pptm,.vsd,.vsdx,.pub,.mpp,.msg,.rtf,.eml,.odt,.ods,.odp,.zip,.rar,.7z,.tar,.gz,.txt,.csv,.json,.md,.psd,.ai"
                  className="hidden"
                  onChange={handleFileSelect}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="p-2 rounded-full text-[#666D7C] dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                  title="Attach file or image"
                >
                  <Paperclip size={18} />
                </button>

                {!isWidget && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setAttachEntityId('');
                        setShowAttachModal(true);
                      }}
                      className="p-2 rounded-full text-[#666D7C] dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                      title="Attach Campaign, Media Program, or Task"
                    >
                      <Briefcase size={17} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMeetingContextType(activeChannel?.context_type || 'workspace');
                        setMeetingContextId(activeChannel?.context_id || '');
                        setShowMeetingModal(true);
                      }}
                      className="p-2 rounded-full text-[#666D7C] dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                      title="Schedule a meeting"
                    >
                      <Video size={17} />
                    </button>
                  </>
                )}

                <input
                  ref={messageInputRef}
                  type="text"
                  value={messageInput}
                  onChange={(e) => handleInputChange(e.target.value)}
                  onKeyDown={handleInputKeyDown}
                  placeholder={`Message ${getChannelDisplayTitle(activeChannel)}...`}
                  className="flex-1 min-w-0 px-4 py-2.5 bg-[#F4F5F7] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-full text-[#14151A] dark:text-white outline-none text-[13.5px] placeholder-[#667085] dark:placeholder-slate-400 shadow-xs"
                />

                <button
                  type="submit"
                  disabled={!messageInput.trim() && !attachedEntity && !pendingFile}
                  className="w-10 h-10 rounded-full bg-[#18181B] hover:bg-[#27272A] dark:bg-[#7C6AF2] dark:hover:bg-[#6D5AE6] text-white flex items-center justify-center transition-colors disabled:opacity-40 cursor-pointer shrink-0 shadow-xs"
                  aria-label="Send message"
                >
                  <Send size={16} />
                </button>
              </form>
            </div>
          </>
        ) : (
          <div className="h-full flex flex-col items-center justify-center bg-[#F8F9FB] dark:bg-slate-950 text-[#666D7C] dark:text-slate-300 p-6 text-center">
            <div className="w-16 h-16 bg-[#F4F5F7] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-full flex items-center justify-center mb-4 shadow-xs text-[#7C6AF2] dark:text-indigo-300">
              <MessageSquare size={30} />
            </div>
            <h3 className="text-lg font-bold text-[#14151A] dark:text-white">Team Chat</h3>
            <p className="text-sm mt-1 max-w-xs text-[#666D7C] dark:text-slate-400">
              Select a person or group from the left list, or start a new direct chat.
            </p>
            <button
              type="button"
              onClick={() => setShowNewDmModal(true)}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#18181B] hover:bg-[#27272A] dark:bg-[#7C6AF2] dark:hover:bg-[#6D5AE6] text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <MessageSquarePlus size={15} /> Start New Chat
            </button>
          </div>
        )}
      </main>

      {/* 3. RIGHT PANEL: DETAILS & MEMBERS */}
      {showDetailsPanel && activeChannel && (
        <aside className="w-72 flex-shrink-0 border-l border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col h-full z-10">
          <div className="px-4 py-3.5 border-b border-[#EAECEF] dark:border-slate-800 flex items-center justify-between">
            <h3 className="font-bold text-[#14151A] dark:text-white text-sm">Channel Details</h3>
            <button type="button" 
              onClick={() => setShowDetailsPanel(false)}
              className="p-1 hover:bg-[#F4F5F7] dark:hover:bg-slate-800 rounded text-[#667085] hover:text-[#14151A]"
            >
              <X size={16} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-5">
            <div className="bg-[#F8F9FB] dark:bg-slate-800/60 border border-[#EAECEF] dark:border-slate-800 rounded-xl p-3.5">
              <h4 className="text-[10px] font-bold text-[#667085] uppercase tracking-wider mb-1.5">About</h4>
              <p className="text-[13.5px] font-bold text-[#14151A] dark:text-white">#{activeChannel.name}</p>
              {activeChannel.description ? (
                <p className="text-xs text-[#666D7C] dark:text-slate-400 mt-1">{activeChannel.description}</p>
              ) : (
                <p className="text-xs text-[#667085] italic mt-1">No description set.</p>
              )}
            </div>

            <div className="pt-6 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Members ({channelMembers.length})</h4>
              </div>

              {/* Add Member Form for Admins */}
              {isAdmin && (
                <form onSubmit={handleAddMember} className="flex gap-2 mb-4">
                  <CustomSelect 
                    value={selectedUserIdToAdd}
                    onChange={(e) => setSelectedUserIdToAdd(e.target.value)}
                    required
                    className="flex-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-xs font-medium outline-none text-slate-800 dark:text-white"
                  >
                    <option value="">Select profile...</option>
                    {workspaceProfiles
                      .filter(wp => !channelMembers.some(cm => cm.user_id === wp.id))
                      .map(wp => (
                        <option key={wp.id} value={wp.id}>{wp.full_name}</option>
                      ))}
                  </CustomSelect>
                  <button 
                    type="submit" 
                    disabled={isAddingMember || !selectedUserIdToAdd}
                    className="px-3 bg-[#18181B] hover:bg-[#27272A] text-white rounded-lg text-xs font-bold transition-all disabled:opacity-50"
                  >
                    Add
                  </button>
                </form>
              )}

              {/* Members List */}
              <div className="space-y-3">
                {channelMembers.map(mem => {
                  const memberName = resolveChatSenderName({
                    sender: mem.profiles,
                    senderId: mem.user_id,
                    channel: activeChannel,
                    currentUser: currentViewerProfile,
                    knownProfiles: workspaceProfiles,
                    channelMembers,
                  });
                  return (
                  <div key={mem.id} className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-7 h-7 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-200 flex items-center justify-center font-bold text-xs overflow-hidden">
                        {mem.profiles?.avatar_url ? (
                          <img src={mem.profiles.avatar_url} alt="avatar" className="w-full h-full object-cover" />
                        ) : (
                          getInitials(memberName)
                        )}
                      </div>
                      <div className="text-left min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{memberName}</p>
                        <p className="text-[10px] text-slate-400 capitalize truncate">{mem.role}</p>
                      </div>
                    </div>
                    {isAdmin && mem.user_id !== profile?.id && (
                      <button type="button" 
                        onClick={() => handleRemoveMember(mem.id)}
                        className="p-1 hover:bg-rose-50 text-slate-400 hover:text-rose-600 rounded"
                        title="Remove member"
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>
                  );
                })}
              </div>
            </div>

            <div className="pt-5 border-t border-[#EAECEF] dark:border-slate-800 space-y-3">
              <button type="button" 
                onClick={handleLeaveChannel}
                className="w-full py-2 bg-white hover:bg-[#FEE2E2]/50 text-[#B91C1C] border border-[#FEE2E2] dark:border-rose-900/40 dark:bg-slate-900 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <LogOut size={14} /> Leave Channel
              </button>
            </div>
          </div>
        </aside>
      )}

      {/* 4. DIALOG MODAL: CREATE CHANNEL */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
          <form onSubmit={handleCreateChannel} className="bg-white dark:bg-slate-800 rounded-3xl max-w-[95vw] sm:max-w-md w-full p-6 shadow-xl border border-slate-100 dark:border-slate-700 relative text-left space-y-4">
            <button 
              type="button"
              onClick={() => setShowCreateModal(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600"
            >
              <X size={20} />
            </button>

            <h3 className="text-lg font-bold text-slate-900 dark:text-white">Create New Channel</h3>

            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Channel Name</label>
              <input 
                type="text" 
                value={newChannelName}
                onChange={(e) => setNewChannelName(e.target.value)}
                placeholder="e.g. general"
                required
                className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#7C6AF2] text-sm font-medium"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Description (Optional)</label>
              <textarea 
                value={newChannelDesc}
                onChange={(e) => setNewChannelDesc(e.target.value)}
                placeholder="What is this channel about?"
                rows={2}
                className="w-full px-4 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#7C6AF2] text-sm font-medium resize-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Channel Type</label>
                <CustomSelect
                  value={newChannelType}
                  onChange={(e) => setNewChannelType(e.target.value as any)}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 text-sm font-semibold outline-none text-slate-800 dark:text-white"
                >
                  <option value="workspace">Workspace</option>
                  <option value="campaign">Campaign</option>
                  <option value="team">Team</option>
                  <option value="private">Private</option>
                </CustomSelect>
              </div>

              <div className="flex items-center pt-5">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input 
                    type="checkbox" 
                    checked={newChannelIsPrivate} 
                    onChange={(e) => setNewChannelIsPrivate(e.target.checked)}
                    className="w-4 h-4 text-[#7C6AF2] border-slate-300 rounded focus:ring-[#7C6AF2]"
                  />
                  <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Is Private</span>
                </label>
              </div>
            </div>

            {newChannelType === 'campaign' && (
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Link to Campaign</label>
                <CustomSelect
                  value={newChannelCampaignId}
                  onChange={(e) => setNewChannelCampaignId(e.target.value)}
                  required
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 text-sm font-semibold outline-none text-slate-800 dark:text-white"
                >
                  <option value="">Select campaign...</option>
                  {campaigns.map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </CustomSelect>
              </div>
            )}

            {newChannelType === 'team' && (
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Link to Team</label>
                <CustomSelect
                  value={newChannelTeamId}
                  onChange={(e) => setNewChannelTeamId(e.target.value)}
                  required
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 text-sm font-semibold outline-none text-slate-800 dark:text-white"
                >
                  <option value="">Select team...</option>
                  {teams.map(t => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </CustomSelect>
              </div>
            )}

            <div className="flex gap-3 pt-4">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="flex-1 py-3 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 rounded-xl text-sm font-semibold transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isCreatingChannel || !newChannelName.trim()}
                className="flex-1 py-3 bg-[#18181B] hover:bg-[#27272A] text-white rounded-xl text-sm font-semibold shadow-sm transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {isCreatingChannel && <Loader2 size={16} className="animate-spin" />}
                Create Channel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Quick Contact / Direct Message Pop-up Modal */}
      {selectedMemberForMsg && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-800 rounded-3xl max-w-[95vw] sm:max-w-md w-full p-6 shadow-xl border border-slate-100 dark:border-slate-700 relative text-left">
            <button type="button" 
              onClick={() => setSelectedMemberForMsg(null)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X size={20} />
            </button>
            
            <div className="flex items-center gap-4 mb-6">
              <div className="w-12 h-12 rounded-full bg-[#ECE8FD] text-[#7C6AF2] flex items-center justify-center font-bold text-lg overflow-hidden shrink-0">
                {selectedMemberForMsg.avatar_url ? (
                  <img src={selectedMemberForMsg.avatar_url} alt="avatar" className="w-full h-full object-cover" />
                ) : (
                  getInitials(selectedMemberForMsg.full_name || 'U')
                )}
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">{selectedMemberForMsg.full_name || 'Teammate'}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">{selectedMemberForMsg.email || 'No email'}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 bg-slate-50 dark:bg-slate-900 p-1 rounded-xl mb-4 border border-slate-200 dark:border-slate-750">
              <button
                type="button"
                onClick={() => setMessageType('direct_message')}
                className={`py-2 text-xs font-semibold rounded-lg transition-all ${messageType === 'direct_message' ? 'bg-white dark:bg-slate-800 shadow-sm text-[#7C6AF2] dark:text-[#7C6AF2]' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}
              >
                Direct Message
              </button>
              <button
                type="button"
                onClick={() => setMessageType('mention')}
                className={`py-2 text-xs font-semibold rounded-lg transition-all ${messageType === 'mention' ? 'bg-white dark:bg-slate-800 shadow-sm text-purple-600 dark:text-purple-400' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}
              >
                Mention
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Message Content</label>
              <textarea
                value={messageText}
                onChange={(e) => setMessageText(e.target.value)}
                placeholder={messageType === 'mention' ? "Hey, please check this campaign detail..." : "Hi! Just checking in about..."}
                rows={4}
                required
                className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#7C6AF2] text-sm font-medium resize-none placeholder-slate-400"
              />
            </div>

            <div className="flex gap-3 mt-6">
              <button
                type="button"
                onClick={() => setSelectedMemberForMsg(null)}
                className="flex-1 py-3 bg-slate-100 dark:bg-slate-750 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-sm font-semibold transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSendMessageToUser}
                disabled={isSendingMsg || !messageText.trim()}
                className={`flex-1 py-3 text-white rounded-xl text-sm font-semibold shadow-sm transition-colors flex items-center justify-center gap-2 ${messageType === 'mention' ? 'bg-purple-600 hover:bg-purple-700' : 'bg-[#18181B] hover:bg-[#27272A]'} disabled:opacity-50 disabled:cursor-not-allowed`}
              >
                {isSendingMsg && <Loader2 size={16} className="animate-spin" />}
                {messageType === 'mention' ? 'Mention Teammate' : 'Send Message'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. DIALOG MODAL: ATTACH ITEM */}
            {showAttachModal && (
              <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
                <div className="bg-white dark:bg-slate-800 rounded-3xl max-w-[95vw] sm:max-w-md w-full p-6 shadow-xl border border-slate-100 dark:border-slate-700 relative text-left space-y-4">
                  <button 
                    type="button"
                    onClick={() => setShowAttachModal(false)}
                    className="absolute top-4 right-4 text-slate-400 hover:text-slate-650"
                  >
                    <X size={20} />
                  </button>

                  <h3 className="text-lg font-bold text-slate-900 dark:text-white">Attach Item to Message</h3>
                  
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Item Type</label>
                    <CustomSelect
                      value={attachType}
                      onChange={(e) => {
                        setAttachType(e.target.value as any);
                        setAttachEntityId('');
                      }}
                      className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 text-sm font-semibold outline-none text-slate-800 dark:text-white"
                    >
                      <option value="campaign">Campaign</option>
                      <option value="media_program">Media Program</option>
                      <option value="task">Assignment / Task</option>
                    </CustomSelect>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Select Entity</label>
                    <CustomSelect
                      value={attachEntityId}
                      onChange={(e) => setAttachEntityId(e.target.value)}
                      required
                      searchable
                      searchPlaceholder={
                        attachType === 'campaign'
                          ? 'Search campaign...'
                          : attachType === 'media_program'
                            ? 'Search media program...'
                            : 'Search task / assignment...'
                      }
                      className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 text-sm font-semibold outline-none text-slate-800 dark:text-white"
                    >
                      <option value="">Choose item...</option>
                      {attachType === 'campaign' && campaigns.map(c => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                      {attachType === 'media_program' && programs.map(p => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                      {attachType === 'task' && tasks.map(t => (
                        <option key={t.id} value={t.id}>{t.title}</option>
                      ))}
                    </CustomSelect>
                  </div>

                  <div className="flex gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setShowAttachModal(false)}
                      className="flex-1 py-3 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 rounded-xl text-sm font-semibold transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={!attachEntityId}
                      onClick={() => {
                        let title = 'Selected Item';
                        if (attachType === 'campaign') {
                          title = campaigns.find(c => c.id === attachEntityId)?.name || title;
                        } else if (attachType === 'media_program') {
                          title = programs.find(p => p.id === attachEntityId)?.name || title;
                        } else if (attachType === 'task') {
                          title = tasks.find(t => t.id === attachEntityId)?.title || title;
                        }
                        setAttachedEntity({ type: attachType, id: attachEntityId, title });
                        setShowAttachModal(false);
                      }}
                      className="flex-1 py-3 bg-[#18181B] hover:bg-[#27272A] text-white rounded-xl text-sm font-semibold shadow-sm transition-colors disabled:opacity-50"
                    >
                      Attach Item
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* 6. DIALOG MODAL: SCHEDULE MEETING */}
            {showMeetingModal && (
              <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-2 sm:p-4 animate-in fade-in duration-200 overflow-y-auto">
                <form onSubmit={handleCreateMeeting} className="bg-white dark:bg-slate-800 rounded-3xl max-w-[95vw] sm:max-w-lg w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6 shadow-xl border border-slate-100 dark:border-slate-700 relative text-left space-y-4">
                  <button 
                    type="button"
                    onClick={() => setShowMeetingModal(false)}
                    className="absolute top-4 right-4 text-slate-400 hover:text-slate-650"
                  >
                    <X size={20} />
                  </button>

                  <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Video className="text-purple-500" size={20} /> Schedule Contextual Meeting
                  </h3>

                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Meeting Title *</label>
                    <input 
                      type="text" 
                      value={meetingTitle}
                      onChange={(e) => setMeetingTitle(e.target.value)}
                      placeholder="e.g. Content Editorial Sync"
                      required
                      className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#7C6AF2] text-sm font-medium"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Date *</label>
                      <input 
                        type="date" 
                        value={meetingDate}
                        onChange={(e) => setMeetingDate(e.target.value)}
                        required
                        className="w-full px-4 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#7C6AF2] text-sm font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Timezone</label>
                      <input 
                        type="text" 
                        value={meetingTimezone}
                        disabled
                        className="w-full px-4 py-2 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-500 outline-none text-sm font-semibold"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Start Time *</label>
                      <input 
                        type="time" 
                        value={meetingStartTime}
                        onChange={(e) => setMeetingStartTime(e.target.value)}
                        required
                        className="w-full px-4 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#7C6AF2] text-sm font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">End Time *</label>
                      <input 
                        type="time" 
                        value={meetingEndTime}
                        onChange={(e) => setMeetingEndTime(e.target.value)}
                        required
                        className="w-full px-4 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#7C6AF2] text-sm font-semibold"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Link to Context Type</label>
                      <CustomSelect
                        value={meetingContextType}
                        onChange={(e) => {
                          setMeetingContextType(e.target.value);
                          setMeetingContextId('');
                        }}
                        className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-sm font-semibold outline-none text-slate-800 dark:text-white"
                      >
                        <option value="workspace">Workspace General</option>
                        <option value="campaign">Campaign</option>
                        <option value="media_program">Media Program</option>
                        <option value="task">Task / Assignment</option>
                      </CustomSelect>
                    </div>

                    {meetingContextType !== 'workspace' && (
                      <div>
                        <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Context Entity</label>
                        <CustomSelect
                          value={meetingContextId}
                          onChange={(e) => setMeetingContextId(e.target.value)}
                          required
                          className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-sm font-semibold outline-none text-slate-800 dark:text-white"
                        >
                          <option value="">Choose item...</option>
                          {meetingContextType === 'campaign' && campaigns.map(c => (
                            <option key={c.id} value={c.id}>{c.name}</option>
                          ))}
                          {meetingContextType === 'media_program' && programs.map(p => (
                            <option key={p.id} value={p.id}>{p.name}</option>
                          ))}
                          {meetingContextType === 'task' && tasks.map(t => (
                            <option key={t.id} value={t.id}>{t.title}</option>
                          ))}
                        </CustomSelect>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Agenda Summary</label>
                    <textarea 
                      value={meetingAgenda}
                      onChange={(e) => setMeetingAgenda(e.target.value)}
                      placeholder="Outline topics to discuss..."
                      rows={2}
                      className="w-full px-4 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#7C6AF2] text-sm font-medium resize-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Meeting Link / URL (Optional)</label>
                    <input 
                      type="url" 
                      value={meetingUrl}
                      onChange={(e) => setMeetingUrl(e.target.value)}
                      placeholder="e.g. https://meet.google.com/abc-defg-hij"
                      className="w-full px-4 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#7C6AF2] text-sm font-medium"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Location / Venue (Optional)</label>
                    <input 
                      type="text" 
                      value={meetingLocation}
                      onChange={(e) => setMeetingLocation(e.target.value)}
                      placeholder="e.g. Conference Room A or Remote"
                      className="w-full px-4 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#7C6AF2] text-sm font-medium"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Invite Participants</label>
                    <div className="max-h-36 overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-xl p-3 space-y-2.5 bg-slate-50 dark:bg-slate-900">
                      {workspaceProfiles.map(wp => (
                        <label key={wp.id} className="flex items-center gap-2.5 cursor-pointer text-xs font-semibold select-none text-slate-800 dark:text-slate-250">
                          <input 
                            type="checkbox"
                            checked={meetingParticipants.includes(wp.id)}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setMeetingParticipants(prev => [...prev, wp.id]);
                              } else {
                                setMeetingParticipants(prev => prev.filter(id => id !== wp.id));
                              }
                            }}
                            className="w-4 h-4 text-[#7C6AF2] border-slate-350 rounded focus:ring-[#7C6AF2]"
                          />
                          <div className="w-5 h-5 rounded-full bg-slate-200 dark:bg-slate-700 flex items-center justify-center font-bold text-[9px] overflow-hidden text-slate-600 dark:text-slate-200">
                            {wp.avatar_url ? <img src={wp.avatar_url} className="w-full h-full object-cover" /> : getInitials(wp.full_name)}
                          </div>
                          <span>{wp.full_name}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="flex gap-3 pt-4">
                    <button
                      type="button"
                      onClick={() => setShowMeetingModal(false)}
                      className="flex-1 py-3 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 rounded-xl text-sm font-semibold transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isSchedulingMeeting}
                      className="flex-1 py-3 bg-[#18181B] hover:bg-[#27272A] text-white rounded-xl text-sm font-semibold shadow-sm transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                      {isSchedulingMeeting && <Loader2 size={16} className="animate-spin" />}
                      Schedule Meeting
                    </button>
                  </div>
                </form>
              </div>
            )}

      {/* Context Menu */}
      {contextMenu && (
        <div 
          className="fixed z-[9999] w-48 bg-white dark:bg-slate-800 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 py-1 overflow-hidden"
          style={{
            top: typeof window !== 'undefined' ? Math.max(12, Math.min(contextMenu.y, window.innerHeight - 230)) : contextMenu.y,
            left: typeof window !== 'undefined' ? Math.max(12, Math.min(contextMenu.x, window.innerWidth - 204)) : contextMenu.x,
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-3 py-2 text-xs font-semibold text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-700/50 mb-1">
            #{contextMenu.channel.name}
          </div>
          
          <button type="button" 
            onClick={() => {
              const isPinned = pinnedChannels.includes(contextMenu.channel.id);
              let newPinned;
              if (isPinned) {
                newPinned = pinnedChannels.filter(id => id !== contextMenu.channel.id);
              } else {
                newPinned = [...pinnedChannels, contextMenu.channel.id];
              }
              setPinnedChannels(newPinned);
              localStorage.setItem('pinnedChannels', JSON.stringify(newPinned));
              setContextMenu(null);
            }}
            className="w-full text-left px-3 py-2 text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/50 flex items-center gap-2"
          >
            {pinnedChannels.includes(contextMenu.channel.id) ? 'Unpin Channel' : 'Pin to top'}
          </button>
          
          {isAdmin && contextMenu.channel.channel_type !== 'private' && (
            <button type="button" 
              onClick={async () => {
                const isPriv = contextMenu.channel.is_private;
                try {
                  await chatService.updateChannel(contextMenu.channel.id, { is_private: !isPriv });
                  showToast.success(`Channel made ${!isPriv ? 'private' : 'public'}`);
                  await loadChannels();
                } catch (e) {
                  showToast.error("Failed to update channel privacy");
                }
                setContextMenu(null);
              }}
              className="w-full text-left px-3 py-2 text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/50 flex items-center gap-2"
            >
              {contextMenu.channel.is_private ? 'Make Public' : 'Make Private'}
            </button>
          )}

          {isAdmin && (
            <button type="button" 
              onClick={() => {
                setGenericConfirm({
                  open: true,
                  title: 'Delete Channel',
                  description: 'Are you sure you want to permanently delete this channel? This action cannot be undone.',
                  confirmLabel: 'Delete',
                  onConfirm: async () => {
                    try {
                      await chatService.deleteChannel(contextMenu.channel.id);
                      showToast.success("Channel deleted permanently");
                      if (currentChannelId === contextMenu.channel.id) {
                        setSearchParams({});
                      }
                      await loadChannels();
                    } catch (e) {
                      showToast.error("Failed to delete channel");
                    } finally {
                      setGenericConfirm(prev => ({ ...prev, open: false }));
                    }
                  }
                });
                setContextMenu(null);
              }}
              className="w-full text-left px-3 py-2 text-sm text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/20 flex items-center gap-2 border-t border-slate-100 dark:border-slate-700/50 mt-1"
            >
              <Trash2 size={14} /> Delete Channel
            </button>
          )}

          <button type="button" 
            onClick={() => {
              setGenericConfirm({
                open: true,
                title: 'Hide / Leave Channel',
                description: 'Are you sure you want to remove this channel from your view?',
                confirmLabel: 'Remove',
                onConfirm: async () => {
                  try {
                    await chatService.leaveChannel(contextMenu.channel.id);
                    
                    // Also add to hidden channels so public channels disappear from view
                    const newHidden = [...hiddenChannels, contextMenu.channel.id];
                    setHiddenChannels(newHidden);
                    localStorage.setItem('hiddenChannels', JSON.stringify(newHidden));
                    
                    showToast.success("Removed from channel");
                    if (currentChannelId === contextMenu.channel.id) {
                      setSearchParams({});
                    }
                    await loadChannels();
                  } catch (e) {
                    showToast.error("Failed to leave channel");
                  } finally {
                    setGenericConfirm(prev => ({ ...prev, open: false }));
                  }
                }
              });
              setContextMenu(null);
            }}
            className="w-full text-left px-3 py-2 text-sm text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700/50 flex items-center gap-2 border-t border-slate-100 dark:border-slate-700/50 mt-1"
          >
            <Trash2 size={14} /> Hide / Leave
          </button>
        </div>
      )}

      {/* WhatsApp-Style Message Context Menu (Right-Click / Long-Press) */}
      {messageContextMenu && (
        <ChatMessageContextMenu
          menu={messageContextMenu}
          onClose={() => setMessageContextMenu(null)}
          onReact={handleAddReaction}
          onReply={setReplyingToMessage}
          onCopy={async (content) => {
            try {
              await navigator.clipboard.writeText(content);
              showToast.success('Message copied');
            } catch {
              showToast.error('Failed to copy message');
            }
          }}
          onEdit={(msg) => {
            setEditingMessageId(msg.id);
            setEditInput(msg.content);
          }}
          onRemoveAttachment={handleRemoveAttachment}
          onDeleteForMe={handleDeleteMessageForMe}
          onDeleteForEveryone={handleDeleteMessage}
          isStarred={starredIds.includes(messageContextMenu.msg.id)}
          isPinned={pinnedIds.includes(messageContextMenu.msg.id)}
          onStar={handleToggleStar}
          onPin={handleTogglePin}
          onForward={(m) => setForwardMessages([m])}
          onInfo={setInfoMessage}
          onSelect={startSelect}
        />
      )}

      {forwardMessages && (
        <ChatForwardModal
          count={forwardMessages.length}
          targets={forwardTargets()}
          isSending={isForwarding}
          onClose={() => setForwardMessages(null)}
          onSend={handleForward}
        />
      )}

      {infoMessage && (
        <ChatMessageInfoModal
          msg={infoMessage}
          senderName={getMessageSenderName(infoMessage)}
          members={otherMembersForReceipts}
          onClose={() => setInfoMessage(null)}
        />
      )}

      {/* Global click to close context menu */}
      {(contextMenu || messageContextMenu) && (
        <div
          className="fixed inset-0 z-[9998]"
          onClick={() => {
            setContextMenu(null);
            setMessageContextMenu(null);
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            setContextMenu(null);
            setMessageContextMenu(null);
          }}
        />
      )}

      {/* Clear Chat Confirm Dialog */}
      <ConfirmDialog 
        open={isClearChatModalOpen}
        title="Clear Chat History"
        description="Are you sure you want to clear your chat history for this channel? This will only clear it for you, not for other users. This action cannot be undone."
        confirmLabel="Clear History"
        onConfirm={confirmClearChat}
        onCancel={() => setIsClearChatModalOpen(false)}
      />

      {/* New Direct Chat Modal */}
      {showNewDmModal && (
        <div
          className="fixed inset-0 z-[120] bg-slate-950/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowNewDmModal(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-700 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-[#18181B] dark:bg-slate-950 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageSquarePlus size={16} />
                <h3 className="text-sm font-bold">Start Direct Chat</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowNewDmModal(false)}
                className="p-1 rounded-full hover:bg-white/15 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-[#EAECEF] dark:divide-slate-800">
              {workspaceProfiles
                .filter((p) => p.id && p.id !== (currentUserId || profile?.id))
                .map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setShowNewDmModal(false);
                      void handleOpenDirectMessage(p.id);
                    }}
                    className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-[#F8F9FB] dark:hover:bg-slate-800/60 transition-colors cursor-pointer text-left"
                  >
                    <div className="w-9 h-9 rounded-full overflow-hidden bg-[#ECE8FD] text-[#7C6AF2] dark:bg-indigo-950/60 dark:text-indigo-300 flex items-center justify-center font-bold text-xs shrink-0">
                      {p.avatar_url ? (
                        <img src={p.avatar_url} alt="" className="w-full h-full object-cover" />
                      ) : (
                        getInitials(p.full_name || p.email || 'U')
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13.5px] font-semibold text-[#14151A] dark:text-white truncate">
                        {p.full_name || p.email}
                      </p>
                      {p.email && (
                        <p className="text-[11px] text-[#666D7C] dark:text-slate-400 truncate">{p.email}</p>
                      )}
                    </div>
                  </button>
                ))}
              {workspaceProfiles.filter((p) => p.id && p.id !== (currentUserId || profile?.id)).length === 0 && (
                <p className="px-4 py-8 text-center text-xs text-[#666D7C]">No teammates available yet.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Generic Confirm Dialog */}
      <ConfirmDialog 
        open={genericConfirm.open}
        title={genericConfirm.title}
        description={genericConfirm.description}
        confirmLabel={genericConfirm.confirmLabel}
        onConfirm={genericConfirm.onConfirm}
        onCancel={() => setGenericConfirm(prev => ({ ...prev, open: false }))}
      />
      </div>
    </div>
  );
}
