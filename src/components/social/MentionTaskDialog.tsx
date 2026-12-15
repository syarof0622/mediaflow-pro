import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Loader2, MapPin, X } from 'lucide-react';
import { CustomSelect } from '../ui/CustomSelect';
import { PLATFORM_META } from './socialMeta';
import { analyzeSentiment, SENTIMENT_LABELS } from '../../lib/sentimentAnalysis';
import type { SocialMention } from '../../types/socialMonitoring';
import type { Project, TaskPriority } from '../../types';

export interface MentionTaskMember {
  id: string;
  name: string;
}

export interface MentionTaskForm {
  title: string;
  description: string;
  campaignId: string;
  assigneeId: string;
  priority: TaskPriority;
}

export interface CreatedMentionTask {
  id: string;
  title: string;
  campaignId: string;
  campaignName: string;
  assigneeName: string;
}

interface MentionTaskDialogProps {
  mention: SocialMention;
  campaigns: Project[];
  members: MentionTaskMember[];
  currentUserId: string;
  isSaving: boolean;
  created: CreatedMentionTask | null;
  onSubmit: (form: MentionTaskForm) => void;
  onClose: () => void;
  onOpenTask: (taskId: string) => void;
  onOpenCampaign: (campaignId: string) => void;
  onOpenMyTasks: () => void;
}

