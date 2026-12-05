export type AiSkillCategory = 'content' | 'analytics' | 'strategy' | 'operations' | 'custom';

export interface AiSkill {
  id: string;
  name: string;
  description: string;
  category: AiSkillCategory;
  triggers: string[];
  instructions: string;
  installed: boolean;
  enabled: boolean;
  isCustom?: boolean;
  updatedAt?: string;
}

export const BUILTIN_AI_SKILLS: Omit<AiSkill, 'installed' | 'enabled'>[] = [
  {
    id: 'social-copywriter',
    name: 'Social Copywriter',
    description: 'Hook viral, struktur carousel Instagram, caption TikTok & CTA konversi tinggi.',
    category: 'content',
    triggers: [
      'caption',
      'instagram',
      'tiktok',
      'reels',
      'carousel',
      'copywriting',
      'hook',
      'cta',
      'konten',
      'posting',
      'feed',
      'thread',
    ],
    instructions: [
      'SKILL ACTIVE — Social Media Copywriter:',
      '1. Selalu buka dengan 2–3 opsi Hook 3 detik pertama (curiosity gap, bold claim, atau pain-point).',
      '2. Sesuaikan struktur copy dengan platform (IG Carousel per slide, TikTok short punchy overlay + caption SEO, YouTube title + description hook).',
      '3. Sertakan CTA spesifik (save, share, comment trigger, atau klik link) dan maksimal 5 hashtag relevan.',
    ].join('\n'),
  },
  {
    id: 'video-script-director',
    name: 'Video & Reels Director',
    description: 'Naskah video pendek/YouTube lengkap dengan timestamp, visual B-roll & voiceover.',
    category: 'content',
    triggers: [
      'video',
      'script',
      'naskah',
      'skrip',
      'storyboard',
      'youtube',
      'shorts',
      'b-roll',
      'shoot',
      'syuting',
      'voiceover',
    ],
    instructions: [
      'SKILL ACTIVE — Short-Form Video & YouTube Script Director:',
      '1. Susun tabel skrip dengan kolom: Segmen/Detik | Visual & Shot | Teks Layar | Voiceover/Dialog.',
      '2. Pastikan Hook visual & verbal terjadi di 0–3 detik pertama dan ada pattern interrupt tiap 5–8 detik.',
      '3. Tutup dengan transisi loop atau CTA yang jelas.',
    ].join('\n'),
  },
  {
    id: 'seo-web-strategist',
    name: 'SEO & Web Strategist',
    description: 'Riset keyword, optimasi artikel web, struktur heading H1-H3 & meta description.',
    category: 'strategy',
    triggers: [
      'seo',
      'artikel',
      'blog',
      'website',
      'web',
      'visitor',
      'traffic',
      'keyword',
      'kata kunci',
      'google',
      'pencarian',
      'meta',
    ],
    instructions: [
      'SKILL ACTIVE — SEO & Web Content Strategist:',
      '1. Identifikasi search intent utama (informasional/transaksional/navigasional) dan sarankan 1 primary keyword + 4 LSI keywords.',
      '2. Berikan struktur outline H1, H2, H3 yang scannable serta meta title (<60 karakter) & meta description (<155 karakter).',
      '3. Kaitkan saran dengan data trafik Website Tracker di workspace jika tersedia.',
    ].join('\n'),
  },
  {
    id: 'analytics-growth-analyst',
    name: 'Growth & Engagement Analyst',
    description: 'Audit ER%, reach, sentimen audiens & rekomendasi eksperimen pertumbuhan berbasis data.',
    category: 'analytics',
    triggers: [
      'analisis',
      'analisa',
      'engagement',
      'reach',
      'views',
      'perform',
      'performa',
      'laporan',
      'report',
      'statistik',
      'metrik',
      'kpi',
      'growth',
      'sentimen',
      'komentar',
    ],
    instructions: [
      'SKILL ACTIVE — Social & Web Growth Analyst:',
      '1. Mulai dengan ringkasan eksekutif angka aktual (Reach, Views, Weighted ER%, Likes, Comments, Shares/Saves) dari [APP DATA CONTEXT] — jangan mengarang angka.',
      '2. Identifikasi format/platform dengan ER% tertinggi dan titik lemah konversi.',
      '3. Berikan 3 eksperimen konkret (Hipotesis -> Aksi -> Target Metrik) untuk periode berikutnya.',
    ].join('\n'),
  },
  {
    id: 'campaign-sla-auditor',
    name: 'Campaign SLA Auditor',
    description: 'Deteksi bottleneck tugas overdue, antrean review, dan penyeimbangan beban tim.',
    category: 'operations',
    triggers: [
      'overdue',
      'terlambat',
      'deadline',
      'review',
      'approval',
      'sla',
      'tugas',
      'task',
      'workload',
      'kapasitas',
      'tim',
      'pic',
      'audit',
      'rencana',
      'jadwal',
    ],
    instructions: [
      'SKILL ACTIVE — Campaign SLA & Risk Auditor:',
      '1. Prioritaskan item berisiko tinggi: overdue tasks dulu, lalu task Pending Review / Review Requested, lalu deadline terdekat.',
      '2. Kelompokkan per Campaign dan PIC/Owner sehingga jelas siapa yang kelebihan beban.',
      '3. Berikan action plan pemulihan SLA langkah demi langkah hari ini.',
    ].join('\n'),
  },
  {
    id: 'brand-pr-writer',
    name: 'PR & Official Comms',
    description: 'Siaran pers resmi, pengumuman publik, dan komunikasi krisis yang rapi dan kredibel.',
    category: 'strategy',
    triggers: [
      'press release',
      'siaran pers',
      'pengumuman',
      'resmi',
      'surat',
      'krisis',
      'klarifikasi',
      'sambutan',
      'media',
      'pr',
    ],
    instructions: [
      'SKILL ACTIVE — PR & Official Announcement Writer:',
      '1. Gunakan piramida terbalik (5W+1H di paragraf pembuka, kutipan narasumber di tengah, kontak media di akhir).',
      '2. Jaga nada formal, objektif, bebas klaim berlebih, dan sesuai identitas workspace.',
    ].join('\n'),
  },
];

