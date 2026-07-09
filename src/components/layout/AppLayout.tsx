import React from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { MobileBottomNav } from './MobileBottomNav';
import { UpgradeNoticeProvider } from '../upgrade/UpgradeNoticeProvider';
const TaskDetailDrawer = React.lazy(() => import('../task/TaskDetailDrawer').then(module => ({ default: module.TaskDetailDrawer })));
import { ToastContainer } from './ToastContainer';
import { useAppStore } from '../../store/appStore';
import { GlobalSearchModal } from './GlobalSearchModal';
import { FloatingTimer } from '../ui/FloatingTimer';
import { useAuthStore } from '../../store/authStore';
import { chatService } from '../../services/chatService';
import { showToast } from '../../lib/toast';
import { ChatWidget } from '../chat/ChatWidget';

export function AppLayout() {
  const { selectedTaskId } = useAppStore();
  const { workspace, profile } = useAuthStore();

  React.useEffect(() => {
    if (!workspace?.id || !profile?.id) return;
    // Chat subscription moved to ChatWidget to provide bubble notifications instead of global toasts
  }, [workspace?.id, profile?.id]);

  return (
    <UpgradeNoticeProvider>
      <div className="h-[100dvh] w-full flex bg-[var(--color-background-light)] dark:bg-[var(--color-background-dark)] overflow-hidden font-sans text-slate-900 dark:text-slate-50">
        <div className="hidden sm:flex h-full">
          <Sidebar />
        </div>
        
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden relative">
          <Topbar />
          
          <main className="flex-1 flex flex-col overflow-hidden relative outline-none pb-20 sm:pb-0" tabIndex={-1}>
            <div className="flex-1 flex flex-col min-h-0">
              <Outlet />
            </div>
          </main>
        </div>
        
        <MobileBottomNav />
        
        <React.Suspense fallback={null}>
          <TaskDetailDrawer taskId={selectedTaskId} />
        </React.Suspense>
        <GlobalSearchModal />
        <FloatingTimer />
        <ChatWidget />
        <ToastContainer />
      </div>
    </UpgradeNoticeProvider>
  );
}
