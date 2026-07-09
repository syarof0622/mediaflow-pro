import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { campaignService } from './campaignService';
import { taskService } from './taskService';
import { sectionService } from './sectionService';
import { goalService } from './goalService';
import { subtaskService } from './subtaskService';
import { Task } from '../types';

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

const mockAgentRuns: AIAgentRun[] = [];
const mockAgentActions: AIAgentAction[] = [];

const GEMINI_MODELS = [
  'gemini-3.5-flash',
  'gemini-3.1-pro',
  'gemini-3.1-flash-lite',
  'gemini-2.5-pro',
  'gemini-2.5-flash'
];

export const callGeminiAPI = async (activeApiKey: string, payload: any, preferredModels?: string[]) => {
  // Relay API logic
  const relayEnabled = localStorage.getItem('gemini_relay_enabled') === 'true';
  const relayKeys = relayEnabled ? JSON.parse(localStorage.getItem('gemini_relay_keys') || '[]') : [];
  const allKeys = [activeApiKey, ...relayKeys].filter(k => k && k.length >= 10);
  
  let lastError = null;
  const modelsToTry = preferredModels && preferredModels.length > 0 ? preferredModels : GEMINI_MODELS;

  for (let keyIndex = 0; keyIndex < allKeys.length; keyIndex++) {
    const currentKey = allKeys[keyIndex];
    let keyExhausted = false;

    for (const model of modelsToTry) {
      if (keyExhausted) break;
      
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${currentKey}`;
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 90000);

        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: controller.signal
        });
        clearTimeout(timeoutId);
        
        if (response.ok) {
          return await response.json();
        }
        
        const errorData = await response.json().catch(() => null);
        const errorMsg = errorData?.error?.message || `HTTP ${response.status}`;
        
        if (response.status === 429 || errorMsg.toLowerCase().includes('quota') || errorMsg.toLowerCase().includes('limit')) {
          if (errorMsg.includes('limit: 0')) {
             console.warn(`Model ${model} not permitted (limit 0), falling back...`, errorMsg);
             lastError = new Error(errorMsg);
             continue; // try next model
          }
          console.warn(`🔄 Key ${keyIndex + 1} rate-limited, switching to next key...`);
          keyExhausted = true; // exit model loop, go to next key
          lastError = new Error(errorMsg);
          break;
        }
        
        if (response.status >= 500 || errorMsg.toLowerCase().includes('high demand') || errorMsg.toLowerCase().includes('not found') || errorMsg.toLowerCase().includes('overloaded')) {
          console.warn(`Model ${model} failed, falling back...`, errorMsg);
          lastError = new Error(errorMsg);
          continue; // try next model
        }
        
        throw new Error(errorMsg); // unhandled error, let catch block handle it
      } catch (err: any) {
        if (err.name === 'AbortError' || (err.message && err.message.includes('abort'))) {
           err = new Error('High demand (timeout after 90s)');
        }
        
        if (err.message.includes('429') || err.message.toLowerCase().includes('quota') || err.message.toLowerCase().includes('limit')) {
          if (err.message.includes('limit: 0')) {
             console.warn(`Model ${model} not permitted (limit 0), falling back...`, err);
             lastError = err;
             continue; // try next model
          }
          console.warn(`🔄 Key ${keyIndex + 1} rate-limited, switching to next key...`);
          keyExhausted = true;
          lastError = err;
          break; // go to next key
        }
        
        if (err.message.includes('Failed to fetch') || err.message.toLowerCase().includes('high demand') || err.message.toLowerCase().includes('not found') || err.message.toLowerCase().includes('overloaded')) {
           console.warn(`Model ${model} fetch failed, falling back...`, err);
           lastError = err;
           continue; // try next model
        }
        throw err; // throw unexpected errors completely
      }
    }
  }
  
  throw lastError || new Error('All Gemini API keys and models exhausted');
};

export const aiAgentService = {
  /**
   * Generates an image using Gemini Imagen 3 model.
   * Returns a base64 data URI of the generated image.
   */
  generateImage: async (prompt: string, apiKey: string = ''): Promise<string> => {
    const activeApiKey = apiKey || import.meta.env.VITE_GEMINI_API_KEY;
    
    if (!activeApiKey || activeApiKey === 'MY_GEMINI_API_KEY' || activeApiKey.length < 10) {
      throw new Error("API Key Gemini tidak ditemukan atau tidak valid. Harap tambahkan API key di pengaturan AI.");
    }
    
    const IMAGEN_MODELS = [
      'imagen-4.0-fast-generate',
      'imagen-4.0-generate',
      'imagen-4.0-ultra-generate',
      'imagen-3.0-generate-001'
    ];

    const MULTIMODAL_MODELS = [
      'nano-banana-2',
      'gemini-3.1-flash-image',
      'nano-banana-pro',
      'nano-banana',
      'gemini-3.5-flash',
      'gemini-2.5-flash'
    ];

    // Relay API logic
    const relayEnabled = localStorage.getItem('gemini_relay_enabled') === 'true';
    const relayKeys = relayEnabled ? JSON.parse(localStorage.getItem('gemini_relay_keys') || '[]') : [];
    const allKeys = [activeApiKey, ...relayKeys].filter(k => k && k.length >= 10);

    let lastError = null;

    for (let keyIndex = 0; keyIndex < allKeys.length; keyIndex++) {
      const currentKey = allKeys[keyIndex];
      let keyExhausted = false;

      // 1. Try Imagen 4 models via :predict
      for (const model of IMAGEN_MODELS) {
        if (keyExhausted) break;
        try {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:predict?key=${currentKey}`;
          const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              instances: [{ prompt: prompt }],
              parameters: { sampleCount: 1, aspectRatio: "16:9" }
            })
          });
          
          const data = await response.json();
          if (!response.ok) {
             const errorMsg = data?.error?.message || `HTTP ${response.status}`;
             if (response.status === 429 || errorMsg.toLowerCase().includes('quota') || errorMsg.toLowerCase().includes('limit')) {
                console.warn(`🔄 Image Key ${keyIndex + 1} rate-limited, switching to next key...`);
                keyExhausted = true;
                throw new Error(errorMsg); // Exit inner loop
             }
             if (response.status === 404 || response.status === 400) continue;
             throw new Error(errorMsg);
          }
          
          const base64Image = data?.predictions?.[0]?.bytesBase64Encoded;
          if (base64Image) return `data:image/jpeg;base64,${base64Image}`;
        } catch (err: any) {
          lastError = err;
        }
      }

      // 2. Try multimodal Gemini models via :generateContent
      for (const model of MULTIMODAL_MODELS) {
        if (keyExhausted) break;
        try {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${currentKey}`;
          const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{
                role: "user",
                parts: [{ text: prompt }]
              }],
              generationConfig: {
                responseModalities: ["IMAGE"]
              }
            })
          });
          
          const data = await response.json();
          if (!response.ok) {
             const errorMsg = data?.error?.message || `HTTP ${response.status}`;
             if (response.status === 429 || errorMsg.toLowerCase().includes('quota') || errorMsg.toLowerCase().includes('limit')) {
                console.warn(`🔄 Image Key ${keyIndex + 1} rate-limited, switching to next key...`);
                keyExhausted = true;
                throw new Error(errorMsg); // Exit inner loop
             }
             if (response.status === 404 || response.status === 400) continue;
             throw new Error(errorMsg);
          }
          
          const base64Image = data?.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
          if (base64Image) return `data:image/jpeg;base64,${base64Image}`;
        } catch (err: any) {
          lastError = err;
        }
      }
      
      // If we didn't exhaust the key (meaning models just failed or not found), and we have more keys, we try next key.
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
   * Improves or rewrites the provided text using the Gemini API.
   */
  improveText: async (text: string, prompt: string, apiKey: string = ''): Promise<string> => {
    const activeApiKey = apiKey || import.meta.env.VITE_GEMINI_API_KEY;
    
    if (!activeApiKey || activeApiKey === 'MY_GEMINI_API_KEY' || activeApiKey.length < 10) {
      throw new Error("API Key Gemini tidak ditemukan atau tidak valid. Harap tambahkan API key di pengaturan AI.");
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

      const resultText = data.candidates?.[0]?.content?.parts?.[0]?.text;
      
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
    const activeApiKey = apiKey || import.meta.env.VITE_GEMINI_API_KEY;
    
    if (!activeApiKey || activeApiKey === 'MY_GEMINI_API_KEY' || activeApiKey.length < 10) {
      throw new Error("API Key Gemini tidak ditemukan atau tidak valid. Harap tambahkan API key di pengaturan AI.");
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

      const resultText = data.candidates?.[0]?.content?.parts?.[0]?.text;
      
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
    const activeApiKey = apiKey || import.meta.env.VITE_GEMINI_API_KEY;
    
    if (!activeApiKey || activeApiKey === 'MY_GEMINI_API_KEY' || activeApiKey.length < 10) {
      throw new Error("API Key Gemini tidak ditemukan atau tidak valid. Harap tambahkan API key di pengaturan AI.");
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
      const data = await callGeminiAPI(activeApiKey, {
        contents: [
          {
            role: 'user',
            parts: [
              { text: systemPrompt },
              { text: prompt },
              ...(knowledgeFiles.length > 0 ? [{ text: `ATTACHED KNOWLEDGE BASE DOCUMENTS:\nRead the following attached documents and use them as your primary source of truth for guidelines, brand voice, and context:\n` }] : []),
              ...knowledgeFiles.map(f => ({ inlineData: { mimeType: f.mimeType, data: f.data } }))
            ]
          }
        ],
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens: 8192,
          responseMimeType: "application/json"
        }
      }, ['gemini-3.5-flash', 'gemini-2.5-flash']);
      let generatedText = data.candidates?.[0]?.content?.parts?.[0]?.text;
    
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
      return plan;
    } catch (e: any) {
      console.error("Invalid JSON from AI:", generatedText, e);
      throw new Error(`AI returned invalid JSON format. Pastikan prompt Anda tidak menghasilkan terlalu banyak output yang terpotong.`);
    }
    } catch (err: any) {
      throw err;
    }
  },

  /**
   * Stage 2: Generate a specific batch of tasks based on the instruction
   */
  generateTaskBatch: async (campaignContext: any, batchInstruction: string, promptLanguage: string, apiKey: string, previousTasksContext: string = '', knowledgeFiles: any[] = [], detailLevel: 'short' | 'detailed' = 'detailed'): Promise<any> => {
    const activeApiKey = apiKey || import.meta.env.VITE_GEMINI_API_KEY;
    
    if (!activeApiKey || activeApiKey === 'MY_GEMINI_API_KEY' || activeApiKey.length < 10) {
      throw new Error("API Key Gemini tidak ditemukan atau tidak valid.");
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
      const data = await callGeminiAPI(activeApiKey, {
        contents: [
          {
            role: 'user',
            parts: [
              { text: systemPrompt },
              { text: `Batch Instruction:\n${batchInstruction}` },
              ...(previousTasksContext ? [{ text: `IMPORTANT: The following tasks have ALREADY been generated in previous batches. DO NOT repeat them. Seamlessly continue the campaign from where it left off. Previous task titles:\n${previousTasksContext}` }] : []),
              ...(knowledgeFiles.length > 0 ? [{ text: `ATTACHED KNOWLEDGE BASE DOCUMENTS:\nEnsure all generated tasks strictly follow the guidelines, tone, and information provided in the attached documents:\n` }] : []),
              ...knowledgeFiles.map(f => ({ inlineData: { mimeType: f.mimeType, data: f.data } }))
            ]
          }
        ],
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens: 8192,
          responseMimeType: "application/json"
        }
      }, ['gemini-3.1-pro', 'gemini-2.5-pro', 'gemini-3.5-flash', 'gemini-2.5-flash']);
      let generatedText = data.candidates?.[0]?.content?.parts?.[0]?.text;
    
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
           throw new Error("Format AI tidak sesuai: " + JSON.stringify(parsed).substring(0, 80));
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
        .select()
        .single();
      if (error) throw error;
      return data;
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
        .select()
        .single();
      if (error) throw error;
      return data;
    }
    const idx = mockAgentRuns.findIndex(r => r.id === runId);
    if (idx > -1) {
      mockAgentRuns[idx] = { ...mockAgentRuns[idx], ...updates };
      return mockAgentRuns[idx];
    }
    throw new Error("Agent run not found");
  },

  /**
   * List Agent Runs for a workspace
   */
  listAgentRuns: async (workspaceId: string): Promise<AIAgentRun[]> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('ai_agent_runs')
        .select('*')
        .eq('workspace_id', workspaceId)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data || [];
    }
    return mockAgentRuns.filter(r => r.workspace_id === workspaceId);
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
    const results: any = { tasks: [], subtasks: 0, goals: 0 };
    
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
      if (selections['campaign'] && plan.campaign) {
        const campPayload = {
          workspace_id: workspaceId,
          name: plan.campaign.title || 'AI Campaign',
          description: plan.campaign.description,
          campaign_type: plan.campaign.objective || 'Social Media',
          owner_id: finalUserId,
          status: 'Planning',
          start_date: plan.campaign.start_date || null,
          due_date: plan.campaign.end_date || null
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
        const taskPromises = [];
        for (let i = 0; i < plan.tasks.length; i++) {
          const taskPlan = plan.tasks[i];
          const taskKey = `task_${i}`;
          
          if (selections[taskKey]) {
            const p = insertTaskRecursive(taskPlan, null, ideaSection?.id).catch(async (err: any) => {
              console.error("Failed to create task", taskPlan.title, err);
              await aiAgentService.logAgentAction({
                workspace_id: workspaceId, run_id: runId, action_type: 'create_task',
                status: 'failed', error_message: (err as any).message
              });
            });
            taskPromises.push(p);
          }
        }
        await Promise.all(taskPromises);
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
