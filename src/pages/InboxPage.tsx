import React, { useState, useEffect, useMemo } from 'react';
import { useAppStore } from '../store/appStore';
import { useAuthStore } from '../store/authStore';
import {
  CheckCircle2,
  Clock,
  CheckCheck,
  Trash2,
  ChevronLeft,
  ChevronRight,
  MessageSquare,
  FileCheck2,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { InboxSkeleton } from '../components/layout/LoadingSkeleton';
import { PageHeader } from '../components/layout/PageShell';
import { Task } from '../types';
import { taskService } from '../services/taskService';
import { notificationService } from '../services/notificationService';
import { invalidateQueryCachePrefix } from '../lib/queryCache';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { useNavigate } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import { groupChatNotifications } from '../lib/notificationGrouping';

type NotificationItem = {
  id: string;
  type: 'task_assigned' | 'review_requested' | 'revision' | 'campaign_added' | string;
  title: string;
  body?: string;
  entity_type?: string;
  entity_id?: string;
  read_at?: string | null;
  created_at?: string;
  task?: Task | null;
  /** Messages folded into this entry (chat conversations). */
  count?: number;
  /** Notification ids folded into this entry. */
  groupedIds?: string[];
  message_count?: number | null;
};

type InboxFilter = 'all' | 'unread' | 'reviews' | 'archived';

export function InboxPage() {
  const navigate = useNavigate();
  const { setSelectedTask, showToast } = useAppStore();
  const { profile } = useAuthStore();
  const user = profile;

  const [items, setItems] = useState<NotificationItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isClearModalOpen, setIsClearModalOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [activeFilter, setActiveFilter] = useState<InboxFilter>('all');
  const [processingId, setProcessingId] = useState<string | null>(null);
  const ITEMS_PER_PAGE = 12;

  const fetchInbox = async () => {
    if (!user?.id) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const inboxItems: NotificationItem[] = [];

      if (isSupabaseConfigured) {
        const notifications = await notificationService.listNotifications(user.id);
        const taskEntityIds = Array.from(
          new Set(
            notifications
              .filter((n: any) => n.entity_type === 'task' && n.entity_id)
              .map((n: any) => String(n.entity_id))
          )
        );
        const taskMap = new Map<string, Task>();
        if (taskEntityIds.length > 0 && supabase) {
          const { data: batchTasks } = await supabase
            .from('content_tasks')
            .select('id,workspace_id,campaign_id,section_id,title,status,priority,approval_status,assignee_id,creator_id,due_date,created_at,updated_at')
            .in('id', taskEntityIds.slice(0, 100));
          for (const bt of batchTasks || []) {
            taskMap.set(bt.id, { ...(bt as any), project_id: (bt as any).campaign_id });
          }
        }
        for (const n of notifications) {
          inboxItems.push({
            id: n.id,
            type: n.type || 'notification',
            title: n.title,
            body: n.body,
            entity_type: n.entity_type,
            entity_id: n.entity_id,
            read_at: n.read_at,
            created_at: n.created_at,
            message_count: n.message_count,
            task: n.entity_type === 'task' && n.entity_id ? taskMap.get(String(n.entity_id)) || null : null,
          });
        }
      }

      try {
        const myTasks = await taskService.listMyAssignedTasks();
        const reviewTasks = myTasks.filter(
          (t) => t.approval_status === 'Review Requested' || t.approval_status === 'Needs Revision'
        );

        for (const task of reviewTasks) {
          const alreadyAdded = inboxItems.some((i) => i.entity_id === task.id && i.type === 'task_assigned');
          if (!alreadyAdded) {
            inboxItems.push({
              id: `review_${task.id}`,
              type: task.approval_status === 'Review Requested' ? 'review_requested' : 'revision',
              title:
                task.title ||
                (task.approval_status === 'Review Requested' ? 'Review requested' : 'Revision needed'),
              body:
                task.approval_status === 'Review Requested'
                  ? 'Awaiting final creative sign-off before publication.'
                  : 'Feedback requested on attached deliverable.',
              entity_type: 'task',
              entity_id: task.id,
              read_at: null,
              created_at: task.updated_at || task.created_at,
              task,
            });
          }
        }
      } catch {
        // fallback cleanly
      }

      const grouped = groupChatNotifications(inboxItems);
      grouped.sort((a, b) => {
        if (!a.read_at && b.read_at) return -1;
        if (a.read_at && !b.read_at) return 1;
        return new Date(b.created_at || '').getTime() - new Date(a.created_at || '').getTime();
      });

      setItems(grouped);
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchInbox();

    let channel: any = null;
    if (isSupabaseConfigured && supabase && user?.id) {
      channel = supabase
        .channel(`inbox-notifications-${user.id}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'notifications',
            filter: `user_id=eq.${user.id}`,
          },
        (payload) => {
          void payload;
          invalidateQueryCachePrefix('notifications:');
          void fetchInbox();
        }
        )
        .subscribe();
    }

    document.addEventListener('task-assigned', fetchInbox);
    return () => {
      if (channel) channel.unsubscribe();
      document.removeEventListener('task-assigned', fetchInbox);
    };
  }, [user?.id]);

  const handleMarkRead = async (item: NotificationItem) => {
    if (isSupabaseConfigured && !item.id.startsWith('review_')) {
      await Promise.all((item.groupedIds?.length ? item.groupedIds : [item.id]).map((id) => notificationService.markAsRead(id)));
      document.dispatchEvent(new CustomEvent('notifications-updated'));
    }
    setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, read_at: new Date().toISOString() } : i)));

    if (item.entity_type === 'chat_channel' && item.entity_id) {
      navigate(`/chat?channel=${item.entity_id}`);
    } else if (
      (item.type === 'direct_message' || item.type === 'chat_mention' || item.type === 'chat_reply') &&
      item.entity_type !== 'workspace' &&
      item.entity_id
    ) {
      navigate(`/chat?channel=${item.entity_id}`);
    } else if (item.type === 'direct_message' || item.type === 'mention') {
      navigate('/chat');
    } else if (item.entity_type === 'campaign' && item.entity_id) {
      navigate(`/projects/${item.entity_id}`);
    } else if (item.entity_id) {
      setSelectedTask(item.entity_id);
    }
  };

  const handleReviewDecision = async (
    e: React.MouseEvent,
    item: NotificationItem,
    decision: 'Approved' | 'Needs Revision'
  ) => {
    e.stopPropagation();
    if (!item.entity_id || processingId === item.id) return;
    setProcessingId(item.id);
    try {
      await taskService.updateTask(item.entity_id, {
        approval_status: decision,
      } as Partial<Task>);
      if (isSupabaseConfigured && !item.id.startsWith('review_')) {
        await notificationService.markAsRead(item.id).catch(() => {});
      }
      setItems((prev) =>
        prev.map((i) =>
          i.id === item.id
            ? {
                ...i,
                read_at: new Date().toISOString(),
                type: decision === 'Approved' ? 'approved' : 'revision',
                body:
                  decision === 'Approved'
                    ? 'Deliverable has been approved.'
                    : 'Feedback requested on attached deliverable.',
              }
            : i
        )
      );
      document.dispatchEvent(new CustomEvent('task-created', { detail: { projectId: item.task?.project_id } }));
      showToast(decision === 'Approved' ? 'Deliverable Approved' : 'Revision Requested', 'success');
    } catch (err: any) {
      console.error('Could not update approval status:', err);
      const detail =
        typeof err === 'string'
          ? err
          : err?.message || err?.details || err?.hint || err?.error_description || '';
      showToast(detail ? `Failed to update approval: ${detail}` : 'Failed to update approval status', 'error');
    } finally {
      setProcessingId(null);
    }
  };

  const handleMarkAllRead = async () => {
    const ids = items
      .filter((i) => !i.read_at && !i.id.startsWith('review_'))
      .flatMap((i) => (i.groupedIds?.length ? i.groupedIds : [i.id]));
    await Promise.all(ids.map((id) => notificationService.markAsRead(id)));
    setItems((prev) => prev.map((i) => ({ ...i, read_at: i.read_at || new Date().toISOString() })));
  };

  const handleConfirmDeleteAll = async () => {
    if (!user?.id) return;
    try {
      if (isSupabaseConfigured) {
        await notificationService.deleteAllNotifications(user.id);
      }
      setItems((prev) => prev.filter((i) => i.id.startsWith('review_')));
    } catch (err) {
      console.error(err);
    } finally {
      setIsClearModalOpen(false);
    }
  };

  const unreadCount = useMemo(() => items.filter((i) => !i.read_at).length, [items]);
  const reviewsCount = useMemo(
    () => items.filter((i) => i.type === 'review_requested' || i.type === 'revision').length,
    [items]
  );

  const filteredItems = useMemo(() => {
    switch (activeFilter) {
      case 'unread':
        return items.filter((i) => !i.read_at);
      case 'reviews':
        return items.filter((i) => i.type === 'review_requested' || i.type === 'revision');
      case 'archived':
        return items.filter((i) => !!i.read_at);
      default:
        return items;
    }
  }, [items, activeFilter]);

  useEffect(() => {
    setCurrentPage(1);
  }, [activeFilter]);

  const getTypeStyle = (type: string) => {
    switch (type) {
      case 'task_assigned':
        return { badge: 'bg-[#EEF2FF] text-[#4338CA]', label: 'Assigned', icon: Sparkles };
      case 'review_requested':
        return { badge: 'bg-[#FEF3C7] text-[#B45309]', label: 'Review Requested', icon: FileCheck2 };
      case 'revision':
        return { badge: 'bg-[#FEE2E2] text-[#B91C1C]', label: 'Needs Revision', icon: FileCheck2 };
      case 'approved':
        return { badge: 'bg-[#DCFCE7] text-[#15803D]', label: 'Approved', icon: CheckCircle2 };
      case 'campaign_added':
        return { badge: 'bg-[#DCFCE7] text-[#15803D]', label: 'Invited', icon: UserPlus };
      case 'direct_message':
        return { badge: 'bg-[#EEF2FF] text-[#4338CA]', label: 'Message', icon: MessageSquare };
      case 'chat_reply':
        return { badge: 'bg-[#EEF2FF] text-[#4338CA]', label: 'Reply', icon: MessageSquare };
      case 'mention':
      case 'chat_mention':
        return { badge: 'bg-[#EEF2FF] text-[#4338CA]', label: 'Mention', icon: MessageSquare };
      default:
        return { badge: 'bg-[#F4F5F7] text-[#666D7C]', label: 'Update', icon: Sparkles };
    }
  };

  const formatTimeLabel = (iso?: string) => {
    if (!iso) return 'Just now';
    try {
      return formatDistanceToNow(new Date(iso), { addSuffix: true });
    } catch {
      return '';
    }
  };

  if (isLoading) {
    return <InboxSkeleton />;
  }

  const pagedItems = filteredItems.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE);

  return (
    <div className="mobile-page-canvas flex-1 flex flex-col h-full bg-[#F8F9FB] sm:bg-white dark:bg-slate-950 overflow-hidden relative">
      {/* Body */}
      <div className="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-7 pt-4 sm:pt-6 pb-28 sm:pb-10 bg-[#F8F9FB] sm:bg-white dark:bg-slate-950">
        <div className="w-full space-y-4 sm:space-y-5">
          {/* Header Row matching Pkngz */}
          <PageHeader
            breakpoint="lg"
            title="Inbox"
            subtitle="Mentions, approvals, task assignments, and automation alerts requiring your attention."
            actions={
              <>
            {/* Desktop Segmented Filter Tabs + Actions */}
            <div className="hidden sm:flex items-center gap-2.5 flex-wrap">
              <div className="inline-flex items-center gap-1 bg-[#F4F5F7] dark:bg-slate-800 p-[3px] rounded-[9px] border border-[#EAECEF] dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => setActiveFilter('unread')}
                  className={`px-3 py-1.5 rounded-[7px] text-[12px] transition-colors cursor-pointer ${
                    activeFilter === 'unread'
                      ? 'bg-white dark:bg-slate-900 text-[#14151A] dark:text-white font-semibold border border-[#EAECEF] dark:border-slate-700'
                      : 'text-[#666D7C] font-medium hover:text-[#14151A] border border-transparent'
                  }`}
                >
                  Unread ({unreadCount})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveFilter('all')}
                  className={`px-3 py-1.5 rounded-[7px] text-[12px] transition-colors cursor-pointer ${
                    activeFilter === 'all'
                      ? 'bg-white dark:bg-slate-900 text-[#14151A] dark:text-white font-semibold border border-[#EAECEF] dark:border-slate-700'
                      : 'text-[#666D7C] font-medium hover:text-[#14151A] border border-transparent'
                  }`}
                >
                  All Activity
                </button>
                <button
                  type="button"
                  onClick={() => setActiveFilter('reviews')}
                  className={`px-3 py-1.5 rounded-[7px] text-[12px] transition-colors cursor-pointer ${
                    activeFilter === 'reviews'
                      ? 'bg-white dark:bg-slate-900 text-[#14151A] dark:text-white font-semibold border border-[#EAECEF] dark:border-slate-700'
                      : 'text-[#666D7C] font-medium hover:text-[#14151A] border border-transparent'
                  }`}
                >
                  Approvals ({reviewsCount})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveFilter('archived')}
                  className={`px-3 py-1.5 rounded-[7px] text-[12px] transition-colors cursor-pointer ${
                    activeFilter === 'archived'
                      ? 'bg-white dark:bg-slate-900 text-[#14151A] dark:text-white font-semibold border border-[#EAECEF] dark:border-slate-700'
                      : 'text-[#666D7C] font-medium hover:text-[#14151A] border border-transparent'
                  }`}
                >
                  Archived
                </button>
              </div>
              {items.length > 0 && (
                <button
                  type="button"
                  onClick={() => setIsClearModalOpen(true)}
                  className="h-[34px] px-3 text-[12px] font-semibold text-[#B91C1C] border border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 rounded-[8px] hover:bg-[#FEE2E2]/40 transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 size={13} /> Clear
                </button>
              )}
              <button
                type="button"
                onClick={handleMarkAllRead}
                disabled={unreadCount === 0}
                className="h-[34px] px-3.5 text-[12.5px] font-semibold text-white bg-[#18181B] hover:bg-[#27272A] dark:bg-white dark:text-[#14151A] rounded-[8px] disabled:opacity-40 transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCheck size={14} /> Mark all read
              </button>
            </div>

            {/* Mobile Filter Pills matching J8NwQg */}
            <div className="flex sm:hidden items-center justify-between gap-2 w-full">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => setActiveFilter('all')}
                  className={`px-3 py-2 min-h-9 rounded-full text-xs font-semibold whitespace-nowrap transition-colors ${
                    activeFilter === 'all' ? 'bg-[#18181B] text-white' : 'bg-white border border-[#EAECEF] text-[#666D7C]'
                  }`}
                >
                  All ({items.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveFilter('reviews')}
                  className={`px-3 py-2 min-h-9 rounded-full text-xs font-semibold whitespace-nowrap transition-colors ${
                    activeFilter === 'reviews' ? 'bg-[#18181B] text-white' : 'bg-[#FEF3C7] text-[#B45309]'
                  }`}
                >
                  Approvals ({reviewsCount})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveFilter('unread')}
                  className={`px-3 py-2 min-h-9 rounded-full text-xs font-semibold whitespace-nowrap transition-colors ${
                    activeFilter === 'unread' ? 'bg-[#18181B] text-white' : 'bg-[#EEF2FF] text-[#4338CA]'
                  }`}
                >
                  Unread ({unreadCount})
                </button>
              </div>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="shrink-0 p-2 rounded-[8px] bg-white border border-[#EAECEF] text-[#14151A]"
                  title="Mark all read"
                >
                  <CheckCheck size={15} />
                </button>
              )}
            </div>
              </>
            }
          />

          {/* Notification Stream */}
          {filteredItems.length === 0 ? (
            <div className="text-center py-16 flex flex-col items-center bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px]">
              <div className="w-11 h-11 bg-[#F4F5F7] dark:bg-slate-800 rounded-[10px] flex items-center justify-center text-[#667085] mb-3">
                <CheckCircle2 size={22} />
              </div>
              <h3 className="text-[15px] font-bold text-[#14151A] dark:text-white mb-1">You&apos;re All Caught Up!</h3>
              <p className="text-[#666D7C] text-[13px] max-w-sm">
                {activeFilter === 'all'
                  ? 'No notifications or tasks waiting for your attention.'
                  : 'No notifications match this filter right now.'}
              </p>
            </div>
          ) : (
            <>
              {/* Desktop Notification Stream matching Pkngz */}
              <div className="hidden sm:block bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] divide-y divide-[#EAECEF] dark:divide-slate-800 overflow-hidden">
                {pagedItems.map((item) => {
                  const style = getTypeStyle(item.type);
                  const isReviewable = item.type === 'review_requested' && item.entity_id;
                  const initialChar = (item.title?.trim()?.[0] || 'N').toUpperCase();

                  return (
                    <div
                      key={item.id}
                      onClick={() => handleMarkRead(item)}
                      className={`flex items-center justify-between gap-4 px-5 min-h-[82px] py-3.5 cursor-pointer group transition-colors hover:bg-[#F8F9FB] dark:hover:bg-slate-800/50 ${
                        !item.read_at ? 'bg-[#FAFAFF] dark:bg-slate-900' : 'bg-white dark:bg-slate-900/90'
                      }`}
                    >
                      <div className="flex items-center gap-3.5 min-w-0 flex-1">
                        {/* Unread/Read indicator dot matching Pkngz */}
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            !item.read_at ? 'bg-[#7C6AF2]' : 'bg-[#EAECEF] dark:bg-slate-700'
                          }`}
                        />

                        {/* Avatar initial pill matching Pkngz */}
                        <div className="w-[34px] h-[34px] rounded-full bg-[#F4F5F7] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 text-[#14151A] dark:text-slate-100 text-[12px] font-bold flex items-center justify-center shrink-0">
                          {initialChar}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <h3
                              className={`text-[13.5px] truncate group-hover:text-[#7C6AF2] transition-colors ${
                                !item.read_at
                                  ? 'font-semibold text-[#14151A] dark:text-white'
                                  : 'font-medium text-[#14151A] dark:text-slate-200'
                              }`}
                            >
                              {item.title}
                            </h3>
                            <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold shrink-0 ${style.badge}`}>
                              {style.label}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-[11.5px] text-[#666D7C] dark:text-slate-400 mt-0.5 truncate">
                            {item.body && <span className="truncate">{item.body}</span>}
                            {item.task?.due_date && (
                              <span className="inline-flex items-center gap-1 shrink-0 text-[#667085]">
                                • <Clock size={11} /> Due {new Date(item.task.due_date).toLocaleDateString()}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        {isReviewable && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={processingId === item.id}
                              onClick={(e) => handleReviewDecision(e, item, 'Needs Revision')}
                              className="h-[30px] px-2.5 rounded-[7px] text-[11.5px] font-semibold bg-[#F4F5F7] border border-[#EAECEF] text-[#14151A] hover:bg-[#EAECEF] transition-colors cursor-pointer disabled:opacity-50"
                            >
                              Revise
                            </button>
                            <button
                              type="button"
                              disabled={processingId === item.id}
                              onClick={(e) => handleReviewDecision(e, item, 'Approved')}
                              className="h-[30px] px-2.5 rounded-[7px] text-[11.5px] font-semibold bg-[#18181B] text-white hover:bg-[#27272A] transition-colors cursor-pointer disabled:opacity-50"
                            >
                              {processingId === item.id ? '...' : 'Approve'}
                            </button>
                          </div>
                        )}
                        <div className="flex flex-col items-end gap-1 min-w-[72px]">
                          <span className={`text-[11.5px] whitespace-nowrap ${(item.count ?? 1) > 1 ? 'text-[#15803D] font-medium' : 'text-[#667085]'}`}>
                            {formatTimeLabel(item.created_at)}
                          </span>
                          {(item.count ?? 1) > 1 && (
                            <span className="min-w-[22px] h-[20px] px-1.5 rounded-full bg-[#22A559] text-white text-[11px] font-bold flex items-center justify-center">
                              {item.count}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Mobile Cards matching J8NwQg */}
              <div className="sm:hidden space-y-2.5">
                {pagedItems.map((item) => {
                  const style = getTypeStyle(item.type);
                  const isReviewable = item.type === 'review_requested' && item.entity_id;
                  return (
                    <div
                      key={item.id}
                      onClick={() => handleMarkRead(item)}
                      className={`rounded-[12px] border p-4 bg-white dark:bg-slate-900 space-y-2.5 cursor-pointer ${
                        !item.read_at ? 'border-[#D5D9E2]' : 'border-[#EAECEF]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              !item.read_at ? 'bg-[#7C6AF2]' : 'bg-[#EAECEF]'
                            }`}
                          />
                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${style.badge}`}>
                            {style.label}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {(item.count ?? 1) > 1 && (
                            <span className="min-w-[22px] h-[20px] px-1.5 rounded-full bg-[#22A559] text-white text-[11px] font-bold flex items-center justify-center">
                              {item.count}
                            </span>
                          )}
                          <span className="text-[11px] text-[#667085]">{formatTimeLabel(item.created_at)}</span>
                        </div>
                      </div>
                      <div>
                        <h3 className="text-[13.5px] font-semibold text-[#14151A] dark:text-white leading-snug">
                          {item.title}
                        </h3>
                        {item.body && (
                          <p className="text-[12px] text-[#666D7C] dark:text-slate-400 mt-1 line-clamp-2">{item.body}</p>
                        )}
                      </div>
                      {isReviewable && (
                        <div className="grid grid-cols-2 gap-2 pt-1">
                          <button
                            type="button"
                            disabled={processingId === item.id}
                            onClick={(e) => handleReviewDecision(e, item, 'Needs Revision')}
                            className="h-[34px] rounded-[8px] text-xs font-semibold bg-[#F4F5F7] border border-[#EAECEF] text-[#14151A] disabled:opacity-50"
                          >
                            Revise
                          </button>
                          <button
                            type="button"
                            disabled={processingId === item.id}
                            onClick={(e) => handleReviewDecision(e, item, 'Approved')}
                            className="h-[34px] rounded-[8px] text-xs font-semibold bg-[#18181B] text-white disabled:opacity-50"
                          >
                            {processingId === item.id ? '...' : 'Approve'}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {filteredItems.length > ITEMS_PER_PAGE && (
                <div className="flex items-center justify-between pt-2">
                  <div className="text-xs text-[#666D7C]">
                    Showing {(currentPage - 1) * ITEMS_PER_PAGE + 1}–
                    {Math.min(currentPage * ITEMS_PER_PAGE, filteredItems.length)} of {filteredItems.length}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      disabled={currentPage === 1}
                      className="p-2 border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900 rounded-[8px] text-[#666D7C] disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronLeft size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setCurrentPage((p) => Math.min(Math.ceil(filteredItems.length / ITEMS_PER_PAGE), p + 1))
                      }
                      disabled={currentPage >= Math.ceil(filteredItems.length / ITEMS_PER_PAGE)}
                      className="p-2 border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900 rounded-[8px] text-[#666D7C] disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronRight size={15} />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {isClearModalOpen && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-[14px] max-w-[95vw] sm:max-w-sm w-full p-6 border border-[#EAECEF] dark:border-slate-800">
            <h3 className="text-[16px] font-bold text-[#14151A] dark:text-white mb-1.5">Clear All Inbox?</h3>
            <p className="text-[13px] text-[#666D7C] dark:text-slate-400 mb-5">
              Are you sure you want to delete all notifications? This action cannot be undone.
            </p>
            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setIsClearModalOpen(false)}
                className="h-[36px] px-4 text-[12.5px] font-semibold text-[#14151A] dark:text-slate-300 bg-[#F4F5F7] dark:bg-slate-800 rounded-[8px] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteAll}
                className="h-[36px] px-4 text-[12.5px] font-semibold text-white bg-[#DC2626] hover:opacity-90 rounded-[8px] cursor-pointer"
              >
                Clear All
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
