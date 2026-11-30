import React, { useState, useEffect } from 'react';
import { useAppStore } from '../store/appStore';
import { useAuthStore } from '../store/authStore';
import { CheckCircle2, Clock, Inbox, Bell, CheckCheck, Trash2, ChevronLeft, ChevronRight } from 'lucide-react';
import { InboxSkeleton } from '../components/layout/LoadingSkeleton';
import { Task } from '../types';
import { taskService } from '../services/taskService';
import { notificationService } from '../services/notificationService';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { useNavigate } from 'react-router-dom';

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
};

export function InboxPage() {
  const navigate = useNavigate();
  const { setSelectedTask } = useAppStore();
  const { profile } = useAuthStore();
  const user = profile;
  
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isClearModalOpen, setIsClearModalOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 10;

  const fetchInbox = async () => {
    if (!user?.id) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const inboxItems: NotificationItem[] = [];

      if (isSupabaseConfigured) {
        // 1. Real notifications (task_assigned, etc.)
        const notifications = await notificationService.listNotifications(user.id);
        for (const n of notifications) {
          let task: Task | null = null;
          if (n.entity_type === 'task' && n.entity_id) {
            try {
              task = await taskService.getTaskById(n.entity_id);
            } catch {
              // task might be deleted or inaccessible
            }
          }
          inboxItems.push({
            id: n.id,
            type: n.type || 'notification',
            title: n.title,
            body: n.body,
            entity_type: n.entity_type,
            entity_id: n.entity_id,
            read_at: n.read_at,
            created_at: n.created_at,
            task,
          });
        }

        // 2. Tasks in "Review Requested" or "Needs Revision" states 
        //    where current user is reviewer or assignee
        const myTasks = await taskService.listMyAssignedTasks();
        const reviewTasks = myTasks.filter(
          t => t.approval_status === 'Review Requested' || 
               (t.approval_status === 'Needs Revision' && t.assignee_id === user.id)
        );

        for (const task of reviewTasks) {
          // Only add if not already in inbox via notification
          const alreadyAdded = inboxItems.some(i => i.entity_id === task.id && i.type === 'task_assigned');
          if (!alreadyAdded) {
            inboxItems.push({
              id: `review_${task.id}`,
              type: task.approval_status === 'Review Requested' ? 'review_requested' : 'revision',
              title: task.approval_status === 'Review Requested' ? 'Review requested' : 'Revision needed',
              body: `"${task.title}" needs your attention.`,
              entity_type: 'task',
              entity_id: task.id,
              read_at: null,
              created_at: task.created_at,
              task,
            });
          }
        }
      }

      // Sort: unread first, then by date
      inboxItems.sort((a, b) => {
        if (!a.read_at && b.read_at) return -1;
        if (a.read_at && !b.read_at) return 1;
        return new Date(b.created_at || '').getTime() - new Date(a.created_at || '').getTime();
      });

      setItems(inboxItems);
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
            filter: `user_id=eq.${user.id}`
          },
          () => {
            fetchInbox();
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
    // Mark notification as read
    if (isSupabaseConfigured && !item.id.startsWith('review_')) {
      await notificationService.markAsRead(item.id);
    }
    setItems(prev => prev.map(i => i.id === item.id ? { ...i, read_at: new Date().toISOString() } : i));
    
    // Handle navigation
    if (item.type === 'chat_mention' && item.entity_id) {
      navigate(`/chat?channel=${item.entity_id}`);
    } else if (item.entity_type === 'campaign' && item.entity_id) {
      navigate(`/projects/${item.entity_id}`);
    } else if (item.entity_id) {
      setSelectedTask(item.entity_id);
    }
  };

  const handleMarkAllRead = async () => {
    for (const item of items.filter(i => !i.read_at && !i.id.startsWith('review_'))) {
      await notificationService.markAsRead(item.id);
    }
    setItems(prev => prev.map(i => ({ ...i, read_at: i.read_at || new Date().toISOString() })));
  };

  const handleConfirmDeleteAll = async () => {
    if (!user?.id) return;
    try {
      if (isSupabaseConfigured) {
        await notificationService.deleteAllNotifications(user.id);
      }
      setItems(prev => prev.filter(i => i.id.startsWith('review_')));
    } catch (err) {
      console.error(err);
    } finally {
      setIsClearModalOpen(false);
    }
  };

  const unreadCount = items.filter(i => !i.read_at).length;

  const getTypeStyle = (type: string) => {
    switch (type) {
      case 'task_assigned': return { dot: 'bg-indigo-500', badge: 'bg-indigo-50 text-indigo-600 border-indigo-100 dark:bg-indigo-900/30 dark:text-indigo-400 dark:border-indigo-800/50', label: 'Assigned' };
      case 'review_requested': return { dot: 'bg-amber-500', badge: 'bg-amber-50 text-amber-600 border-amber-100 dark:bg-amber-900/30 dark:text-amber-400 dark:border-amber-800/50', label: 'Review Requested' };
      case 'revision': return { dot: 'bg-rose-500', badge: 'bg-rose-50 text-rose-600 border-rose-100 dark:bg-rose-900/30 dark:text-rose-400 dark:border-rose-800/50', label: 'Needs Revision' };
      case 'campaign_added': return { dot: 'bg-emerald-500', badge: 'bg-emerald-50 text-emerald-600 border-emerald-100 dark:bg-emerald-900/30 dark:text-emerald-400 dark:border-emerald-800/50', label: 'Invited' };
      case 'direct_message': return { dot: 'bg-blue-500', badge: 'bg-blue-50 text-blue-600 border-blue-100 dark:bg-blue-900/30 dark:text-blue-400 dark:border-blue-800/50', label: 'Message' };
      case 'mention': return { dot: 'bg-purple-500', badge: 'bg-purple-50 text-purple-600 border-purple-100 dark:bg-purple-900/30 dark:text-purple-400 dark:border-purple-800/50', label: 'Mention' };
      default: return { dot: 'bg-blue-500', badge: 'bg-blue-50 text-blue-600 border-blue-100 dark:bg-blue-900/30 dark:text-blue-400 dark:border-blue-800/50', label: type };
    }
  };

  if (isLoading) {
    return (
      <div className="mobile-page-canvas flex-1 flex flex-col h-full bg-slate-50 dark:bg-slate-900/40 overflow-hidden relative">
        {/* Header */}
        <div className="page-command-title-only flex-shrink-0 px-4 sm:px-6 py-4 sm:py-6 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 z-10 relative">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
              <div className="w-9 h-9 bg-indigo-600 rounded-xl flex items-center justify-center shadow-sm shadow-indigo-500/20">
                <Inbox size={18} className="text-white" />
              </div>
              Inbox
            </h1>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto"><InboxSkeleton /></div>
      </div>
    );
  }

  return (
    <div className="mobile-page-canvas flex-1 flex flex-col h-full bg-slate-50 dark:bg-slate-900/40 overflow-hidden relative">
      <div className={`flex-shrink-0 px-4 sm:px-6 py-2.5 sm:py-6 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex-col sm:flex-row sm:items-center sm:justify-between gap-4 z-10 relative ${items.length > 0 || unreadCount > 0 ? 'flex' : 'hidden sm:flex'}`}>
        <div className="hidden sm:block">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
            <div className="w-9 h-9 bg-indigo-600 rounded-xl flex items-center justify-center shadow-sm shadow-indigo-500/20">
              <Inbox size={18} className="text-white" />
            </div>
            Inbox
            {unreadCount > 0 && (
              <span className="ml-1 inline-flex items-center justify-center w-7 h-7 rounded-full bg-rose-500 text-white text-xs font-bold shadow">
                {unreadCount}
              </span>
            )}
          </h1>
          <p className="text-slate-500 dark:text-slate-400 text-xs mt-1.5 ml-[46px]">
            Notifications, assignments, and tasks requiring your attention.
          </p>
        </div>
          <div className="flex items-center justify-end gap-2 sm:mt-0">
            {items.length > 0 && (
              <button type="button"
                onClick={() => setIsClearModalOpen(true)}
                className="flex min-h-10 items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-500 hover:text-rose-600 dark:hover:text-rose-400 border border-rose-200 dark:border-rose-900/50 rounded-xl hover:bg-rose-50 dark:hover:bg-rose-900/20 transition-colors"
              >
                <Trash2 size={14} /> <span className="hidden sm:inline">Clear all</span>
              </button>
            )}
            {unreadCount > 0 && (
              <button type="button"
                onClick={handleMarkAllRead}
                className="flex min-h-10 items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <CheckCheck size={14} /> <span className="hidden sm:inline">Mark all read</span>
              </button>
            )}
          </div>
      </div>

      <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6 bg-slate-50 dark:bg-slate-900/50">
        <div className="space-y-2">
          {items.length === 0 ? (
            <div className="text-center py-20 flex flex-col items-center">
              <div className="w-16 h-16 bg-slate-100 dark:bg-slate-800 rounded-2xl flex items-center justify-center text-slate-400 mb-4">
                <CheckCircle2 size={32} />
              </div>
              <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-2">You're all caught up!</h3>
              <p className="text-slate-500 max-w-sm">No notifications or tasks waiting for your attention.</p>
            </div>
          ) : (
            <>
              {items.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE).map(item => {
                const style = getTypeStyle(item.type);
              return (
                <div
                  key={item.id}
                  onClick={() => handleMarkRead(item)}
                  className={`mobile-record-card flex flex-col sm:flex-row sm:items-center justify-between p-4 rounded-2xl sm:rounded-xl border cursor-pointer group transition-all gap-3 sm:gap-4 ${
                    !item.read_at
                      ? 'border-indigo-200 dark:border-indigo-800/50 bg-indigo-50/50 dark:bg-indigo-900/10 hover:shadow-md'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:shadow-sm opacity-70 hover:opacity-100'
                  }`}
                >
                  <div className="flex items-start gap-3 sm:gap-4 min-w-0">
                    <div className="mt-1.5">
                      <div className={`w-2.5 h-2.5 rounded-full ${!item.read_at ? style.dot : 'bg-slate-300 dark:bg-slate-600'} ${!item.read_at ? 'shadow-[0_0_8px_rgba(99,102,241,0.5)]' : ''}`} />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors break-words">
                        {item.title}
                      </h3>
                      {item.body && (
                        <p className="text-sm text-slate-500 mt-0.5">{item.body}</p>
                      )}
                      {item.task && (
                        <p className="text-xs text-slate-400 mt-1 flex items-center gap-1">
                          <Clock size={11} />
                          {item.task.due_date ? `Due ${new Date(item.task.due_date).toLocaleDateString()}` : 'No due date'}
                        </p>
                      )}
                      {item.created_at && (
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          {new Date(item.created_at).toLocaleString()}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 ml-5 sm:ml-0 self-start sm:self-auto">
                    <div className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${style.badge}`}>
                      {style.label}
                    </div>
                    {!item.read_at && (
                      <Bell size={14} className="text-indigo-400 flex-shrink-0" />
                    )}
                  </div>
                </div>
              );
              })}
              
              {items.length > ITEMS_PER_PAGE && (
                <div className="flex items-center justify-between pt-6 border-t border-slate-200 dark:border-slate-800 mt-6">
                  <div className="text-sm text-slate-500">
                    Showing {((currentPage - 1) * ITEMS_PER_PAGE) + 1} to {Math.min(currentPage * ITEMS_PER_PAGE, items.length)} of {items.length}
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button"
                      onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                      disabled={currentPage === 1}
                      className="p-2 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-500 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    >
                      <ChevronLeft size={16} />
                    </button>
                    <button type="button"
                      onClick={() => setCurrentPage(p => Math.min(Math.ceil(items.length / ITEMS_PER_PAGE), p + 1))}
                      disabled={currentPage >= Math.ceil(items.length / ITEMS_PER_PAGE)}
                      className="p-2 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-500 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    >
                      <ChevronRight size={16} />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {isClearModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-800 rounded-xl max-w-[95vw] sm:max-w-sm w-full p-6 shadow-xl border border-slate-200 dark:border-slate-700 animate-in fade-in zoom-in duration-200">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-2">Clear All Inbox?</h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">
              Are you sure you want to delete all notifications? This action cannot be undone.
            </p>
            <div className="flex items-center justify-end gap-3">
              <button type="button"
                onClick={() => setIsClearModalOpen(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button type="button"
                onClick={handleConfirmDeleteAll}
                className="px-4 py-2 text-sm font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-colors"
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
