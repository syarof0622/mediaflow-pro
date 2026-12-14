import React from 'react';
import { CheckSquare, Copy, CornerUpLeft, Edit2, EyeOff, Forward, Info, Pin, PinOff, Star, Trash2, X } from 'lucide-react';
import { ChatMessage } from '../../services/chatService';

export interface MessageContextMenuState {
  x: number;
  y: number;
  msg: ChatMessage;
  isOwn: boolean;
  canEdit: boolean;
  editSecondsLeft: number;
}

interface ChatMessageContextMenuProps {
  menu: MessageContextMenuState;
  onClose: () => void;
  onReact: (messageId: string, emoji: string) => void;
  onReply: (msg: ChatMessage) => void;
  onCopy: (content: string) => void;
  onEdit: (msg: ChatMessage) => void;
  onRemoveAttachment: (msg: ChatMessage) => void;
  onDeleteForMe: (msg: ChatMessage) => void;
  onDeleteForEveryone: (messageId: string) => void;
  isStarred: boolean;
  isPinned: boolean;
  onStar: (msg: ChatMessage) => void;
  onPin: (msg: ChatMessage) => void;
  onForward: (msg: ChatMessage) => void;
  onInfo: (msg: ChatMessage) => void;
  onSelect: (msg: ChatMessage) => void;
}

const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'] as const;

export function ChatMessageContextMenu({
  menu,
  onClose,
  onReact,
  onReply,
  onCopy,
  onEdit,
  onRemoveAttachment,
  onDeleteForMe,
  onDeleteForEveryone,
  isStarred,
  isPinned,
  onStar,
  onPin,
  onForward,
  onInfo,
  onSelect,
}: ChatMessageContextMenuProps) {
  const row =
    'w-full text-left px-3.5 py-2 text-[13px] font-medium text-[#14151A] dark:text-slate-200 hover:bg-[#F4F5F7] dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer';
  const icon = 'text-[#666D7C] dark:text-slate-400';
  const run = (fn: (m: ChatMessage) => void) => () => {
    const target = menu.msg;
    onClose();
    fn(target);
  };
  return (
    <div
      style={{ top: menu.y, left: menu.x }}
      className="fixed z-[9999] w-[224px] bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-700 rounded-2xl shadow-xl py-1.5 animate-in fade-in zoom-in-95 duration-100"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-[#EAECEF] dark:border-slate-800 mb-1">
        {QUICK_REACTIONS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            onClick={() => {
              onReact(menu.msg.id, emoji);
              onClose();
            }}
            className="w-7 h-7 flex items-center justify-center rounded-full hover:bg-[#F4F1FE] dark:hover:bg-slate-800 text-[15px] transition-transform hover:scale-125 cursor-pointer"
            title={`React ${emoji}`}
          >
            {emoji}
          </button>
        ))}
      </div>

      <button
        type="button"
        onClick={() => {
          onReply(menu.msg);
          onClose();
        }}
        className="w-full text-left px-3.5 py-2 text-[13px] font-medium text-[#14151A] dark:text-slate-200 hover:bg-[#F4F5F7] dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
      >
        <CornerUpLeft size={15} className="text-[#666D7C] dark:text-slate-400" />
        Reply
      </button>

      <button type="button" onClick={run(onStar)} className={row}>
        <Star size={15} className={isStarred ? 'text-amber-500 fill-amber-400' : icon} />
        {isStarred ? 'Unstar' : 'Star'}
      </button>

      <button type="button" onClick={run(onPin)} className={row}>
        {isPinned ? <PinOff size={15} className={icon} /> : <Pin size={15} className={icon} />}
        {isPinned ? 'Unpin' : 'Pin'}
      </button>

      <button type="button" onClick={run(onForward)} className={row}>
        <Forward size={15} className={icon} />
        Forward
      </button>

      {menu.msg.content && (
        <button
          type="button"
          onClick={() => {
            onCopy(menu.msg.content || '');
            onClose();
          }}
          className="w-full text-left px-3.5 py-2 text-[13px] font-medium text-[#14151A] dark:text-slate-200 hover:bg-[#F4F5F7] dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
        >
          <Copy size={15} className="text-[#666D7C] dark:text-slate-400" />
          Copy
        </button>
      )}

      <button type="button" onClick={run(onInfo)} className={row}>
        <Info size={15} className={icon} />
        Info
      </button>

      {menu.isOwn && menu.canEdit && (
        <button
          type="button"
          onClick={() => {
            onEdit(menu.msg);
            onClose();
          }}
          className="w-full text-left px-3.5 py-2 text-[13px] font-medium text-[#14151A] dark:text-slate-200 hover:bg-[#F4F5F7] dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
        >
          <Edit2 size={15} className="text-[#666D7C] dark:text-slate-400" />
          <span>Edit</span>
          <span className="ml-auto text-[11px] text-[#949BA8]">
            {Math.ceil(menu.editSecondsLeft / 60)}m
          </span>
        </button>
      )}

      {menu.isOwn &&
        menu.msg.message_type === 'attachment' &&
        menu.msg.metadata?.attachment && (
          <button
            type="button"
            onClick={() => {
              const targetMsg = menu.msg;
              onClose();
              onRemoveAttachment(targetMsg);
            }}
            className="w-full text-left px-3.5 py-2 text-[13px] font-medium text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30 flex items-center gap-2.5 cursor-pointer"
          >
            <X size={15} />
            Remove Attachment
          </button>
        )}

      <div className="my-1 border-t border-[#EAECEF] dark:border-slate-800" />

      <button
        type="button"
        onClick={() => {
          const targetMsg = menu.msg;
          onClose();
          onDeleteForMe(targetMsg);
        }}
        className="w-full text-left px-3.5 py-2 text-[13px] font-medium text-[#666D7C] dark:text-slate-300 hover:bg-[#F4F5F7] dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
      >
        <EyeOff size={15} />
        Delete for Me
      </button>

      {menu.isOwn && (
        <button
          type="button"
          onClick={() => {
            const targetMsgId = menu.msg.id;
            onClose();
            onDeleteForEveryone(targetMsgId);
          }}
          className="w-full text-left px-3.5 py-2 text-[13px] font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center gap-2.5 cursor-pointer"
        >
          <Trash2 size={15} />
          Delete for Everyone
        </button>
      )}

      <div className="my-1 border-t border-[#EAECEF] dark:border-slate-800" />

      <button type="button" onClick={run(onSelect)} className={row}>
        <CheckSquare size={15} className={icon} />
        Select messages
      </button>
    </div>
  );
}
