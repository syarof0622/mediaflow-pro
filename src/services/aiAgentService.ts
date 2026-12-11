import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { campaignService } from './campaignService';
import { taskService } from './taskService';
import { sectionService } from './sectionService';
import { goalService } from './goalService';
import { subtaskService } from './subtaskService';
import { Task } from '../types';
import { useAuthStore } from '../store/authStore';

export interface AIAgentRun {
  id: string;
  workspace_id: string;
  user_id?: string;
  agent_type: string;
  prompt: string;
  context: Record<string, any>;
  generated_plan: Record<string, any>;
  status: 'draft' | 'previewed' | 'confirmed' | 'executed' | 'failed' | 'cancelled';
  error_message?: string;
  created_entities: Record<string, any>;
  created_at?: string;
  updated_at?: string;
}

export interface AIAgentAction {
  id: string;
  workspace_id: string;
  run_id: string;
  user_id?: string;
  action_type: string;
  entity_type?: string;
  entity_id?: string;
  payload: Record<string, any>;
  status: 'pending' | 'success' | 'failed';
  error_message?: string;
  created_at?: string;
}

export interface BrainstormingBlueprintItem {
  title: string;
  description: string;
  featureRef?: string;
}

export interface BrainstormingBlueprintSection {
  title: string;
  summary: string;
  featureRef?: string;
  items: BrainstormingBlueprintItem[];
}

export interface BrainstormingBlueprint {
  title: string;
  description: string;
  layout: 'columns' | 'radial' | 'swimlane';
  sections: BrainstormingBlueprintSection[];
}

const mockAgentRuns: AIAgentRun[] = [];
const mockAgentActions: AIAgentAction[] = [];

export interface AIModelOption {
  id: string;
  label: string;
  provider: 'gemini' | 'deepseek';
  tier: string;
  description: string;
}

export const AI_MODEL_CATALOG: AIModelOption[] = [
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    provider: 'gemini',
    tier: 'Free Tier',
    description: 'Latest Gemini 4 model for coding, agent workflows & thinking (1M context)',
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite',
    provider: 'gemini',
    tier: 'Free Tier',
    description: 'Recommended for low latency and high cost efficiency',
  },
  {
    id: 'gemini-3.8-flash',
    label: 'Gemini 3.8 Flash',
    provider: 'gemini',
    tier: 'Free Tier',
    description: 'Fast 3.x model for reasoning and general creative workflows',
  },
  {
    id: 'gemini-3.6-flash',
    label: 'Gemini 3.6 Flash',
    provider: 'gemini',
    tier: 'Free Tier',
    description: 'Fast 3.x general-purpose model',
  },
  {
    id: 'gemini-3.1-flash-lite',
    label: 'Gemini 3.1 Flash-Lite',
    provider: 'gemini',
    tier: 'Free Tier',
    description: 'Lightweight model for classification, extraction & high volume',
  },
  {
    id: 'gemini-2.5-flash-lite',
    label: 'Gemini 2.5 Flash-Lite',
    provider: 'gemini',
    tier: 'Free Tier',
    description: 'Lightweight model for existing projects and fast tasks',
  },
  {
    id: 'gemma-4',
    label: 'Gemma 4',
    provider: 'gemini',
    tier: 'Free Tier',
    description: 'Google open-weight model accessible with free Gemini API key',
  },
  {
    id: 'deepseek-flash',
    label: 'DeepSeek V4.1 Flash',
    provider: 'deepseek',
    tier: 'DeepSeek',
    description: 'Latest DeepSeek-V4.1-Flash flagship with 1M context for fast drafting & planning',
  },
  {
    id: 'deepseek-v4-pro',
    label: 'DeepSeek V4 Pro',
    provider: 'deepseek',
    tier: 'DeepSeek',
    description: 'High-performance DeepSeek-V4-Pro reasoning model with 1M context',
  },
];

export const DEFAULT_AI_MODEL = 'gemini-4-hydrogen';

const LEGACY_DEEPSEEK_MODEL_MAP: Record<string, string> = {
  'deepseek-chat': 'deepseek-flash',
  'deepseek-v4-flash': 'deepseek-flash',
  'deepseek-reasoner': 'deepseek-v4-pro',
};

export const normalizeAiModelId = (modelId?: string | null): string => {
  if (!modelId) return DEFAULT_AI_MODEL;
  const trimmed = modelId.trim();
  const mapped = LEGACY_DEEPSEEK_MODEL_MAP[trimmed.toLowerCase()];
  return mapped || trimmed;
};

export const isDeepSeekModel = (modelId?: string | null): boolean =>
  typeof modelId === 'string' && modelId.toLowerCase().startsWith('deepseek-');

const AI_MODEL_STORAGE_PREFIX = 'mfp:ai_model:';
export const AI_MODEL_CHANGED_EVENT = 'mfp:ai-model-changed';

export const getSelectedAiModel = (workspaceId?: string | null): string => {
  const activeWsId = workspaceId || useAuthStore.getState().workspace?.id || 'default';
  try {
    const saved = localStorage.getItem(`${AI_MODEL_STORAGE_PREFIX}${activeWsId}`);
    if (saved) {
      const normalized = normalizeAiModelId(saved);
      if (AI_MODEL_CATALOG.some((m) => m.id === normalized)) {
        if (normalized !== saved) {
          localStorage.setItem(`${AI_MODEL_STORAGE_PREFIX}${activeWsId}`, normalized);
        }
        return normalized;
      }
    }
  } catch {
    // ignore storage access errors
  }
  return DEFAULT_AI_MODEL;
};

export const setSelectedAiModel = (modelId: string, workspaceId?: string | null): void => {
  const normalized = normalizeAiModelId(modelId);
  if (!AI_MODEL_CATALOG.some((m) => m.id === normalized)) return;
  const activeWsId = workspaceId || useAuthStore.getState().workspace?.id || 'default';
  try {
    localStorage.setItem(`${AI_MODEL_STORAGE_PREFIX}${activeWsId}`, normalized);
  } catch {
    // ignore storage access errors
  }
  try {
    window.dispatchEvent(new CustomEvent(AI_MODEL_CHANGED_EVENT, { detail: { workspaceId: activeWsId, modelId: normalized } }));
  } catch {
    // ignore non-browser environments
  }
};

export let lastUsedAiModel: string | null = null;

const GEMINI_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash-lite',
  'gemma-4',
  'gemini-2.5-flash',
  'gemini-2.5-pro',
];

const DEEPSEEK_MODELS = [
  'deepseek-flash',
  'deepseek-v4-pro',
];

