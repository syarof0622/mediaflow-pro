import React from 'react';
import { MessageSquare, Maximize2, ChevronDown } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { useAppStore } from '../../store/appStore';

const ChatPage = React.lazy(() => import('../../pages/ChatPage').then(module => ({ default: module.ChatPage })));

interface ChatWidgetProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenFullPage: () => void;
}

export function ChatWidget({ isOpen, onClose, onOpenFullPage }: ChatWidgetProps) {
  const location = useLocation();
  const { selectedTaskId } = useAppStore();

  // Hide the widget if we're actually on the /chat page or a task drawer is open
  if (location.pathname === '/chat' || selectedTaskId || !isOpen) {
    return null;
  }

  return (
    <div className="fixed bottom-[calc(11.5rem+env(safe-area-inset-bottom))] sm:bottom-6 right-4 sm:right-6 z-[100] flex flex-col items-end pointer-events-none">
      <div className="bg-white dark:bg-slate-900 w-[380px] max-w-[calc(100vw-32px)] h-[600px] max-h-[calc(100dvh-9rem-env(safe-area-inset-bottom))] rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-slate-200 dark:border-slate-700 mb-4 animate-in slide-in-from-bottom-5 fade-in duration-200 pointer-events-auto">
        {/* Header */}
        <div className="bg-indigo-600 dark:bg-indigo-700 text-white p-3 flex justify-between items-center shrink-0">
          <div className="flex items-center gap-2">
            <MessageSquare size={18} />
            <h3 className="font-bold text-sm">Team Chat</h3>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenFullPage();
              }}
              className="p-1.5 hover:bg-white/20 rounded-lg transition-colors cursor-pointer"
              title="Open in full page"
            >
              <Maximize2 size={16} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 hover:bg-white/20 rounded-lg transition-colors cursor-pointer"
              title="Close chat"
            >
              <ChevronDown size={20} />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 relative overflow-hidden bg-slate-50 dark:bg-slate-900 flex flex-col min-h-0">
          <React.Suspense fallback={<div className="flex h-full items-center justify-center text-sm text-slate-500">Loading chat...</div>}>
            <ChatPage isWidget={true} />
          </React.Suspense>
        </div>
      </div>
    </div>
  );
}
