import React, { useState, useEffect } from 'react';
import { MessageSquare, ChevronDown, Maximize2, X } from 'lucide-react';
import { ChatPage } from '../../pages/ChatPage';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import { useAppStore } from '../../store/appStore';
import { chatService } from '../../services/chatService';

export function ChatWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [lastNotification, setLastNotification] = useState<{ sender: string; text: string } | null>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const { workspace, profile } = useAuthStore();
  const { selectedTaskId } = useAppStore();

  useEffect(() => {
    if (!workspace?.id || !profile?.id) return;

    const channel = chatService.subscribeToAllWorkspaceMessages(
      workspace.id,
      profile.id,
      (msg) => {
        if (!isOpen && location.pathname !== '/chat') {
          setUnreadCount(prev => prev + 1);
          setLastNotification({
            sender: msg.sender_name || 'Tim',
            text: msg.content ? msg.content.substring(0, 30) + '...' : 'File attachment'
          });
          
          setTimeout(() => {
            setLastNotification(null);
          }, 5000);
        }
      }
    );

    return () => {
      if (channel) channel.unsubscribe();
    };
  }, [workspace?.id, profile?.id, isOpen, location.pathname]);

  useEffect(() => {
    if (isOpen || location.pathname === '/chat') {
      setUnreadCount(0);
      setLastNotification(null);
    }
  }, [isOpen, location.pathname]);

  // Hide the widget if we're actually on the /chat page or a task drawer is open
  if (location.pathname === '/chat' || selectedTaskId) {
    return null;
  }

  return (
    <div className="fixed bottom-[80px] sm:bottom-6 right-4 sm:right-6 z-[100] flex flex-col items-end pointer-events-none">
      {isOpen ? (
        <div className="bg-white dark:bg-slate-900 w-[380px] max-w-[calc(100vw-32px)] h-[600px] max-h-[calc(100vh-140px)] rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-slate-200 dark:border-slate-700 mb-4 animate-in slide-in-from-bottom-5 fade-in duration-200 pointer-events-auto">
          {/* Header */}
          <div className="bg-indigo-600 dark:bg-indigo-700 text-white p-3 flex justify-between items-center shrink-0">
            <div className="flex items-center gap-2">
              <MessageSquare size={18} />
              <h3 className="font-bold text-sm">Team Chat</h3>
            </div>
            <div className="flex items-center gap-1">
              <button type="button" 
                onClick={() => {
                  setIsOpen(false);
                  navigate('/chat');
                }}
                className="p-1.5 hover:bg-white/20 rounded-lg transition-colors cursor-pointer"
                title="Open in full page"
              >
                <Maximize2 size={16} />
              </button>
              <button type="button" 
                onClick={() => setIsOpen(false)}
                className="p-1.5 hover:bg-white/20 rounded-lg transition-colors cursor-pointer"
                title="Close chat"
              >
                <ChevronDown size={20} />
              </button>
            </div>
          </div>
          {/* Content */}
          <div className="flex-1 relative overflow-hidden bg-slate-50 dark:bg-slate-900 flex flex-col min-h-0">
            <ChatPage isWidget={true} />
          </div>
        </div>
      ) : (
        <div className="relative pointer-events-auto">
          {/* Notification Toast Bubble */}
          {lastNotification && (
            <div className="absolute bottom-full right-0 mb-4 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xl rounded-xl p-3 w-64 animate-in slide-in-from-bottom-2 fade-in flex items-start gap-3">
              <div className="flex-1 cursor-pointer" onClick={() => setIsOpen(true)}>
                <p className="text-xs font-bold text-slate-900 dark:text-white mb-0.5">
                  {lastNotification.sender}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                  {lastNotification.text}
                </p>
              </div>
              <button type="button" 
                onClick={(e) => { e.stopPropagation(); setLastNotification(null); }}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X size={14} />
              </button>
            </div>
          )}
          
          {/* Main Bubble Button */}
          <button type="button" 
            onClick={() => setIsOpen(true)} 
            className="bg-indigo-600 hover:bg-indigo-700 text-white p-4 rounded-full shadow-xl shadow-indigo-600/30 transition-all hover:scale-105 active:scale-95 group cursor-pointer flex items-center justify-center relative"
            title="Open Team Chat"
          >
            <MessageSquare size={24} className="group-hover:animate-pulse" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 bg-rose-500 text-white text-[10px] font-bold w-5 h-5 flex items-center justify-center rounded-full border-2 border-white dark:border-slate-900">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>
        </div>
      )}
    </div>
  );
}