export const BRAINSTORM_FEATURE_CATALOG = [
  { id: 'dashboard', label: 'Media Dashboard' },
  { id: 'tasks', label: 'My Assignments' },
  { id: 'projects', label: 'Campaigns' },
  { id: 'reports', label: 'Media Reports' },
  { id: 'brainstorming', label: 'Brainstorming' },
  { id: 'chat', label: 'Team Chat' },
  { id: 'ai_assistant', label: 'AI Assistant' },
  { id: 'settings', label: 'Settings' },
  { id: 'workspace_admin', label: 'Workspace Admin' },
  { id: 'workload', label: 'Team Capacity' },
  { id: 'goals', label: 'Publication Goals' },
  { id: 'templates', label: 'Content Templates' },
  { id: 'automations', label: 'Workflow Automation' },
  { id: 'forms', label: 'Creative Requests' },
  { id: 'media_programs', label: 'Media Programs' },
  { id: 'inbox', label: 'Review Inbox' },
];

function extractJsonBlock(raw: string): string {
  const cleanText = raw.trim();
  const match = cleanText.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (match) return match[1].trim();

  const firstBrace = cleanText.indexOf('{');
  const firstBracket = cleanText.indexOf('[');
  const start = (firstBrace !== -1 && firstBracket !== -1) ? Math.min(firstBrace, firstBracket) : Math.max(firstBrace, firstBracket);
  if (start !== -1) return cleanText.substring(start);
  return cleanText;
}

function parseJsonWithRecovery<T>(raw: string): T {
  const cleaned = extractJsonBlock(raw);
  const fixAndParseJSON = (jsonStr: string) => {
    let inString = false;
    let escapeNext = false;
    let res = '';
    const stack: string[] = [];

    for (let i = 0; i < jsonStr.length; i++) {
      const char = jsonStr[i];
      if (escapeNext) { res += char; escapeNext = false; continue; }
      if (char === '\\') { res += char; escapeNext = true; continue; }
      if (char === '"') { inString = !inString; res += char; continue; }

      if (!inString) {
        if (char === '{') stack.push('}');
        else if (char === '[') stack.push(']');
        else if (char === '}' || char === ']') stack.pop();
      }

      if (inString) {
        if (char === '\n') res += '\\n';
        else if (char === '\r') continue;
        else if (char === '\t') res += '\\t';
        else if (char.charCodeAt(0) < 32) continue;
        else res += char;
      } else {
        res += char;
      }
    }

    if (inString) res += '"';
    res = res.replace(/,\s*$/, '');
    while (stack.length > 0) {
      res += stack.pop();
    }
    res = res.replace(/,\s*([\]}])/g, '$1');
    return JSON.parse(res);
  };

  return fixAndParseJSON(cleaned);
}

async function callAiProxy(
  model: string,
  operation: 'generateContent' | 'predict',
  payload: Record<string, any>,
  explicitWorkspaceId?: string | null
) {
  if (!isSupabaseConfigured || !supabase) throw new Error('AI proxy requires a configured Supabase session');
  const workspaceId = explicitWorkspaceId || useAuthStore.getState().workspace?.id;
  const { data: { session } } = await supabase.auth.getSession();
  if (!workspaceId || !session?.access_token) throw new Error('Please sign in and select a workspace before using AI');

  let response: Response;
  try {
    response = await fetch('/api/ai-proxy.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ workspace_id: workspaceId, model, operation, payload }),
    });
  } catch (networkErr: any) {
    throw new Error(`AI proxy network error: ${networkErr?.message || 'Server unreachable'}`);
  }

  const contentType = response.headers.get('content-type') || '';
  const rawResponse = await response.text();

  if (/^\s*</.test(rawResponse) || !contentType.includes('json')) {
    throw new Error(`AI proxy terhalang proteksi server / WAF (HTTP ${response.status} non-JSON). Pastikan endpoint /api/* di-whitelist pada Cloudflare WAF.`);
  }

  let data: any = null;
  try {
    data = rawResponse ? JSON.parse(rawResponse) : null;
  } catch {
    throw new Error('AI proxy returned invalid JSON.');
  }

  if (!response.ok) throw new Error(data?.error?.message || data?.error || `HTTP ${response.status}`);
  if (!data || typeof data !== 'object') throw new Error('AI proxy mengembalikan respons kosong.');
  if (data.error) throw new Error(data.error?.message || String(data.error));
  return data;
}

