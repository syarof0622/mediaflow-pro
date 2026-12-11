import { useEffect, useState } from 'react';
import {
  AIAgentRun,
  AI_MODEL_CATALOG,
  DEFAULT_AI_MODEL,
  aiAgentService,
  getSelectedAiModel,
  lastUsedAiModel,
  setSelectedAiModel,
} from '../services/aiAgentService';
import { settingsService } from '../services/settingsService';
import { aiWorkspaceContextService } from '../services/aiWorkspaceContextService';
import { showToast } from './toast';
import { callAiJobApi } from './aiJobClient';
import {
  AiBuilderFile,
  AiBuilderJob,
  clearJob,
  getTabId,
  loadJob,
  saveJob,
} from './aiJobStore';

const AI_SESSION_KEY = 'mfp:ai_session';

export interface AiBuilderSnapshot {
  isGenerating: boolean;
  progress: { completed: number; total: number } | null;
  etaSeconds: number | null;
  logs: { time: number; message: string }[];
  currentRun: AIAgentRun | null;
  activeJob: AiBuilderJob | null;
  error: string | null;
  lastModelUsed: string | null;
}

const listeners = new Set<(snap: AiBuilderSnapshot) => void>();

let snapshot: AiBuilderSnapshot = {
  isGenerating: false,
  progress: null,
  etaSeconds: null,
  logs: [],
  currentRun: null,
  activeJob: null,
  error: null,
  lastModelUsed: null,
};

let activeRunKey: string | null = null;
let cancelRequested = false;
let etaInterval: ReturnType<typeof setInterval> | null = null;
let serverPollTimer: ReturnType<typeof setTimeout> | null = null;
let activeServerPollId: string | null = null;

function notify() {
  const next: AiBuilderSnapshot = {
    ...snapshot,
    logs: [...snapshot.logs],
    progress: snapshot.progress ? { ...snapshot.progress } : null,
  };
  listeners.forEach((fn) => fn(next));
}

function updateSnapshot(patch: Partial<AiBuilderSnapshot>) {
  snapshot = { ...snapshot, ...patch };
  notify();
}

function startEtaTicker() {
  if (etaInterval) return;
  etaInterval = setInterval(() => {
    if (!snapshot.isGenerating) {
      stopEtaTicker();
      return;
    }
    if (snapshot.etaSeconds !== null && snapshot.etaSeconds > 1) {
      snapshot = { ...snapshot, etaSeconds: snapshot.etaSeconds - 1 };
      notify();
    }
  }, 1000);
}

function stopEtaTicker() {
  if (etaInterval) {
    clearInterval(etaInterval);
    etaInterval = null;
  }
}

function getModelLabel(modelId?: string | null): string {
  if (!modelId) return AI_MODEL_CATALOG[0]?.label || DEFAULT_AI_MODEL;
  return AI_MODEL_CATALOG.find((m) => m.id === modelId)?.label || modelId;
}

function persistAiSessionPatch(patch: Record<string, any>) {
  try {
    const raw = sessionStorage.getItem(AI_SESSION_KEY);
    const prev = raw ? JSON.parse(raw) : {};
    sessionStorage.setItem(AI_SESSION_KEY, JSON.stringify({ ...prev, ...patch }));
  } catch {
    // Ignore storage quota issues for session cache
  }
}

function pinSelectedModel(modelId: string, workspaceId?: string | null) {
  setSelectedAiModel(modelId);
  if (workspaceId) {
    setSelectedAiModel(modelId, workspaceId);
  }
}

function appendJobLog(job: AiBuilderJob, message: string): AiBuilderJob {
  const entry = { time: Date.now(), message };
  const logs = [...(job.logs || []), entry].slice(-80);
  const nextJob: AiBuilderJob = {
    ...job,
    logs,
    heartbeat: Date.now(),
  };
  saveJob(nextJob);
  snapshot = {
    ...snapshot,
    logs,
    activeJob: nextJob,
  };
  notify();
  return nextJob;
}

