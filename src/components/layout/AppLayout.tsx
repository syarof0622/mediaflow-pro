import React from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { MobileBottomNav } from './MobileBottomNav';
import { UpgradeNoticeProvider } from '../upgrade/UpgradeNoticeProvider';
const loadTaskDetailDrawer = () => import('../task/TaskDetailDrawer').then(module => ({ default: module.TaskDetailDrawer }));
const TaskDetailDrawer = React.lazy(loadTaskDetailDrawer);
import { ToastContainer } from './ToastContainer';
import { useAppStore } from '../../store/appStore';
import { GlobalSearchModal } from './GlobalSearchModal';
import { FloatingTimer } from '../ui/FloatingTimer';
import { useAuthStore } from '../../store/authStore';
import { chatService } from '../../services/chatService';
import { ChatWidget } from '../chat/ChatWidget';

export function AppLayout() {
  const { selectedTaskId } = useAppStore();
  const { workspace, profile } = useAuthStore();
  const location = useLocation();
  const navigate = useNavigate();
  const [isChatWidgetOpen, setIsChatWidgetOpen] = React.useState(false);
  const [chatUnreadCount, setChatUnreadCount] = React.useState(0);

  React.useEffect(() => {
    if (!workspace?.id || !profile?.id) return;
    if (location.pathname === '/chat') {
      setChatUnreadCount(0);
      return;
    }

    const channel = chatService.subscribeToAllWorkspaceMessages(
      workspace.id,
      profile.id,
      (msg) => {
        if (msg.sender_id === profile.id || msg.message_type === 'system') return;
        if (!isChatWidgetOpen) {
          setChatUnreadCount((current) => current + 1);
        }
      }
    );

    return () => {
      channel?.unsubscribe();
    };
  }, [workspace?.id, profile?.id, location.pathname, isChatWidgetOpen]);

  // Fetch the drawer after first paint so opening a task is instant, without delaying the initial load.
  React.useEffect(() => {
    const timer = window.setTimeout(() => { void loadTaskDetailDrawer(); }, 4000);
    return () => window.clearTimeout(timer);
  }, []);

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
              <Outlet />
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
        <ChatWidget isOpen={isChatWidgetOpen} onClose={handleCloseChatWidget} onOpenFullPage={() => navigate('/chat')} />
        <ToastContainer />
      </div>
    </UpgradeNoticeProvider>
  );
}
