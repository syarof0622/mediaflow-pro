import React from 'react';
import { Briefcase, Hash, Pin, Shield } from 'lucide-react';
import { ChatChannel } from '../../services/chatService';
import { getInitials } from '../../lib/utils';

export interface WhatsAppChatRowProps {
  chan: ChatChannel;
  title: string;
  subtitle: string;
  timestamp: string;
  avatarUrl?: string | null;
  avatarFallbackClass: string;
  isPinned: boolean;
  isActive: boolean;
  onClick: () => void;
  onContextMenu?: (e: React.MouseEvent) => void;
}

export function WhatsAppChatRow({
  chan,
  title,
  subtitle,
  timestamp,
  avatarUrl,
  avatarFallbackClass,
  isPinned,
  isActive,
  onClick,
  onContextMenu,
}: WhatsAppChatRowProps) {
  const getIcon = (type: string) => {
    switch (type) {
      case 'campaign':
        return Briefcase;
      case 'team':
        return Shield;
      default:
        return Hash;
    }
  };
  const hasUnreads = Boolean(chan.unreads && chan.unreads > 0);

  return (
    <button
      type="button"
      onClick={onClick}
      onContextMenu={onContextMenu}
      className={`w-full px-3.5 py-3 flex items-center gap-3 text-left transition-colors cursor-pointer ${
        isActive
          ? 'bg-[#F4F1FE]/75 dark:bg-slate-800'
          : 'hover:bg-[#F8F9FB] dark:hover:bg-slate-800/60'
      }`}
    >
      <div
        className={`w-11 h-11 rounded-full flex items-center justify-center font-bold text-sm shrink-0 overflow-hidden ${
          avatarUrl ? '' : avatarFallbackClass
        }`}
      >
        {avatarUrl ? (
          <img src={avatarUrl} alt="" className="w-full h-full object-cover" />
        ) : chan.channel_type === 'private' ? (
          getInitials(title)
        ) : (
          React.createElement(getIcon(chan.channel_type), { size: 18 })
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[14px] font-semibold text-[#14151A] dark:text-slate-100 truncate">
            {title}
          </span>
          {timestamp && (
            <span
              className={`text-[11px] shrink-0 tabular-nums ${
                hasUnreads
                  ? 'font-semibold text-[#7C6AF2] dark:text-indigo-300'
                  : 'text-[#949BA8] dark:text-slate-400'
              }`}
            >
              {timestamp}
            </span>
          )}
        </div>
        <div className="flex items-center justify-between gap-2 mt-0.5">
          <span className="text-[12.5px] text-[#949BA8] dark:text-slate-400 truncate">
            {subtitle}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            {isPinned && <Pin size={12} className="text-[#949BA8]" />}
            {hasUnreads && (
              <span className="min-w-[19px] h-[19px] px-1.5 rounded-full bg-[#7C6AF2] text-white text-[10.5px] font-bold flex items-center justify-center tabular-nums">
                {chan.unreads}
              </span>
            )}
          </div>
        </div>
      </div>
    </button>
  );
}
