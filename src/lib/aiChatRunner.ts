import { useEffect, useState } from 'react';
import {
  AI_MODEL_CATALOG,
  callGeminiAPI,
  isDeepSeekModel,
  setSelectedAiModel,
} from '../services/aiAgentService';
import { callAiJobApi } from './aiJobClient';
import {
  AiChatAttachmentMeta,
  AiExtractedAttachment,
  buildAttachedFilesContextBlock,
} from './aiFileExtractor';
import { showToast } from './toast';

export const MAX_CONTEXT_TOKENS = 1_000_000;
export const SAFE_HISTORY_TOKEN_BUDGET = 920_000;

export function getSafeHistoryBudgetForModel(modelId?: string | null): number {
  const lower = (modelId || '').toLowerCase();
  if (lower.startsWith('deepseek-')) return 112_000;
  if (lower.startsWith('gemma-')) return 110_000;
  return SAFE_HISTORY_TOKEN_BUDGET;
}

export function getDisplayContextWindowTokens(modelId?: string | null): number {
  const lower = (modelId || '').toLowerCase();
  if (lower.startsWith('deepseek-') || lower.startsWith('gemma-')) return 128_000;
  return MAX_CONTEXT_TOKENS;
}

export interface AiWebSource {
  title: string;
  url: string;
  source?: string;
}

export interface AiSkillDefinitionPayload {
  id: string;
  name: string;
  description: string;
  instructions: string;
}

export interface AiTokenUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
  thoughts_tokens?: number;
  cached_tokens?: number;
}

export interface AiChatMessage {
  id: string;
  sender: 'user' | 'ai';
  text: string;
  time: string;
  web_sources?: AiWebSource[];
  used_skills?: string[];
  attached_files?: AiChatAttachmentMeta[];
  attachment_context?: string;
  token_usage?: AiTokenUsage;
  action_states?: Record<string, {
    status: 'applied' | 'rejected' | 'error';
    message?: string;
    entityUrl?: string;
    updatedAt: string;
  }>;
}

export interface AiChatSession {
  id: string;
  title: string;
  customTitle?: boolean;
  createdAt: string;
  updatedAt: string;
  messages: AiChatMessage[];
  tokenEstimate: number;
  pinned?: boolean;
}

export interface AiChatSnapshot {
  messages: AiChatMessage[];
  sessions: AiChatSession[];
  activeSessionId: string;
  contextTokens: number;
  maxContextTokens: number;
  isLoading: boolean;
  statusMessage: string | null;
  activeJobId: string | null;
}

export function estimateTextTokens(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 3.6));
}

export function estimateThreadTokens(messages: AiChatMessage[]): number {
  return messages
    .filter((m) => m.id !== 'welcome')
    .reduce((sum, m, idx, arr) => {
      // Only the 2 most recent attachment messages keep full inline text in active history packing
      const attachLen = idx >= Math.max(0, arr.length - 4) && m.attachment_context ? m.attachment_context.length : 0;
      const attachMetaLen = !attachLen && Array.isArray(m.attached_files) ? m.attached_files.length * 18 : 0;
      return sum + estimateTextTokens(m.text || '') + Math.ceil((attachLen + attachMetaLen) / 3.6) + 8;
    }, 0);
}

/**
 * Packs conversation history from newest to oldest within a configurable token
 * budget (up to 920K tokens for 1M context window models, capped safely for smaller models).
 * Older file dumps are compacted into lightweight file-name stubs so attachment tokens
 * do not leak across every subsequent turn.
 */