export const callGeminiAPI = async (
  activeApiKey: string,
  payload: any,
  preferredModels?: string[],
  explicitWorkspaceId?: string | null
) => {
  const selectedModel = getSelectedAiModel(explicitWorkspaceId);
  const usingDeepSeek = isDeepSeekModel(selectedModel);

  if (!usingDeepSeek && (!activeApiKey || activeApiKey.length < 10)) {
    throw new Error('AI key is not configured');
  }

  let lastError: Error | null = null;
  let modelsToTry: string[];
  if (usingDeepSeek) {
    modelsToTry = Array.from(new Set([selectedModel, ...DEEPSEEK_MODELS]));
  } else {
    const baseList = preferredModels && preferredModels.length > 0 ? preferredModels : GEMINI_MODELS;
    modelsToTry = Array.from(new Set([selectedModel, ...baseList, ...GEMINI_MODELS]));
  }

  const isDirectClientKey = !usingDeepSeek && activeApiKey !== '__server_managed__' && activeApiKey.startsWith('AIza');

  for (const model of modelsToTry) {
    try {
      let data: any;
      let effectivePayload = payload;
      if (model.toLowerCase().startsWith('gemma-') && payload?.systemInstruction) {
        const sysText = (payload.systemInstruction.parts || [])
          .map((p: any) => p?.text || '')
          .filter(Boolean)
          .join('\n');
        const clonedContents = Array.isArray(payload.contents)
          ? payload.contents.map((c: any, idx: number) =>
              idx === 0 && sysText
                ? { ...c, parts: [{ text: `${sysText}\n\n` }, ...(c.parts || [])] }
                : c
            )
          : payload.contents;
        const { systemInstruction: _si, ...restPayload } = payload;
        const nextGenCfg = restPayload.generationConfig ? { ...restPayload.generationConfig } : undefined;
        if (nextGenCfg && 'responseMimeType' in nextGenCfg) delete nextGenCfg.responseMimeType;
        effectivePayload = { ...restPayload, contents: clonedContents, ...(nextGenCfg ? { generationConfig: nextGenCfg } : {}) };
      }

      if (isDirectClientKey) {
        // Direct call to Google Gemini REST API (strip custom proxy-only flags)
        const { enableWebSearch: wantDirectSearch, availableSkills: _skills, ...directBody } = effectivePayload || {};
        if (
          wantDirectSearch &&
          !model.toLowerCase().startsWith('gemma-') &&
          directBody?.generationConfig?.responseMimeType !== 'application/json' &&
          !directBody.tools
        ) {
          directBody.tools = [{ google_search: {} }];
        }
        const directUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(activeApiKey)}`;
        const res = await Promise.race([
          fetch(directUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(directBody),
          }),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Direct AI timeout after 60s')), 60000))
        ]);
        data = await res.json();
        if (!res.ok) throw new Error(data?.error?.message || `Direct Gemini API error: HTTP ${res.status}`);
        const groundingChunks = data?.candidates?.[0]?.groundingMetadata?.groundingChunks;
        if (Array.isArray(groundingChunks) && groundingChunks.length > 0) {
          data.web_sources = groundingChunks
            .map((c: any) => c?.web)
            .filter((w: any) => w?.uri)
            .slice(0, 8)
            .map((w: any) => ({ title: w.title || w.uri, url: w.uri, source: 'Google Search' }));
        }
      } else {
        // Use server-side proxy (supports both Gemini/Gemma and DeepSeek + server web browsing tools)
        try {
          data = await Promise.race([
            callAiProxy(model, 'generateContent', effectivePayload, explicitWorkspaceId),
            new Promise<never>((_, reject) => setTimeout(() => reject(new Error('High demand (timeout after 90s)')), 90000))
          ]);
        } catch (proxyError: any) {
          // If proxy fails and user provided a direct Gemini API key, attempt direct fallback
          if (!isDeepSeekModel(model) && activeApiKey !== '__server_managed__' && activeApiKey.length > 20) {
            console.warn('AI proxy failed, falling back to direct Gemini API call...', proxyError);
            const { enableWebSearch: _ws, availableSkills: _sk, ...directFallbackBody } = effectivePayload || {};
            const directUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(activeApiKey)}`;
            const res = await fetch(directUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(directFallbackBody),
            });
            data = await res.json();
            if (!res.ok) throw proxyError;
          } else {
            throw proxyError;
          }
        }
      }

      const contentParts = data?.candidates?.[0]?.content?.parts;
      if (!Array.isArray(contentParts) || contentParts.length === 0) {
        const blockReason = data?.promptFeedback?.blockReason;
        if (blockReason) throw new Error(`AI response blocked: ${blockReason}`);
        throw new Error(`AI model ${model} returned no content`);
      }
      lastUsedAiModel = model;
      return data;
    } catch (error: any) {
      lastError = error instanceof Error ? error : new Error(String(error));
      const message = lastError.message.toLowerCase();
      const canTryNextModel = ['not found', 'overloaded', 'high demand', 'limit', 'rate', 'unavailable', 'returned no content', 'internal', 'waf', 'proteksi'].some(reason => message.includes(reason));
      if (!canTryNextModel || message.includes('blocked')) throw lastError;
    }
  }
  throw lastError || new Error('All AI models failed');
};