export function MentionTaskDialog({
  mention,
  campaigns,
  members,
  currentUserId,
  isSaving,
  created,
  onSubmit,
  onClose,
  onOpenTask,
  onOpenCampaign,
  onOpenMyTasks,
}: MentionTaskDialogProps) {
  const label = PLATFORM_META[mention.platform]?.label || mention.platform;
  const sentiment = useMemo(() => analyzeSentiment(mention.comment_text).label, [mention.comment_text]);

  const [title, setTitle] = useState(`Follow-up ${label}: ${mention.author_handle}`);
  const [description, setDescription] = useState(
    `Komentar audiens pada "${mention.post_title || 'Social Post'}":\n\n"${mention.comment_text}"\n\n${mention.post_url || ''}`.trim(),
  );
  const [campaignId, setCampaignId] = useState(campaigns[0]?.id || '');
  const [assigneeId, setAssigneeId] = useState(currentUserId);
  const [priority, setPriority] = useState<TaskPriority>(sentiment === 'negative' ? 'High' : 'Medium');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isSaving, onClose]);

  const campaign = campaigns.find((c) => c.id === campaignId);
  const assignee = members.find((m) => m.id === assigneeId);
  const inputCls =
    'w-full h-9 rounded-lg border border-[#D5D9E2] dark:border-slate-600 bg-white dark:bg-slate-800 px-3 text-sm text-[#14151A] dark:text-white outline-none focus:border-[#7C6AF2]';

  return (
    <div
      className="fixed inset-0 z-[120] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      onClick={() => !isSaving && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Buat task dari komentar"
        className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-lg max-h-[92dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#EAECEF] dark:border-slate-800 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#14151A] dark:text-white">
              {created ? 'Task berhasil dibuat' : 'Buat task dari komentar'}
            </h3>
            <p className="text-xs text-[#666D7C] dark:text-slate-400 mt-0.5">
              {mention.author_handle} · {label} · {SENTIMENT_LABELS[sentiment]}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="p-1.5 rounded-lg text-[#666D7C] hover:bg-[#F4F5F7] dark:hover:bg-slate-800 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {created ? (
          <div className="p-5 space-y-4">
            <div className="flex items-start gap-2.5 rounded-xl bg-[#DCFCE7] dark:bg-emerald-950/30 p-3.5">
              <CheckCircle2 size={18} className="text-[#15803D] mt-0.5 shrink-0" />
              <div className="text-sm text-[#14151A] dark:text-slate-100">
                <p className="font-semibold break-words">{created.title}</p>
                <ul className="mt-1.5 space-y-1 text-xs text-[#166534] dark:text-emerald-200">
                  <li>Campaign: <b>{created.campaignName}</b></li>
                  <li>Kolom papan: <b>Idea</b> (status awal)</li>
                  <li>PIC: <b>{created.assigneeName}</b>{created.assigneeName !== 'Belum ditentukan' ? ' — muncul di My Tasks miliknya' : ' — tidak muncul di My Tasks siapa pun sampai PIC ditentukan'}</li>
                </ul>
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => onOpenTask(created.id)} className="h-9 px-3 rounded-lg bg-[#18181B] dark:bg-[#7C6AF2] text-white text-xs font-semibold cursor-pointer">
                Buka task
              </button>
              <button type="button" onClick={() => onOpenCampaign(created.campaignId)} className="h-9 px-3 rounded-lg border border-[#D5D9E2] dark:border-slate-600 bg-white dark:bg-slate-800 text-xs font-semibold text-[#14151A] dark:text-white cursor-pointer">
                Buka campaign
              </button>
              <button type="button" onClick={onOpenMyTasks} className="h-9 px-3 rounded-lg border border-[#D5D9E2] dark:border-slate-600 bg-white dark:bg-slate-800 text-xs font-semibold text-[#14151A] dark:text-white cursor-pointer">
                Buka My Tasks
              </button>
              <button type="button" onClick={onClose} className="h-9 px-3 rounded-lg text-xs font-semibold text-[#666D7C] cursor-pointer">
                Tutup
              </button>
            </div>
          </div>
        ) : (
          <form
            className="p-5 space-y-3.5"
            onSubmit={(e) => {
              e.preventDefault();
              if (!title.trim() || !campaignId || isSaving) return;
              onSubmit({ title: title.trim(), description, campaignId, assigneeId, priority });
            }}
          >
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-[#14151A] dark:text-white">Judul task</span>
              <input value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} maxLength={180} required />
            </label>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-[#14151A] dark:text-white">Campaign (tempat task disimpan)</span>
                <CustomSelect value={campaignId} onChange={(e) => setCampaignId(e.target.value)} searchable className={inputCls}>
                  {campaigns.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </CustomSelect>
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-[#14151A] dark:text-white">Penanggung jawab (PIC)</span>
                <CustomSelect value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} className={inputCls}>
                  <option value="">Belum ditentukan</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>{m.id === currentUserId ? `${m.name} (Saya)` : m.name}</option>
                  ))}
                </CustomSelect>
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-[#14151A] dark:text-white">Prioritas</span>
                <CustomSelect value={priority} onChange={(e) => setPriority(e.target.value as TaskPriority)} className={inputCls}>
                  <option value="Low">Low</option>
                  <option value="Medium">Medium</option>
                  <option value="High">High</option>
                  <option value="Urgent">Urgent</option>
                </CustomSelect>
              </label>
              <div className="space-y-1">
                <span className="text-xs font-semibold text-[#14151A] dark:text-white">Status awal</span>
                <div className="h-9 rounded-lg bg-[#F4F5F7] dark:bg-slate-800 px-3 flex items-center text-sm text-[#666D7C] dark:text-slate-300">Idea</div>
              </div>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-[#14151A] dark:text-white">Deskripsi</span>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={4}
                className="w-full rounded-lg border border-[#D5D9E2] dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-[#14151A] dark:text-white outline-none focus:border-[#7C6AF2] resize-y"
              />
            </label>

            <div className="rounded-xl bg-[#F4F1FE] dark:bg-indigo-950/30 border border-[#7C6AF2]/25 p-3 text-xs text-[#14151A] dark:text-slate-200 space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-[#7C6AF2]">
                <MapPin size={13} /> Task ini akan muncul di
              </div>
              <ul className="list-disc pl-5 space-y-0.5">
                <li>Campaign <b>{campaign?.name || '—'}</b>, papan Kanban kolom <b>Idea</b> (menu Campaigns).</li>
                <li>
                  {assignee
                    ? <>My Tasks milik <b>{assignee.id === currentUserId ? 'Anda' : assignee.name}</b>.</>
                    : <>Belum ada PIC, jadi <b>tidak muncul di My Tasks</b> siapa pun. Pilih PIC agar tidak terlewat.</>}
                </li>
                <li>Komentar ini ditandai <b>&quot;Lihat Task&quot;</b> dan bisa dibuka kembali dari sini.</li>
              </ul>
            </div>

            {campaigns.length === 0 && (
              <p className="text-xs text-[#B91C1C]">Belum ada campaign. Buat campaign dulu di menu Campaigns agar task punya tempat.</p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={onClose} disabled={isSaving} className="h-9 px-3 rounded-lg text-xs font-semibold text-[#666D7C] cursor-pointer disabled:opacity-50">
                Batal
              </button>
              <button
                type="submit"
                disabled={isSaving || !title.trim() || !campaignId}
                className="h-9 px-4 rounded-lg bg-[#18181B] dark:bg-[#7C6AF2] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isSaving && <Loader2 size={13} className="animate-spin" />}
                Buat task
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