export function packMessagesWithinTokenBudget(
  priorMessages: AiChatMessage[],
  tokenBudget: number = SAFE_HISTORY_TOKEN_BUDGET
): Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> {
  const clean = priorMessages.filter((m) => m.id !== 'welcome' && Boolean(m.text?.trim()));
  const selected: Array<{ msg: AiChatMessage; keepFullAttachment: boolean }> = [];
  let usedTokens = 0;
  let fullAttachmentTurnsKept = 0;

  for (let i = clean.length - 1; i >= 0; i--) {
    const msg = clean[i];
    const hasAttachmentCtx = Boolean(msg.attachment_context);
    const keepFullAttachment = hasAttachmentCtx && fullAttachmentTurnsKept < 2;
    if (keepFullAttachment) {
      fullAttachmentTurnsKept++;
    }

    const attachmentNote = keepFullAttachment
      ? msg.attachment_context || ''
      : Array.isArray(msg.attached_files) && msg.attached_files.length > 0
        ? `[Lampiran sebelumnya: ${msg.attached_files.map((f) => `${f.name} (${f.summary})`).join(', ')}]`
        : '';

    const msgTokens =
      estimateTextTokens(msg.text) + (attachmentNote ? estimateTextTokens(attachmentNote) : 0) + 12;
    if (selected.length > 0 && usedTokens + msgTokens > tokenBudget) {
      break;
    }
    selected.unshift({ msg, keepFullAttachment });
    usedTokens += msgTokens;
  }

  return selected.map(({ msg, keepFullAttachment }) => {
    const attachmentPart = keepFullAttachment
      ? msg.attachment_context || ''
      : Array.isArray(msg.attached_files) && msg.attached_files.length > 0
        ? `[Lampiran sebelumnya: ${msg.attached_files.map((f) => `${f.name} (${f.summary})`).join(', ')}]`
        : '';
    const combinedText = attachmentPart ? `${String(msg.text || '')}\n\n${attachmentPart}` : String(msg.text || '');
    return {
      role: msg.sender === 'user' ? 'user' : 'model',
      parts: [{ text: combinedText }],
    };
  });
}

const WELCOME_MESSAGE = (): AiChatMessage => ({
  id: 'welcome',
  sender: 'ai',
  text: 'Hello! I am the **AI Content Assistant** for MediaFlow Pro. I am ready to help plan content, draft captions, search live web info, invoke installed skills, or create new tasks.',
  time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
});

function deriveSessionTitle(messages: AiChatMessage[]): string {
  const firstUser = messages.find((m) => m.sender === 'user' && m.text.trim());
  if (!firstUser) return 'Percakapan Baru';
  const line = firstUser.text.replace(/\s+/g, ' ').trim();
  return line.length > 56 ? `${line.slice(0, 54)}…` : line;
}