const skillsStorageKey = (workspaceId?: string | null, userId?: string | null) =>
  `mfp:ai_skills:${workspaceId || 'default'}:${userId || 'anon'}`;

export function getDefaultSkills(): AiSkill[] {
  return BUILTIN_AI_SKILLS.map((s) => ({
    ...s,
    installed: true,
    enabled: true,
  }));
}

export function normalizeSkillsList(raw: unknown): AiSkill[] {
  const defaults = getDefaultSkills();
  if (!Array.isArray(raw)) {
    return defaults;
  }

  const byId = new Map<string, AiSkill>();
  for (const d of defaults) {
    byId.set(d.id, d);
  }

  const parsedCustom: AiSkill[] = [];
  const explicitlySavedIds = new Set<string>();

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<AiSkill>;
    const id = typeof obj.id === 'string' ? obj.id.trim() : '';
    if (!id) continue;
    explicitlySavedIds.add(id);

    const builtin = byId.get(id);
    if (builtin && !obj.isCustom) {
      byId.set(id, {
        ...builtin,
        installed: obj.installed !== undefined ? Boolean(obj.installed) : builtin.installed,
        enabled: obj.enabled !== undefined ? Boolean(obj.enabled) : builtin.enabled,
      });
    } else if (obj.name && obj.instructions) {
      parsedCustom.push({
        id,
        name: String(obj.name).trim(),
        description: String(obj.description || '').trim() || 'Skill kustom buatan pengguna',
        category: 'custom',
        triggers: Array.isArray(obj.triggers)
          ? obj.triggers.map((t) => String(t).trim().toLowerCase()).filter(Boolean)
          : [],
        instructions: String(obj.instructions).trim(),
        installed: obj.installed !== false,
        enabled: obj.enabled !== false,
        isCustom: true,
        updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : undefined,
      });
    }
  }

  // Respect deletions if user explicitly saved skill states before
  const merged = Array.from(byId.values()).map((d) =>
    explicitlySavedIds.size > 0 && !explicitlySavedIds.has(d.id)
      ? { ...d, installed: false, enabled: false }
      : d
  );

  return [...merged, ...parsedCustom];
}

export function loadAiSkills(workspaceId?: string | null, userId?: string | null): AiSkill[] {
  try {
    const raw = localStorage.getItem(skillsStorageKey(workspaceId, userId));
    if (!raw) return getDefaultSkills();
    return normalizeSkillsList(JSON.parse(raw));
  } catch {
    return getDefaultSkills();
  }
}

export function saveAiSkills(
  skills: AiSkill[],
  workspaceId?: string | null,
  userId?: string | null
): void {
  try {
    localStorage.setItem(skillsStorageKey(workspaceId, userId), JSON.stringify(skills));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Contextually matches installed & enabled skills to the current user message
 * and recent conversation context. Supports explicit `/skill-id` or `@skill-id`.
 */
export function matchSkillsForContext(
  promptText: string,
  recentTexts: string[],
  skills: AiSkill[],
  maxSkills = 2
): AiSkill[] {
  const activeInstalled = skills.filter((s) => s.installed && s.enabled);
  if (activeInstalled.length === 0) return [];

  const promptLower = promptText.toLowerCase();
  const recentLower = recentTexts.slice(-3).join(' ').toLowerCase();

  const scored = activeInstalled
    .map((skill) => {
      let score = 0;
      const idSlug = skill.id.toLowerCase();
      const nameLower = skill.name.toLowerCase();

      // Explicit mention via /skill or @skill or skill name
      if (
        promptLower.includes(`/${idSlug}`) ||
        promptLower.includes(`@${idSlug}`) ||
        promptLower.includes(nameLower)
      ) {
        score += 20;
      }

      for (const trigger of skill.triggers) {
        const kw = trigger.trim().toLowerCase();
        if (!kw) continue;
        if (promptLower.includes(kw)) {
          score += kw.length >= 6 ? 4 : 3;
        } else if (recentLower.includes(kw)) {
          score += 1;
        }
      }

      return { skill, score };
    })
    .filter((entry) => entry.score >= 3)
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, maxSkills).map((s) => s.skill);
}

export function buildSkillsPromptSection(
  skills: AiSkill[],
  matchedSkills: AiSkill[]
): string {
  const installedActive = skills.filter((s) => s.installed && s.enabled);
  if (installedActive.length === 0) return '';

  const indexLines = installedActive.map((s) => {
    const shortDesc = s.description.length > 68 ? `${s.description.slice(0, 65)}...` : s.description;
    return `- \`${s.id}\`: ${shortDesc}`;
  });

  const blocks = [
    `[INSTALLED AI SKILLS (${installedActive.length})]`,
    ...indexLines,
  ];

  if (matchedSkills.length > 0) {
    blocks.push('');
    blocks.push('[ACTIVE SKILLS]');
    for (const ms of matchedSkills) {
      blocks.push(`### ${ms.name} (\`${ms.id}\`)`);
      blocks.push(ms.instructions);
    }
  }

  return blocks.join('\n');
}