async function resolveApiKey(workspaceId: string, providedKey?: string): Promise<string> {
  if (providedKey && providedKey.trim()) return providedKey.trim();
  try {
    const prefs = await settingsService.getUserPreferences(workspaceId);
    return prefs.gemini_api_key || '';
  } catch {
    return '';
  }
}

function isTransientRateError(err: any): boolean {
  const msg = String(err?.message || err || '').toLowerCase();
  return (
    msg.includes('429') ||
    msg.includes('503') ||
    msg.includes('quota') ||
    msg.includes('limit') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('resource exhausted') ||
    msg.includes('temporarily unavailable')
  );
}

async function sleepWithCancelCheck(ms: number): Promise<boolean> {
  const steps = Math.ceil(ms / 500);
  for (let i = 0; i < steps; i++) {
    if (cancelRequested) return false;
    await new Promise((r) => setTimeout(r, 500));
  }
  return !cancelRequested;
}

async function safeUpdateRemoteRun(
  runId: string | null | undefined,
  patch: Partial<Pick<AIAgentRun, 'generated_plan' | 'status'>>
) {
  if (!runId || runId.startsWith('local-run-')) return;
  try {
    await aiAgentService.updateAgentRun(runId, patch);
  } catch {
    // Keep going seamlessly even if remote checkpoint briefly fails
  }
}

function stopServerPolling() {
  if (serverPollTimer) {
    clearTimeout(serverPollTimer);
    serverPollTimer = null;
  }
  activeServerPollId = null;
}

function finalizeBuilderJob(
  job: AiBuilderJob,
  plan: any,
  workspaceName: string,
  userName: string,
  modelUsed?: string | null
) {
  const finalRun: AIAgentRun = {
    id: job.runId || job.id,
    workspace_id: job.workspaceId,
    user_id: job.userId,
    agent_type: 'campaign_builder',
    prompt: job.prompt,
    context: { workspace_name: workspaceName, user: userName },
    generated_plan: plan,
    status: 'previewed',
    created_entities: {},
    created_at: new Date(job.startedAt).toISOString(),
  };

  const completedJob: AiBuilderJob = {
    ...job,
    plan,
    status: 'done',
    heartbeat: Date.now(),
    resultRun: finalRun,
  };
  saveJob(completedJob);

  const defaultSelections: Record<string, boolean> = {
    campaign: true,
    goals: true,
  };
  if (Array.isArray(plan?.tasks)) {
    plan.tasks.forEach((_: any, idx: number) => {
      defaultSelections[`task_${idx}`] = true;
    });
  }

  persistAiSessionPatch({
    activeTab: 'builder',
    prompt: job.prompt,
    detailLevel: job.detailLevel,
    currentRun: finalRun,
    selections: defaultSelections,
    executionResult: null,
    isPreviewMode: true,
  });

  stopEtaTicker();
  updateSnapshot({
    isGenerating: false,
    progress: null,
    etaSeconds: null,
    currentRun: finalRun,
    activeJob: completedJob,
    error: null,
    lastModelUsed: modelUsed || snapshot.lastModelUsed,
  });
}