function createEmptySession(id?: string): AiChatSession {
  const now = new Date().toISOString();
  return {
    id: id || `chat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: 'Percakapan Baru',
    createdAt: now,
    updatedAt: now,
    messages: [WELCOME_MESSAGE()],
    tokenEstimate: 0,
  };
}

const legacyChatStorageKey = (workspaceId: string, userId: string) =>
  `mfp:ai_chat:${workspaceId}:${userId}`;
const sessionsStorageKey = (workspaceId: string, userId: string) =>
  `mfp:ai_sessions:${workspaceId}:${userId}`;

interface PersistedScopeData {
  activeSessionId: string;
  sessions: AiChatSession[];
}

const IDB_NAME = 'mfp_ai_chat_db_v1';
const IDB_STORE = 'threads';

function openChatDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readFromIdb(key: string): Promise<PersistedScopeData | null> {
  const db = await openChatDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(key);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as PersistedScopeData) || null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

async function writeToIdb(key: string, data: PersistedScopeData): Promise<void> {
  const db = await openChatDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(data, key);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

function normalizeScopeData(raw: unknown): PersistedScopeData | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<PersistedScopeData>;
  if (!Array.isArray(obj.sessions) || obj.sessions.length === 0) return null;

  const sessions: AiChatSession[] = obj.sessions
    .filter((s): s is AiChatSession => Boolean(s && typeof s === 'object' && Array.isArray(s.messages)))
    .map((s) => {
      const msgs = s.messages.length > 0 ? s.messages : [WELCOME_MESSAGE()];
      return {
        id: String(s.id || `chat-${Date.now()}`),
        title: String(s.title || deriveSessionTitle(msgs)),
        customTitle: Boolean(s.customTitle),
        createdAt: String(s.createdAt || new Date().toISOString()),
        updatedAt: String(s.updatedAt || new Date().toISOString()),
        messages: msgs,
        tokenEstimate: estimateThreadTokens(msgs),
        pinned: Boolean(s.pinned),
      };
    });

  if (sessions.length === 0) return null;
  const activeId =
    obj.activeSessionId && sessions.some((s) => s.id === obj.activeSessionId)
      ? obj.activeSessionId
      : sessions[0].id;
  return { activeSessionId: activeId, sessions };
}

function loadSyncPersistedScope(workspaceId?: string | null, userId?: string | null): PersistedScopeData {
  const initial = createEmptySession('session-initial');
  if (!workspaceId || !userId) {
    return { activeSessionId: initial.id, sessions: [initial] };
  }

  try {
    const rawSessions = localStorage.getItem(sessionsStorageKey(workspaceId, userId));
    if (rawSessions) {
      const parsed = normalizeScopeData(JSON.parse(rawSessions));
      if (parsed) return parsed;
    }
    const rawLegacy = localStorage.getItem(legacyChatStorageKey(workspaceId, userId));
    if (rawLegacy) {
      const legacyMsgs = JSON.parse(rawLegacy);
      if (Array.isArray(legacyMsgs) && legacyMsgs.length > 0) {
        const migrated: AiChatSession = {
          id: `chat-${Date.now()}`,
          title: deriveSessionTitle(legacyMsgs),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          messages: legacyMsgs,
          tokenEstimate: estimateThreadTokens(legacyMsgs),
        };
        return { activeSessionId: migrated.id, sessions: [migrated] };
      }
    }
  } catch {
    // ignore storage read errors
  }

  return { activeSessionId: initial.id, sessions: [initial] };
}

function savePersistedScope(
  workspaceId: string | undefined | null,
  userId: string | undefined | null,
  data: PersistedScopeData
) {
  if (!workspaceId || !userId) return;
  const key = sessionsStorageKey(workspaceId, userId);

  // Full 1M-token capacity in IndexedDB
  void writeToIdb(key, data);

  // Best-effort compact mirror in localStorage (gracefully falls back if >5MB)
  try {
    localStorage.setItem(key, JSON.stringify(data));
    localStorage.removeItem(legacyChatStorageKey(workspaceId, userId));
  } catch {
    try {
      // Keep active session recent tail in localStorage mirror if full history exceeds 5MB quota
      const trimmed: PersistedScopeData = {
        activeSessionId: data.activeSessionId,
        sessions: data.sessions.slice(0, 15).map((s) => ({
          ...s,
          messages: s.messages.slice(-40),
        })),
      };
      localStorage.setItem(key, JSON.stringify(trimmed));
    } catch {
      // IndexedDB still persists the full 1M-token thread
    }
  }
}

const listeners = new Set<(snap: AiChatSnapshot) => void>();

let currentScopeKey: string | null = null;
let pollTimer: ReturnType<typeof setTimeout> | null = null;
let pollingJobId: string | null = null;

const bootSession = createEmptySession('session-initial');
let snapshot: AiChatSnapshot = {
  messages: bootSession.messages,
  sessions: [bootSession],
  activeSessionId: bootSession.id,
  contextTokens: 0,
  maxContextTokens: MAX_CONTEXT_TOKENS,
  isLoading: false,
  statusMessage: null,
  activeJobId: null,
};

function notify() {
  const copy: AiChatSnapshot = {
    ...snapshot,
    messages: [...snapshot.messages],
    sessions: snapshot.sessions.map((s) => ({ ...s, messages: [...s.messages] })),
  };
  listeners.forEach((fn) => fn(copy));
}

function syncActiveSessionInList(
  sessions: AiChatSession[],
  activeId: string,
  messages: AiChatMessage[]
): AiChatSession[] {
  const tokenEstimate = estimateThreadTokens(messages);
  const now = new Date().toISOString();
  const idx = sessions.findIndex((s) => s.id === activeId);
  if (idx === -1) {
    const title = deriveSessionTitle(messages);
    return [{ id: activeId, title, createdAt: now, updatedAt: now, messages, tokenEstimate, pinned: false }, ...sessions];
  }
  const existing = sessions[idx];
  const title = existing.customTitle && existing.title.trim() ? existing.title : deriveSessionTitle(messages);
  const updated: AiChatSession = {
    ...existing,
    title,
    updatedAt: now,
    messages,
    tokenEstimate,
    pinned: Boolean(existing.pinned),
  };
  const next = [...sessions];
  next[idx] = updated;
  return next;
}

function updateSnapshot(
  patch: Partial<AiChatSnapshot>,
  workspaceId?: string | null,
  userId?: string | null,
  skipPersist = false
) {
  let nextSessions = patch.sessions ?? snapshot.sessions;
  const nextActiveId = patch.activeSessionId ?? snapshot.activeSessionId;
  let nextMessages = patch.messages ?? snapshot.messages;

  if (patch.messages && !patch.sessions) {
    nextSessions = syncActiveSessionInList(nextSessions, nextActiveId, nextMessages);
  } else if (patch.sessions && !patch.messages) {
    const found = nextSessions.find((s) => s.id === nextActiveId) || nextSessions[0];
    if (found) {
      nextMessages = found.messages;
    }
  }

  const contextTokens = estimateThreadTokens(nextMessages);
  snapshot = {
    ...snapshot,
    ...patch,
    sessions: nextSessions,
    activeSessionId: nextActiveId,
    messages: nextMessages,
    contextTokens,
    maxContextTokens: MAX_CONTEXT_TOKENS,
  };

  if (!skipPersist && (patch.messages || patch.sessions || patch.activeSessionId) && workspaceId && userId) {
    savePersistedScope(workspaceId, userId, {
      activeSessionId: snapshot.activeSessionId,
      sessions: snapshot.sessions,
    });
  }
  notify();
}

function stopChatPolling() {
  if (pollTimer) {
    clearTimeout(pollTimer);
    pollTimer = null;
  }
  pollingJobId = null;
}

function ensureScopeLoaded(workspaceId?: string | null, userId?: string | null) {
  if (!workspaceId || !userId) return;
  const key = `${workspaceId}:${userId}`;
  if (currentScopeKey === key) return;
  currentScopeKey = key;
  stopChatPolling();

  const syncData = loadSyncPersistedScope(workspaceId, userId);
  const active = syncData.sessions.find((s) => s.id === syncData.activeSessionId) || syncData.sessions[0];
  snapshot = {
    messages: active.messages,
    sessions: syncData.sessions,
    activeSessionId: active.id,
    contextTokens: estimateThreadTokens(active.messages),
    maxContextTokens: MAX_CONTEXT_TOKENS,
    isLoading: false,
    statusMessage: null,
    activeJobId: null,
  };
  notify();

  // Hydrate full 1M-token storage from IndexedDB if larger/newer than localStorage mirror
  void readFromIdb(sessionsStorageKey(workspaceId, userId)).then((idbRaw) => {
    if (currentScopeKey !== key) return;
    const idbData = normalizeScopeData(idbRaw);
    if (!idbData) return;
    const idbTotalMsgs = idbData.sessions.reduce((acc, s) => acc + s.messages.length, 0);
    const curTotalMsgs = snapshot.sessions.reduce((acc, s) => acc + s.messages.length, 0);
    if (idbTotalMsgs > curTotalMsgs) {
      const idbActive = idbData.sessions.find((s) => s.id === idbData.activeSessionId) || idbData.sessions[0];
      updateSnapshot(
        {
          sessions: idbData.sessions,
          activeSessionId: idbActive.id,
          messages: idbActive.messages,
        },
        workspaceId,
        userId,
        true
      );
    }
  });
}

function pollServerChatJob(
  jobId: string,
  workspaceId: string,
  userId: string,
  fallbackReply: string,
  preMatchedSkills: string[] = []
) {
  if (pollingJobId === jobId) return;
  stopChatPolling();
  pollingJobId = jobId;
  let consecutiveErrors = 0;

  const tick = async () => {
    if (pollingJobId !== jobId) return;
    const res = await callAiJobApi({ action: 'status', workspace_id: workspaceId, job_id: jobId });
    if (!res.ok || !res.data?.job) {
      if (res.status === 404) {
        stopChatPolling();
        updateSnapshot({ isLoading: false, statusMessage: null, activeJobId: null }, workspaceId, userId);
        return;
      }
      consecutiveErrors++;
      if (consecutiveErrors >= 20) {
        stopChatPolling();
        updateSnapshot({ isLoading: false, statusMessage: null, activeJobId: null }, workspaceId, userId);
        showToast.error('Koneksi ke server AI terputus. Silakan coba kirim ulang.');
        return;
      }
      pollTimer = setTimeout(tick, 2000);
      return;
    }

    consecutiveErrors = 0;
    const job = res.data.job;
    if (job.status === 'running') {
      const lastHeartbeat = Number(job.updated_at || job.started_at || Date.now());
      if (Date.now() - lastHeartbeat > 3 * 60 * 1000) {
        stopChatPolling();
        void callAiJobApi({ action: 'cancel', workspace_id: workspaceId, job_id: jobId });
        const nextMessages = fallbackReply
          ? [
              ...snapshot.messages,
              {
                id: `ai-timeout-${jobId}`,
                sender: 'ai' as const,
                text: `${fallbackReply}\n\n---\n⚠️ *Catatan: Proses server melebihi batas waktu, menampilkan cadangan lokal.*`,
                time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              },
            ]
          : snapshot.messages;
        updateSnapshot(
          { messages: nextMessages, isLoading: false, statusMessage: null, activeJobId: null },
          workspaceId,
          userId
        );
        showToast.error('Permintaan AI di server melewati batas waktu. Silakan coba lagi.');
        return;
      }
      updateSnapshot(
        {
          isLoading: true,
          activeJobId: jobId,
          statusMessage: job.status_message || 'AI Content Assistant sedang memproses di latar belakang...',
        },
        workspaceId,
        userId
      );
      pollTimer = setTimeout(tick, 1500);
      return;
    }

    stopChatPolling();
    void callAiJobApi({ action: 'clear', workspace_id: workspaceId, job_type: 'chat' });

    if (job.status === 'done' && job.reply_text) {
      const replyId = `ai-${jobId}`;
      const exists = snapshot.messages.some((m) => m.id === replyId);
      const webSources = Array.isArray(job.web_sources) ? (job.web_sources as AiWebSource[]) : undefined;
      const serverSkills = Array.isArray(job.used_skills) ? (job.used_skills as string[]) : [];
      const mergedSkills = Array.from(new Set([...preMatchedSkills, ...serverSkills])).filter(Boolean);
      const tokenUsage = job.token_usage && typeof job.token_usage === 'object' ? (job.token_usage as AiTokenUsage) : undefined;

      const nextMessages = exists
        ? snapshot.messages
        : [
            ...snapshot.messages,
            {
              id: replyId,
              sender: 'ai' as const,
              text: job.reply_text,
              time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              ...(webSources && webSources.length > 0 ? { web_sources: webSources } : {}),
              ...(mergedSkills.length > 0 ? { used_skills: mergedSkills } : {}),
              ...(tokenUsage ? { token_usage: tokenUsage } : {}),
            },
          ];
      updateSnapshot(
        { messages: nextMessages, isLoading: false, statusMessage: null, activeJobId: null },
        workspaceId,
        userId
      );
      if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/ai')) {
        showToast.success('AI Content Assistant selesai menjawab.');
      }
      return;
    }

    if (job.status === 'failed') {
      const errMsg = job.error || 'Gagal mendapatkan balasan AI.';
      const nextMessages = fallbackReply
        ? [
            ...snapshot.messages,
            {
              id: `ai-fb-${jobId}`,
              sender: 'ai' as const,
              text: `${fallbackReply}\n\n---\n⚠️ *Catatan: Menggunakan cadangan lokal (${errMsg}).*`,
              time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            },
          ]
        : snapshot.messages;
      updateSnapshot(
        { messages: nextMessages, isLoading: false, statusMessage: null, activeJobId: null },
        workspaceId,
        userId
      );
      showToast.error(errMsg);
    } else {
      updateSnapshot({ isLoading: false, statusMessage: null, activeJobId: null }, workspaceId, userId);
    }
  };

  void tick();
}

export async function sendChatMessageJob(params: {
  workspaceId?: string | null;
  userId?: string | null;
  promptText: string;
  systemContext: string;
  localResponse: string;
  selectedModel: string;
  activeApiKey: string;
  enableWebSearch?: boolean;
  availableSkills?: AiSkillDefinitionPayload[];
  matchedSkillNames?: string[];
  attachments?: AiExtractedAttachment[];
}): Promise<void> {
  const {
    workspaceId,
    userId,
    promptText,
    systemContext,
    localResponse,
    selectedModel,
    activeApiKey,
    enableWebSearch = true,
    availableSkills = [],
    matchedSkillNames = [],
    attachments = [],
  } = params;
  const effectivePrompt =
    promptText.trim() ||
    (attachments.length > 0
      ? `Tolong analisis secara lengkap ${attachments.length} file yang saya lampirkan.`
      : '');
  if (!effectivePrompt || snapshot.isLoading) return;

  ensureScopeLoaded(workspaceId, userId);

  const attachedMeta: AiChatAttachmentMeta[] = attachments.map((a) => ({
    name: a.name,
    kind: a.kind,
    mimeType: a.mimeType,
    size: a.size,
    summary: a.summary,
  }));
  const attachmentContext = buildAttachedFilesContextBlock(attachments);

  const userMsg: AiChatMessage = {
    id: `usr-${Date.now()}`,
    sender: 'user',
    text: effectivePrompt,
    time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    ...(attachedMeta.length > 0 ? { attached_files: attachedMeta } : {}),
    ...(attachmentContext ? { attachment_context: attachmentContext } : {}),
  };

  const baseMessages = [...snapshot.messages, userMsg];
  updateSnapshot(
    {
      messages: baseMessages,
      isLoading: true,
      statusMessage: `Mengirim ke ${AI_MODEL_CATALOG.find((m) => m.id === selectedModel)?.label || selectedModel}...`,
    },
    workspaceId,
    userId
  );

  setSelectedAiModel(selectedModel);
  if (workspaceId) {
    setSelectedAiModel(selectedModel, workspaceId);
  }

  const usingDeepSeek = isDeepSeekModel(selectedModel);
  const canCallRemote =
    usingDeepSeek || (activeApiKey && activeApiKey !== 'MY_GEMINI_API_KEY' && activeApiKey.length > 10);

  if (!canCallRemote) {
    const reply: AiChatMessage = {
      id: `ai-${Date.now()}`,
      sender: 'ai',
      text: localResponse,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      ...(matchedSkillNames.length > 0 ? { used_skills: matchedSkillNames } : {}),
    };
    updateSnapshot(
      { messages: [...baseMessages, reply], isLoading: false, statusMessage: null },
      workspaceId,
      userId
    );
    return;
  }

  // Model-aware context window retention (1M for Gemini, safe cap for DeepSeek/Gemma)
  const priorMessages = baseMessages.slice(0, -1).filter((m) => m.id !== 'welcome');
  const systemTokens = estimateTextTokens(systemContext) + estimateTextTokens(attachmentContext) + 4096;
  const modelBudget = getSafeHistoryBudgetForModel(selectedModel);
  const historyBudget = Math.max(16_000, modelBudget - systemTokens);
  const contents: Array<{ role: 'user' | 'model'; parts: any[] }> = packMessagesWithinTokenBudget(
    priorMessages,
    historyBudget
  );

  const currentParts: any[] = [
    {
      text: attachmentContext
        ? `${effectivePrompt}\n\n${attachmentContext}`
        : effectivePrompt,
    },
  ];
  for (const att of attachments) {
    if (att.base64Data && (att.kind === 'image' || att.kind === 'pdf')) {
      currentParts.push({
        inlineData: {
          mimeType: att.mimeType,
          data: att.base64Data,
        },
      });
    }
  }
  contents.push({ role: 'user', parts: currentParts });

  const payload = {
    systemInstruction: { parts: [{ text: systemContext }] },
    contents,
    generationConfig: { temperature: 0.7, maxOutputTokens: 4096 },
    enableWebSearch: Boolean(enableWebSearch),
    ...(availableSkills.length > 0 ? { availableSkills } : {}),
  };

  // Prefer server-side background execution so reload never aborts the request
  const isDirectClientKey = !usingDeepSeek && activeApiKey !== '__server_managed__' && activeApiKey.startsWith('AIza');
  if (!isDirectClientKey && workspaceId && userId) {
    const startRes = await callAiJobApi({
      action: 'start_chat',
      workspace_id: workspaceId,
      model: selectedModel,
      payload,
      prompt_preview: promptText,
      fallback_reply: localResponse,
    });
    if (startRes.supported && startRes.ok && startRes.data?.job?.id) {
      pollServerChatJob(startRes.data.job.id, workspaceId, userId, localResponse, matchedSkillNames);
      return;
    }
  }

  // Fallback client-side module runner (runs across SPA navigation)
  let finalResponse = localResponse;
  let webSources: AiWebSource[] | undefined;
  let serverSkills: string[] = [];
  let tokenUsage: AiTokenUsage | undefined;
  let apiRetries = 0;
  while (apiRetries < 3) {
    try {
      const result = await callGeminiAPI(activeApiKey, payload, undefined, workspaceId);
      const generatedText = result?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (generatedText) finalResponse = generatedText;
      if (Array.isArray(result?.web_sources) && result.web_sources.length > 0) {
        webSources = result.web_sources as AiWebSource[];
      }
      if (Array.isArray(result?.used_skills)) {
        serverSkills = result.used_skills as string[];
      }
      if (result?.usage && typeof result.usage === 'object') {
        tokenUsage = result.usage as AiTokenUsage;
      } else if (result?.usageMetadata && typeof result.usageMetadata === 'object') {
        tokenUsage = {
          prompt_tokens: Number(result.usageMetadata.promptTokenCount || 0),
          completion_tokens: Number(result.usageMetadata.candidatesTokenCount || 0),
          total_tokens: Number(result.usageMetadata.totalTokenCount || 0),
          thoughts_tokens: Number(result.usageMetadata.thoughtsTokenCount || 0),
        };
      }
      break;
    } catch (apiErr: any) {
      const msg = String(apiErr?.message || '');
      if (msg.includes('429') || msg.toLowerCase().includes('quota') || msg.toLowerCase().includes('limit')) {
        apiRetries++;
        if (apiRetries < 3) {
          updateSnapshot(
            { statusMessage: `API sibuk/limit. Mencoba ulang (${apiRetries}/3) dalam 30 detik...` },
            workspaceId,
            userId
          );
          await new Promise((r) => setTimeout(r, 30000));
          continue;
        }
        finalResponse = `${localResponse}\n\n---\n⚠️ *Note: Using local template because free-tier API quota is exhausted.*`;
      } else {
        finalResponse = `${localResponse}\n\n---\n⚠️ *Note: Using local fallback (${msg || 'API unavailable'}).*`;
        break;
      }
    }
  }

  const mergedSkills = Array.from(new Set([...matchedSkillNames, ...serverSkills])).filter(Boolean);
  const aiReply: AiChatMessage = {
    id: `ai-${Date.now()}`,
    sender: 'ai',
    text: finalResponse,
    time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    ...(webSources && webSources.length > 0 ? { web_sources: webSources } : {}),
    ...(mergedSkills.length > 0 ? { used_skills: mergedSkills } : {}),
    ...(tokenUsage ? { token_usage: tokenUsage } : {}),
  };
  updateSnapshot(
    {
      messages: [...snapshot.messages, aiReply],
      isLoading: false,
      statusMessage: null,
      activeJobId: null,
    },
    workspaceId,
    userId
  );
}

export async function resumeAiChatJobIfNeeded(
  workspaceId?: string | null,
  userId?: string | null
): Promise<void> {
  if (!workspaceId || !userId || workspaceId === 'w1') return;
  ensureScopeLoaded(workspaceId, userId);

  const res = await callAiJobApi({
    action: 'active',
    workspace_id: workspaceId,
    job_type: 'chat',
  });
  if (!res.supported || !res.ok || !res.data?.job) return;

  const job = res.data.job;
  if (job.status === 'running') {
    updateSnapshot(
      {
        isLoading: true,
        activeJobId: job.id,
        statusMessage: job.status_message || 'Melanjutkan proses AI Content Assistant di latar belakang...',
      },
      workspaceId,
      userId
    );
    pollServerChatJob(job.id, workspaceId, userId, '');
  } else if (job.status === 'done' && job.reply_text) {
    const replyId = `ai-${job.id}`;
    const exists = snapshot.messages.some((m) => m.id === replyId);
    if (!exists) {
      const webSources = Array.isArray(job.web_sources) ? (job.web_sources as AiWebSource[]) : undefined;
      const usedSkills = Array.isArray(job.used_skills) ? (job.used_skills as string[]) : undefined;
      const nextMessages: AiChatMessage[] = [
        ...snapshot.messages,
        {
          id: replyId,
          sender: 'ai',
          text: job.reply_text,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          ...(webSources && webSources.length > 0 ? { web_sources: webSources } : {}),
          ...(usedSkills && usedSkills.length > 0 ? { used_skills: usedSkills } : {}),
        },
      ];
      updateSnapshot({ messages: nextMessages, isLoading: false, statusMessage: null }, workspaceId, userId);
    }
    void callAiJobApi({ action: 'clear', workspace_id: workspaceId, job_type: 'chat' });
  }
}

/** Start a fresh AI chat session while preserving existing non-empty sessions in history. */
export function startNewChatSession(workspaceId?: string | null, userId?: string | null): void {
  stopChatPolling();
  ensureScopeLoaded(workspaceId, userId);

  const nonEmptySessions = snapshot.sessions.filter((s) =>
    s.messages.some((m) => m.id !== 'welcome')
  );
  const fresh = createEmptySession();
  updateSnapshot(
    {
      sessions: [fresh, ...nonEmptySessions],
      activeSessionId: fresh.id,
      messages: fresh.messages,
      isLoading: false,
      statusMessage: null,
      activeJobId: null,
    },
    workspaceId,
    userId
  );
}

/** Switch to a saved chat session from history. */
export function switchChatSession(
  sessionId: string,
  workspaceId?: string | null,
  userId?: string | null
): void {
  stopChatPolling();
  ensureScopeLoaded(workspaceId, userId);
  const target = snapshot.sessions.find((s) => s.id === sessionId);
  if (!target) return;
  updateSnapshot(
    {
      activeSessionId: target.id,
      messages: target.messages,
      isLoading: false,
      statusMessage: null,
      activeJobId: null,
    },
    workspaceId,
    userId
  );
}

/** Pin or unpin a saved chat session so important threads stay at the top. */
export function togglePinChatSession(
  sessionId: string,
  workspaceId?: string | null,
  userId?: string | null
): void {
  ensureScopeLoaded(workspaceId, userId);
  const nextSessions = snapshot.sessions.map((s) =>
    s.id === sessionId ? { ...s, pinned: !s.pinned } : s
  );
  updateSnapshot({ sessions: nextSessions }, workspaceId, userId);
}

/** Rename a saved chat session explicitly without overwriting on subsequent turns. */
export function renameChatSession(
  sessionId: string,
  newTitle: string,
  workspaceId?: string | null,
  userId?: string | null
): void {
  const cleaned = newTitle.replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!cleaned) return;
  ensureScopeLoaded(workspaceId, userId);
  const nextSessions = snapshot.sessions.map((s) =>
    s.id === sessionId ? { ...s, title: cleaned, customTitle: true } : s
  );
  updateSnapshot({ sessions: nextSessions }, workspaceId, userId);
}

/** Delete a single message from the active conversation thread. */
export function deleteChatMessage(
  messageId: string,
  workspaceId?: string | null,
  userId?: string | null
): void {
  ensureScopeLoaded(workspaceId, userId);
  const remaining = snapshot.messages.filter((m) => m.id !== messageId);
  const nextMessages = remaining.length > 0 ? remaining : [WELCOME_MESSAGE()];
  updateSnapshot({ messages: nextMessages }, workspaceId, userId);
}

/** Persist approval/rejection/result states of proposed workspace actions on an AI message. */
export function updateChatMessageActionStates(
  messageId: string,
  actionStates: NonNullable<AiChatMessage['action_states']>,
  workspaceId?: string | null,
  userId?: string | null
): void {
  ensureScopeLoaded(workspaceId, userId);
  const nextMessages = snapshot.messages.map((m) =>
    m.id === messageId
      ? {
          ...m,
          action_states: {
            ...(m.action_states || {}),
            ...actionStates,
          },
        }
      : m
  );
  updateSnapshot({ messages: nextMessages }, workspaceId, userId);
}

/** Delete one or more specific chat sessions by ID. */
export function deleteChatSessions(
  sessionIds: string[],
  workspaceId?: string | null,
  userId?: string | null
): void {
  ensureScopeLoaded(workspaceId, userId);
  const removeSet = new Set(sessionIds);
  const remaining = snapshot.sessions.filter((s) => !removeSet.has(s.id));

  if (remaining.length === 0) {
    clearAiChatHistory(workspaceId, userId);
    return;
  }

  const nextActive = removeSet.has(snapshot.activeSessionId)
    ? remaining[0]
    : remaining.find((s) => s.id === snapshot.activeSessionId) || remaining[0];

  updateSnapshot(
    {
      sessions: remaining,
      activeSessionId: nextActive.id,
      messages: nextActive.messages,
      isLoading: false,
      statusMessage: null,
      activeJobId: null,
    },
    workspaceId,
    userId
  );
}

/** Clear messages only inside the currently open chat thread (keeps other history threads). */
export function clearActiveChatThread(workspaceId?: string | null, userId?: string | null): void {
  stopChatPolling();
  if (workspaceId && userId) {
    void callAiJobApi({ action: 'clear', workspace_id: workspaceId, job_type: 'chat' });
  }
  updateSnapshot(
    { messages: [WELCOME_MESSAGE()], isLoading: false, statusMessage: null, activeJobId: null },
    workspaceId,
    userId
  );
}

/** Clear ALL saved AI chat history sessions for the active workspace and user. */
export function clearAiChatHistory(workspaceId?: string | null, userId?: string | null): void {
  stopChatPolling();
  if (workspaceId && userId) {
    void callAiJobApi({ action: 'clear', workspace_id: workspaceId, job_type: 'chat' });
  }
  const fresh = createEmptySession();
  updateSnapshot(
    {
      sessions: [fresh],
      activeSessionId: fresh.id,
      messages: fresh.messages,
      isLoading: false,
      statusMessage: null,
      activeJobId: null,
    },
    workspaceId,
    userId
  );
}

export function appendLocalAiChatMessage(
  message: AiChatMessage,
  workspaceId?: string | null,
  userId?: string | null
): void {
  ensureScopeLoaded(workspaceId, userId);
  updateSnapshot({ messages: [...snapshot.messages, message] }, workspaceId, userId);
}

export function useAiChatRunner(workspaceId?: string | null, userId?: string | null): AiChatSnapshot {
  ensureScopeLoaded(workspaceId, userId);
  const [state, setState] = useState<AiChatSnapshot>(() => snapshot);

  useEffect(() => {
    ensureScopeLoaded(workspaceId, userId);
    setState(snapshot);
    const fn = (next: AiChatSnapshot) => setState(next);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, [workspaceId, userId]);

  return state;
}