export const aiAgentService = {
  /**
   * Generates an image using Gemini Imagen 3 model.
   * Returns a base64 data URI of the generated image.
   */
  generateImage: async (prompt: string, apiKey: string = ''): Promise<string> => {
    const activeApiKey = apiKey;
    
    if (!activeApiKey || activeApiKey === 'MY_GEMINI_API_KEY' || activeApiKey.length < 10) {
      throw new Error("Gemini API key not found or invalid. Please add your API key in AI settings.");
    }
    
    const IMAGEN_MODELS = [
      'imagen-4.0-fast-generate',
      'imagen-4.0-generate',
      'imagen-4.0-ultra-generate',
      'imagen-3.0-generate-001'
    ];

    const MULTIMODAL_MODELS = [
      'gemini-2.5-flash',
      'gemini-2.0-flash-exp-image-generation',
      'gemini-3.1-flash-image'
    ];

    let lastError: Error | null = null;

    // 1. Try Imagen models via the server-side proxy.
    for (const model of IMAGEN_MODELS) {
        try {
          const data = await callAiProxy(model, 'predict', {
              instances: [{ prompt: prompt }],
              parameters: { sampleCount: 1, aspectRatio: "16:9" }
          });
          
          const base64Image = data?.predictions?.[0]?.bytesBase64Encoded;
          if (base64Image) return `data:image/jpeg;base64,${base64Image}`;
        } catch (err: any) {
          lastError = err;
        }
      }

    // 2. Try multimodal Gemini models via the same proxy.
    for (const model of MULTIMODAL_MODELS) {
        try {
          const data = await callAiProxy(model, 'generateContent', {
              contents: [{
                role: "user",
                parts: [{ text: prompt }]
              }],
              generationConfig: {
                responseModalities: ["IMAGE"]
              }
          });
          
          const base64Image = data?.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
          if (base64Image) return `data:image/jpeg;base64,${base64Image}`;
        } catch (err: any) {
          lastError = err;
        }
    }

    if (lastError) {
      const errMsg = lastError.message || '';
      if (errMsg.toLowerCase().includes('quota') || errMsg.toLowerCase().includes('limit') || errMsg.toLowerCase().includes('timeout')) {
        throw new Error("Only premium API services can generate images. The token is not available for free tier accounts.");
      }
      throw lastError;
    }
    
    throw new Error("All image generation models failed or are not available in your account.");
  },

  /**
   * Transcribes recorded speech audio via Gemini Proxy (used as fallback when Web Speech API is unavailable).
   */
  transcribeAudio: async (
    audioBase64: string,
    mimeType: string,
    explicitWorkspaceId?: string | null
  ): Promise<string> => {
    const cleanBase64 = audioBase64.replace(/^data:[^;]+;base64,/, '').trim();
    if (!cleanBase64) {
      throw new Error('Audio recording is empty.');
    }
    const audioModels = ['gemini-2.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.8-flash'];
    const payload = {
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: 'Transcribe the spoken speech in this audio verbatim in its original language (Indonesian, English, or mixed) with natural punctuation. Return ONLY the transcribed text without quotes, labels, timestamps, or commentary. If the audio is silent or unintelligible, return an empty string.',
            },
            {
              inlineData: {
                mimeType: mimeType || 'audio/webm',
                data: cleanBase64,
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 2048,
      },
    };

    let lastError: Error | null = null;
    for (const model of audioModels) {
      try {
        const data = await Promise.race([
          callAiProxy(model, 'generateContent', payload, explicitWorkspaceId),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('Audio transcription timeout after 45s')), 45000)
          ),
        ]);
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (typeof text === 'string') {
          return text.trim();
        }
      } catch (err: any) {
        lastError = err instanceof Error ? err : new Error(String(err));
        const msg = lastError.message.toLowerCase();
        if (msg.includes('not stored') || msg.includes('not configured') || msg.includes('unauthorized')) {
          throw lastError;
        }
      }
    }
    throw lastError || new Error('Failed to transcribe audio via Gemini.');
  },

  /**
   * Improves or rewrites the provided text using the Gemini API.
   */
  improveText: async (text: string, prompt: string, apiKey: string = ''): Promise<string> => {
    const activeApiKey = apiKey;
    
    if (!isDeepSeekModel(getSelectedAiModel()) && (!activeApiKey || activeApiKey === 'MY_GEMINI_API_KEY' || activeApiKey.length < 10)) {
      throw new Error("AI API key not found or invalid. Please connect Gemini or DeepSeek in Settings > Integrations.");
    }
    
    const systemPrompt = `You are a helpful AI assistant in a project management app. 
Your task is to rewrite, expand, or improve the provided text based on the user's instructions.
Output ONLY the final rewritten text. Use Markdown for formatting. Do not wrap in backticks or add introductory sentences.
IMPORTANT: You MUST respond in the EXACT SAME LANGUAGE as the user's input/prompt. If the user writes in Indonesian, the entire output MUST be in Indonesian. If the user writes in English, the output MUST be in English.`;

    const userContent = `Original Text:\n${text}\n\nInstructions:\n${prompt}`;

    try {
      const data = await callGeminiAPI(activeApiKey, {
        contents: [{ parts: [{ text: `${systemPrompt}\n\n${userContent}` }] }]
      });

      const resultText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      
      if (!resultText) {
        throw new Error("Invalid response format from Gemini API");
      }

      return resultText.trim();
    } catch (err: any) {
      console.error("Gemini API Error:", err);
      throw new Error(err.message || 'Failed to improve text');
    }
  },

  /**
   * Generates a list of subtasks based on task description and context.
   */
  generateSubtasksForTask: async (title: string, description: string, comments: string, apiKey: string = ''): Promise<string[]> => {
    const activeApiKey = apiKey;
    
    if (!isDeepSeekModel(getSelectedAiModel()) && (!activeApiKey || activeApiKey === 'MY_GEMINI_API_KEY' || activeApiKey.length < 10)) {
      throw new Error("AI API key not found or invalid. Please connect Gemini or DeepSeek in Settings > Integrations.");
    }
    
    const systemPrompt = `You are an expert project manager. Break down the following task into 3-6 actionable subtasks.
Consider the task description and any comments to determine the next logical steps.
Output ONLY a valid JSON array of strings, where each string is a concise subtask title.
Example: ["Draft initial wireframes", "Review with client", "Finalize design"]
IMPORTANT: You MUST respond in the EXACT SAME LANGUAGE as the user's input/prompt. If the user writes in Indonesian, the output MUST be in Indonesian. If the user writes in English, the output MUST be in English.`;

    const userContent = `Task Title: ${title}\n\nDescription:\n${description}\n\nComments/Discussion:\n${comments}`;

    try {
      const data = await callGeminiAPI(activeApiKey, {
        contents: [{ parts: [{ text: `${systemPrompt}\n\n${userContent}` }] }]
      });

      const resultText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      
      if (!resultText) throw new Error("Invalid response format from Gemini API");

      try {
         const cleaned = resultText.replace(/```json/g, '').replace(/```/g, '').trim();
         const parsed = JSON.parse(cleaned);
         if (Array.isArray(parsed)) return parsed;
         throw new Error();
      } catch (e) {
         throw new Error("Failed to parse AI subtasks response");
      }
    } catch (err: any) {
      console.error("Gemini API Error:", err);
      throw new Error(err.message || 'Failed to generate subtasks');
    }
  },

  /**
   * Generates a Campaign Plan by calling the Gemini API and parsing the JSON.
   */
  generateCampaignPlan: async (prompt: string, context: any, apiKey: string, knowledgeFiles: any[] = []): Promise<any> => {
    const activeApiKey = apiKey;
    
    if (!isDeepSeekModel(getSelectedAiModel()) && (!activeApiKey || activeApiKey === 'MY_GEMINI_API_KEY' || activeApiKey.length < 10)) {
      throw new Error("AI API key not found or invalid. Please connect Gemini or DeepSeek in Settings > Integrations.");
    }

    const systemPrompt = `You are a super-powered Media Workflow Assistant. 
Your goal is to build a highly detailed, comprehensive, and actionable campaign structure based on the user's prompt. 
IMPORTANT INSTRUCTION ABOUT LANGUAGE: You MUST generate all content (titles, descriptions, scripts, agendas, etc) in the EXACT SAME LANGUAGE as the user's prompt. If the user prompt is in Indonesian, the content MUST be in Indonesian.
CRITICAL: DO NOT translate the JSON keys! The JSON keys (e.g., "campaign", "publication_goals", "batch_plan") MUST remain in English exactly as shown in the SCHEMA.

You are acting as Stage 1 of the generation process. You MUST NOT generate the individual tasks yet. You MUST outline the campaign structure and divide the workload into logical batches based EXACTLY on the number of tasks the user requested.
CRITICAL BATCHING RULE: Because the Task-Generator AI (Stage 2) will write extremely long drafts, you must divide the workload into small batches in "batch_plan.batches". 
- Keep a STRICT MAXIMUM of 1 to 2 tasks per batch.
- Honor the user's requested amount! If the user asks for 5 tasks, you MUST ONLY create 3 to 5 batches. Do NOT invent extra tasks.
- If the user asks for 30 tasks, create 15 to 30 batches.
- Do NOT put more than 2 tasks in a single batch, otherwise the AI will crash.

You MUST output ONLY valid JSON matching the exact schema below. Do not include markdown \`\`\`json wrappers or any other text outside the JSON.

SCHEMA:
{
  "campaign": {
    "title": "string",
    "description": "string (Long-form campaign strategy overview)",
    "objective": "string",
    "start_date": "YYYY-MM-DD",
    "end_date": "YYYY-MM-DD",
    "status": "planning",
    "visibility": "team",
    "channels": ["string"]
  },
  "publication_goals": [
    {
      "title": "string",
      "metric": "string",
      "target_value": number,
      "deadline": "YYYY-MM-DD",
      "description": "string"
    }
  ],
  "meetings": [
    {
      "title": "string",
      "agenda": "string (Detailed agenda points)",
      "start_time": "YYYY-MM-DDTHH:mm:00Z",
      "end_time": "YYYY-MM-DDTHH:mm:00Z",
      "participants_suggestion": ["string"]
    }
  ],
  "chat": {
    "create_campaign_channel": boolean,
    "initial_message": "string"
  },
  "automation_suggestions": [
    {
      "name": "string",
      "trigger_type": "string",
      "conditions": {},
      "actions": {}
    }
  ],
  "batch_plan": {
    "total_tasks_expected": number,
    "batches": [
      {
        "batch_index": number,
        "description": "string (Extremely detailed instruction for the Task-Generator AI on what exact tasks to generate in this specific batch. e.g. 'Generate 15 detailed tasks for Day 1 to Day 5, focusing on introduction and awareness.')"
      }
    ]
  }
}

Context Information:
Current Date: ${new Date().toISOString()}
Workspace Context: ${JSON.stringify(context)}

Create a realistic, extremely detailed, and professional high-level plan based on the user's prompt. Ensure JSON is strictly valid.`;

    try {
      const knowledgeParts = knowledgeFiles.flatMap((f: any) => {
        const parts: any[] = [];
        if (f?.text && typeof f.text === 'string' && f.text.trim()) {
          parts.push({ text: `--- FILE: ${f.name || 'attachment'} ---\n${f.text.slice(0, 25000)}` });
        } else if (f?.data && f?.mimeType) {
          parts.push({ inlineData: { mimeType: f.mimeType, data: f.data } });
        }
        return parts;
      });
      const data = await callGeminiAPI(activeApiKey, {
        contents: [
          {
            role: 'user',
            parts: [
              { text: systemPrompt },
              { text: prompt },
              ...(knowledgeParts.length > 0 ? [{ text: `ATTACHED KNOWLEDGE BASE DOCUMENTS:\nRead the following attached documents and use them as your primary source of truth for guidelines, brand voice, and context:\n` }] : []),
              ...knowledgeParts
            ]
          }
        ],
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens: 8192,
          responseMimeType: "application/json"
        }
      }, ['gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-2.5-flash-lite']);
      let generatedText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    
    if (!generatedText) {
      throw new Error("AI did not return any content.");
    }

    // Clean up potential markdown wrappers
    let cleanText = generatedText.trim();
    const match = cleanText.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (match) {
      cleanText = match[1].trim();
    } else {
      const firstBrace = cleanText.indexOf('{');
      const lastBrace = cleanText.lastIndexOf('}');
      if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
         cleanText = cleanText.substring(firstBrace, lastBrace + 1);
      }
    }

    // Robust JSON Parser with Auto-Closer (same as Stage 2)
    const fixAndParseJSON = (jsonStr: string) => {
      let inString = false;
      let escapeNext = false;
      let res = '';
      const stack: string[] = [];
      
      for (let i = 0; i < jsonStr.length; i++) {
        const char = jsonStr[i];
        if (escapeNext) { res += char; escapeNext = false; continue; }
        if (char === '\\') { res += char; escapeNext = true; continue; }
        if (char === '"') { inString = !inString; res += char; continue; }
        
        if (!inString) {
          if (char === '{') stack.push('}');
          else if (char === '[') stack.push(']');
          else if (char === '}' || char === ']') stack.pop();
        }
        
        if (inString && (char === '\n' || char === '\r')) {
          res += (char === '\n' ? '\\n' : '');
        } else {
          res += char;
        }
      }
      
      // Auto-close truncated JSON
      if (inString) res += '"';
      res = res.replace(/,\s*$/, '');
      while (stack.length > 0) {
        res += stack.pop();
      }
      res = res.replace(/,\s*([\]}])/g, '$1');
      
      return JSON.parse(res);
    };

    try {
      const plan = fixAndParseJSON(cleanText);
      if (!plan || typeof plan !== 'object' || !plan.campaign || typeof plan.campaign !== 'object') {
        throw new Error('Campaign object is missing');
      }
      if (!plan.campaign.title && !plan.campaign.name) {
        throw new Error('Campaign title is missing');
      }
      plan.campaign.title = plan.campaign.title || plan.campaign.name;
      plan.publication_goals = Array.isArray(plan.publication_goals) ? plan.publication_goals : [];
      plan.meetings = Array.isArray(plan.meetings) ? plan.meetings : [];
      plan.automations = Array.isArray(plan.automations) ? plan.automations : [];
      plan.batch_plan = plan.batch_plan && typeof plan.batch_plan === 'object' ? plan.batch_plan : { batches: [] };
      plan.batch_plan.batches = Array.isArray(plan.batch_plan.batches) ? plan.batch_plan.batches : [];
      return plan;
    } catch (e: any) {
      console.error("Invalid JSON from AI:", generatedText, e);
      throw new Error(`AI returned invalid JSON format. Make sure your prompt does not produce too much output, which gets truncated.`);
    }
    } catch (err: any) {
      throw err;
    }
  },

  /**
   * Generate a Figma-like brainstorming blueprint that maps app features into
   * a clean board structure with sections and connected ideas.
   */
  generateBrainstormBlueprint: async (
    prompt: string,
    context: {
      workspace_name?: string;
      board_name?: string;
      board_description?: string;
      existing_nodes?: string[];
      current_features?: Array<{ id: string; label: string }>;
    },
    apiKey: string,
    layout: 'columns' | 'radial' | 'swimlane' = 'columns'
  ): Promise<BrainstormingBlueprint> => {
    const activeApiKey = apiKey;

    if (!isDeepSeekModel(getSelectedAiModel()) && (!activeApiKey || activeApiKey === 'MY_GEMINI_API_KEY' || activeApiKey.length < 10)) {
      throw new Error("AI API key not found or invalid. Please connect Gemini or DeepSeek in Settings > Integrations.");
    }

    const featureCatalog = context.current_features && context.current_features.length > 0
      ? context.current_features
      : BRAINSTORM_FEATURE_CATALOG;

    const systemPrompt = `You are a senior product designer creating a clean, Figma-like brainstorming board for a media operations app.
Your job is to turn the user's prompt into a structured board blueprint that feels polished, practical, and easy to export.
Use only the app feature catalog provided below. Do not invent unrelated modules.

Design rules:
- Keep titles short, clear, and professional.
- Group ideas into 4 to 6 sections.
- Each section should contain 3 to 5 actionable items.
- The board should focus on existing app capabilities such as dashboard, tasks, campaigns, reports, chat, AI assistant, settings, and admin tools.
- Output in the same language as the user's prompt.
- Use plain, common names that a product team would actually use.
- Keep the layout clean and balanced, like a FigJam/Figma brainstorming board.

Output ONLY valid JSON matching the exact schema below. No markdown fences, no commentary.

SCHEMA:
{
  "title": "string",
  "description": "string",
  "layout": "columns | radial | swimlane",
  "sections": [
    {
      "title": "string",
      "summary": "string",
      "featureRef": "string (optional)",
      "items": [
        {
          "title": "string",
          "description": "string",
          "featureRef": "string (optional)"
        }
      ]
    }
  ]
}

Feature Catalog:
${JSON.stringify(featureCatalog)}

Workspace Context:
${JSON.stringify(context)}

User Prompt:
${prompt}

Return a blueprint that can be directly turned into a visual board.`;

    const data = await callGeminiAPI(activeApiKey, {
      contents: [
        {
          role: 'user',
          parts: [{ text: systemPrompt }],
        }
      ],
      generationConfig: {
        temperature: 0.65,
        maxOutputTokens: 4096,
        responseMimeType: 'application/json',
      }
    }, ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-2.5-flash-lite']);

    const generatedText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!generatedText) {
      throw new Error('AI did not return any content for brainstorming blueprint.');
    }

    try {
      const parsed = parseJsonWithRecovery<BrainstormingBlueprint>(generatedText);

      const layoutValue = ['columns', 'radial', 'swimlane'].includes(parsed.layout as string)
        ? parsed.layout
        : layout;

      const sections = Array.isArray(parsed.sections)
        ? parsed.sections
            .filter(section => section && typeof section === 'object' && typeof section.title === 'string')
            .map(section => ({
              title: String(section.title).trim(),
              summary: String(section.summary || '').trim(),
              featureRef: typeof section.featureRef === 'string' ? section.featureRef : undefined,
              items: Array.isArray(section.items)
                ? section.items
                    .filter((item: any) => item && typeof item === 'object' && typeof item.title === 'string')
                    .slice(0, 5)
                    .map((item: any) => ({
                      title: String(item.title).trim(),
                      description: String(item.description || '').trim(),
                      featureRef: typeof item.featureRef === 'string' ? item.featureRef : undefined,
                    }))
                : [],
            }))
            .slice(0, 6)
        : [];

      if (sections.length === 0) {
        throw new Error('AI returned an empty brainstorm structure.');
      }

      return {
        title: parsed.title?.trim() || context.board_name || 'AI Brainstorm Board',
        description: parsed.description?.trim() || 'Structured brainstorm generated by AI.',
        layout: layoutValue,
        sections,
      };
    } catch (error) {
      console.error('Invalid JSON from brainstorming AI:', generatedText, error);
      throw new Error('AI returned invalid JSON for brainstorming board.');
    }
  },

  /**
   * Stage 2: Generate a specific batch of tasks based on the instruction
   */
  generateTaskBatch: async (campaignContext: any, batchInstruction: string, promptLanguage: string, apiKey: string, previousTasksContext: string = '', knowledgeFiles: any[] = [], detailLevel: 'short' | 'detailed' = 'detailed'): Promise<any> => {
    const activeApiKey = apiKey;
    
    if (!isDeepSeekModel(getSelectedAiModel()) && (!activeApiKey || activeApiKey === 'MY_GEMINI_API_KEY' || activeApiKey.length < 10)) {
      throw new Error("AI API key not found or invalid.");
    }

    const detailInstruction = detailLevel === 'detailed' 
      ? `CRITICAL: For every task and subtask, you MUST act as a content creator and strategist. Write FULL DRAFTS, scripts, step-by-step technical execution guides, and actionable ideas inside the "description" field. Use Markdown formatting (headings, bullet points, code blocks, bold text) in the description to make it highly readable. Do not hold back; write as much detailed, comprehensive content as possible for each task.`
      : `CRITICAL: Keep all task and subtask descriptions SHORT and CONCISE. Use bullet points. DO NOT write full drafts or long scripts. Summarize the core idea in 1-2 sentences.`;

    const systemPrompt = `You are a super-powered Media Workflow Assistant. 
You are acting as Stage 2 of the generation process: The Task-Generator AI.
Your ONLY job is to output a JSON array of highly detailed tasks based on the batch instruction provided.
${detailInstruction}
IMPORTANT INSTRUCTION ABOUT LANGUAGE: You MUST write the content (titles, descriptions, scripts, etc) in the same language as the Campaign Context. If it is in Indonesian, write the content in Indonesian. 
CRITICAL: DO NOT translate the JSON keys! The JSON keys (e.g., "tasks", "title", "description", "subtasks") MUST remain strictly in English. Do NOT change "tasks" to "tugas".

You MUST output ONLY valid JSON matching the exact schema below. Do not include markdown \`\`\`json wrappers or any other text outside the JSON.

SCHEMA:
{
  "tasks": [
    {
      "title": "string",
      "description": "string (EXTREMELY DETAILED: Include full drafts, scripts, specific target audience, tone of voice, visual ideas. Write in the same language as the context. Use Markdown.)",
      "status": "Idea",
      "priority": "Medium",
      "channel": "string",
      "content_type": "string",
      "due_date": "YYYY-MM-DD",
      "assignee_suggestion": "string",
      "approval_status": "not_started",
      "dependencies": [],
      "subtasks": [
        {
          "title": "string",
          "description": "string (EXTREMELY DETAILED: Actionable step-by-step guides, exact copy/text snippets needed. Write in the same language as the context. Use Markdown.)",
          "status": "Idea",
          "priority": "Medium",
          "due_date": "YYYY-MM-DD",
          "assignee_suggestion": "string"
        }
      ]
    }
  ]
}

Campaign Context:
${JSON.stringify(campaignContext)}`;

    try {
      const knowledgeParts = knowledgeFiles.flatMap((f: any) => {
        const parts: any[] = [];
        if (f?.text && typeof f.text === 'string' && f.text.trim()) {
          parts.push({ text: `--- FILE: ${f.name || 'attachment'} ---\n${f.text.slice(0, 18000)}` });
        } else if (f?.data && f?.mimeType) {
          parts.push({ inlineData: { mimeType: f.mimeType, data: f.data } });
        }
        return parts;
      });
      const data = await callGeminiAPI(activeApiKey, {
        contents: [
          {
            role: 'user',
            parts: [
              { text: systemPrompt },
              { text: `Batch Instruction:\n${batchInstruction}` },
              ...(previousTasksContext ? [{ text: `IMPORTANT: The following tasks have ALREADY been generated in previous batches. DO NOT repeat them. Seamlessly continue the campaign from where it left off. Previous task titles:\n${previousTasksContext}` }] : []),
              ...(knowledgeParts.length > 0 ? [{ text: `ATTACHED KNOWLEDGE BASE DOCUMENTS:\nEnsure all generated tasks strictly follow the guidelines, tone, and information provided in the attached documents:\n` }] : []),
              ...knowledgeParts
            ]
          }
        ],
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens: 8192,
          responseMimeType: "application/json"
        }
      }, ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-2.5-flash-lite']);
      let generatedText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    
      if (!generatedText) throw new Error("AI did not return any content for task batch.");

      // Clean up potential markdown wrappers
      let cleanText = generatedText.trim();
      const match = cleanText.match(/```(?:json)?\s*([\s\S]*?)```/);
      if (match) {
        cleanText = match[1].trim();
      } else {
        const firstBrace = cleanText.indexOf('{');
        const lastBrace = cleanText.lastIndexOf('}');
        if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
           cleanText = cleanText.substring(firstBrace, lastBrace + 1);
        }
      }

      // Robust JSON Parser with Auto-Closer for Truncation
      const fixAndParseJSON = (jsonStr: string) => {
        let inString = false;
        let escapeNext = false;
        let res = '';
        const stack: string[] = [];
        
        for (let i = 0; i < jsonStr.length; i++) {
          const char = jsonStr[i];
          if (escapeNext) { res += char; escapeNext = false; continue; }
          if (char === '\\') { res += char; escapeNext = true; continue; }
          if (char === '"') { inString = !inString; res += char; continue; }
          
          if (!inString) {
            if (char === '{') stack.push('}');
            else if (char === '[') stack.push(']');
            else if (char === '}' || char === ']') stack.pop();
          }
          
          if (inString) {
            if (char === '\n') {
              res += '\\n';
            } else if (char === '\r') {
              // ignore
            } else if (char === '\t') {
              res += '\\t';
            } else if (char.charCodeAt(0) < 32) {
              // ignore unescaped control characters
            } else {
              res += char;
            }
          } else {
            res += char;
          }
        }
        
        // Auto-close truncated JSON
        if (inString) res += '"';
        // Remove trailing commas if truncated right after a comma
        res = res.replace(/,\s*$/, '');
        // Close all open brackets/braces
        while (stack.length > 0) {
          res += stack.pop();
        }
        
        // Fix any remaining trailing commas inside objects/arrays
        res = res.replace(/,\s*([\]}])/g, '$1');
        
        return JSON.parse(res);
      };

      try {
        const firstBrace = cleanText.indexOf('{');
        const firstBracket = cleanText.indexOf('[');
        const start = (firstBrace !== -1 && firstBracket !== -1) ? Math.min(firstBrace, firstBracket) : Math.max(firstBrace, firstBracket);
        
        if (start !== -1) {
           cleanText = cleanText.substring(start);
        }
        
        // Anti-fail: Pre-process AI JSON to fix unescaped double quotes inside title and description fields!
        // This is a common AI error where it writes "teks "kutipan" di sini" which breaks JSON parsing.
        cleanText = cleanText.replace(/"title"\s*:\s*"([^]*?)"\s*(?=,\s*"(?:description|status|priority|channel|content_type|due_date|assignee_suggestion|approval_status|dependencies|subtasks)")/g, (match, p1) => {
           let unescaped = p1.replace(/\\"/g, '"');
           let escaped = unescaped.replace(/"/g, '\\"');
           return `"title": "${escaped}"`;
        });
        
        cleanText = cleanText.replace(/"description"\s*:\s*"([^]*?)"\s*(?=,\s*"(?:status|priority|channel|content_type|due_date|assignee_suggestion|approval_status|dependencies|subtasks)")/g, (match, p1) => {
           let unescaped = p1.replace(/\\"/g, '"');
           let escaped = unescaped.replace(/"/g, '\\"');
           return `"description": "${escaped}"`;
        });
        
        let parsed;
        let extractedTasks: any[] = [];
        
        try {
          parsed = fixAndParseJSON(cleanText);
          
          const findFirstArray = (obj: any): any[] | null => {
            if (Array.isArray(obj)) return obj;
            if (obj && typeof obj === 'object') {
              for (const key of Object.keys(obj)) {
                if (Array.isArray(obj[key])) return obj[key];
              }
              for (const key of Object.keys(obj)) {
                if (obj[key] && typeof obj[key] === 'object') {
                  const nested = findFirstArray(obj[key]);
                  if (nested) return nested;
                }
              }
            }
            return null;
          };

          const foundArray = findFirstArray(parsed);
          if (foundArray) {
            extractedTasks = foundArray;
          } else if (parsed && parsed.title && parsed.description) {
            extractedTasks = [parsed];
          }
        } catch (parseErr) {
          console.warn("AI JSON Parsing Failed, using fallback wrapper", parseErr);
          // Anti-fail: If AI completely ignores JSON and just writes text, wrap it in a default task
          extractedTasks = [{
            title: "Generated Content (Raw)",
            description: cleanText,
            status: "Idea",
            priority: "Medium"
          }];
        }

        if (extractedTasks.length === 0) {
           throw new Error("AI format mismatch: " + JSON.stringify(parsed).substring(0, 80));
        }
        
        return extractedTasks;
      } catch (e: any) {
        console.error("Invalid JSON from AI (Batch):", cleanText, e);
        throw new Error("AI returned invalid JSON format for task batch. " + e.message);
      }
    } catch (err: any) {
      throw err;
    }
  },

  /**
   * Save a new Agent Run
   */
  saveAgentRun: async (payload: Partial<AIAgentRun>): Promise<AIAgentRun> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('ai_agent_runs')
        .insert([payload])
        .select('id,workspace_id,user_id,agent_type,prompt,status,created_at,updated_at')
        .single();
      if (error) throw error;
      return {
        ...(payload as any),
        ...data,
      } as AIAgentRun;
    }
    // Fallback
    const run = { ...payload, id: `run-${Date.now()}`, created_at: new Date().toISOString() } as AIAgentRun;
    mockAgentRuns.unshift(run);
    return run;
  },

  /**
   * Update an existing Agent Run
   */
  updateAgentRun: async (runId: string, updates: Partial<AIAgentRun>): Promise<AIAgentRun> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('ai_agent_runs')
        .update(updates)
        .eq('id', runId)
        .select('id,status,updated_at')
        .single();
      if (error) throw error;
      return {
        ...(updates as any),
        ...data,
      } as AIAgentRun;
    }
    const idx = mockAgentRuns.findIndex(r => r.id === runId);
    if (idx > -1) {
      mockAgentRuns[idx] = { ...mockAgentRuns[idx], ...updates };
      return mockAgentRuns[idx];
    }
    throw new Error("Agent run not found");
  },

  /**
   * List lightweight Agent Run summaries for a workspace (excludes heavy generated_plan blobs to save egress).
   */
  listAgentRuns: async (workspaceId: string): Promise<AIAgentRun[]> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('ai_agent_runs')
        .select('id,workspace_id,user_id,agent_type,prompt,status,error_message,created_at,updated_at')
        .eq('workspace_id', workspaceId)
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) throw error;
      return (data || []).map((row: any) => ({
        ...row,
        context: row.context || {},
        generated_plan: row.generated_plan || {},
        created_entities: row.created_entities || {},
      })) as AIAgentRun[];
    }
    return mockAgentRuns.filter(r => r.workspace_id === workspaceId);
  },

  /**
   * Fetch a single full Agent Run (including generated_plan) when resuming preview.
   */
  getAgentRun: async (runId: string): Promise<AIAgentRun> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('ai_agent_runs')
        .select('*')
        .eq('id', runId)
        .single();
      if (error) throw error;
      return data as AIAgentRun;
    }
    const found = mockAgentRuns.find(r => r.id === runId);
    if (!found) throw new Error('Agent run not found');
    return found;
  },

  /**
   * Log individual Agent Action
   */
  logAgentAction: async (payload: Partial<AIAgentAction>): Promise<void> => {
    if (isSupabaseConfigured && supabase) {
      await supabase.from('ai_agent_actions').insert([payload]).throwOnError();
      return;
    }
    mockAgentActions.push({ ...payload, id: `act-${Date.now()}` } as AIAgentAction);
  },

  /**
   * Execute the generated plan (orchestrator)
   */
  executeCampaignPlan: async (
    runId: string, 
    workspaceId: string, 
    userId: string,
    plan: any, 
    selections: Record<string, boolean>
  ): Promise<any> => {
    const results: any = { tasks: [], subtasks: 0, goals: 0, failedTasks: [] as string[] };
    
    let finalUserId = userId;
    if (isSupabaseConfigured && supabase) {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        finalUserId = user.id;
      }
    }
    
    // Update run to confirmed
    await aiAgentService.updateAgentRun(runId, { status: 'confirmed' });

    try {
      // 1. Create Campaign (always required if executing a campaign plan)
      let campaignId = null;
      if (selections['campaign']) {
        const campPayload = {
          workspace_id: workspaceId,
          name: plan.campaign?.title || 'AI Generated Campaign',
          description: plan.campaign?.description || 'Campaign generated by AI Assistant',
          campaign_type: plan.campaign?.objective || 'Social Media',
          owner_id: finalUserId,
          status: 'Planning',
          start_date: plan.campaign?.start_date || null,
          due_date: plan.campaign?.end_date || null
        };
        const campaign = await campaignService.createCampaign(campPayload);
        campaignId = campaign.id;
        results.campaign = campaign;
        
        await aiAgentService.logAgentAction({
          workspace_id: workspaceId, run_id: runId, action_type: 'create_campaign',
          entity_type: 'campaign', entity_id: campaign.id, status: 'success'
        });
      }

      if (!campaignId) {
        throw new Error("Campaign creation failed or skipped, cannot proceed with tasks.");
      }

      // We need to fetch sections to know where to put tasks
      const sections = await sectionService.listSections(campaignId);
      const ideaSection = sections.find(s => s.name === 'Idea') || sections[0];

      // 2. Create Goals
      if (selections['goals'] && plan.publication_goals && plan.publication_goals.length > 0) {
        for (const goal of plan.publication_goals) {
          const goalPayload = {
            workspace_id: workspaceId,
            campaign_id: campaignId,
            title: goal.title,
            description: goal.description,
            target_value: goal.target_value,
            due_date: goal.deadline,
            status: 'Not Started',
            goal_type: 'Content Output',
            unit: goal.metric || 'items',
            owner_id: finalUserId
          };
          const createdGoal = await goalService.createGoal(goalPayload);
          results.goals++;
          await aiAgentService.logAgentAction({
            workspace_id: workspaceId, run_id: runId, action_type: 'create_goal',
            entity_type: 'goal', entity_id: createdGoal.id, status: 'success'
          });
        }
      }

      // 3. Create Tasks & Subtasks
      const insertTaskRecursive = async (taskPlan: any, parentId: string | null = null, sectionId: string | undefined = undefined) => {
        const taskPayload: Partial<Task> = {
          workspace_id: workspaceId,
          project_id: campaignId as string,
          section_id: sectionId,
          parent_task_id: parentId || undefined,
          title: taskPlan.title,
          description: taskPlan.description,
          status: taskPlan.status || 'Idea',
          priority: taskPlan.priority || 'Medium',
          due_date: taskPlan.due_date || null,
          creator_id: finalUserId,
          assignee_id: finalUserId
        };
        
        const createdTask = await taskService.createTask(taskPayload);
        
        if (!parentId) results.tasks.push(createdTask);
        else results.subtasks++;

        await aiAgentService.logAgentAction({
          workspace_id: workspaceId, run_id: runId, action_type: 'create_task',
          entity_type: 'task', entity_id: createdTask.id, status: 'success'
        });

        if (taskPlan.subtasks && taskPlan.subtasks.length > 0) {
          for (const sub of taskPlan.subtasks) {
            await insertTaskRecursive(sub, createdTask.id, undefined);
          }
        }
      };

      if (plan.tasks && plan.tasks.length > 0) {
        const selectedTasks = plan.tasks.filter((_: any, i: number) => Boolean(selections[`task_${i}`]));
        const CONCURRENCY = 4;
        for (let start = 0; start < selectedTasks.length; start += CONCURRENCY) {
          const chunk = selectedTasks.slice(start, start + CONCURRENCY);
          await Promise.all(
            chunk.map((taskPlan: any) =>
              insertTaskRecursive(taskPlan, null, ideaSection?.id).catch(async (err: any) => {
                console.error("Failed to create task", taskPlan.title, err);
                results.failedTasks.push(taskPlan.title || 'Untitled Task');
                await aiAgentService.logAgentAction({
                  workspace_id: workspaceId, run_id: runId, action_type: 'create_task',
                  status: 'failed', error_message: (err as any).message
                });
              })
            )
          );
        }
      }

      // End execution
      await aiAgentService.updateAgentRun(runId, { 
        status: 'executed',
        created_entities: results
      });

      return results;

    } catch (error: any) {
      await aiAgentService.updateAgentRun(runId, { 
        status: 'failed',
        error_message: error.message
      });
      throw error;
    }
  }
};
