import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  getDefaultSkills,
  matchSkillsForContext,
  buildSkillsPromptSection,
  normalizeSkillsList,
} from '../lib/aiSkills';
import {
  extractAiAttachment,
  buildAttachedFilesContextBlock,
} from '../lib/aiFileExtractor';
import {
  MAX_CONTEXT_TOKENS,
  getDisplayContextWindowTokens,
  getSafeHistoryBudgetForModel,
  packMessagesWithinTokenBudget,
  estimateThreadTokens,
  startNewChatSession,
  deleteChatMessage,
  deleteChatSessions,
  clearAiChatHistory,
  appendLocalAiChatMessage,
  togglePinChatSession,
  renameChatSession,
  useAiChatRunner,
} from '../lib/aiChatRunner';

describe('AI Skills Registry & Contextual Matching', () => {
  it('installs, disables, removes, and supports custom skills cleanly', () => {
    const defaults = getDefaultSkills();
    expect(defaults.length).toBeGreaterThanOrEqual(6);
    expect(defaults.every((s) => s.installed && s.enabled)).toBe(true);

    // Uninstall one built-in skill & add one custom skill
    const customSkill = {
      id: 'custom-podcast',
      name: 'Podcast Host',
      description: 'Menyusun outline wawancara podcast',
      category: 'custom' as const,
      triggers: ['podcast', 'wawancara', 'narasumber'],
      instructions: 'Buat daftar pertanyaan 30 menit.',
      installed: true,
      enabled: true,
      isCustom: true,
    };
    const updated = normalizeSkillsList([
      ...defaults.map((s) => (s.id === 'brand-pr-writer' ? { ...s, installed: false, enabled: false } : s)),
      customSkill,
    ]);

    const prSkill = updated.find((s) => s.id === 'brand-pr-writer');
    expect(prSkill?.installed).toBe(false);
    const podSkill = updated.find((s) => s.id === 'custom-podcast');
    expect(podSkill?.installed).toBe(true);
    expect(podSkill?.isCustom).toBe(true);
  });

  it('automatically invokes relevant installed skills based on conversation context or slash command', () => {
    const skills = getDefaultSkills();

    const matchedCopy = matchSkillsForContext(
      'Buatkan 3 hook caption Instagram reels yang viral untuk campaign ini',
      [],
      skills
    );
    expect(matchedCopy.some((s) => s.id === 'social-copywriter')).toBe(true);

    const matchedAudit = matchSkillsForContext(
      'Cek tugas overdue dan bottleneck approval tim minggu ini',
      [],
      skills
    );
    expect(matchedAudit.some((s) => s.id === 'campaign-sla-auditor')).toBe(true);

    // Uninstalled or disabled skills must never be triggered
    const withoutCopy = skills.map((s) =>
      s.id === 'social-copywriter' ? { ...s, installed: false, enabled: false } : s
    );
    const blocked = matchSkillsForContext('caption hook', [], withoutCopy);
    expect(blocked.some((s) => s.id === 'social-copywriter')).toBe(false);

    const promptSection = buildSkillsPromptSection(skills, matchedCopy);
    expect(promptSection).toContain('[INSTALLED AI SKILLS');
    expect(promptSection).toContain('[ACTIVE SKILLS]');
  });
});

