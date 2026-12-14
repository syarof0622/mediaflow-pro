import React from 'react';
import { CheckCheck, Clock, X } from 'lucide-react';
import type { ChatMessage } from '../../services/chatService';
import { computeReceipts, getReplySnippet, type ReceiptMember } from './chatMessageFeatures';

interface ChatMessageInfoModalProps {
  msg: ChatMessage;
  senderName: string;
  members: Array<ReceiptMember & { user_id: string }>;
  onClose: () => void;
}

const fmt = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

const nameOf = (m: ReceiptMember) => m.profiles?.full_name || m.profiles?.email || 'Anggota';

/** WhatsApp-style "Message info": who read it, who only received it. */
export function ChatMessageInfoModal({ msg, senderName, members, onClose }: ChatMessageInfoModalProps) {
  const { readBy, deliveredTo, pending } = computeReceipts(msg, members);

  return (
    <div className="fixed inset-0 z-[130] bg-slate-950/50 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4" onClick={onClose} role="dialog" aria-label="Info pesan">
      <div
        className="w-full sm:max-w-sm max-h-[85dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-700 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 flex items-center justify-between border-b border-[#EAECEF] dark:border-slate-800">
          <h3 className="text-[14px] font-bold text-[#14151A] dark:text-white">Info pesan</h3>
          <button type="button" onClick={onClose} aria-label="Tutup" className="p-1.5 rounded-full hover:bg-[#F4F5F7] dark:hover:bg-slate-800 cursor-pointer">
            <X size={16} />
          </button>
        </div>

        <div className="overflow-y-auto">
          <div className="m-4 rounded-xl bg-[#D9FDD3] dark:bg-[#005C4B] text-[#111B21] dark:text-[#E9EDEF] px-3.5 py-2.5 text-[13px] break-words">
            {getReplySnippet(msg)}
          </div>

          <dl className="px-4 pb-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[12.5px]">
            <dt className="text-[#666D7C] dark:text-slate-400">Pengirim</dt>
            <dd className="font-medium text-[#14151A] dark:text-white">{senderName}</dd>
            <dt className="text-[#666D7C] dark:text-slate-400">Dikirim</dt>
            <dd className="font-medium text-[#14151A] dark:text-white">{fmt(msg.created_at)}</dd>
            {msg.edited_at && (
              <>
                <dt className="text-[#666D7C] dark:text-slate-400">Diedit</dt>
                <dd className="font-medium text-[#14151A] dark:text-white">{fmt(msg.edited_at)}</dd>
              </>
            )}
          </dl>

          <section className="border-t border-[#EAECEF] dark:border-slate-800 px-4 py-3">
            <h4 className="flex items-center gap-1.5 text-[12px] font-bold text-[#53BDEB]">
              <CheckCheck size={15} /> Dibaca oleh ({readBy.length})
            </h4>
            {readBy.length === 0 ? (
              <p className="mt-1 text-[12px] text-[#667085]">Belum ada yang membuka pesan ini.</p>
            ) : (
              <ul className="mt-1.5 space-y-1.5">
                {readBy.map((m) => (
                  <li key={m.user_id} className="flex items-center justify-between gap-2 text-[13px]">
                    <span className="truncate text-[#14151A] dark:text-white">{nameOf(m)}</span>
                    <span className="text-[11.5px] text-[#667085] shrink-0">{fmt(m.last_read_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="border-t border-[#EAECEF] dark:border-slate-800 px-4 py-3">
            <h4 className="flex items-center gap-1.5 text-[12px] font-bold text-[#666D7C] dark:text-slate-400">
              <CheckCheck size={14} /> Terkirim, belum dibaca ({deliveredTo.length})
            </h4>
            {deliveredTo.length === 0 ? (
              <p className="mt-1 text-[12px] text-[#667085]">Tidak ada.</p>
            ) : (
              <ul className="mt-1.5 space-y-1.5">
                {deliveredTo.map((m) => (
                  <li key={m.user_id} className="text-[13px] text-[#14151A] dark:text-white truncate">
                    {nameOf(m)}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {pending.length > 0 && (
            <section className="border-t border-[#EAECEF] dark:border-slate-800 px-4 py-3">
              <h4 className="flex items-center gap-1.5 text-[12px] font-bold text-[#666D7C] dark:text-slate-400">
                <Clock size={14} /> Belum diterima ({pending.length})
              </h4>
              <ul className="mt-1.5 space-y-1.5">
                {pending.map((m) => (
                  <li key={m.user_id} className="text-[13px] text-[#14151A] dark:text-white truncate">
                    {nameOf(m)}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