function pollServerBuilderJob(
  initialLocalJob: AiBuilderJob,
  userName: string,
  workspaceName: string
) {
  const serverJobId = initialLocalJob.serverJobId;
  if (!serverJobId) return;
  if (activeServerPollId === serverJobId) return;

  stopServerPolling();
  activeServerPollId = serverJobId;
  activeRunKey = `${initialLocalJob.workspaceId}:${initialLocalJob.userId}`;
  cancelRequested = false;

  updateSnapshot({
    isGenerating: true,
    error: null,
    activeJob: initialLocalJob,
    logs: initialLocalJob.logs || [],
    progress: initialLocalJob.plan?.batch_plan?.batches?.length
      ? {
          completed: Math.min(initialLocalJob.nextBatch, initialLocalJob.plan.batch_plan.batches.length),
          total: initialLocalJob.plan.batch_plan.batches.length,
        }
      : { completed: 0, total: 1 },
    etaSeconds: 22,
  });
  startEtaTicker();

  let consecutiveErrors = 0;

  const tick = async () => {
    if (activeServerPollId !== serverJobId || cancelRequested) return;
    const res = await callAiJobApi({
      action: 'status',
      workspace_id: initialLocalJob.workspaceId,
      job_id: serverJobId,
    });

    if (!res.ok || !res.data?.job) {
      if (res.status === 404) {
        stopServerPolling();
        activeRunKey = null;
        stopEtaTicker();
        updateSnapshot({ isGenerating: false, progress: null, etaSeconds: null });
        return;
      }
      consecutiveErrors++;
      if (consecutiveErrors >= 20) {
        stopServerPolling();
        activeRunKey = null;
        stopEtaTicker();
        updateSnapshot({
          isGenerating: false,
          progress: null,
          etaSeconds: null,
          error: 'Koneksi ke server AI terputus. Silakan coba lagi.',
        });
        showToast.error('Koneksi ke server AI terputus.');
        return;
      }
      serverPollTimer = setTimeout(tick, 2500);
      return;
    }

    consecutiveErrors = 0;
    const remote = res.data.job;
    const logs = Array.isArray(remote.logs) ? remote.logs : initialLocalJob.logs || [];
    const mergedJob: AiBuilderJob = {
      ...initialLocalJob,
      runId: remote.run_id || initialLocalJob.runId,
      plan: remote.plan ?? initialLocalJob.plan,
      nextBatch: Number(remote.progress?.completed ?? initialLocalJob.nextBatch ?? 0),
      logs,
      heartbeat: Date.now(),
      error: remote.error || undefined,
    };

    if (remote.status === 'running') {
      const lastUpdated = Number(remote.updated_at || remote.started_at || Date.now());
      if (Date.now() - lastUpdated > 10 * 60 * 1000) {
        stopServerPolling();
        activeRunKey = null;
        stopEtaTicker();
        void callAiJobApi({ action: 'cancel', workspace_id: initialLocalJob.workspaceId, job_id: serverJobId });
        const timeoutMsg = 'Proses AI Builder di server melewati batas waktu tanpa pembaruan.';
        const failedJob: AiBuilderJob = { ...mergedJob, status: 'failed', error: timeoutMsg };
        saveJob(failedJob);
        updateSnapshot({
          isGenerating: false,
          progress: null,
          etaSeconds: null,
          error: timeoutMsg,
          activeJob: failedJob,
          logs,
        });
        showToast.error(timeoutMsg);
        return;
      }
      saveJob(mergedJob);
      updateSnapshot({
        isGenerating: true,
        activeJob: mergedJob,
        logs,
        progress: remote.progress || { completed: 0, total: 1 },
        etaSeconds: typeof remote.eta_seconds === 'number' ? remote.eta_seconds : snapshot.etaSeconds,
        lastModelUsed: remote.last_model_used || snapshot.lastModelUsed,
      });
      serverPollTimer = setTimeout(tick, 2000);
      return;
    }

    stopServerPolling();
    activeRunKey = null;
    stopEtaTicker();
    void callAiJobApi({ action: 'clear', workspace_id: initialLocalJob.workspaceId, job_type: 'builder' });

    if (remote.status === 'done' && remote.plan) {
      finalizeBuilderJob(mergedJob, remote.plan, workspaceName, userName, remote.last_model_used);
      showToast.success('AI campaign plan selesai dan siap ditinjau!');
      return;
    }

    if (remote.status === 'cancelled') {
      clearJob(initialLocalJob.workspaceId, initialLocalJob.userId);
      updateSnapshot({
        isGenerating: false,
        progress: null,
        etaSeconds: null,
        activeJob: null,
        logs,
      });
      return;
    }

    const message = remote.error || 'Gagal menghasilkan rencana kampanye AI.';
    const failedJob: AiBuilderJob = { ...mergedJob, status: 'failed', error: message };
    saveJob(failedJob);
    updateSnapshot({
      isGenerating: false,
      progress: null,
      etaSeconds: null,
      error: message,
      activeJob: failedJob,
      logs,
    });
    showToast.error(message);
  };

  void tick();
}

