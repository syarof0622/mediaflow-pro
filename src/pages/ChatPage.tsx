import { CustomSelect } from '../components/ui/CustomSelect';
import { useDemoStore } from '../store/demoStore';
import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { useAppStore } from '../store/appStore';
import { 
  MessageSquare, Plus, Trash2, Edit2, Send, Users, Info, 
  Hash, Briefcase, Shield, Lock, Volume2, VolumeX, LogOut, 
  Loader2, X, Smile, AlertCircle, RefreshCw, ChevronRight, CornerUpLeft,
  Calendar, Video, MapPin, Clock, CheckCircle, XCircle, HelpCircle, AlertTriangle, ExternalLink,
  Paperclip, FileText, Image, Download, ZoomIn, Menu, EyeOff, Search
} from 'lucide-react';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { chatService, ChatChannel, ChatChannelMember, ChatMessage } from '../services/chatService';
import { resolveChatSenderName, resolvePrivateChannelPartnerName } from '../lib/chatDisplayHelpers';
import { decryptMessage } from '../services/encryptionService';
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

export const ChatPage = ({ isWidget = false }: { isWidget?: boolean }) => {
  const [searchParams, setSearchParamsOriginal] = useSearchParams();
  const navigate = useNavigate();
  const { workspace: authWorkspace, profile, session, workspaceRole } = useAuthStore();
  const currentUserId = session?.user?.id || profile?.id || null;
  const { currentWorkspace: mockWorkspace } = useDemoStore();
  const activeWorkspace = (isSupabaseConfigured ? authWorkspace : mockWorkspace);

  const [widgetChannelId, setWidgetChannelId] = useState<string>('');
  const currentChannelId = isWidget ? widgetChannelId : (searchParams.get('channel') || '');

  const setSearchParams = (params: any, opts?: any) => {
    if (isWidget && params && params.channel !== undefined) {
      setWidgetChannelId(params.channel);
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
  const [isSending, setIsSending] = useState(false);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editInput, setEditInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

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

  // References for scrolling
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const realtimeSubRef = useRef<any>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // File Attachment States
  const [pendingFile, setPendingFile] = useState<{ file: File; previewUrl: string; type: 'image' | 'pdf' } | null>(null);
  const [isUploadingFile, setIsUploadingFile] = useState(false);
  // Lightbox state for image preview
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const isAdmin = workspaceRole === 'owner' || workspaceRole === 'admin';

  // Collapsible Categories state for hierarchy
  const [collapsedCampaigns, setCollapsedCampaigns] = useState<Record<string, boolean>>({});
  const [collapsedTeams, setCollapsedTeams] = useState<Record<string, boolean>>({});

  // Mentions State
  const [mentionQuery, setMentionQuery] = useState('');
  const [showMentionDropdown, setShowMentionDropdown] = useState(false);
  const [mentionSearch, setMentionSearch] = useState('');
  const [privateChatSearch, setPrivateChatSearch] = useState('');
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
  const [uploadProgressPercent, setUploadProgressPercent] = useState<number | null>(null);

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
                ? 'font-bold text-white opacity-90'
                : 'font-bold text-[#7C6AF2] dark:text-[#7C6AF2]'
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
                ? 'font-bold text-white underline cursor-pointer opacity-90 hover:opacity-100'
                : 'font-bold text-[#7C6AF2] dark:text-[#7C6AF2] cursor-pointer hover:underline'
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
  const loadChannels = async () => {
    if (!activeWorkspace?.id) return;
    setIsLoadingChannels(true);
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
        setSearchParams({ channel: generalChan.id });
      } else if (data && data.length > 0 && !currentChannelId) {
        // Auto-select first channel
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
      () => void loadChannels()
    );
    return () => {
      void subscription?.unsubscribe();
    };
  }, [activeWorkspace?.id, profile?.id]);

  // Load messages & members for the active channel
  useEffect(() => {
    if (!currentChannelId) {
      setActiveChannel(null);
      setMessages([]);
      setChannelMembers([]);
      return;
    }

    const loadChannelData = async () => {
      setIsLoadingMessages(true);
      try {
        const [chan, msgList, memList] = await Promise.all([
          chatService.getChannel(currentChannelId),
          chatService.listMessages(currentChannelId),
          chatService.listChannelMembers(currentChannelId)
        ]);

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
          
          setMessages(finalMsgs);
          setChannelMembers(memList || []);
          const memberProfiles = (memList || []).map((m) => m.profiles).filter(Boolean);
          if (memberProfiles.length > 0) {
            setWorkspaceProfiles((prev) => {
              const seen = new Set(prev.map((p) => p.id));
              const additions = memberProfiles.filter((mp) => mp && !seen.has(mp.id));
              return additions.length > 0 ? [...prev, ...additions] : prev;
            });
          }
          chatService.markChannelAsRead(currentChannelId);
        }
      } catch (err) {
        console.error('Error loading channel data:', err);
      } finally {
        setIsLoadingMessages(false);
        setTimeout(scrollToBottom, 50);
      }
    };

    loadChannelData();

    // Setup Realtime Subscription
    if (realtimeSubRef.current) {
      realtimeSubRef.current.unsubscribe();
    }

    const handleRealtimeMessage = async (payload: any) => {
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
          
          let finalContent = payload.new.content;
          const currentChan = activeChannelRef.current?.id === currentChannelId
            ? activeChannelRef.current
            : await chatService.getChannel(currentChannelId);
          const encryptionKey = (currentChan?.metadata as any)?.encryption_key;
          if (encryptionKey) {
            finalContent = await decryptMessage(finalContent, encryptionKey);
          }

          const formattedMessage: ChatMessage = {
            ...payload.new,
            content: finalContent,
            sender: senderInfo,
            chat_message_reactions: []
          };
          setMessages(prev => {
            if (prev.some(m => m.id === formattedMessage.id)) return prev;
            return [...prev, formattedMessage];
          });
          setTimeout(scrollToBottom, 50);
        } else if (payload.eventType === 'UPDATE') {
          let finalContent = payload.new.content;
          const currentChan = activeChannelRef.current?.id === currentChannelId
            ? activeChannelRef.current
            : await chatService.getChannel(currentChannelId);
          const encryptionKey = (currentChan?.metadata as any)?.encryption_key;
          if (encryptionKey) {
            finalContent = await decryptMessage(finalContent, encryptionKey);
          }
          // Safely merge only the relevant fields to avoid destroying nested relations like sender profile and reactions
          setMessages(prev => prev.map(m => m.id === payload.new.id ? { ...m, content: finalContent, edited_at: payload.new.edited_at, metadata: payload.new.metadata } : m));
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
          setMessages((prev) =>
            prev.map((m) => (m.id === targetMsgId ? { ...m, chat_message_reactions: freshReactions } : m))
          );
        } catch (err) {
          console.error(err);
        }
      }
    };

    realtimeSubRef.current = chatService.subscribeToChannelMessages(currentChannelId, handleRealtimeMessage);

    return () => {
      if (realtimeSubRef.current) {
        realtimeSubRef.current.unsubscribe();
      }
    };
  }, [currentChannelId]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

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
      
      setTimeout(scrollToBottom, 50);
    } catch (err: any) {
      console.error(err);
      showToast.error(err.message || "Failed to schedule meeting.");
    } finally {
      setIsSchedulingMeeting(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const hasText = !!messageInput.trim();
    const hasFile = !!pendingFile;
    if (!hasText && !hasFile) return;
    if (!currentChannelId || isSending) return;

    const originalContent = messageInput.trim();
    setIsSending(true);
    try {
      let sentMsg;

      // — File attachment message —
      if (hasFile && pendingFile) {
        setIsUploadingFile(true);
        setUploadProgressPercent(0);
        let attachmentMeta: { url: string; storagePath?: string; name: string; size: number; mimeType: string };
        try {
          attachmentMeta = await chatService.uploadFileAttachment(
            pendingFile.file, 
            activeWorkspace!.id, 
            currentChannelId,
            (percent) => setUploadProgressPercent(percent)
          );
        } catch (uploadError) {
          throw uploadError instanceof Error ? uploadError : new Error('Attachment upload failed');
        } finally {
          setIsUploadingFile(false);
          setUploadProgressPercent(null);
        }
        sentMsg = await chatService.sendMessageWithAttachment(
          currentChannelId,
          originalContent,
          attachmentMeta,
          replyingToMessage?.id || null
        );
        URL.revokeObjectURL(pendingFile.previewUrl);
        setPendingFile(null);

      } else if (attachedEntity) {
        // — Entity context attachment —
        const contextType = activeChannel?.context_type || 'workspace';
        const contextId = activeChannel?.context_id || activeChannel?.id;
        sentMsg = await chatService.sendContextMessage(
          currentChannelId, originalContent, contextType, contextId,
          { type: attachedEntity.type, id: attachedEntity.id }
        );
        await chatContextService.linkEntityToMessage(sentMsg.id, attachedEntity.type, attachedEntity.id);
      } else {
        // — Plain text —
        sentMsg = await chatService.sendMessage(currentChannelId, originalContent, {}, replyingToMessage?.id || null);
      }

      setMessages(prev => {
        if (prev.some(m => m.id === sentMsg.id)) return prev;
        // Inject plaintext back into sentMsg for optimistic UI to avoid Ciphertext Flash
        return [...prev, { ...sentMsg, content: originalContent }];
      });
      setMessageInput('');
      setReplyingToMessage(null);
      setAttachedEntity(null);
      setTimeout(scrollToBottom, 50);
    } catch (err) {
      console.error(err);
      showToast.error(`Failed to send message: ${err?.message || err}`);
    } finally {
      setIsSending(false);
    }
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
          await chatService.removeAttachmentFromMessage(msg.id, msg.metadata);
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
    const isPDF = file.type === 'application/pdf';
    if (!isImage && !isPDF) {
      showToast.error('Only images (JPG, PNG, GIF, WebP) and PDF files are supported.');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      showToast.error('Maximum file size is 20 MB.');
      return;
    }
    const previewUrl = URL.createObjectURL(file);
    setPendingFile({ file, previewUrl, type: isImage ? 'image' : 'pdf' });
  };

  const handleClearChat = async () => {
    if (!currentChannelId) return;
    setIsClearChatModalOpen(true);
  };

  const confirmClearChat = () => {
    if (!currentChannelId) return;
    const newCleared = { ...clearedChats, [currentChannelId]: new Date().toISOString() };
    setClearedChats(newCleared);
    localStorage.setItem('clearedChats', JSON.stringify(newCleared));
    setMessages([]);
    setIsClearChatModalOpen(false);
    showToast.success('Chat history cleared for you.');
  };

  const handleDeleteMessage = async (messageId: string) => {
    try {
      await chatService.deleteMessage(messageId);
      showToast.success('Message deleted.');
    } catch (err) {
      console.error(err);
      showToast.error('Failed to delete message.');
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

  const getDmDisplayName = (chan: ChatChannel) =>
    resolvePrivateChannelPartnerName(chan, currentViewerProfile, workspaceProfiles);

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

  return (
    <div className={`flex flex-col overflow-hidden bg-[#F8F9FB] sm:bg-white dark:bg-slate-950 relative ${isWidget ? 'h-full w-full' : 'mobile-page-canvas flex-1 h-full'}`}>
      
      {!isWidget && (
        <div className="flex-shrink-0 px-4 sm:px-7 pt-2.5 sm:pt-6 pb-2 sm:pb-3.5 bg-white dark:bg-slate-950 border-b border-[#EAECEF] dark:border-slate-800 flex flex-col gap-2 z-10 relative">
          <PageHeader
            title="Team Chat"
            subtitle="Campaign rooms, channel threads, and direct team messages."
            subtitleClassName="hidden sm:block truncate"
            actions={
              isAdmin ? (
                <button
                  type="button"
                  onClick={() => setShowCreateModal(true)}
                  className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Plus size={14} /> <span className="hidden sm:inline">New Channel</span>
                </button>
              ) : undefined
            }
            actionsClassName="flex items-center gap-2 shrink-0"
          />

          {/* Mobile Quick Channel Pill Bar matching P7JRlo */}
          <div className="flex md:hidden items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {channels.slice(0, 8).map(chan => (
              <button
                key={`mob-pill-${chan.id}`}
                type="button"
                onClick={() => { setSearchParams({ channel: chan.id }); setIsMobileSidebarOpen(false); }}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors ${
                  currentChannelId === chan.id
                    ? 'bg-[#18181B] text-white'
                    : 'bg-[#F4F5F7] text-[#666D7C]'
                }`}
              >
                {chan.channel_type === 'private' ? chan.name : `#${chan.name}`}
              </button>
            ))}
          </div>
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

      {/* 1. LEFT SIDEBAR: CHANNEL LIST */}
      <aside className={`
        absolute md:relative z-50 md:z-10 h-full w-64 flex-shrink-0 border-r border-[#EAECEF] dark:border-slate-800 bg-[#FAFAFB] dark:bg-slate-900 flex flex-col transform transition-transform duration-300 ease-out
        ${isMobileSidebarOpen || (isWidget && !currentChannelId) ? 'translate-x-0 w-full md:w-full border-r-0' : '-translate-x-full md:translate-x-0'}
        ${isWidget && currentChannelId ? 'hidden' : ''}
      `}>
        {isWidget && (
          <div className="p-3.5 border-b border-[#EAECEF] dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#14151A] dark:text-white flex items-center gap-2">
              <MessageSquare className="text-[#7C6AF2]" size={16} /> Channels
            </h2>
            {isAdmin && (
              <button type="button" 
                onClick={() => setShowCreateModal(true)}
                className="p-1.5 hover:bg-[#F4F5F7] dark:hover:bg-slate-800 rounded-lg text-[#666D7C] hover:text-[#14151A] transition-colors"
                title="Create Channel"
              >
                <Plus size={16} />
              </button>
            )}
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-2.5 py-3.5 space-y-5">
          {isLoadingChannels ? (
            <div className="space-y-4 px-1" role="status" aria-label="Loading channels...">
              {Array.from({ length: 2 }).map((_, grp) => (
                <div key={grp} className="space-y-2">
                  <SkeletonBlock className="h-3 w-24 rounded mx-2" />
                  {Array.from({ length: 4 }).map((_, idx) => (
                    <SkeletonBlock key={idx} className="h-8 w-full rounded-lg" />
                  ))}
                </div>
              ))}
            </div>
          ) : (
            <>
          
          {/* Pinned Channels */}
          {pinnedChannels.length > 0 && (
            <div>
              <h3 className="px-3 text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2">
                Pinned Channels
              </h3>
              <div className="space-y-0.5">
                {channels.filter(c => pinnedChannels.includes(c.id)).map(chan => (
                  <ChannelItem 
                    key={`pinned-${chan.id}`} 
                    chan={{ ...chan, name: getDmDisplayName(chan) }} 
                    isActive={currentChannelId === chan.id} 
                    onClick={() => { setSearchParams({ channel: chan.id }); setIsMobileSidebarOpen(false); }} 
                    onContextMenu={(e) => { e.preventDefault(); setContextMenu({ x: e.clientX, y: e.clientY, channel: chan }); }}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Workspace Channels */}
          <div>
            <h3 className="px-3 text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2 flex items-center justify-between">
              Workspace Channels
            </h3>
            <div className="space-y-0.5">
              {workspaceChans.map(chan => (
                <ChannelItem 
                  key={chan.id} 
                  chan={chan} 
                  isActive={currentChannelId === chan.id} 
                  onClick={() => { setSearchParams({ channel: chan.id }); setIsMobileSidebarOpen(false); }}
                  onContextMenu={(e) => { e.preventDefault(); setContextMenu({ x: e.clientX, y: e.clientY, channel: chan }); }} 
                />
              ))}
              {workspaceChans.length === 0 && (
                <p className="px-3 text-xs text-slate-400 italic">No workspace channels</p>
              )}
            </div>
          </div>

          {/* Campaign Channels */}
          <div>
            <h3 className="px-3 text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2">
              Campaign Channels
            </h3>
            <div className="space-y-2">
              {campaignChannelsGrouped.map(group => {
                const isCollapsed = collapsedCampaigns[group.campaignId];
                return (
                  <div key={group.campaignId} className="space-y-0.5">
                    <button type="button" 
                      onClick={() => toggleCampaignCollapse(group.campaignId)}
                      className="w-full flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 transition-colors"
                    >
                      <ChevronRight size={12} className={`transform transition-transform ${isCollapsed ? '' : 'rotate-90'}`} />
                      <Briefcase size={12} className="text-[#7C6AF2]" />
                      <span className="truncate">{group.campaignName}</span>
                    </button>
                    {!isCollapsed && (
                      <div className="pl-4 border-l border-slate-100 dark:border-slate-800 ml-4 space-y-0.5">
                        {group.channels.map(chan => (
                          <ChannelItem 
                            key={chan.id} 
                            chan={chan} 
                            isActive={currentChannelId === chan.id} 
                            onClick={() => { setSearchParams({ channel: chan.id }); setIsMobileSidebarOpen(false); }}
                  onContextMenu={(e) => { e.preventDefault(); setContextMenu({ x: e.clientX, y: e.clientY, channel: chan }); }} 
                          />
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
              
              {otherCampaignChans.length > 0 && (
                <div className="space-y-0.5">
                  <div className="px-3 py-1 text-xs font-semibold text-slate-400 uppercase tracking-wider">Other Campaigns</div>
                  {otherCampaignChans.map(chan => (
                    <ChannelItem 
                      key={chan.id} 
                      chan={chan} 
                      isActive={currentChannelId === chan.id} 
                      onClick={() => { setSearchParams({ channel: chan.id }); setIsMobileSidebarOpen(false); }}
                  onContextMenu={(e) => { e.preventDefault(); setContextMenu({ x: e.clientX, y: e.clientY, channel: chan }); }} 
                    />
                  ))}
                </div>
              )}

              {campaignChannelsGrouped.length === 0 && otherCampaignChans.length === 0 && (
                <p className="px-3 text-xs text-slate-400 italic">No campaign channels</p>
              )}
            </div>
          </div>

          {/* Team Channels */}
          <div>
            <h3 className="px-3 text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2">
              Team Channels
            </h3>
            <div className="space-y-2">
              {teamChannelsGrouped.map(group => {
                const isCollapsed = collapsedTeams[group.teamId];
                return (
                  <div key={group.teamId} className="space-y-0.5">
                    <button type="button" 
                      onClick={() => toggleTeamCollapse(group.teamId)}
                      className="w-full flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 transition-colors"
                    >
                      <ChevronRight size={12} className={`transform transition-transform ${isCollapsed ? '' : 'rotate-90'}`} />
                      <Shield size={12} style={{ color: group.color }} />
                      <span className="truncate">{group.teamName}</span>
                    </button>
                    {!isCollapsed && (
                      <div className="pl-4 border-l border-slate-100 dark:border-slate-800 ml-4 space-y-0.5">
                        {group.channels.map(chan => (
                          <ChannelItem 
                            key={chan.id} 
                            chan={chan} 
                            isActive={currentChannelId === chan.id} 
                            onClick={() => { setSearchParams({ channel: chan.id }); setIsMobileSidebarOpen(false); }}
                  onContextMenu={(e) => { e.preventDefault(); setContextMenu({ x: e.clientX, y: e.clientY, channel: chan }); }} 
                          />
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
              
              {otherTeamChans.length > 0 && (
                <div className="space-y-0.5">
                  <div className="px-3 py-1 text-xs font-semibold text-slate-400 uppercase tracking-wider">Other Teams</div>
                  {otherTeamChans.map(chan => (
                    <ChannelItem 
                      key={chan.id} 
                      chan={chan} 
                      isActive={currentChannelId === chan.id} 
                      onClick={() => { setSearchParams({ channel: chan.id }); setIsMobileSidebarOpen(false); }}
                  onContextMenu={(e) => { e.preventDefault(); setContextMenu({ x: e.clientX, y: e.clientY, channel: chan }); }} 
                    />
                  ))}
                </div>
              )}

              {teamChannelsGrouped.length === 0 && otherTeamChans.length === 0 && (
                <p className="px-3 text-xs text-slate-400 italic">No team channels</p>
              )}
            </div>
          </div>

          {/* Private Channels */}
          <div>
            <div className="px-3 mb-2 flex items-center justify-between">
              <h3 className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                Private Chats
              </h3>
            </div>
            
            <div className="px-3 mb-2">
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" size={12} />
                <input
                  type="text"
                  placeholder="Search user..."
                  value={privateChatSearch}
                  onChange={(e) => setPrivateChatSearch(e.target.value)}
                  className="w-full pl-7 pr-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-xs outline-none focus:border-[#7C6AF2] dark:focus:border-[#7C6AF2] transition-colors text-slate-800 dark:text-slate-200"
                />
              </div>
            </div>

            <div className="space-y-0.5">
              {privateChans.filter(chan => {
                if (!privateChatSearch) return true;
                return getDmDisplayName(chan).toLowerCase().includes(privateChatSearch.toLowerCase());
              }).map(chan => (
                <ChannelItem
                  key={chan.id}
                  chan={{ ...chan, name: getDmDisplayName(chan) }}
                  isActive={currentChannelId === chan.id}
                  onClick={() => { setSearchParams({ channel: chan.id }); setIsMobileSidebarOpen(false); }}
                  onContextMenu={(e) => { e.preventDefault(); setContextMenu({ x: e.clientX, y: e.clientY, channel: chan }); }}
                />
              ))}
              
              {/* Show un-chatted users if searching */}
              {privateChatSearch && workspaceProfiles
                .filter(p => p.id !== profile?.id && p.full_name?.toLowerCase().includes(privateChatSearch.toLowerCase()))
                .filter(p => !privateChans.some(c => (c as any).metadata?.dm_partner_id === p.id))
                .map(p => (
                  <button type="button"
                    key={p.id}
                    onClick={() => handleOpenDirectMessage(p.id)}
                    className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors group"
                  >
                    <div className="w-5 h-5 rounded-full overflow-hidden bg-[#ECE8FD] flex-shrink-0 flex items-center justify-center border border-slate-200 dark:border-slate-700">
                      {p.avatar_url ? (
                        <img src={p.avatar_url} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-[9px] font-bold text-[#7C6AF2]">
                          {p.full_name?.charAt(0).toUpperCase()}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1 text-left">
                      <p className="text-[13px] font-medium text-slate-600 dark:text-slate-400 truncate">
                        {p.full_name} <span className="text-[10px] text-[#7C6AF2] opacity-100 lg:opacity-0 lg:group-hover:opacity-100 ml-1 transition-opacity">(Start chat)</span>
                      </p>
                    </div>
                  </button>
                ))
              }

              {privateChans.length === 0 && !privateChatSearch && (
                <p className="px-3 text-xs text-slate-400 italic">No private channels</p>
              )}
            </div>
          </div>
            </>
          )}

        </div>
      </aside>

      {/* 2. CENTER PANEL: MESSAGE THREAD */}
      <main className={`flex-1 flex flex-col h-full min-w-0 bg-white dark:bg-slate-950 relative ${isWidget && !currentChannelId ? 'hidden' : ''}`}>
        {activeChannel ? (
          <>
            {/* Active Channel Header */}
            <div className="min-h-[52px] sm:h-15 flex-shrink-0 px-3 sm:px-6 py-1.5 border-b border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-2 z-10">
              <div className="min-w-0 flex-1 flex items-center gap-2">
                {isWidget ? (
                  <button type="button" onClick={() => setWidgetChannelId('')} className="p-2 -ml-2 mr-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg shrink-0 flex items-center">
                    <CornerUpLeft size={20} />
                  </button>
                ) : (
                  <button type="button" 
                    onClick={() => setIsMobileSidebarOpen(true)}
                    className="md:hidden p-2 -ml-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors shrink-0"
                  >
                    <Menu size={20} />
                  </button>
                )}
                <div className="min-w-0 flex-1">
                  <h3 className="text-[15px] sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-1.5 min-w-0">
                    {React.createElement(getChannelIcon(activeChannel.channel_type), { size: 16, className: 'text-[#7C6AF2] flex-shrink-0' })}
                    <span className="truncate">{getDmDisplayName(activeChannel)}</span>
                  </h3>
                  {activeChannel.description && !activeChannel.description.startsWith('Direct message thread between') && (
                    <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate leading-tight">{activeChannel.description}</p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1 sm:gap-2 shrink-0">
                <button type="button" 
                  onClick={handleClearChat}
                  className="p-2 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:text-rose-400 dark:hover:bg-rose-950/30 transition-colors"
                  title="Clear Chat (For me only)"
                >
                  <Trash2 size={20} />
                </button>
                <button type="button" 
                  onClick={() => setShowDetailsPanel(!showDetailsPanel)}
                  className={`p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors ${showDetailsPanel ? 'bg-[#F4F1FE] text-[#7C6AF2] dark:bg-indigo-950/40 dark:text-[#7C6AF2]' : ''}`}
                >
                  <Info size={20} />
                </button>
              </div>
            </div>

            {/* Context Selector Bar */}
            {!isWidget && (
              <div className="bg-[#F8F9FB] dark:bg-slate-900 border-b border-[#EAECEF] dark:border-slate-800 px-3 sm:px-5 py-1.5 sm:py-2 flex flex-wrap items-center justify-between gap-2 text-xs z-10">
              <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap min-w-0 max-w-full">
                <span className="font-semibold text-[#666D7C] dark:text-slate-400">Context:</span>
                
                <CustomSelect
                  value={selectedContextType}
                  onChange={(e) => {
                    setSelectedContextType(e.target.value);
                    setSelectedEntityId('');
                  }}
                  className="bg-white dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-lg px-2.5 py-1.5 font-semibold text-[#14151A] dark:text-white outline-none focus:border-[#7C6AF2] cursor-pointer"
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
                    className="bg-white dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-lg px-2.5 py-1.5 font-semibold text-[#14151A] dark:text-white outline-none focus:border-[#7C6AF2] max-w-[200px] cursor-pointer"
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
                  className="px-3 py-1.5 bg-[#18181B] hover:bg-[#27272A] text-white rounded-lg font-bold transition-all shadow-sm flex items-center gap-1 cursor-pointer"
                >
                  Open Chat
                </button>
              </div>

              {activeChannel?.context_type && activeChannel?.context_type !== 'workspace' && (
                <div className="flex items-center gap-1.5 bg-[#F4F1FE] dark:bg-indigo-950/30 px-3 py-1 rounded-full border border-[#EAE6FE] dark:border-indigo-900/30 text-[#7C6AF2] dark:text-[#7C6AF2] font-bold capitalize">
                  {activeChannel.context_type.replace('_', ' ')} chat active
                </div>
              )}
            </div>
            )}

            {/* Message Thread Scroll Box */}
            <div className="flex-1 overflow-y-auto py-4 space-y-1">
              {isLoadingMessages ? (
                <ChatMessagesSkeleton />
              ) : messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-slate-500 dark:text-slate-400 px-4 text-center">
                  <MessageSquare size={isWidget ? 32 : 48} className="opacity-20 mb-3 text-slate-400" />
                  <p className={`font-semibold text-slate-700 dark:text-slate-300 break-words max-w-full ${isWidget ? 'text-sm' : ''}`}>Welcome to #{activeChannel.name}!</p>
                  <p className={`${isWidget ? 'text-xs' : 'text-sm'} mt-1`}>This is the start of this channel thread.</p>
                </div>
              ) : (
                messages
                  .filter(msg => !msg.metadata?.deleted_for?.includes(currentUserId || profile?.id))
                  .filter(msg => {
                    const clearedAt = currentChannelId ? clearedChats[currentChannelId] : null;
                    if (!clearedAt) return true;
                    return new Date(msg.created_at) > new Date(clearedAt);
                  })
                  .map((msg) => {
                  const isOwnMessage = !!currentUserId && msg.sender_id === currentUserId;
                  const isDeleted = !!msg.deleted_at;
                  const parentMsg = msg.parent_id ? messages.find(m => m.id === msg.parent_id) : null;
                  // 3-minute edit window
                  const secondsSinceSent = safeDifferenceInSeconds(msg.created_at);
                  const EDIT_WINDOW_SECS = 3 * 60; // 3 minutes
                  const canEdit = isOwnMessage && !isDeleted && secondsSinceSent < EDIT_WINDOW_SECS;
                  const editSecondsLeft = Math.max(0, EDIT_WINDOW_SECS - secondsSinceSent);


                  if (isOwnMessage) {
                    return (
                      <div id={`msg-${msg.id}`} key={msg.id} className="flex items-end gap-2 px-4 py-1 group justify-end">

                        {/* Hover Actions Bar — floats to the left of the bubble */}
                        {!isDeleted && !editingMessageId && (
                          <div className="hidden group-hover:flex items-center gap-1 bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-lg p-1 shadow-sm z-20 shrink-0 self-end mb-1">
                            <button type="button" 
                              onClick={() => setReplyingToMessage(msg)}
                              className="p-1 text-slate-400 hover:text-[#7C6AF2] rounded hover:bg-slate-50 dark:hover:bg-slate-700"
                              title="Reply"
                            >
                              <CornerUpLeft size={13} />
                            </button>
                            {canEdit && (
                              <button type="button" 
                                onClick={() => { setEditingMessageId(msg.id); setEditInput(msg.content); }}
                                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded hover:bg-slate-50 dark:hover:bg-slate-700"
                                title={`Edit (${Math.ceil(editSecondsLeft / 60)}m left)`}
                              >
                                <Edit2 size={13} />
                              </button>
                            )}
                            <button type="button" 
                              onClick={() => handleDeleteMessage(msg.id)}
                              className="p-1 text-slate-400 hover:text-rose-600 rounded hover:bg-rose-50 dark:hover:bg-rose-950/20"
                              title="Delete for Everyone"
                            >
                              <Trash2 size={13} />
                            </button>
                            <button type="button" 
                              onClick={() => handleDeleteMessageForMe(msg)}
                              className="p-1 text-slate-400 hover:text-amber-600 rounded hover:bg-[#FFEDD5] dark:hover:bg-amber-950/20"
                              title="Delete for Me"
                            >
                              <EyeOff size={13} />
                            </button>
                          </div>
                        )}

                        {/* Msg Details */}
                        <div className="flex flex-col items-end max-w-[72%]">
                          {parentMsg && (
                            <div 
                              onClick={() => {
                                const el = document.getElementById(`msg-${parentMsg.id}`);
                                el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                              }}
                              className="mb-1 flex items-center gap-1.5 text-[11px] text-[#666D7C] dark:text-slate-400 bg-[#F4F1FE] dark:bg-indigo-950/30 px-2.5 py-1 rounded-lg border-r-2 border-[#7C6AF2] max-w-full cursor-pointer hover:bg-[#ECE8FD] transition-colors"
                            >
                              <CornerUpLeft size={10} className="text-[#7C6AF2] shrink-0 scale-x-[-1]" />
                              <span className="font-semibold text-[#7C6AF2] dark:text-[#7C6AF2] shrink-0 truncate">{getMessageSenderName(parentMsg)}:</span>
                              <span className="truncate text-slate-500">{parentMsg.content}</span>
                            </div>
                          )}

                          {/* Name + timestamp */}
                          <div className="flex items-baseline gap-1.5 mb-0.5">
                            <span className="text-[10px] text-slate-400">
                              {safeFormatDistanceToNow(msg.created_at)}
                            </span>
                            {msg.edited_at && !isDeleted && (
                              <span className="text-[9px] text-slate-400 italic">edited</span>
                            )}
                            {canEdit && editSecondsLeft < 60 && (
                              <span className="text-[9px] text-amber-500 font-medium">⏱ edit closes in {editSecondsLeft}s</span>
                            )}
                          </div>

                          {/* Message Bubble */}
                          <div className={`text-sm rounded-2xl rounded-br-sm px-4 py-2.5 leading-relaxed ${isDeleted ? 'bg-[#ECE8FD] dark:bg-indigo-900/20 text-[#7C6AF2] italic' : 'bg-[#7C6AF2] text-white'}`}>
                            {editingMessageId === msg.id ? (
                              <form onSubmit={handleEditMessage} className="flex items-center gap-2 w-full max-w-full min-w-[140px]">
                                <input 
                                  type="text" 
                                  value={editInput}
                                  onChange={(e) => setEditInput(e.target.value)}
                                  className="flex-1 min-w-0 px-3 py-1.5 text-sm bg-indigo-700 text-white border border-[#7C6AF2] rounded-lg outline-none focus:ring-1 focus:ring-white"
                                />
                                <button type="submit" className="px-2.5 py-1.5 bg-white text-[#7C6AF2] rounded-lg text-xs font-semibold hover:bg-[#F4F1FE] transition-colors">
                                  Save
                                </button>
                              </form>
                            ) : (
                              <p className="whitespace-pre-wrap break-words">
                                {renderMessageContent(msg.content, true)}
                              </p>
                            )}
                          </div>

                          {/* File attachment */}
                          {!isDeleted && msg.message_type === 'attachment' && msg.metadata?.attachment && (
                            <div className="relative group/attachment">
                              <AttachmentBubble metadata={msg.metadata} isOwn />
                              <button type="button" 
                                onClick={() => handleRemoveAttachment(msg)}
                                className="absolute -top-2 -right-2 bg-rose-500 text-white rounded-full p-1 opacity-0 group-hover/attachment:opacity-100 transition-opacity shadow-sm z-10"
                                title="Remove attachment"
                              >
                                <X size={12} />
                              </button>
                            </div>
                          )}

                          {!isDeleted && msg.linked_entity_type && msg.linked_entity_id && (
                            <EntityCard 
                              entityType={msg.linked_entity_type} 
                              entityId={msg.linked_entity_id} 
                              activeWorkspace={activeWorkspace}
                              currentUserId={currentUserId}
                              isOwn
                            />
                          )}

                          {/* Reactions */}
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
                                    className={`px-1.5 py-0.5 rounded-full border text-[10px] flex items-center gap-1 transition-all select-none ${didReact ? 'bg-[#F4F1FE] border-[#E5DEFC] text-[#7C6AF2] dark:bg-indigo-950/40 dark:border-indigo-800' : 'bg-white border-slate-200 text-slate-500 hover:border-slate-350 dark:bg-slate-900 dark:border-slate-800'}`}
                                  >
                                    <span>{emoji}</span>
                                    <span className="font-semibold text-[9px]">{count}</span>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {/* Avatar */}
                        <div className="w-8 h-8 rounded-full bg-[#ECE8FD] text-[#7C6AF2] font-bold flex items-center justify-center text-xs shrink-0 overflow-hidden select-none self-end">
                          {msg.sender?.avatar_url ? (
                            <img src={msg.sender.avatar_url} alt="avatar" className="w-full h-full object-cover" />
                          ) : (
                            getInitials(getMessageSenderName(msg))
                          )}
                        </div>
                      </div>
                    );
                  } else {
                    const senderDisplayName = getMessageSenderName(msg);
                    return (
                      <div id={`msg-${msg.id}`} key={msg.id} className="flex items-end gap-2 px-4 py-1 group justify-start">
                        {/* Avatar */}
                        <div 
                          onClick={() => msg.sender_id && handleOpenDirectMessage(msg.sender_id)}
                          className="w-8 h-8 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 font-bold flex items-center justify-center text-xs shrink-0 overflow-hidden select-none cursor-pointer hover:opacity-80 self-end"
                          title={`Chat with ${senderDisplayName}`}
                        >
                          {msg.sender?.avatar_url ? (
                            <img src={msg.sender.avatar_url} alt="avatar" className="w-full h-full object-cover" />
                          ) : (
                            getInitials(senderDisplayName)
                          )}
                        </div>

                        {/* Msg Details */}
                        <div className="flex flex-col items-start max-w-[72%]">
                          {parentMsg && (
                            <div 
                              onClick={() => {
                                const el = document.getElementById(`msg-${parentMsg.id}`);
                                el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                              }}
                              className="mb-1 flex items-center gap-1.5 text-[11px] text-[#666D7C] dark:text-slate-400 bg-[#F4F5F7] dark:bg-slate-800/80 px-2.5 py-1 rounded-lg border-l-2 border-[#7C6AF2] max-w-full cursor-pointer hover:bg-[#EAECEF] transition-colors"
                            >
                              <CornerUpLeft size={10} className="text-[#7C6AF2] shrink-0" />
                              <span className="font-semibold text-[#7C6AF2] dark:text-[#7C6AF2] shrink-0">{getMessageSenderName(parentMsg)}:</span>
                              <span className="truncate text-slate-500">{parentMsg.content}</span>
                            </div>
                          )}

                          <div className="flex items-baseline gap-1.5 mb-0.5">
                            <span 
                              onClick={() => msg.sender_id && handleOpenDirectMessage(msg.sender_id)}
                              className="font-bold text-xs text-slate-900 dark:text-white cursor-pointer hover:text-[#7C6AF2] dark:hover:text-[#7C6AF2]"
                              title={`Chat with ${senderDisplayName}`}
                            >
                              {senderDisplayName}
                            </span>
                            <span className="text-[10px] text-slate-400">
                              {safeFormatDistanceToNow(msg.created_at)}
                            </span>
                            {msg.edited_at && !isDeleted && (
                              <span className="text-[9px] text-slate-400 italic">edited</span>
                            )}
                          </div>

                          {/* Message Bubble */}
                          <div className={`text-sm rounded-2xl rounded-bl-sm px-4 py-2.5 leading-relaxed bg-[#F8F9FB] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 text-[#14151A] dark:text-slate-200 ${isDeleted ? 'text-[#949BA8] italic' : ''}`}>
                            <p className="whitespace-pre-wrap break-words">
                              {renderMessageContent(msg.content)}
                            </p>
                          </div>

                          {/* File attachment */}
                          {!isDeleted && msg.message_type === 'attachment' && msg.metadata?.attachment && (
                            <AttachmentBubble metadata={msg.metadata} isOwn={false} />
                          )}

                          {!isDeleted && msg.linked_entity_type && msg.linked_entity_id && (
                            <EntityCard 
                              entityType={msg.linked_entity_type} 
                              entityId={msg.linked_entity_id} 
                              activeWorkspace={activeWorkspace}
                              currentUserId={currentUserId}
                              isOwn={false}
                            />
                          )}

                          {/* Reactions */}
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
                                    className={`px-1.5 py-0.5 rounded-full border text-[10px] flex items-center gap-1 transition-all select-none ${didReact ? 'bg-[#F4F1FE] border-[#E5DEFC] text-[#7C6AF2] dark:bg-indigo-950/40 dark:border-indigo-800' : 'bg-white border-slate-200 text-slate-500 hover:border-slate-300 dark:bg-slate-900 dark:border-slate-800'}`}
                                  >
                                    <span>{emoji}</span>
                                    <span className="font-semibold text-[9px]">{count}</span>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {/* Hover Actions Bar — floats to the right of the bubble */}
                        {!isDeleted && !editingMessageId && (
                          <div className="hidden group-hover:flex items-center gap-1 bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-lg p-1 shadow-sm z-20 shrink-0 self-end mb-1">
                            <button type="button" 
                              onClick={() => setReplyingToMessage(msg)}
                              className="p-1 text-slate-400 hover:text-[#7C6AF2] rounded hover:bg-slate-50 dark:hover:bg-slate-700"
                              title="Reply"
                            >
                              <CornerUpLeft size={13} />
                            </button>
                            <button type="button" 
                              onClick={() => handleDeleteMessageForMe(msg)}
                              className="p-1 text-slate-400 hover:text-amber-600 rounded hover:bg-[#FFEDD5] dark:hover:bg-amber-950/20"
                              title="Delete for Me"
                            >
                              <EyeOff size={13} />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  }
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Chat Composer Inputs */}
            <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 z-10 relative">
              {replyingToMessage && (
                <div className="absolute bottom-full left-4 right-4 mb-2 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-2 flex items-center justify-between z-30">
                  <div className="flex items-center gap-2 min-w-0">
                    <CornerUpLeft size={14} className="text-[#7C6AF2] shrink-0" />
                    <span className="text-xs font-bold text-slate-600 dark:text-slate-400">Replying to {replyingToMessage.sender?.full_name || 'User'}:</span>
                    <span className="text-xs text-slate-500 dark:text-slate-350 truncate">{replyingToMessage.content}</span>
                  </div>
                  <button type="button" 
                    onClick={() => setReplyingToMessage(null)}
                    className="p-1 hover:bg-slate-200 dark:hover:bg-slate-700 rounded text-slate-400 hover:text-slate-600"
                  >
                    <X size={14} />
                  </button>
                </div>
              )}
              {attachedEntity && (
                <div className="absolute bottom-full left-4 right-4 mb-2 bg-[#F4F1FE] dark:bg-slate-800 border border-indigo-150 dark:border-slate-700 rounded-xl p-3 flex items-center justify-between z-30 shadow-sm animate-in fade-in duration-200">
                  <div className="flex items-center gap-2 min-w-0">
                    <Plus size={16} className="text-[#7C6AF2] shrink-0" />
                    <div className="text-left min-w-0">
                      <p className="text-[10px] uppercase font-bold text-[#7C6AF2] dark:text-[#7C6AF2]">Attached {attachedEntity.type}</p>
                      <p className="text-xs font-semibold text-slate-800 dark:text-white truncate">{attachedEntity.title}</p>
                    </div>
                  </div>
                  <button 
                    type="button"
                    onClick={() => setAttachedEntity(null)}
                    className="p-1 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg text-slate-400 hover:text-slate-600"
                  >
                    <X size={16} />
                  </button>
                </div>
              )}
              {/* Pending file preview */}
              {pendingFile && (
                <div className="absolute bottom-full left-4 right-4 mb-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-3 flex flex-col gap-2 z-30 shadow-md animate-in fade-in duration-200">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3 min-w-0">
                      {pendingFile.type === 'image' ? (
                        <img src={pendingFile.previewUrl} alt="preview" className="w-12 h-12 object-cover rounded-lg border border-slate-200 dark:border-slate-700 shrink-0" />
                      ) : (
                        <div className="w-12 h-12 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/40 rounded-lg flex items-center justify-center shrink-0">
                          <FileText size={20} className="text-rose-500" />
                        </div>
                      )}
                      <div className="text-left min-w-0">
                        <p className="text-xs font-bold text-slate-800 dark:text-white truncate">{pendingFile.file.name}</p>
                        <p className="text-[10px] text-slate-400">{(pendingFile.file.size / 1024).toFixed(0)} KB · {pendingFile.type.toUpperCase()}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => { URL.revokeObjectURL(pendingFile.previewUrl); setPendingFile(null); }}
                      className="p-1 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg text-slate-400 hover:text-slate-600 shrink-0"
                    >
                      <X size={16} />
                    </button>
                  </div>
                  {uploadProgressPercent !== null && (
                    <div className="w-full flex flex-col gap-1 pt-1.5 border-t border-slate-100 dark:border-slate-700">
                      <div className="flex justify-between items-center text-[11px] font-bold text-[#7C6AF2] dark:text-[#7C6AF2]">
                        <span>Uploading attachment...</span>
                        <span>{uploadProgressPercent}%</span>
                      </div>
                      <div className="w-full h-2 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden">
                        <div className="h-full bg-[#7C6AF2] rounded-full transition-all duration-150" style={{ width: `${uploadProgressPercent}%` }} />
                      </div>
                    </div>
                  )}
                </div>
              )}
              {showMentionDropdown && (
                <div className="absolute bottom-full left-4 mb-2 max-h-48 w-64 overflow-y-auto bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg z-50 flex flex-col p-1">
                  {[{ id: 'all', full_name: 'all' }, ...workspaceProfiles]
                    .filter(p => p.full_name?.toLowerCase().includes(mentionQuery.toLowerCase()))
                    .map((p, idx) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => selectMention(p)}
                        className={`flex items-center gap-2 px-3 py-2 text-left text-xs rounded-lg font-medium transition-colors ${idx === activeMentionIndex ? 'bg-[#F4F1FE] dark:bg-indigo-950/40 text-[#7C6AF2] dark:text-[#7C6AF2]' : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900'}`}
                      >
                        <div className="w-5 h-5 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-200 flex items-center justify-center text-[10px] font-bold overflow-hidden">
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
              <form onSubmit={handleSendMessage} className="flex flex-col gap-2">
                <div className="relative flex items-center gap-2">
                  <input 
                    type="text" 
                    value={messageInput}
                    onChange={(e) => handleInputChange(e.target.value)}
                    onKeyDown={handleInputKeyDown}
                    placeholder={`Message #${activeChannel.name}... (@ to mention)`}
                    disabled={isSending}
                    className="flex-1 pl-4 pr-12 py-2.5 bg-[#F8F9FB] dark:bg-slate-950 border border-[#EAECEF] dark:border-slate-800 rounded-xl text-[#14151A] dark:text-white outline-none focus:border-[#7C6AF2] text-sm font-medium placeholder-[#949BA8]"
                  />
                  {(isSending || isUploadingFile) ? (
                    <span className="absolute right-2 p-2"><Loader2 size={16} className="animate-spin text-[#7C6AF2]" /></span>
                  ) : (
                    <button
                      type="submit"
                      disabled={isSending || isUploadingFile || (!messageInput.trim() && !attachedEntity && !pendingFile)}
                      className="absolute right-1.5 p-2 bg-[#18181B] hover:bg-[#27272A] text-white rounded-lg transition-colors disabled:opacity-40 cursor-pointer"
                    >
                      <Send size={15} />
                    </button>
                  )}
                </div>
                
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*,video/*,audio/*,application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip,.rar,.7z,.txt,.csv,.json,.svg,.psd,.ai"
                    className="hidden"
                    onChange={handleFileSelect}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex items-center gap-1.5 px-2.5 py-1 bg-[#F8F9FB] hover:bg-[#F4F5F7] border border-[#EAECEF] dark:bg-slate-800 dark:border-slate-700 text-[#666D7C] hover:text-[#14151A] dark:text-slate-300 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer"
                    title="Attach image or PDF"
                  >
                    <Paperclip size={12} /> {!isWidget && 'File'}
                  </button>
                  
                  {!isWidget && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setAttachEntityId('');
                          setShowAttachModal(true);
                        }}
                        className="flex items-center gap-1.5 px-2.5 py-1 bg-[#F8F9FB] hover:bg-[#F4F5F7] border border-[#EAECEF] dark:bg-slate-800 dark:border-slate-700 text-[#666D7C] hover:text-[#14151A] dark:text-slate-300 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer"
                        title="Attach Campaign, Media Program, or Task"
                      >
                        <Plus size={12} /> Attach Item
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMeetingContextType(activeChannel?.context_type || 'workspace');
                          setMeetingContextId(activeChannel?.context_id || '');
                          setShowMeetingModal(true);
                        }}
                        className="flex items-center gap-1.5 px-2.5 py-1 bg-[#F4F1FE] hover:bg-[#ECE8FD] border border-[#E5DEFC] dark:bg-indigo-950/30 dark:border-indigo-900/40 text-[#7C6AF2] rounded-lg text-[11px] font-semibold transition-colors cursor-pointer"
                        title="Schedule a meeting"
                      >
                        <Video size={12} /> Schedule Meeting
                      </button>
                    </>
                  )}
                </div>
              </form>
            </div>
          </>
        ) : (
          <div className="h-full flex flex-col items-center justify-center text-slate-500 dark:text-slate-400 p-6 text-center">
            <button type="button" 
              onClick={() => setIsMobileSidebarOpen(true)}
              className="md:hidden mb-6 p-3 bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            >
              <Menu size={24} />
            </button>
            <div className="w-16 h-16 bg-slate-100 dark:bg-slate-900 rounded-full flex items-center justify-center mb-4">
              <MessageSquare size={32} className="text-slate-400" />
            </div>
            <h3 className="text-xl font-bold text-slate-800 dark:text-slate-200">No Channel Selected</h3>
            <p className="text-sm mt-1">Select a workspace, campaign, or team channel to begin chatting.</p>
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
              className="p-1 hover:bg-[#F4F5F7] dark:hover:bg-slate-800 rounded text-[#949BA8] hover:text-[#14151A]"
            >
              <X size={16} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-5">
            <div className="bg-[#F8F9FB] dark:bg-slate-800/60 border border-[#EAECEF] dark:border-slate-800 rounded-xl p-3.5">
              <h4 className="text-[10px] font-bold text-[#949BA8] uppercase tracking-wider mb-1.5">About</h4>
              <p className="text-[13.5px] font-bold text-[#14151A] dark:text-white">#{activeChannel.name}</p>
              {activeChannel.description ? (
                <p className="text-xs text-[#666D7C] dark:text-slate-400 mt-1">{activeChannel.description}</p>
              ) : (
                <p className="text-xs text-[#949BA8] italic mt-1">No description set.</p>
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
                className="w-full py-2 bg-white hover:bg-[#FEE2E2]/50 text-[#DC2626] border border-[#FEE2E2] dark:border-rose-900/40 dark:bg-slate-900 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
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

      {/* Global click to close context menu */}
      {contextMenu && (
        <div className="fixed inset-0 z-[9998]" onClick={() => setContextMenu(null)} onContextMenu={(e) => { e.preventDefault(); setContextMenu(null); }} />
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



function safeFormat(dateStr: any, formatStr: string, fallback = 'No date') {
  if (!dateStr) return fallback;
  try {
    const d = typeof dateStr === 'string' ? parseISO(dateStr) : new Date(dateStr);
    if (isNaN(d.getTime())) return fallback;
    return format(d, formatStr);
  } catch (e) {
    return fallback;
  }
}

function safeFormatDistanceToNow(dateStr: any, fallback = 'some time ago') {
  if (!dateStr) return fallback;
  try {
    const d = typeof dateStr === 'string' ? parseISO(dateStr) : new Date(dateStr);
    if (isNaN(d.getTime())) return fallback;
    return formatDistanceToNow(d, { addSuffix: true });
  } catch (e) {
    return fallback;
  }
}

function safeDifferenceInSeconds(dateStr: any, fallback = 999999) {
  if (!dateStr) return fallback;
  try {
    const d = typeof dateStr === 'string' ? parseISO(dateStr) : new Date(dateStr);
    if (isNaN(d.getTime())) return fallback;
    return differenceInSeconds(new Date(), d);
  } catch (e) {
    return fallback;
  }
}

// ─── Attachment Bubble Component ─────────────────────────────────────────────
interface AttachmentBubbleProps {
  metadata: any;
  isOwn: boolean;
}
function AttachmentBubble({ metadata, isOwn }: AttachmentBubbleProps) {
  const [lightbox, setLightbox] = React.useState(false);
  const att = metadata?.attachment;
  if (!att) return null;

  const isImage = att.attachmentType === 'image' || att.mimeType?.startsWith('image/');
  const fileSize = att.size ? `${(att.size / 1024).toFixed(0)} KB` : '';

  if (isImage) {
    return (
      <>
        <div
          className={`mt-2 rounded-2xl overflow-hidden border max-w-xs cursor-zoom-in shadow-sm ${
            isOwn ? 'border-[#D5CCF8]/60' : 'border-slate-200 dark:border-slate-700'
          }`}
          onClick={() => setLightbox(true)}
          title="Click to expand"
        >
          <img
            src={att.url}
            alt={att.name || 'Image'}
            className="w-full max-h-56 object-cover block"
            onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
          />
          <div className={`px-3 py-1.5 flex items-center gap-1.5 text-[10px] font-medium ${
            isOwn ? 'bg-indigo-700/40 text-indigo-100' : 'bg-slate-50 dark:bg-slate-800 text-slate-500'
          }`}>
            <Image size={10} />
            <span className="truncate max-w-[180px]">{att.name}</span>
            {fileSize && <span className="shrink-0 opacity-70">· {fileSize}</span>}
          </div>
        </div>
        {/* Lightbox */}
        {lightbox && (
          <div
            className="fixed inset-0 bg-black/80 z-[200] flex items-center justify-center p-4 cursor-zoom-out"
            onClick={() => setLightbox(false)}
          >
            <div className="relative max-w-4xl max-h-[90vh] w-full" onClick={e => e.stopPropagation()}>
              <img src={att.url} alt={att.name} className="w-full h-full object-contain rounded-xl shadow-2xl" />
              <div className="absolute top-3 right-3 flex gap-2">
                <a
                  href={att.url}
                  download={att.name}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-2 bg-white/20 hover:bg-white/30 text-white rounded-lg backdrop-blur-sm"
                  title="Download"
                >
                  <Download size={16} />
                </a>
                <button type="button" onClick={() => setLightbox(false)} className="p-2 bg-white/20 hover:bg-white/30 text-white rounded-lg backdrop-blur-sm">
                  <X size={16} />
                </button>
              </div>
              <p className="text-center text-white/60 text-xs mt-2">{att.name} {fileSize && `· ${fileSize}`}</p>
            </div>
          </div>
        )}
      </>
    );
  }

  // PDF card
  return (
    <div className={`mt-2 rounded-2xl overflow-hidden border max-w-xs ${
      isOwn
        ? 'bg-indigo-700/40 border-indigo-400/30 text-indigo-50'
        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-white'
    }`}>
      <div className="px-4 py-3 flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/40 flex items-center justify-center shrink-0">
          <FileText size={18} className="text-rose-500" />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-bold truncate max-w-[160px]">{att.name || 'Document'}</p>
          <p className="text-[10px] opacity-60 mt-0.5">{fileSize} · PDF</p>
        </div>
      </div>
      <div className={`px-4 py-2 border-t ${
        isOwn ? 'border-[#7C6AF2]/30' : 'border-slate-100 dark:border-slate-700'
      }`}>
        <a
          href={att.url}
          target="_blank"
          rel="noopener noreferrer"
          download={att.name}
          className={`flex items-center gap-1.5 text-[11px] font-bold transition-colors ${
            isOwn ? 'text-indigo-200 hover:text-white' : 'text-[#7C6AF2] dark:text-[#7C6AF2] hover:text-[#7C6AF2]'
          }`}
        >
          <Download size={12} /> Download / Open
        </a>
      </div>
    </div>
  );
}


interface EntityCardProps {
  entityType: string;
  entityId: string;
  activeWorkspace: any;
  currentUserId: string | null;
  isOwn?: boolean;
}

function EntityCard({ entityType, entityId, activeWorkspace, currentUserId, isOwn = false }: EntityCardProps) {
  const cardBg = isOwn
    ? 'bg-[#F4F1FE] dark:bg-indigo-950/30 border-[#E5DEFC] dark:border-indigo-800/50'
    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800';
  const cardText = isOwn ? 'text-[#14151A] dark:text-indigo-100' : 'text-slate-900 dark:text-white';
  const dividerColor = isOwn ? 'border-[#EAE6FE] dark:border-indigo-900/50' : 'border-slate-100 dark:border-slate-800';
  const { setSelectedTask } = useAppStore();
  const [isLoading, setIsLoading] = useState(true);
  const [entity, setEntity] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [rsvpStatus, setRsvpStatus] = useState<string>('pending');
  const [participantCount, setParticipantCount] = useState(0);

  const loadEntity = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await chatContextService.getMessageLinkedEntity(entityType, entityId);
      if (!data) {
        setError('You do not have access to this item.');
        setEntity(null);
      } else {
        setEntity(data);
        if (entityType === 'meeting') {
          const meetingData = await meetingService.getMeeting(entityId);
          if (meetingData) {
            setEntity(meetingData);
            setParticipantCount(meetingData.participants?.length || 0);
            const selfPart = meetingData.participants?.find(p => p.user_id === currentUserId);
            setRsvpStatus(selfPart?.response_status || 'pending');
          }
        }
      }
    } catch (err) {
      console.error(err);
      setError('You do not have access to this item.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadEntity();
  }, [entityType, entityId, currentUserId]);

  const handleRSVP = async (response: 'accepted' | 'tentative' | 'declined') => {
    try {
      await meetingService.updateParticipantResponse(entityId, response);
      showToast.success(`RSVP updated to ${response}`);
      loadEntity();
    } catch (err) {
      console.error(err);
      showToast.error('Failed to update RSVP.');
    }
  };

  if (isLoading) {
    return (
      <div className="mt-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex items-center justify-center w-full max-w-[260px]">
        <Loader2 size={14} className="animate-spin text-[#7C6AF2] mr-2" />
        <span className="text-xs text-slate-500">Loading details...</span>
      </div>
    );
  }

  if (error || !entity) {
    return (
      <div className="mt-2 bg-rose-50 dark:bg-rose-950/20 border border-rose-150 dark:border-rose-900/40 rounded-xl p-3 flex items-center gap-2 text-rose-700 dark:text-rose-400 w-full max-w-[260px]">
        <AlertTriangle size={14} className="shrink-0" />
        <span className="text-xs font-medium">{error || 'Item is unavailable.'}</span>
      </div>
    );
  }

  const getStatusColor = (status: string) => {
    switch (status?.toLowerCase()) {
      case 'published':
      case 'approved':
      case 'completed':
        return 'bg-emerald-100 text-emerald-850 dark:bg-emerald-950/40 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900/40';
      case 'planning':
      case 'idea':
        return 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-350 border border-slate-200 dark:border-slate-700';
      default:
        return 'bg-amber-100 text-amber-850 dark:bg-amber-950/40 dark:text-amber-400 border border-[#FED7AA] dark:border-amber-900/40';
    }
  };

  if (entityType === 'campaign') {
    return (
      <div className={`mt-2 border rounded-2xl p-4 shadow-sm text-left max-w-sm ${cardBg} ${cardText}`}>
        <div className="flex items-center gap-2 mb-2">
          <Briefcase size={16} className="text-[#7C6AF2] shrink-0" />
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Campaign</span>
        </div>
        <h4 className="font-bold text-sm truncate mb-1.5 text-slate-950 dark:text-white">{entity.name}</h4>
        <div className="flex flex-wrap gap-2 mb-3">
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${getStatusColor(entity.status)}`}>
            {entity.status}
          </span>
          {entity.health && (
            <span className="px-2 py-0.5 rounded-full text-[10px] bg-[#F4F1FE] text-[#7C6AF2] dark:bg-indigo-950/30 dark:text-[#7C6AF2] font-semibold border border-[#EAE6FE] dark:border-indigo-900/35">
              {entity.health}
            </span>
          )}
        </div>
        
        {entity.progress !== undefined && (
          <div className="mb-3">
            <div className="flex justify-between text-[10px] text-slate-400 mb-1 font-semibold">
              <span>Progress</span>
              <span>{Math.round(entity.progress)}%</span>
            </div>
            <div className="w-full bg-slate-100 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden">
              <div className="bg-indigo-650 h-full rounded-full transition-all duration-350" style={{ width: `${entity.progress}%` }} />
            </div>
          </div>
        )}

        <div className={`flex justify-between items-center text-[10px] text-slate-400 font-medium pt-2 border-t ${dividerColor}`}>
          <span>Due: {safeFormat(entity.due_date, 'PP')}</span>
          <a 
            href={`/projects/${entity.id}`}
            className="px-2.5 py-1 bg-[#F4F1FE] text-indigo-650 hover:bg-[#ECE8FD] dark:bg-indigo-950/40 dark:text-[#7C6AF2] dark:hover:bg-indigo-900/40 rounded-lg text-[10px] font-bold transition-all flex items-center gap-1 border border-[#EAE6FE] dark:border-indigo-900/20"
          >
            Open <ExternalLink size={10} />
          </a>
        </div>
      </div>
    );
  }

  if (entityType === 'media_program') {
    return (
      <div className={`mt-2 border rounded-2xl p-4 shadow-sm text-left max-w-sm ${cardBg} ${cardText}`}>
        <div className="flex items-center gap-2 mb-2">
          <Calendar size={16} className="text-violet-500 shrink-0" />
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Media Program</span>
        </div>
        <h4 className="font-bold text-sm truncate mb-1.5 text-slate-950 dark:text-white">{entity.name}</h4>
        <div className="flex gap-2 mb-3">
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${getStatusColor(entity.status)}`}>
            {entity.status}
          </span>
          {entity.health && (
            <span className="px-2 py-0.5 rounded-full text-[10px] bg-[#F4F1FE] text-[#7C6AF2] dark:bg-indigo-950/30 dark:text-[#7C6AF2] font-semibold border border-[#EAE6FE] dark:border-indigo-900/35">
              {entity.health}
            </span>
          )}
        </div>

        {entity.progress !== undefined && (
          <div className="mb-3">
            <div className="flex justify-between text-[10px] text-slate-400 mb-1 font-semibold">
              <span>Progress</span>
              <span>{Math.round(entity.progress)}%</span>
            </div>
            <div className="w-full bg-slate-100 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden">
              <div className="bg-indigo-650 h-full rounded-full transition-all duration-350" style={{ width: `${entity.progress}%` }} />
            </div>
          </div>
        )}

        <div className={`flex justify-between items-center text-[10px] text-slate-400 font-medium pt-2 border-t ${dividerColor}`}>
          <span>Due: {safeFormat(entity.due_date, 'PP')}</span>
          <a 
            href="/portfolios"
            className="px-2.5 py-1 bg-[#F4F1FE] text-indigo-650 hover:bg-[#ECE8FD] dark:bg-indigo-950/40 dark:text-[#7C6AF2] dark:hover:bg-indigo-900/40 rounded-lg text-[10px] font-bold transition-all flex items-center gap-1 border border-[#EAE6FE] dark:border-indigo-900/20"
          >
            Open <ExternalLink size={10} />
          </a>
        </div>
      </div>
    );
  }

  if (entityType === 'task') {
    return (
      <div className={`mt-2 border rounded-2xl p-4 shadow-sm text-left max-w-sm ${cardBg} ${cardText}`}>
        <div className="flex items-center gap-2 mb-2">
          <CheckCircle size={16} className="text-emerald-500 shrink-0" />
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Task / Assignment</span>
        </div>
        <h4 className="font-bold text-sm truncate mb-1.5 text-slate-950 dark:text-white">{entity.title}</h4>
        <div className="flex gap-2 mb-3">
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${getStatusColor(entity.status)}`}>
            {entity.status}
          </span>
          {entity.priority && (
            <span className="px-2 py-0.5 rounded-full text-[10px] bg-red-50 text-red-700 dark:bg-red-950/30 dark:text-red-400 font-semibold border border-red-100 dark:border-red-900/35">
              {entity.priority}
            </span>
          )}
        </div>

        <div className={`flex justify-between items-center text-[10px] text-slate-400 font-medium pt-2 border-t ${dividerColor}`}>
          <span>Due: {safeFormat(entity.due_date, 'PP')}</span>
          <button 
            type="button"
            onClick={() => setSelectedTask(entity.id)}
            className="px-2.5 py-1 bg-[#F4F1FE] text-indigo-650 hover:bg-[#ECE8FD] dark:bg-indigo-950/40 dark:text-[#7C6AF2] dark:hover:bg-indigo-900/40 rounded-lg text-[10px] font-bold transition-all flex items-center gap-1 border border-[#EAE6FE] dark:border-indigo-900/20 cursor-pointer"
          >
            Open <ExternalLink size={10} />
          </button>
        </div>
      </div>
    );
  }

  if (entityType === 'meeting') {
    const isCancelled = entity.status === 'cancelled';
    return (
      <div className={`mt-2 border rounded-2xl p-4 shadow-sm text-left max-w-sm ${cardBg} ${cardText}`}>
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <Video size={16} className={`${isCancelled ? 'text-slate-400' : 'text-purple-500'} shrink-0`} />
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Meeting</span>
          </div>
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${isCancelled ? 'bg-red-50 text-red-700 border border-red-200 dark:bg-red-950/30 dark:text-red-400' : 'bg-purple-50 text-purple-700 border border-purple-100 dark:bg-purple-950/30 dark:text-purple-400'}`}>
            {entity.status}
          </span>
        </div>
        <h4 className={`font-bold text-sm truncate mb-2 text-slate-950 dark:text-white ${isCancelled ? 'line-through text-slate-500' : ''}`}>{entity.title}</h4>
        
        <div className="space-y-1.5 mb-4 text-xs font-medium text-slate-600 dark:text-slate-350">
          <div className="flex items-center gap-1.5">
            <Clock size={13} className="text-slate-400 shrink-0" />
            <span>
              {safeFormat(entity.start_time, 'PPp')}
            </span>
          </div>
          {entity.location && (
            <div className="flex items-center gap-1.5">
              <MapPin size={13} className="text-slate-400 shrink-0" />
              <span className="truncate">{entity.location}</span>
            </div>
          )}
          {entity.agenda && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950/50 p-2 rounded-lg border border-slate-100 dark:border-slate-800 mt-2 italic">
              Agenda: {entity.agenda}
            </p>
          )}
        </div>

        {!isCancelled && (
          <div className={`space-y-3 pt-3 border-t ${dividerColor}`}>
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
              <span>Attending?</span>
              <span className="text-[10px] text-slate-400 font-semibold">{participantCount} guest{participantCount !== 1 ? 's' : ''}</span>
            </div>
            
            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={() => handleRSVP('accepted')}
                className={`py-1 text-[10px] font-bold rounded-lg border transition-all cursor-pointer ${rsvpStatus === 'accepted' ? 'bg-emerald-600 border-emerald-600 text-white shadow-sm' : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300'}`}
              >
                Accept
              </button>
              <button
                type="button"
                onClick={() => handleRSVP('tentative')}
                className={`py-1 text-[10px] font-bold rounded-lg border transition-all cursor-pointer ${rsvpStatus === 'tentative' ? 'bg-[#F59E0B] border-[#F59E0B] text-white' : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300'}`}
              >
                Maybe
              </button>
              <button
                type="button"
                onClick={() => handleRSVP('declined')}
                className={`py-1 text-[10px] font-bold rounded-lg border transition-all cursor-pointer ${rsvpStatus === 'declined' ? 'bg-rose-600 border-rose-600 text-white shadow-sm' : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300'}`}
              >
                Decline
              </button>
            </div>
          </div>
        )}

        {entity.meeting_url && !isCancelled && (
          <div className="mt-3">
            <a 
              href={entity.meeting_url} 
              target="_blank" 
              rel="noopener noreferrer"
              className="w-full py-2 bg-[#18181B] hover:bg-[#27272A] text-white rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1 cursor-pointer"
            >
              Join <ExternalLink size={12} />
            </a>
          </div>
        )}
      </div>
    );
  }

  return null;
}


interface ChannelItemProps {
  key?: string;
  chan: ChatChannel;
  isActive: boolean;
  onClick: () => void;
  onContextMenu?: (e: React.MouseEvent) => void;
}

function ChannelItem({ chan, isActive, onClick, onContextMenu }: ChannelItemProps) {
  const getIcon = (type: string) => {
    switch (type) {
      case 'campaign': return Briefcase;
      case 'team': return Shield;
      case 'private': return Lock;
      default: return Hash;
    }
  };

  return (
    <button type="button"
      onClick={onClick}
      onContextMenu={onContextMenu}
      className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[13px] transition-colors group cursor-pointer ${
        isActive 
          ? 'bg-[#F4F5F7] text-[#14151A] dark:bg-slate-800 dark:text-white font-semibold' 
          : 'text-[#666D7C] dark:text-slate-400 hover:bg-[#F8F9FB] dark:hover:bg-slate-800/60 hover:text-[#14151A] dark:hover:text-slate-200'
      }`}
    >
      <div className="flex items-center gap-2 truncate">
        {React.createElement(getIcon(chan.channel_type), { 
          size: 14, 
          className: isActive ? 'text-[#14151A] dark:text-white' : 'text-[#949BA8] group-hover:text-[#666D7C]' 
        })}
        <span className="truncate">{chan.name}</span>
      </div>
      {chan.unreads && chan.unreads > 0 ? (
        <span className="bg-[#18181B] text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">
          {chan.unreads}
        </span>
      ) : null}
    </button>
  );
}