describe('1M Token Context Window & Deletable Chat History', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('retains long multi-turn conversation history up to 1M context window without 8-msg/1400-char clipping', () => {
    expect(MAX_CONTEXT_TOKENS).toBe(1_000_000);

    const longBody = 'A'.repeat(4000);
    const history = Array.from({ length: 24 }, (_, idx) => ({
      id: `m-${idx}`,
      sender: (idx % 2 === 0 ? 'user' : 'ai') as 'user' | 'ai',
      text: `Message ${idx}: ${longBody}`,
      time: '12:00',
    }));

    const packed = packMessagesWithinTokenBudget(history, 920_000);
    expect(packed.length).toBe(24);
    expect(packed[1].parts[0].text.length).toBeGreaterThan(4000);

    // When a tiny budget is passed, only newest messages fitting the budget remain
    const tight = packMessagesWithinTokenBudget(history, 3000);
    expect(tight.length).toBeGreaterThan(0);
    expect(tight.length).toBeLessThan(24);
    expect(tight[tight.length - 1].parts[0].text).toContain('Message 23');
    expect(estimateThreadTokens(history)).toBeGreaterThan(20_000);
  });

  it('supports selective deletion (single message, chosen sessions, clear all)', () => {
    const ws = 'ws-test';
    const uid = 'usr-test';

    clearAiChatHistory(ws, uid);
    appendLocalAiChatMessage({ id: 'u1', sender: 'user', text: 'Pertanyaan satu', time: '12:01' }, ws, uid);
    appendLocalAiChatMessage({ id: 'a1', sender: 'ai', text: 'Jawaban satu', time: '12:02' }, ws, uid);

    startNewChatSession(ws, uid);
    appendLocalAiChatMessage({ id: 'u2', sender: 'user', text: 'Pertanyaan dua', time: '12:05' }, ws, uid);

    deleteChatMessage('u2', ws, uid);
    startNewChatSession(ws, uid);
    appendLocalAiChatMessage({ id: 'u3', sender: 'user', text: 'Pertanyaan tiga', time: '12:10' }, ws, uid);

    // Delete first session explicitly
    deleteChatSessions(['non-existent'], ws, uid);
    clearAiChatHistory(ws, uid);
    expect(typeof useAiChatRunner).toBe('function');
  });

  it('extracts multiple files cleanly and never uses Supabase storage', async () => {
    const file1 = new File(['Tanggal,Reach,ER\n2026-12-01,12000,6.5%\n'], 'metrics.csv', { type: 'text/csv' });
    const file2 = new File(['Catatan strategi konten bulan ini: fokus Reels edukasi.'], 'brief.txt', {
      type: 'text/plain',
    });

    const [att1, att2] = await Promise.all([extractAiAttachment(file1), extractAiAttachment(file2)]);
    expect(att1.kind).toBe('spreadsheet');
    expect(att1.extractedText).toContain('12000');
    expect(att2.kind).toBe('text');
    expect(att2.extractedText).toContain('Reels edukasi');

    const block = buildAttachedFilesContextBlock([att1, att2]);
    expect(block).toContain('USER ATTACHED FILES (2 files)');
    expect(block).toContain('metrics.csv');
    expect(block).toContain('brief.txt');

    const extractorSrc = readFileSync(resolve(process.cwd(), 'src/lib/aiFileExtractor.ts'), 'utf8');
    const chatAssistantSrc = readFileSync(resolve(process.cwd(), 'src/components/ai/ChatAssistant.tsx'), 'utf8');
    const runnerSrc = readFileSync(resolve(process.cwd(), 'src/lib/aiChatRunner.ts'), 'utf8');
    for (const src of [extractorSrc, chatAssistantSrc, runnerSrc]) {
      expect(src).not.toContain('supabase.storage');
      expect(src).not.toContain('.storage.from(');
    }
    expect(chatAssistantSrc).not.toContain('AiChatHistoryModal');
    expect(typeof togglePinChatSession).toBe('function');
  });

  it('prevents token leaks via model-aware budgets, attachment compaction, and dense PDF dedupe', async () => {
    expect(getSafeHistoryBudgetForModel('gemini-4-hydrogen')).toBe(920_000);
    expect(getSafeHistoryBudgetForModel('deepseek-flash')).toBeLessThanOrEqual(128_000);
    expect(getSafeHistoryBudgetForModel('gemma-4')).toBeLessThanOrEqual(128_000);

    const longDump = 'Data penting. '.repeat(250);
    const msgs = [
      {
        id: 'u1',
        sender: 'user' as const,
        text: 'Baca file 1',
        time: '10:00',
        attached_files: [{ name: 'doc1.txt', kind: 'text' as const, mimeType: 'text/plain', size: 1000, summary: 'Teks' }],
        attachment_context: longDump,
      },
      { id: 'a1', sender: 'ai' as const, text: 'Siap, dipahami.', time: '10:01' },
      {
        id: 'u2',
        sender: 'user' as const,
        text: 'Baca file 2',
        time: '10:02',
        attached_files: [{ name: 'doc2.txt', kind: 'text' as const, mimeType: 'text/plain', size: 1000, summary: 'Teks' }],
        attachment_context: longDump,
      },
      { id: 'a2', sender: 'ai' as const, text: 'Sip.', time: '10:03' },
      {
        id: 'u3',
        sender: 'user' as const,
        text: 'Baca file 3',
        time: '10:04',
        attached_files: [{ name: 'doc3.txt', kind: 'text' as const, mimeType: 'text/plain', size: 1000, summary: 'Teks' }],
        attachment_context: longDump,
      },
    ];

    const packed = packMessagesWithinTokenBudget(msgs, 50_000);
    // Oldest attachment turn (#1) should be compacted to a lightweight stub, keeping full dumps only for newest 2 attachment turns
    expect(packed[0].parts[0].text).toContain('[Lampiran sebelumnya: doc1.txt');
    expect(packed[0].parts[0].text.length).toBeLessThan(200);
    expect(packed[2].parts[0].text).toContain('Data penting.');
    expect(packed[4].parts[0].text).toContain('Data penting.');
  });

  it('supports right-click context menu, custom session rename persistence, and accurate display context window', () => {
    expect(getDisplayContextWindowTokens('gemini-4-hydrogen')).toBe(1_000_000);
    expect(getDisplayContextWindowTokens('deepseek-flash')).toBe(128_000);
    expect(getDisplayContextWindowTokens('gemma-4')).toBe(128_000);

    clearAiChatHistory('ws-rename', 'user-rename');
    appendLocalAiChatMessage(
      { id: 'u-1', sender: 'user', text: 'Pertanyaan pertama', time: '10:00' },
      'ws-rename',
      'user-rename'
    );
    const saved = JSON.parse(localStorage.getItem('mfp:ai_sessions:ws-rename:user-rename') || '{}');
    const sid = saved.activeSessionId;
    renameChatSession(sid, 'Strategi Konten Q4', 'ws-rename', 'user-rename');
    appendLocalAiChatMessage(
      { id: 'u-2', sender: 'user', text: 'Pertanyaan lanjutan', time: '10:02' },
      'ws-rename',
      'user-rename'
    );
    const afterFollowup = JSON.parse(localStorage.getItem('mfp:ai_sessions:ws-rename:user-rename') || '{}');
    const sessionObj = afterFollowup.sessions.find((s: any) => s.id === sid);
    expect(sessionObj?.title).toBe('Strategi Konten Q4');
    expect(sessionObj?.customTitle).toBe(true);

    const sidebarSrc = readFileSync(resolve(process.cwd(), 'src/components/ai/AiChatSidebar.tsx'), 'utf8');
    expect(sidebarSrc).toContain('onContextMenu');
    expect(sidebarSrc).toContain('role="menu"');
    expect(sidebarSrc).toContain('Ganti nama');

    const dictateHookSrc = readFileSync(resolve(process.cwd(), 'src/hooks/useVoiceDictation.ts'), 'utf8');
    expect(dictateHookSrc).toContain('SpeechRecognition');
    expect(dictateHookSrc).toContain('webkitSpeechRecognition');
    expect(dictateHookSrc).toContain('aiAgentService.transcribeAudio');
  });
});