async function runJobLoop(
  initialJob: AiBuilderJob,
  providedApiKey: string,
  userName: string,
  workspaceName: string
) {
  const key = `${initialJob.workspaceId}:${initialJob.userId}`;
  if (activeRunKey === key) return;

  activeRunKey = key;
  cancelRequested = false;
  let job: AiBuilderJob = {
    ...initialJob,
    tabId: getTabId(),
    heartbeat: Date.now(),
  };
  saveJob(job);

  const chosenModel = job.model || getSelectedAiModel(job.workspaceId) || DEFAULT_AI_MODEL;
  pinSelectedModel(chosenModel, job.workspaceId);

  const initialBatches = job.plan?.batch_plan?.batches || [];
  updateSnapshot({
    isGenerating: true,
    error: null,
    activeJob: job,
    logs: job.logs || [],
    progress:
      initialBatches.length > 0
        ? { completed: Math.min(job.nextBatch, initialBatches.length), total: initialBatches.length }
        : { completed: 0, total: 1 },
    etaSeconds:
      initialBatches.length > 0
        ? Math.max(8, (initialBatches.length - job.nextBatch) * 20)
        : 22,
  });
  startEtaTicker();

  try {
    const apiKey = await resolveApiKey(job.workspaceId, providedApiKey);

    // Phase 1: Campaign blueprint & batch plan
    if (!job.plan) {
      job = appendJobLog(
        job,
        `Memulai generasi blueprint kampanye dengan model ${getModelLabel(chosenModel)}...`
      );

      let plan: any = null;
      let planAttempt = 0;
      const maxPlanAttempts = 5;

      while (planAttempt < maxPlanAttempts) {
        if (cancelRequested) return;
        planAttempt += 1;
        try {
          pinSelectedModel(chosenModel, job.workspaceId);
          const compactWs = await aiWorkspaceContextService.buildCompactBuilderContext(job.workspaceId);
          plan = await aiAgentService.generateCampaignPlan(
            job.prompt,
            { user_name: userName, workspace_name: workspaceName, ...compactWs },
            apiKey,
            job.files || []
          );
          break;
        } catch (err: any) {
          if (cancelRequested) return;
          if (isTransientRateError(err) && planAttempt < maxPlanAttempts) {
            const waitSec = 30;
            job = appendJobLog(
              job,
              `Server/API limit pada blueprint (${err?.message || 'busy'}). Menunggu ${waitSec} detik sebelum mencoba ulang...`
            );
            updateSnapshot({ etaSeconds: (snapshot.etaSeconds || 0) + waitSec });
            const ok = await sleepWithCancelCheck(waitSec * 1000);
            if (!ok) return;
            job = appendJobLog(job, 'Melanjutkan analisis blueprint kampanye...');
            continue;
          }
          throw err;
        }
      }

      if (cancelRequested || !plan) return;

      if (!plan.campaign) {
        plan.campaign = {
          title: 'AI Generated Campaign',
          description: 'Campaign generated by AI Assistant',
          objective: 'Social Media',
        };
      }
      plan.tasks = Array.isArray(plan.tasks) ? plan.tasks : [];
      plan.sections = Array.isArray(plan.sections) ? plan.sections : [];
      plan.goals = Array.isArray(plan.goals) ? plan.goals : [];
      plan.batch_plan =
        plan.batch_plan && typeof plan.batch_plan === 'object' ? plan.batch_plan : { batches: [] };
      plan.batch_plan.batches = Array.isArray(plan.batch_plan.batches) ? plan.batch_plan.batches : [];

      job = {
        ...job,
        plan,
        nextBatch: 0,
        heartbeat: Date.now(),
      };
      saveJob(job);

      const totalBatches = plan.batch_plan.batches.length;
      const modelUsed = lastUsedAiModel || chosenModel;
      job = appendJobLog(
        job,
        `Blueprint kampanye "${plan.campaign?.title || plan.campaign?.name || 'Kampanye'}" terbentuk (${totalBatches} batch tugas, model: ${getModelLabel(modelUsed)}).`
      );

      updateSnapshot({
        progress: { completed: 0, total: Math.max(1, totalBatches) },
        etaSeconds: Math.max(8, totalBatches * 20),
        lastModelUsed: modelUsed,
      });

      await safeUpdateRemoteRun(job.runId, { generated_plan: plan, status: 'draft' });
    }

    if (cancelRequested || !job.plan) return;

    // Phase 2: Sequential batched task generation with checkpoint after every batch
    const batches: any[] = Array.isArray(job.plan.batch_plan?.batches)
      ? job.plan.batch_plan.batches
      : [];
    const totalBatches = batches.length;

    for (let i = job.nextBatch; i < totalBatches; i++) {
      if (cancelRequested) return;

      const batch = batches[i];
      const batchLabelRaw =
        typeof batch === 'string'
          ? batch
          : batch?.description || batch?.focus || batch?.section || `Batch ${i + 1}`;
      const batchLabel =
        batchLabelRaw.length > 95 ? `${batchLabelRaw.slice(0, 92).trim()}...` : batchLabelRaw;
      const batchInstruction =
        typeof batch === 'string'
          ? batch
          : batch?.description ||
            `${batch?.section ? `[Section: ${batch.section}] ` : ''}${batch?.focus || `Generate tasks for batch ${i + 1}`}${batch?.task_count ? ` (Target count: ${batch.task_count} tasks)` : ''}`;

      job = appendJobLog(job, `Memproses batch ${i + 1}/${totalBatches}: ${batchLabel}...`);
      updateSnapshot({
        progress: { completed: i, total: totalBatches },
        etaSeconds: Math.max(6, (totalBatches - i) * 20),
      });

      const previousTitles = (job.plan.tasks || [])
        .map((t: any) => t?.title)
        .filter(Boolean)
        .join('\n- ');

      let batchTasks: any[] = [];
      let attempt = 0;
      const maxAttempts = 5;

      while (attempt < maxAttempts) {
        if (cancelRequested) return;
        attempt += 1;
        try {
          pinSelectedModel(chosenModel, job.workspaceId);
          const result = await aiAgentService.generateTaskBatch(
            job.plan.campaign,
            batchInstruction,
            job.prompt,
            apiKey,
            previousTitles,
            job.files || [],
            job.detailLevel
          );
          batchTasks = Array.isArray(result) ? result : [];
          break;
        } catch (err: any) {
          if (cancelRequested) return;
          if (isTransientRateError(err) && attempt < maxAttempts) {
            const waitSec = 30;
            job = appendJobLog(
              job,
              `API rate limit/sibuk pada batch ${i + 1}. Mencoba lagi otomatis dalam ${waitSec} detik...`
            );
            updateSnapshot({ etaSeconds: waitSec + (totalBatches - i) * 20 });
            const ok = await sleepWithCancelCheck(waitSec * 1000);
            if (!ok) return;
            job = appendJobLog(job, `Melanjutkan batch ${i + 1}/${totalBatches}...`);
            continue;
          }
          throw err;
        }
      }

      if (cancelRequested) return;

      const existingTasks = Array.isArray(job.plan.tasks) ? job.plan.tasks : [];
      const existingTitlesLower = new Set(
        existingTasks.map((t: any) => String(t?.title || '').trim().toLowerCase()).filter(Boolean)
      );
      const uniqueNewTasks = batchTasks.filter((t: any) => {
        const title = String(t?.title || '').trim().toLowerCase();
        if (!title || !existingTitlesLower.has(title)) {
          if (title) existingTitlesLower.add(title);
          return true;
        }
        return false;
      });

      const updatedPlan = {
        ...job.plan,
        tasks: [...existingTasks, ...uniqueNewTasks],
      };

      job = {
        ...job,
        plan: updatedPlan,
        nextBatch: i + 1,
        heartbeat: Date.now(),
      };
      saveJob(job);

      const modelUsed = lastUsedAiModel || chosenModel;
      job = appendJobLog(
        job,
        `Batch ${i + 1}/${totalBatches} selesai (+${uniqueNewTasks.length} tugas, total ${updatedPlan.tasks.length}).`
      );
      updateSnapshot({
        progress: { completed: i + 1, total: totalBatches },
        etaSeconds: Math.max(0, (totalBatches - (i + 1)) * 20),
        lastModelUsed: modelUsed,
      });

      await safeUpdateRemoteRun(job.runId, { generated_plan: updatedPlan, status: 'draft' });

      if (i < totalBatches - 1 && !cancelRequested) {
        job = appendJobLog(job, 'Jeda singkat 4 detik untuk menjaga stabilitas kuota API...');
        const ok = await sleepWithCancelCheck(4000);
        if (!ok) return;
      }
    }

    // Fallback: if Stage 1 returned 0 batches and 0 tasks, run one direct batch
    if (!cancelRequested && totalBatches === 0 && (!job.plan.tasks || job.plan.tasks.length === 0)) {
      job = appendJobLog(job, 'Membuat daftar tugas kampanye...');
      pinSelectedModel(chosenModel, job.workspaceId);
      const fallbackTasks = await aiAgentService.generateTaskBatch(
        job.plan.campaign,
        job.prompt,
        job.prompt,
        apiKey,
        '',
        job.files || [],
        job.detailLevel
      );
      if (cancelRequested) return;
      job = {
        ...job,
        plan: {
          ...job.plan,
          tasks: Array.isArray(fallbackTasks) ? fallbackTasks : [],
        },
        nextBatch: 1,
        heartbeat: Date.now(),
      };
      saveJob(job);
    }

    if (cancelRequested) return;

    // Finalize run
    await safeUpdateRemoteRun(job.runId, { generated_plan: job.plan, status: 'previewed' });

    finalizeBuilderJob(
      job,
      job.plan,
      workspaceName,
      userName,
      lastUsedAiModel || chosenModel
    );

    showToast.success('AI campaign plan selesai dan siap ditinjau!');
  } catch (err: any) {
    if (cancelRequested) return;
    const message = err?.message || 'Gagal menghasilkan rencana kampanye AI.';
    const failedJob: AiBuilderJob = {
      ...job,
      status: 'failed',
      error: message,
      heartbeat: Date.now(),
      logs: [...(job.logs || []), { time: Date.now(), message: `Error: ${message}` }].slice(-80),
    };
    saveJob(failedJob);
    stopEtaTicker();
    updateSnapshot({
      isGenerating: false,
      progress: null,
      etaSeconds: null,
      error: message,
      activeJob: failedJob,
      logs: failedJob.logs,
    });
    showToast.error(message);
  } finally {
    if (activeRunKey === key) {
      activeRunKey = null;
    }
    stopEtaTicker();
  }
}

