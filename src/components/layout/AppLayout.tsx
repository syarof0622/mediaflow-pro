import React from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { MobileBottomNav } from './MobileBottomNav';
import { UpgradeNoticeProvider } from '../upgrade/UpgradeNoticeProvider';
import { ErrorBoundary } from '../ErrorBoundary';
import { lazyWithRetry } from '../../lib/lazyWithRetry';
const loadTaskDetailDrawer = () => import('../task/TaskDetailDrawer').then(module => ({ default: module.TaskDetailDrawer }));
const TaskDetailDrawer = lazyWithRetry(loadTaskDetailDrawer);
import { ToastContainer } from './ToastContainer';
import { useAppStore } from '../../store/appStore';
import { GlobalSearchModal } from './GlobalSearchModal';
import { FloatingTimer } from '../ui/FloatingTimer';
import { useAuthStore } from '../../store/authStore';
import { chatService } from '../../services/chatService';
import { buildChatPreview, mentionsUser, playChatSound, shouldNotifyChat, showChatNotification } from '../../lib/chatNotifier';
import { ChatWidget } from '../chat/ChatWidget';
import { resumeAiBuilderJobIfNeeded, useAiBuilderRunner } from '../../lib/aiBuilderRunner';
import { resumeAiChatJobIfNeeded, useAiChatRunner } from '../../lib/aiChatRunner';
import { Sparkles, Loader2 } from 'lucide-react';
import { useKeyboardOpenFlag } from '../../hooks/useKeyboardOpenFlag';

