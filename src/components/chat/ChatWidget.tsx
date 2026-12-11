import React from 'react';
import { MessageSquare, Maximize2, ChevronDown } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { useAppStore } from '../../store/appStore';
import { lazyWithRetry } from '../../lib/lazyWithRetry';

const ChatPage = lazyWithRetry(() => import('../../pages/ChatPage').then(module => ({ default: module.ChatPage })));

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
    <div className="fixed inset-x-3 bottom-[calc(4.9rem+env(safe-area-inset-bottom))] top-[calc(3.85rem+env(safe-area-inset-top))] sm:inset-auto sm:bottom-6 sm:right-6 z-[100] flex flex-col sm:items-end pointer-events-none">
      <div className="bg-white dark:bg-slate-900 w-full sm:w-[380px] h-full sm:h-[600px] sm:max-h-[calc(100dvh-5rem)] rounded-2xl shadow-xl flex flex-col overflow-hidden border border-[#EAECEF] dark:border-slate-700 mb-0 sm:mb-4 animate-in slide-in-from-bottom-5 fade-in duration-200 pointer-events-auto">
        {/* Workspace-aligned Header */}
        <div className="bg-[#18181B] dark:bg-slate-950 text-white px-4 py-3 flex justify-between items-center shrink-0 border-b border-slate-800/40">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-full bg-[#7C6AF2]/20 text-[#A78BFA] flex items-center justify-center">
              <MessageSquare size={15} />
            </div>
            <div>
              <h3 className="font-bold text-sm leading-tight">Team Chat</h3>
              <p className="text-[10px] text-slate-300/80 leading-tight">Direct &amp; Group Chats</p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenFullPage();
              }}
              className="p-1.5 hover:bg-white/15 rounded-lg transition-colors cursor-pointer"
              title="Open in full page"
            >
              <Maximize2 size={15} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 hover:bg-white/15 rounded-lg transition-colors cursor-pointer"
              title="Close chat"
            >
              <ChevronDown size={19} />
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