export async function startAiBuilderJob(params: {
  workspaceId: string;
  userId: string;
  userName: string;
  workspaceName: string;
  prompt: string;
  detailLevel: 'short' | 'detailed';
  model: string;
  apiKey?: string;
  files?: AiBuilderFile[];
}): Promise<void> {
  const {
    workspaceId,
    userId,
    userName,
    workspaceName,
    prompt,
    detailLevel,
    model,
    apiKey = '',
    files = [],
  } = params;

  const chosenModel = model || getSelectedAiModel(workspaceId) || DEFAULT_AI_MODEL;
  pinSelectedModel(chosenModel, workspaceId);

  cancelRequested = false;

  let runId = `local-run-${Date.now()}`;
  try {
    const saved = await aiAgentService.saveAgentRun({
      workspace_id: workspaceId,
      user_id: userId,
      prompt,
      status: 'draft',
    });
    if (saved?.id) runId = saved.id;
  } catch {
    // Fallback to local runId if DB draft save fails
  }

  const job: AiBuilderJob = {
    id: runId,
    workspaceId,
    userId,
    prompt,
    detailLevel,
    model: chosenModel,
    runId,
    plan: null,
    nextBatch: 0,
    status: 'running',
    tabId: getTabId(),
    heartbeat: Date.now(),
    startedAt: Date.now(),
    logs: [],
    files,
  };

  saveJob(job);
  persistAiSessionPatch({
    activeTab: 'builder',
    prompt,
    detailLevel,
    currentRun: null,
    isPreviewMode: false,
  });

  // Prefer server-side background execution unless user supplied an unsaved direct browser key
  const resolvedKey = await resolveApiKey(workspaceId, apiKey);
  const isDirectClientKey =
    !chosenModel.toLowerCase().startsWith('deepseek-') &&
    resolvedKey !== '__server_managed__' &&
    resolvedKey.startsWith('AIza');

  if (!isDirectClientKey) {
    const compactWs = await aiWorkspaceContextService.buildCompactBuilderContext(workspaceId);
    const serverStart = await callAiJobApi({
      action: 'start_builder',
      workspace_id: workspaceId,
      prompt,
      detail_level: detailLevel,
      model: chosenModel,
      run_id: runId.startsWith('local-run-') ? null : runId,
      context: { user_name: userName, workspace_name: workspaceName, ...compactWs },
      files,
    });

    if (serverStart.supported && serverStart.ok && serverStart.data?.job?.id) {
      const serverJob = serverStart.data.job;
      const trackedJob: AiBuilderJob = {
        ...job,
        serverJobId: serverJob.id,
        logs: Array.isArray(serverJob.logs) ? serverJob.logs : [],
      };
      saveJob(trackedJob);
      pollServerBuilderJob(trackedJob, userName, workspaceName);
      return;
    }
  }

  await runJobLoop(job, resolvedKey, userName, workspaceName);
}

