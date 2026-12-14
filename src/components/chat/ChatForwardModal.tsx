import React, { useMemo, useState } from 'react';
import { Check, Forward, Loader2, Search, X } from 'lucide-react';

export interface ForwardTarget {
  id: string;
  title: string;
  subtitle?: string;
}

interface ChatForwardModalProps {
  /** How many messages are being forwarded (for the title). */
  count: number;
  targets: ForwardTarget[];
  isSending: boolean;
  onClose: () => void;
  onSend: (channelIds: string[]) => void;
}

/** Pick one or more chats to forward the selected message(s) to. */
export function ChatForwardModal({ count, targets, isSending, onClose, onSend }: ChatForwardModalProps) {
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<string[]>([]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return targets;
    return targets.filter((t) => t.title.toLowerCase().includes(q) || (t.subtitle || '').toLowerCase().includes(q));
  }, [targets, query]);

  const toggle = (id: string) =>
    setPicked((prev) => (prev.includes(id) ? prev.filter((v) => v !== id) : prev.length >= 10 ? prev : [...prev, id]));

  return (
    <div
      className="fixed inset-0 z-[130] bg-slate-950/50 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-label="Teruskan pesan"
    >
      <div
        className="w-full sm:max-w-sm max-h-[85dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-700 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 flex items-center justify-between border-b border-[#EAECEF] dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Forward size={16} className="text-[#7C6AF2]" />
            <h3 className="text-[14px] font-bold text-[#14151A] dark:text-white">
              Teruskan {count > 1 ? `${count} pesan` : 'pesan'}
            </h3>
          </div>
          <button type="button" onClick={onClose} aria-label="Tutup" className="p-1.5 rounded-full hover:bg-[#F4F5F7] dark:hover:bg-slate-800 cursor-pointer">
            <X size={16} />
          </button>
        </div>

        <div className="px-4 pt-3">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#667085]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari chat…"
              autoFocus
              className="w-full pl-9 pr-3 py-2 rounded-full bg-[#F4F5F7] dark:bg-slate-800 text-[13px] outline-none border border-transparent focus:border-[#7C6AF2]"
            />
          </div>
        </div>

        <ul className="flex-1 overflow-y-auto py-2 min-h-[140px]">
          {visible.length === 0 && <li className="px-4 py-6 text-center text-[12.5px] text-[#666D7C]">Tidak ada chat yang cocok.</li>}
          {visible.map((t) => {
            const on = picked.includes(t.id);
            return (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => toggle(t.id)}
                  aria-pressed={on}
                  className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-[#F4F5F7] dark:hover:bg-slate-800 cursor-pointer"
                >
                  <span
                    className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                      on ? 'bg-[#7C6AF2] border-[#7C6AF2] text-white' : 'border-[#D5D9E2] dark:border-slate-600'
                    }`}
                  >
                    {on && <Check size={13} strokeWidth={3} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] font-semibold text-[#14151A] dark:text-white truncate">{t.title}</span>
                    {t.subtitle && <span className="block text-[11.5px] text-[#666D7C] dark:text-slate-400 truncate">{t.subtitle}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        <div className="px-4 py-3 border-t border-[#EAECEF] dark:border-slate-800 flex items-center justify-between gap-3">
          <span className="text-[12px] text-[#666D7C] dark:text-slate-400">{picked.length > 0 ? `${picked.length} chat dipilih` : 'Pilih chat tujuan'}</span>
          <button
            type="button"
            disabled={picked.length === 0 || isSending}
            onClick={() => onSend(picked)}
            className="inline-flex items-center gap-2 min-h-10 px-5 rounded-full bg-[#18181B] dark:bg-[#7C6AF2] text-white text-[13px] font-semibold disabled:opacity-40 cursor-pointer"
          >
            {isSending ? <Loader2 size={15} className="animate-spin" /> : <Forward size={15} />} Kirim
          </button>
        </div>
      </div>
    </div>
  );
}