export function AppLayout() {
  useKeyboardOpenFlag();
  const { selectedTaskId } = useAppStore();
  const { workspace, profile } = useAuthStore();
  const location = useLocation();
  const navigate = useNavigate();
  const [isChatWidgetOpen, setIsChatWidgetOpen] = React.useState(false);
  const [chatUnreadCount, setChatUnreadCount] = React.useState(0);
  const aiRunner = useAiBuilderRunner();
  const aiChatRunner = useAiChatRunner(workspace?.id, profile?.id);

  React.useEffect(() => {
    if (!workspace?.id || !profile?.id) return;
    resumeAiBuilderJobIfNeeded(
      workspace.id,
      profile.id,
      profile.full_name || 'User',
      workspace.name || 'Workspace'
    );
    void resumeAiChatJobIfNeeded(workspace.id, profile.id);
  }, [workspace?.id, profile?.id, profile?.full_name, workspace?.name]);

  const isChatWidgetOpenRef = React.useRef(isChatWidgetOpen);
  React.useEffect(() => {
    isChatWidgetOpenRef.current = isChatWidgetOpen;
  }, [isChatWidgetOpen]);

  const pathnameRef = React.useRef(location.pathname);
  React.useEffect(() => {
    pathnameRef.current = location.pathname;
    if (location.pathname === '/chat') {
      setChatUnreadCount(0);
    }
  }, [location.pathname]);

  React.useEffect(() => {
    if (!workspace?.id || !profile?.id) return;

    // "Delivered" (two grey ticks for the sender): stamp it as soon as this app has the message, per chat,
    // batched so a burst of messages is one request. On start / reconnect, catch up on everything missed.
    const deliveredTimers = new Map<string, number>();
    const markDelivered = (channelId: string) => {
      if (deliveredTimers.has(channelId)) return;
      deliveredTimers.set(
        channelId,
        window.setTimeout(() => {
          deliveredTimers.delete(channelId);
          void chatService.markChannelDelivered(channelId);
        }, 700),
      );
    };
    void chatService.markChannelDelivered(null);
    const catchUp = () => void chatService.markChannelDelivered(null);
    window.addEventListener('online', catchUp);

    const channel = chatService.subscribeToAllWorkspaceMessages(
      workspace.id,
      profile.id,
      (msg) => {
        if (msg.sender_id === profile.id || msg.message_type === 'system') return;
        if (msg.channel_id) markDelivered(msg.channel_id);

        const viewingThisChat =
          pathnameRef.current === '/chat' &&
          document.visibilityState === 'visible' &&
          new URLSearchParams(window.location.search).get('channel') === msg.channel_id;

        if (pathnameRef.current === '/chat') {
          setChatUnreadCount(0);
        } else if (!isChatWidgetOpenRef.current) {
          setChatUnreadCount((current) => current + 1);
        }
        if (viewingThisChat) return;

        const att = msg.metadata?.attachment;
        const notifyInfo = {
          channelType: msg.channel_type,
          muted: Boolean(msg.muted),
          mentionsMe: mentionsUser(msg.preview_text, profile.full_name),
          isReplyToMe: false,
        };
        if (!shouldNotifyChat(notifyInfo)) return;

        playChatSound();
        // The tab is in the background: tell the user through the system (desktop / phone) notification.
        if (document.visibilityState !== 'visible' || !document.hasFocus()) {
          showChatNotification({
            title: msg.channel_type === 'private' ? msg.sender_name : `${msg.sender_name} · #${msg.channel_name}`,
            body: buildChatPreview({
              content: msg.preview_text,
              messageType: msg.message_type,
              attachmentName: att?.name,
              attachmentType: att?.attachmentType,
            }),
            tag: msg.channel_id,
            onOpen: () => navigate(`/chat?channel=${msg.channel_id}`),
          });
        }
      }
    );

    return () => {
      window.removeEventListener('online', catchUp);
      deliveredTimers.forEach((t) => window.clearTimeout(t));
      channel?.unsubscribe();
    };
  }, [workspace?.id, profile?.id]);

  // Prefetch TaskDetailDrawer only on task-centric routes so non-task routes (Chat, Reports, Settings, Social) stay lean.
  React.useEffect(() => {
    const p = location.pathname;
    const isTaskRoute =
      p === '/' ||
      p === '/dashboard' ||
      p === '/my-tasks' ||
      p === '/inbox' ||
      p.startsWith('/projects');
    if (!isTaskRoute) return;
    const timer = window.setTimeout(() => { void loadTaskDetailDrawer().catch(() => {}); }, 4000);
    return () => window.clearTimeout(timer);
  }, [location.pathname]);

  const handleOpenChatWidget = React.useCallback(() => {
    if (location.pathname === '/chat') {
      navigate('/chat');
      return;
    }
    setChatUnreadCount(0);
    setIsChatWidgetOpen(true);
  }, [location.pathname, navigate]);

  const handleCloseChatWidget = React.useCallback(() => {
    setIsChatWidgetOpen(false);
  }, []);

  return (
    <UpgradeNoticeProvider>
      <div className="mobile-app-shell relative h-[100dvh] w-full flex bg-[var(--color-background-light)] dark:bg-[var(--color-background-dark)] overflow-hidden font-sans text-slate-900 dark:text-slate-50">
        <Sidebar />
        
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden relative">
          <Topbar chatUnreadCount={chatUnreadCount} onOpenChat={handleOpenChatWidget} />
          
          <main className="mobile-main-content flex-1 flex flex-col overflow-hidden relative outline-none sm:pb-0" tabIndex={-1}>
            <div className="flex-1 flex flex-col min-h-0">
              <ErrorBoundary resetKey={`${location.pathname}${location.search}`}>
                <Outlet />
              </ErrorBoundary>
            </div>
          </main>
        </div>
        
        <MobileBottomNav />
        
        {selectedTaskId && (
          <React.Suspense fallback={null}>
            <TaskDetailDrawer taskId={selectedTaskId} />
          </React.Suspense>
        )}
        <GlobalSearchModal />
        <FloatingTimer />
        {(aiRunner.isGenerating || aiChatRunner.isLoading) && !location.pathname.startsWith('/ai') && (
          <button
            type="button"
            onClick={() => navigate('/ai')}
            className="fixed bottom-[calc(4.9rem+env(safe-area-inset-bottom))] sm:bottom-5 left-3 right-3 sm:right-auto sm:left-5 sm:max-w-xs z-[35] inline-flex items-center justify-center sm:justify-start gap-2 px-3.5 py-2 rounded-full bg-[#14151A] dark:bg-slate-800 text-white text-[12px] font-semibold shadow-lg border border-white/10 hover:bg-[#232530] transition-colors cursor-pointer"
          >
            <Loader2 size={14} className="animate-spin text-[#8B7CFF]" />
            <Sparkles size={13} className="text-[#8B7CFF]" />
            <span>
              {aiRunner.isGenerating
                ? `AI Campaign Builder berjalan${aiRunner.progress ? ` (${aiRunner.progress.completed}/${aiRunner.progress.total})` : '...'}`
                : 'AI Content Assistant memproses...'}
            </span>
          </button>
        )}
        <ChatWidget isOpen={isChatWidgetOpen} onClose={handleCloseChatWidget} onOpenFullPage={() => navigate('/chat')} />
        <ToastContainer />
      </div>
    </UpgradeNoticeProvider>
  );
}