export function resumeAiBuilderJobIfNeeded(
  workspaceId?: string | null,
  userId?: string | null,
  userName: string = 'User',
  workspaceName: string = 'Workspace'
): void {
  if (!workspaceId || !userId || workspaceId === 'w1') return;

  const job = loadJob(workspaceId, userId);

  if (job?.status === 'done' && job.resultRun) {
    if (!snapshot.currentRun && !snapshot.isGenerating) {
      updateSnapshot({
        currentRun: job.resultRun,
        activeJob: job,
        logs: job.logs || [],
      });
    }
  } else if (job?.status === 'running') {
    const key = `${workspaceId}:${userId}`;
    if (activeRunKey === key) return;

    if (job.serverJobId) {
      pollServerBuilderJob(job, userName, workspaceName);
      return;
    }

    const resumedLogs = [...(job.logs || [])];
    if (job.filesDropped) {
      resumedLogs.push({
        time: Date.now(),
        message: 'Lampiran file tidak masuk cache reload; melanjutkan dari blueprint tersimpan...',
      });
    }
    const resumeStep = job.plan
      ? `Melanjutkan batch ${Math.min(job.nextBatch + 1, job.plan.batch_plan?.batches?.length || 1)}/${job.plan.batch_plan?.batches?.length || 1} setelah reload...`
      : 'Melanjutkan generasi blueprint kampanye setelah reload...';
    resumedLogs.push({ time: Date.now(), message: resumeStep });

    const updatedJob: AiBuilderJob = {
      ...job,
      tabId: getTabId(),
      heartbeat: Date.now(),
      logs: resumedLogs.slice(-80),
    };
    saveJob(updatedJob);

    void runJobLoop(updatedJob, '', userName, workspaceName);
    return;
  }

  // Also check server-side active job pointer (recovers cross-tab or fresh session reload)
  const key = `${workspaceId}:${userId}`;
  if (activeRunKey === key || activeServerPollId) return;

  void callAiJobApi({
    action: 'active',
    workspace_id: workspaceId,
    job_type: 'builder',
  }).then((res) => {
    if (!res.supported || !res.ok || !res.data?.job) return;
    const remote = res.data.job;
    if (activeRunKey === key || activeServerPollId) return;

    const tracked: AiBuilderJob = {
      id: remote.run_id || remote.id,
      workspaceId,
      userId,
      prompt: remote.prompt || '',
      detailLevel: remote.detail_level === 'short' ? 'short' : 'detailed',
      model: remote.model || DEFAULT_AI_MODEL,
      runId: remote.run_id || null,
      serverJobId: remote.id,
      plan: remote.plan || null,
      nextBatch: Number(remote.progress?.completed ?? 0),
      status: remote.status === 'done' ? 'done' : remote.status === 'failed' ? 'failed' : 'running',
      tabId: getTabId(),
      heartbeat: Date.now(),
      startedAt: Number(remote.started_at || Date.now()),
      logs: Array.isArray(remote.logs) ? remote.logs : [],
    };

    if (remote.status === 'running') {
      saveJob(tracked);
      pollServerBuilderJob(tracked, userName, workspaceName);
    } else if (remote.status === 'done' && remote.plan) {
      finalizeBuilderJob(tracked, remote.plan, workspaceName, userName, remote.last_model_used);
      void callAiJobApi({ action: 'clear', workspace_id: workspaceId, job_type: 'builder' });
    }
  });
}

