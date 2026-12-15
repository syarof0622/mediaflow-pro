import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, Plus, Search, X } from 'lucide-react';
import type { Task } from '../../types';
import { normalizeTag } from '../../lib/taskTags';

function Shell({ title, subtitle, onClose, busy, children }: { title: string; subtitle?: string; onClose: () => void; busy?: boolean; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);
  return (
    <div className="fixed inset-0 z-[160] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4" onClick={() => !busy && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-md max-h-[88dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">{title}</h3>
            {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Tutup" className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50">
            <X size={18} />
          </button>
        </div>
        <div className="p-5 space-y-3">{children}</div>
      </div>
    </div>
  );
}

const statusDot = (s?: string) =>
  s === 'Published' || s === 'Approved' ? 'bg-emerald-500' : s === 'In Review' || s === 'Needs Revision' ? 'bg-amber-500' : 'bg-slate-300';

function TaskPicker({ candidates, onPick, disabledIds, placeholder }: { candidates: Task[]; onPick: (t: Task) => void; disabledIds?: Set<string>; placeholder: string }) {
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return candidates.filter((t) => !needle || t.title.toLowerCase().includes(needle)).slice(0, 40);
  }, [candidates, q]);
  return (
    <div className="space-y-2">
      <div className="relative">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={placeholder}
          className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 pl-8 pr-3 text-sm outline-none focus:border-[#7C6AF2]"
        />
      </div>
      <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
        {list.length === 0 && <p className="px-3 py-4 text-xs text-slate-500 text-center">Tidak ada task yang cocok di campaign ini.</p>}
        {list.map((t) => {
          const disabled = disabledIds?.has(t.id);
          return (
            <button
              key={t.id}
              type="button"
              disabled={disabled}
              onClick={() => onPick(t)}
              className="w-full text-left px-3 py-2 flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <span className={`h-2 w-2 rounded-full shrink-0 ${statusDot(t.status)}`} />
              <span className="truncate flex-1">{t.title}</span>
              <span className="text-[10.5px] text-slate-400 shrink-0">{t.status}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function TaskTagsDialog({ tags, onSave, onClose }: { tags: string[]; onSave: (tags: string[]) => Promise<void> | void; onClose: () => void }) {
  const [list, setList] = useState<string[]>(tags);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const add = () => {
    const t = normalizeTag(draft);
    if (t && !list.some((x) => x.toLowerCase() === t.toLowerCase())) setList([...list, t]);
    setDraft('');
  };
  return (
    <Shell title="Tags" subtitle="Tag tampil di bawah judul task dan ikut tergabung saat task digabung." onClose={onClose} busy={saving}>
      <div className="flex flex-wrap gap-1.5 min-h-8">
        {list.length === 0 && <span className="text-xs text-slate-500">Belum ada tag.</span>}
        {list.map((t) => (
          <span key={t} className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-[#F4F1FE] dark:bg-indigo-950/40 text-[#7C6AF2] text-xs font-semibold">
            #{t}
            <button type="button" aria-label={`Hapus tag ${t}`} onClick={() => setList(list.filter((x) => x !== t))} className="hover:text-rose-600">
              <X size={12} />
            </button>
          </span>
        ))}
      </div>
      <div className="flex gap-2">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              add();
            }
          }}
          autoFocus
          placeholder="Ketik tag lalu Enter (mis. Important)"
          className="flex-1 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm outline-none focus:border-[#7C6AF2]"
        />
        <button type="button" onClick={add} className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-semibold inline-flex items-center gap-1 hover:border-[#7C6AF2]">
          <Plus size={14} /> Tambah
        </button>
      </div>
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" onClick={onClose} disabled={saving} className="h-9 px-3 rounded-lg text-sm font-semibold text-slate-500">Batal</button>
        <button
          type="button"
          disabled={saving}
          onClick={async () => {
            const pending = normalizeTag(draft);
            const final = pending && !list.some((x) => x.toLowerCase() === pending.toLowerCase()) ? [...list, pending] : list;
            setSaving(true);
            try {
              await onSave(final);
              onClose();
            } finally {
              setSaving(false);
            }
          }}
          className="h-9 px-4 rounded-lg bg-slate-900 dark:bg-[#7C6AF2] text-white text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
        >
          {saving && <Loader2 size={13} className="animate-spin" />} Simpan
        </button>
      </div>
    </Shell>
  );
}

export function MergeTaskDialog({ current, candidates, onMerge, onClose }: { current: Task; candidates: Task[]; onMerge: (source: Task) => Promise<void>; onClose: () => void }) {
  const [picked, setPicked] = useState<Task | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Shell title="Gabungkan task duplikat" subtitle={`Pilih task duplikat yang akan digabung ke "${current.title}".`} onClose={onClose} busy={busy}>
      {!picked ? (
        <TaskPicker candidates={candidates} onPick={setPicked} placeholder="Cari task di campaign ini…" />
      ) : (
        <div className="space-y-3">
          <div className="rounded-xl border border-amber-300/60 bg-amber-50 dark:bg-amber-950/20 p-3 text-xs text-slate-700 dark:text-slate-200 space-y-1.5">
            <p className="font-semibold text-sm text-slate-900 dark:text-white break-words">{picked.title}</p>
            <ul className="list-disc pl-4 space-y-0.5">
              <li>Subtask, komentar, file, dan tautan media task ini dipindah ke <b>{current.title}</b>.</li>
              <li>Deskripsi dan tag digabung.</li>
              <li>Task ini lalu <b>dihapus</b> dan tidak bisa dikembalikan.</li>
            </ul>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPicked(null)} disabled={busy} className="h-9 px-3 rounded-lg text-sm font-semibold text-slate-500">Ganti pilihan</button>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await onMerge(picked);
                  onClose();
                } finally {
                  setBusy(false);
                }
              }}
              className="h-9 px-4 rounded-lg bg-rose-600 text-white text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {busy && <Loader2 size={13} className="animate-spin" />} Gabungkan &amp; hapus duplikat
            </button>
          </div>
        </div>
      )}
    </Shell>
  );
}

export function TaskDependenciesDialog({
  currentId,
  blockedBy,
  blocking,
  candidates,
  onAdd,
  onRemove,
  onClose,
}: {
  currentId: string;
  blockedBy: any[];
  blocking: any[];
  candidates: Task[];
  onAdd: (task: Task) => Promise<void>;
  onRemove: (dependencyId: string) => Promise<void>;
  onClose: () => void;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  // A task cannot wait for itself, for something it already waits for, or for something that waits for it (a loop).
  const disabled = useMemo(() => {
    const ids = new Set<string>([currentId]);
    blockedBy.forEach((d) => d.depends_on_task_id && ids.add(d.depends_on_task_id));
    blocking.forEach((d) => d.task_id && ids.add(d.task_id));
    return ids;
  }, [blockedBy, blocking, currentId]);
  return (
    <Shell title="Dependencies" subtitle="Task ini menunggu task lain selesai (Approved/Published) sebelum bisa di-approve." onClose={onClose} busy={busyId !== null}>
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">Menunggu ({blockedBy.length})</p>
        {blockedBy.length === 0 && <p className="text-xs text-slate-500">Belum menunggu task apa pun.</p>}
        <div className="space-y-1">
          {blockedBy.map((d) => (
            <div key={d.id} className="flex items-center gap-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 px-3 py-1.5 text-sm">
              <span className={`h-2 w-2 rounded-full ${statusDot(d.depends_on_task?.status)}`} />
              <span className="truncate flex-1 text-slate-700 dark:text-slate-200">{d.depends_on_task?.title || 'Task'}</span>
              <span className="text-[10.5px] text-slate-400">{d.depends_on_task?.status}</span>
              <button
                type="button"
                aria-label="Hapus dependency"
                disabled={busyId !== null}
                onClick={async () => {
                  setBusyId(d.id);
                  try {
                    await onRemove(d.id);
                  } finally {
                    setBusyId(null);
                  }
                }}
                className="text-slate-400 hover:text-rose-600 disabled:opacity-50"
              >
                {busyId === d.id ? <Loader2 size={13} className="animate-spin" /> : <X size={14} />}
              </button>
            </div>
          ))}
        </div>
      </div>
      {blocking.length > 0 && (
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">Memblokir ({blocking.length})</p>
          <div className="space-y-1">
            {blocking.map((d) => (
              <div key={d.id} className="flex items-center gap-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 px-3 py-1.5 text-sm text-slate-600 dark:text-slate-300">
                <span className={`h-2 w-2 rounded-full ${statusDot(d.task?.status)}`} />
                <span className="truncate flex-1">{d.task?.title || 'Task'}</span>
                <span className="text-[10.5px] text-slate-400">{d.task?.status}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">Tambah task yang harus selesai lebih dulu</p>
        <TaskPicker
          candidates={candidates}
          disabledIds={disabled}
          placeholder="Cari task di campaign ini…"
          onPick={async (t) => {
            setBusyId(t.id);
            try {
              await onAdd(t);
            } finally {
              setBusyId(null);
            }
          }}
        />
      </div>
    </Shell>
  );
}
