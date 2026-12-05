import React, { useMemo, useState } from 'react';
import {
  X,
  Plus,
  Trash2,
  Download,
  Check,
  Sparkles,
  Wrench,
  Power,
  Search,
} from 'lucide-react';
import { AiSkill, AiSkillCategory } from '../../lib/aiSkills';

interface AiSkillsModalProps {
  isOpen: boolean;
  onClose: () => void;
  skills: AiSkill[];
  onSaveSkills: (next: AiSkill[]) => void;
}

const CATEGORY_LABELS: Record<AiSkillCategory, string> = {
  content: 'Konten & Copy',
  analytics: 'Analitik & KPI',
  strategy: 'Strategi & PR',
  operations: 'Operasional & SLA',
  custom: 'Kustom',
};

export function AiSkillsModal({ isOpen, onClose, skills, onSaveSkills }: AiSkillsModalProps) {
  const [tab, setTab] = useState<'installed' | 'catalog' | 'create'>('installed');
  const [searchQuery, setSearchQuery] = useState('');
  const [customName, setCustomName] = useState('');
  const [customDesc, setCustomDesc] = useState('');
  const [customTriggers, setCustomTriggers] = useState('');
  const [customInstructions, setCustomInstructions] = useState('');

  const installedSkills = useMemo(() => skills.filter((s) => s.installed), [skills]);
  const catalogSkills = useMemo(() => skills.filter((s) => !s.installed), [skills]);

  const filteredList = useMemo(() => {
    const base = tab === 'installed' ? installedSkills : catalogSkills;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.triggers.some((t) => t.toLowerCase().includes(q))
    );
  }, [tab, installedSkills, catalogSkills, searchQuery]);

  if (!isOpen) return null;

  const handleToggleEnabled = (id: string) => {
    onSaveSkills(skills.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s)));
  };

  const handleInstall = (id: string) => {
    onSaveSkills(
      skills.map((s) => (s.id === id ? { ...s, installed: true, enabled: true } : s))
    );
  };

  const handleRemove = (skill: AiSkill) => {
    if (skill.isCustom) {
      onSaveSkills(skills.filter((s) => s.id !== skill.id));
    } else {
      onSaveSkills(
        skills.map((s) => (s.id === skill.id ? { ...s, installed: false, enabled: false } : s))
      );
    }
  };

  const handleCreateCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const name = customName.trim();
    const instructions = customInstructions.trim();
    if (!name || !instructions) return;

    const slugBase = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'custom-skill';
    const uniqueId = `${slugBase}-${Date.now().toString(36).slice(-4)}`;
    const triggers = customTriggers
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);

    const newSkill: AiSkill = {
      id: uniqueId,
      name,
      description: customDesc.trim() || `Skill kustom: ${name}`,
      category: 'custom',
      triggers: triggers.length > 0 ? triggers : [name.toLowerCase()],
      instructions,
      installed: true,
      enabled: true,
      isCustom: true,
      updatedAt: new Date().toISOString(),
    };

    onSaveSkills([...skills, newSkill]);
    setCustomName('');
    setCustomDesc('');
    setCustomTriggers('');
    setCustomInstructions('');
    setTab('installed');
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90dvh] bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#EAECEF] dark:border-slate-800 flex items-center justify-between gap-3 bg-[#FAFAFB] dark:bg-slate-900">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Wrench size={15} className="text-[#7C6AF2] shrink-0" />
              <h3 className="text-[15.5px] font-bold text-[#14151A] dark:text-white truncate">
                AI Agent Skills
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-[#F4F1FE] dark:bg-indigo-950/60 text-[#7C6AF2] dark:text-indigo-300">
                {installedSkills.filter((s) => s.enabled).length} aktif
              </span>
            </div>
            <p className="text-xs text-[#666D7C] dark:text-slate-400 mt-0.5">
              Pasang, kelola, atau hapus skill. Agent otomatis memanggil skill sesuai konteks percakapan atau via <code className="text-[11px]">/nama-skill</code>.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal skills"
            className="p-1.5 rounded-lg text-[#666D7C] hover:text-[#14151A] hover:bg-[#EAECEF]/60 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 pt-3 pb-2 border-b border-[#EAECEF] dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex gap-1 p-1 rounded-xl bg-[#F4F5F7] dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setTab('installed')}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                tab === 'installed'
                  ? 'bg-white dark:bg-slate-900 text-[#14151A] dark:text-white shadow-xs'
                  : 'text-[#666D7C] dark:text-slate-400 hover:text-[#14151A]'
              }`}
            >
              Terpasang ({installedSkills.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('catalog')}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                tab === 'catalog'
                  ? 'bg-white dark:bg-slate-900 text-[#14151A] dark:text-white shadow-xs'
                  : 'text-[#666D7C] dark:text-slate-400 hover:text-[#14151A]'
              }`}
            >
              Katalog ({catalogSkills.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('create')}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1 ${
                tab === 'create'
                  ? 'bg-white dark:bg-slate-900 text-[#7C6AF2] shadow-xs'
                  : 'text-[#666D7C] dark:text-slate-400 hover:text-[#14151A]'
              }`}
            >
              <Plus size={12} /> Buat Skill
            </button>
          </div>

          {tab !== 'create' && (
            <div className="relative w-full sm:w-52">
              <Search size={13} className="text-[#949BA8] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari skill..."
                className="w-full h-8 pl-8 pr-3 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-[#14151A] dark:text-white"
              />
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {tab === 'create' ? (
            <form onSubmit={handleCreateCustom} className="space-y-3.5">
              <div>
                <label className="text-xs font-semibold text-[#14151A] dark:text-slate-200 block mb-1">
                  Nama Skill *
                </label>
                <input
                  type="text"
                  required
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="Misal: TikTok Script Specialist"
                  className="w-full h-9 px-3 rounded-xl border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-[#14151A] dark:text-white"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-[#14151A] dark:text-slate-200 block mb-1">
                  Deskripsi Singkat
                </label>
                <input
                  type="text"
                  value={customDesc}
                  onChange={(e) => setCustomDesc(e.target.value)}
                  placeholder="Kapan skill ini digunakan oleh agent..."
                  className="w-full h-9 px-3 rounded-xl border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-[#14151A] dark:text-white"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-[#14151A] dark:text-slate-200 block mb-1">
                  Kata Kunci Pemicu Konteks (pisahkan dengan koma)
                </label>
                <input
                  type="text"
                  value={customTriggers}
                  onChange={(e) => setCustomTriggers(e.target.value)}
                  placeholder="tiktok, fyp, hook, reels, script"
                  className="w-full h-9 px-3 rounded-xl border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-[#14151A] dark:text-white"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-[#14151A] dark:text-slate-200 block mb-1">
                  Instruksi / Playbook Skill *
                </label>
                <textarea
                  rows={5}
                  required
                  value={customInstructions}
                  onChange={(e) => setCustomInstructions(e.target.value)}
                  placeholder="Tuliskan aturan, format output, gaya bahasa, atau framework yang harus diikuti AI saat skill ini aktif..."
                  className="w-full p-3 rounded-xl border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-[#14151A] dark:text-white leading-relaxed"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setTab('installed')}
                  className="px-3.5 py-2 rounded-xl border border-[#EAECEF] dark:border-slate-700 text-xs font-semibold text-[#666D7C] hover:text-[#14151A] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#18181B] dark:bg-[#7C6AF2] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Check size={13} /> Simpan &amp; Pasang Skill
                </button>
              </div>
            </form>
          ) : filteredList.length === 0 ? (
            <div className="text-center py-10 text-xs text-[#666D7C] dark:text-slate-400">
              {tab === 'installed'
                ? 'Belum ada skill terpasang. Buka tab Katalog atau Buat Skill untuk memasang.'
                : 'Semua skill bawaan sudah terpasang! Anda dapat membuat skill baru di tab Buat Skill.'}
            </div>
          ) : (
            filteredList.map((skill) => (
              <div
                key={skill.id}
                className="p-3.5 rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-[#FAFAFB]/70 dark:bg-slate-800/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Sparkles size={13} className="text-[#7C6AF2] shrink-0" />
                    <span className="text-[13px] font-bold text-[#14151A] dark:text-white">
                      {skill.name}
                    </span>
                    <span className="px-1.5 py-0.5 rounded-md bg-white dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 text-[10px] font-semibold text-[#666D7C] dark:text-slate-300">
                      {CATEGORY_LABELS[skill.category]}
                    </span>
                    <code className="text-[10px] text-[#949BA8]">/{skill.id}</code>
                  </div>
                  <p className="text-xs text-[#666D7C] dark:text-slate-300 leading-snug">
                    {skill.description}
                  </p>
                  {skill.triggers.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {skill.triggers.slice(0, 6).map((t) => (
                        <span
                          key={t}
                          className="px-1.5 py-0.5 rounded-md bg-[#F4F5F7] dark:bg-slate-800 text-[10px] text-[#666D7C] dark:text-slate-400"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {skill.installed ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleToggleEnabled(skill.id)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 border transition-colors cursor-pointer ${
                          skill.enabled
                            ? 'bg-[#DCFCE7] dark:bg-emerald-950/50 text-[#15803D] dark:text-emerald-300 border-[#BBF7D0] dark:border-emerald-800/60'
                            : 'bg-white dark:bg-slate-800 text-[#666D7C] border-[#EAECEF] dark:border-slate-700'
                        }`}
                      >
                        <Power size={11} />
                        {skill.enabled ? 'Aktif' : 'Nonaktif'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemove(skill)}
                        aria-label={`Hapus skill ${skill.name}`}
                        title={skill.isCustom ? 'Hapus permanen skill kustom' : 'Copot skill'}
                        className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-[#DC2626] bg-[#FEE2E2]/60 hover:bg-[#FEE2E2] dark:bg-red-950/40 dark:hover:bg-red-950/70 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 size={11} /> Hapus
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleInstall(skill.id)}
                      className="px-3 py-1.5 rounded-lg bg-[#18181B] dark:bg-[#7C6AF2] text-white text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Download size={12} /> Pasang
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