export function cancelAiBuilderJob(workspaceId?: string | null, userId?: string | null): void {
  cancelRequested = true;
  const serverJobId = snapshot.activeJob?.serverJobId || (workspaceId && userId ? loadJob(workspaceId, userId)?.serverJobId : null);
  stopServerPolling();
  activeRunKey = null;
  stopEtaTicker();
  if (workspaceId && serverJobId) {
    void callAiJobApi({ action: 'cancel', workspace_id: workspaceId, job_id: serverJobId });
  }
  if (workspaceId && userId) {
    clearJob(workspaceId, userId);
  }
  updateSnapshot({
    isGenerating: false,
    progress: null,
    etaSeconds: null,
    activeJob: null,
    logs: [
      ...snapshot.logs,
      { time: Date.now(), message: 'Generasi dibatalkan oleh pengguna.' },
    ].slice(-80),
  });
}

export function clearFinishedAiBuilderJob(workspaceId?: string | null, userId?: string | null): void {
  if (snapshot.isGenerating) return;
  if (workspaceId) {
    void callAiJobApi({ action: 'clear', workspace_id: workspaceId, job_type: 'builder' });
  }
  if (workspaceId && userId) {
    clearJob(workspaceId, userId);
  }
  updateSnapshot({
    currentRun: null,
    activeJob: null,
    logs: [],
    progress: null,
    etaSeconds: null,
    error: null,
  });
}

export function getAiBuilderSnapshot(): AiBuilderSnapshot {
  return snapshot;
}

export function subscribeAiBuilder(listener: (snap: AiBuilderSnapshot) => void): () => void {
  listeners.add(listener);
  listener(snapshot);
  return () => {
    listeners.delete(listener);
  };
}

export function useAiBuilderRunner(): AiBuilderSnapshot {
  const [state, setState] = useState<AiBuilderSnapshot>(() => getAiBuilderSnapshot());
  useEffect(() => subscribeAiBuilder(setState), []);
  return state;
}
