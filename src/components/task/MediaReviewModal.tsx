import { useDemoStore } from '../../store/demoStore';
import React, { useState, useEffect, useRef } from 'react';
import { TaskMediaLink, TaskMediaComment, taskMediaService } from '../../services/taskMediaService';
import { useAuthStore } from '../../store/authStore';
import { useAppStore } from '../../store/appStore';
import { X, Play, MessageSquare, Clock, Send, Loader2, CheckCircle2, Edit2, Save } from 'lucide-react';
import { getEmbedUrl, timestampToSeconds, secondsToTimestamp, normalizeTimestampInput, detectMediaPlatform, fetchUrlTitle } from '../../utils/mediaEmbed';
import { workspaceService } from '../../services/workspaceService';
import { UserProfile } from '../../types';
import { notificationService } from '../../services/notificationService';
import { showToast } from '../../lib/toast';
import { formatDistanceToNow } from 'date-fns';

interface MediaReviewModalProps {
  mediaLink: TaskMediaLink;
  onClose: () => void;
}

export function MediaReviewModal({ mediaLink, onClose }: MediaReviewModalProps) {
  const { profile } = useAuthStore();
  const { currentWorkspace } = useDemoStore();
  const [comments, setComments] = useState<TaskMediaComment[]>([]);
  const [isLoadingComments, setIsLoadingComments] = useState(true);
  
  // Comment Form State
  const [newComment, setNewComment] = useState('');
  const [timestampStr, setTimestampStr] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  // Player State
  const [localMediaLink, setLocalMediaLink] = useState(mediaLink);
  const [playerUrl, setPlayerUrl] = useState<string | null>(null);
  
  // Link Edit State
  const [isEditingLink, setIsEditingLink] = useState(false);
  const [editLinkUrl, setEditLinkUrl] = useState(mediaLink.url);
  const [isSavingLink, setIsSavingLink] = useState(false);

  // Users State for Mentions
  const [users, setUsers] = useState<UserProfile[]>([]);
  
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const fetchUsers = async () => {
      if (!currentWorkspace?.id) return;
      try {
        const members = await workspaceService.getWorkspaceMembers(currentWorkspace.id);
        const mappedUsers = members.map((m: any) => m.profiles).filter(Boolean);
        setUsers(mappedUsers);
      } catch (err) {
        console.error("Failed to fetch users", err);
      }
    };
    fetchUsers();
  }, [currentWorkspace?.id]);

  useEffect(() => {
    // Generate initial embed URL (normalize dynamically so updated embed rules take effect on existing links)
    const url = getEmbedUrl(localMediaLink.url, localMediaLink.platform) || localMediaLink.embed_url || null;
    setPlayerUrl(url);
    
    // Load Comments
    loadComments();
  }, [localMediaLink]);

  const loadComments = async () => {
    setIsLoadingComments(true);
    try {
      const data = await taskMediaService.getCommentsForMediaLink(localMediaLink.id);
      setComments(data);
      // messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoadingComments(false);
    }
  };

  const handleTimestampClick = (seconds: number) => {
    if (!playerUrl) return;
    
    let newUrl = localMediaLink.embed_url || getEmbedUrl(localMediaLink.url, localMediaLink.platform);
    if (!newUrl) return;
    
    try {
      const urlObj = new URL(newUrl);
      if (mediaLink.platform === 'youtube') {
        urlObj.searchParams.set('start', seconds.toString());
        urlObj.searchParams.set('autoplay', '1');
      } else if (mediaLink.platform === 'vimeo') {
        urlObj.hash = `#t=${seconds}s`;
        urlObj.searchParams.set('autoplay', '1');
      }
      setPlayerUrl(urlObj.toString());
    } catch (e) {
      console.error('Invalid URL for timestamp sync', e);
      setPlayerUrl(newUrl);
    }
  };

  const handleTimestampChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let val = e.target.value.replace(/\D/g, '');
    if (val.length > 6) val = val.slice(0, 6);
    
    let formatted = val;
    if (val.length >= 5) {
      formatted = `${val.slice(0, 2)}:${val.slice(2, 4)}:${val.slice(4)}`;
    } else if (val.length >= 3) {
      formatted = `${val.slice(0, 2)}:${val.slice(2)}`;
    }
    setTimestampStr(formatted);
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newComment.trim() || !profile) return;

    setIsSubmitting(true);
    try {
      let seconds: number | undefined = undefined;
      let label: string | undefined = undefined;

      if (timestampStr.trim()) {
        const normalized = normalizeTimestampInput(timestampStr);
        if (normalized) {
          seconds = normalized.seconds;
          label = normalized.label;
        }
      }

      let created = await taskMediaService.addComment({
        workspace_id: localMediaLink.workspace_id,
        task_id: localMediaLink.task_id,
        media_link_id: localMediaLink.id,
        user_id: profile.id,
        comment_text: newComment.trim(),
        timestamp_seconds: seconds,
        timestamp_label: label,
        status: 'open'
      });

      // Manually attach profile to avoid join issues on insert
      created = {
        ...created,
        profiles: {
          full_name: profile.full_name || 'User',
          avatar_url: profile.avatar_url || ''
        }
      };

      // Mentions logic
      const mentionedUsers = users.filter(u => u.full_name && newComment.includes(`@${u.full_name}`));
      for (const u of mentionedUsers) {
        if (u.id !== profile.id) {
          try {
            await notificationService.createNotification({
              workspace_id: localMediaLink.workspace_id,
              user_id: u.id,
              type: 'mention',
              title: `${profile.full_name || 'Someone'} mentioned you in a media review`,
              body: newComment.trim().length > 50 ? newComment.trim().substring(0, 50) + '...' : newComment.trim(),
              entity_type: 'task',
              entity_id: localMediaLink.task_id
            });
          } catch(e) {
            console.error("Failed to notify", e);
          }
        }
      }

      setComments(prev => [...prev, created].sort((a, b) => (a.timestamp_seconds || 0) - (b.timestamp_seconds || 0)));
      setNewComment('');
      setTimestampStr('');
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
      showToast.success('Comment added');
    } catch (err: any) {
      console.error("SUPABASE ERROR:", err);
      showToast.error(`Failed: ${err?.message || 'Unknown error'}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const toggleCommentStatus = async (comment: TaskMediaComment) => {
    try {
      const newStatus = comment.status === 'open' ? 'resolved' : 'open';
      await taskMediaService.updateCommentStatus(comment.id, newStatus);
      setComments(prev => prev.map(c => c.id === comment.id ? { ...c, status: newStatus } : c));
    } catch (err) {
      showToast.error('Failed to update status');
    }
  };

  const handleReplaceLink = async () => {
    if (!editLinkUrl.trim() || editLinkUrl === localMediaLink.url) {
      setIsEditingLink(false);
      return;
    }
    setIsSavingLink(true);
    try {
      const platform = detectMediaPlatform(editLinkUrl);
      let newTitle = localMediaLink.title;
      try {
         newTitle = await fetchUrlTitle(editLinkUrl) || newTitle;
      } catch (e) {}

      const embed_url = getEmbedUrl(editLinkUrl, platform);
      
      const updated = await taskMediaService.updateMediaLink(localMediaLink.id, {
        url: editLinkUrl,
        platform,
        embed_url,
        title: newTitle
      });
      
      setLocalMediaLink(updated);
      setPlayerUrl(embed_url);
      setIsEditingLink(false);
      showToast.success('Media link updated');
    } catch (err: any) {
      showToast.error(err.message || 'Failed to update link');
    } finally {
      setIsSavingLink(false);
    }
  };

  const renderCommentText = (text: string) => {
    if (!text) return null;
    let parts: React.ReactNode[] = [text];
    
    const mentionNames = users.map(u => u.full_name).filter(Boolean) as string[];
    if (mentionNames.length > 0) {
      const escapedNames = mentionNames.map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
      const pattern = new RegExp(`(@(?:${escapedNames.join('|')})\\b)`, 'gi');
      
      const newParts: React.ReactNode[] = [];
      let currentIndex = 0;
      let match;
      while ((match = pattern.exec(text)) !== null) {
        if (match.index > currentIndex) {
           newParts.push(text.slice(currentIndex, match.index));
        }
        newParts.push(
          <span key={`mention-${match.index}`} className="font-semibold text-[#7C6AF2] dark:text-[#7C6AF2]">
            {match[0]}
          </span>
        );
        currentIndex = pattern.lastIndex;
      }
      if (currentIndex < text.length) {
        newParts.push(text.slice(currentIndex));
      }
      return <>{newParts}</>;
    }
    return <>{parts}</>;
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/85 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-[#14151A] w-full h-full sm:h-[90vh] sm:max-h-[900px] sm:w-[95vw] sm:max-w-7xl sm:rounded-2xl shadow-2xl flex flex-col md:flex-row overflow-hidden border border-[#262933]">
        
        {/* Left Panel: Media Player */}
        <div className="h-[38dvh] md:h-auto md:flex-1 bg-black flex flex-col relative border-b md:border-b-0 md:border-r border-[#262933] shrink-0">
          
          <div className="px-4 py-2.5 bg-[#14151A]/95 border-b border-[#262933] flex items-center justify-between gap-2 shrink-0 z-10">
            <div className="min-w-0 flex-1">
              {isEditingLink ? (
                <div className="flex items-center gap-2 bg-slate-900/90 p-1.5 rounded-lg border border-slate-700 w-full">
                  <input
                    type="url"
                    value={editLinkUrl}
                    onChange={(e) => setEditLinkUrl(e.target.value)}
                    className="bg-slate-800 text-white text-sm px-3 py-1.5 rounded-md outline-none border border-slate-600 flex-1 min-w-0"
                    placeholder="Paste new URL..."
                  />
                  <button type="button"
                    onClick={handleReplaceLink}
                    disabled={isSavingLink}
                    className="p-1.5 bg-[#18181B] hover:bg-[#27272A] text-white rounded-md transition-colors disabled:opacity-50 shrink-0"
                  >
                    {isSavingLink ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                  </button>
                  <button type="button"
                    onClick={() => setIsEditingLink(false)}
                    className="p-1.5 bg-slate-700 hover:bg-slate-600 text-white rounded-md transition-colors shrink-0"
                  >
                    <X size={16} />
                  </button>
                </div>
              ) : (
                <>
                  <h2 className="text-white font-bold text-base sm:text-lg truncate">{localMediaLink.title || 'Media Review'}</h2>
                  <div className="flex flex-wrap items-center gap-2 mt-0.5">
                    <p className="text-slate-300 text-xs capitalize">{localMediaLink.platform.replace('_', ' ')} Link</p>
                    <a href={localMediaLink.url} target="_blank" rel="noreferrer" className="text-[10px] bg-slate-800/80 hover:bg-slate-700 text-white px-2 py-0.5 rounded transition-colors flex items-center gap-1 border border-slate-700">
                      Open in new tab
                    </a>
                    <button type="button"
                      onClick={() => setIsEditingLink(true)}
                      className="text-[10px] bg-slate-800/80 hover:bg-slate-700 text-slate-300 px-2 py-0.5 rounded transition-colors flex items-center gap-1 border border-slate-700"
                    >
                      <Edit2 size={10} /> Replace
                    </button>
                  </div>
                </>
              )}
            </div>

            <button type="button" 
              onClick={onClose}
              className="md:hidden shrink-0 w-9 h-9 bg-slate-800/80 hover:bg-slate-700 text-white rounded-full flex items-center justify-center transition-colors"
              aria-label="Close media review"
            >
              <X size={18} />
            </button>
          </div>

          <div className="flex-1 min-h-0 flex items-center justify-center p-2.5 sm:p-4 relative group">
            {playerUrl ? (
              <iframe 
                key={playerUrl}
                src={playerUrl} 
                className={`w-full h-full max-h-full rounded-xl shadow-2xl ${localMediaLink.platform === 'google_drive' ? 'bg-white' : ''}`}
                allow="autoplay; fullscreen; picture-in-picture"
                allowFullScreen
              />
            ) : (
              <div className="text-center text-slate-500">
                <Play className="w-16 h-16 mx-auto mb-4 opacity-50" />
                <p>Preview not available for this platform.</p>
                <a href={mediaLink.url} target="_blank" rel="noreferrer" className="text-[#7C6AF2] hover:underline mt-2 inline-block">
                  Open in new tab
                </a>
              </div>
            )}
          </div>
        </div>

        {/* Right Panel: Comments */}
        <div className="flex-1 md:h-full w-full md:w-[400px] lg:w-[450px] bg-white dark:bg-slate-800 flex flex-col shrink-0 min-h-0">
          
          {/* Header */}
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-700 flex justify-between items-center bg-slate-50 dark:bg-slate-900">
            <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <MessageSquare size={18} className="text-[#7C6AF2]" />
              Timestamp Comments
            </h3>
            <button type="button" 
              onClick={onClose}
              className="hidden md:flex w-8 h-8 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 rounded-full items-center justify-center transition-colors"
            >
              <X size={18} />
            </button>
          </div>

          {/* Comments List */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-slate-50 dark:bg-slate-900/50">
            {isLoadingComments ? (
              <div className="flex justify-center p-8"><Loader2 className="w-6 h-6 animate-spin text-slate-400" /></div>
            ) : comments.length === 0 ? (
              <div className="text-center text-slate-500 p-8">
                <MessageSquare className="w-10 h-10 mx-auto mb-3 opacity-20" />
                <p className="text-sm">No comments yet. Add a timestamp to start reviewing.</p>
              </div>
            ) : (
              comments.map(comment => (
                <div key={comment.id} className={`flex gap-3 p-3 rounded-xl border ${
                  comment.status === 'resolved' ? 'bg-slate-100 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 opacity-60' 
                  : 'bg-white dark:bg-slate-800 border-[#EAECEF] dark:border-slate-700'
                }`}>
                  <div className="w-8 h-8 rounded-full bg-[#ECE8FD] dark:bg-indigo-900/30 flex items-center justify-center shrink-0 overflow-hidden">
                    {comment.profiles?.avatar_url ? (
                      <img src={comment.profiles.avatar_url} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-xs font-bold text-[#7C6AF2] dark:text-[#7C6AF2]">
                        {comment.profiles?.full_name?.charAt(0) || 'U'}
                      </span>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between items-start">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-slate-900 dark:text-white">
                          {comment.profiles?.full_name || 'Unknown User'}
                        </span>
                        {comment.timestamp_label && (
                          <button type="button" 
                            onClick={() => comment.timestamp_seconds !== undefined && handleTimestampClick(comment.timestamp_seconds)}
                            className="text-xs font-mono font-bold bg-[#ECE8FD] text-[#7C6AF2] dark:bg-indigo-900/40 dark:text-indigo-300 px-1.5 py-0.5 rounded hover:bg-[#E5DEFC] transition-colors flex items-center gap-1 cursor-pointer"
                          >
                            <Clock size={10} /> {comment.timestamp_label}
                          </button>
                        )}
                      </div>
                      <span className="text-xs text-slate-400 shrink-0">
                        {formatDistanceToNow(new Date(comment.created_at), { addSuffix: true })}
                      </span>
                    </div>
                    <p className={`text-sm mt-1 break-words whitespace-pre-wrap ${comment.status === 'resolved' ? 'line-through text-slate-500' : 'text-slate-700 dark:text-slate-200'}`}>
                      {renderCommentText(comment.comment_text)}
                    </p>
                    <div className="mt-2 flex justify-end">
                      <button type="button" 
                        onClick={() => toggleCommentStatus(comment)}
                        className={`text-xs font-medium flex items-center gap-1 px-2 py-1 rounded-md transition-colors ${
                          comment.status === 'resolved' 
                            ? 'text-emerald-600 bg-emerald-50 dark:text-emerald-400 dark:bg-emerald-900/20 hover:bg-emerald-100 dark:hover:bg-emerald-900/40' 
                            : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700'
                        }`}
                      >
                        <CheckCircle2 size={12} /> {comment.status === 'resolved' ? 'Resolved' : 'Mark Resolve'}
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
            <div ref={messagesEndRef} />
          </div>

              {/* Comment Input */}
              <div className="p-4 bg-white dark:bg-slate-900 border-t border-[#EAECEF] dark:border-slate-800 pb-[max(1rem,env(safe-area-inset-bottom))]">
                <form onSubmit={handleAddComment} className="flex flex-col gap-2.5">
                  <div className="flex gap-2">
                    <div className="relative w-24 shrink-0">
                      <div className="absolute inset-y-0 left-3 flex items-center pointer-events-none">
                        <Clock size={14} className="text-[#949BA8]" />
                      </div>
                      <input
                      type="text"
                      value={timestampStr}
                      onChange={handleTimestampChange}
                      placeholder="00:00"
                      className="w-full min-h-10 pl-8 pr-2 py-2 bg-[#F4F5F7] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-[10px] text-sm outline-none focus:border-[#7C6AF2] font-mono"
                      maxLength={8}
                    />
                    </div>
                    <input
                      type="text"
                      placeholder="Add timestamped feedback..."
                      value={newComment}
                      onChange={(e) => setNewComment(e.target.value)}
                      className="flex-1 min-w-0 min-h-10 px-3.5 py-2 bg-[#F4F5F7] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-[10px] text-sm outline-none focus:border-[#7C6AF2]"
                    />
                  </div>
                  <div className="flex justify-between items-center gap-3">
                    <span className="text-[11px] text-[#949BA8]">Format: MM:SS or HH:MM:SS</span>
                    <button
                      type="submit"
                      disabled={isSubmitting || !newComment.trim()}
                      className="min-h-10 px-4 py-2 bg-[#18181B] hover:bg-[#27272A] dark:bg-[#7C6AF2] disabled:opacity-50 text-white rounded-[10px] text-[13px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send size={14} />} 
                      Post Feedback
                    </button>
                  </div>
                </form>
              </div>

        </div>

      </div>
    </div>
  );
}
