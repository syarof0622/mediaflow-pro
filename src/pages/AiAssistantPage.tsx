import React, { useState, useEffect, useRef } from 'react';
import {
  Sparkles,
  Loader2,
  Copy,
  Check,
  History,
  CheckSquare,
  Paperclip,
  X,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  Terminal,
  Timer,
  RefreshCw,
  FileText,
} from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { useDemoStore } from '../store/demoStore';
import {
  aiAgentService,
  AIAgentRun,
} from '../services/aiAgentService';
import { extractAiAttachment } from '../lib/aiFileExtractor';
import { AiBuilderFile } from '../lib/aiJobStore';
import { useSelectedAiModel } from '../hooks/useSelectedAiModel';
import {
  startAiBuilderJob,
  cancelAiBuilderJob,
  clearFinishedAiBuilderJob,
  resumeAiBuilderJobIfNeeded,
  useAiBuilderRunner,
} from '../lib/aiBuilderRunner';
import { settingsService } from '../services/settingsService';
import { showToast } from '../lib/toast';
import { useNavigate } from 'react-router-dom';
import { ChatAssistant } from '../components/ai/ChatAssistant';
import { AiModelPicker } from '../components/ai/AiModelPicker';
import { PageHeader, PAGE_HEADER_BADGE_CLASS } from '../components/layout/PageShell';

// Session persistence helpers
const AI_SESSION_KEY = 'mfp:ai_session';

function loadAiSession(): {
  activeTab?: 'chat' | 'builder' | 'history';
  prompt?: string;
  detailLevel?: 'short' | 'detailed';
  currentRun?: AIAgentRun;
  selections?: Record<string, boolean>;
} {
  try {
    const raw = sessionStorage.getItem(AI_SESSION_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    // Do not rehydrate an already-executed plan or post-execution result card across reloads
    if (parsed.executionResult || parsed.currentRun?.status === 'executed') {
      return {
        activeTab: parsed.activeTab === 'builder' || parsed.activeTab === 'history' ? parsed.activeTab : 'chat',
        detailLevel: parsed.detailLevel === 'short' ? 'short' : 'detailed',
      };
    }
    return parsed;
  } catch {
    return {};
  }
}

export function AiAssistantPage() {
  const { profile, workspace } = useAuthStore();
  const { currentWorkspace: demoWorkspace } = useDemoStore();
  const navigate = useNavigate();

  // Rehydrate persisted session on mount
  const _session = loadAiSession();

  const [activeTab, setActiveTab] = useState<'chat' | 'builder' | 'history'>(_session.activeTab || 'chat');
  const [apiKey, setApiKey] = useState('');
  const selectedModel = useSelectedAiModel(workspace?.id || demoWorkspace?.id);
  const aiRunner = useAiBuilderRunner();
  const [prompt, setPrompt] = useState(_session.prompt || '');
  const [knowledgeFiles, setKnowledgeFiles] = useState<AiBuilderFile[]>([]);
  const [isParsingFiles, setIsParsingFiles] = useState(false);
  const [detailLevel, setDetailLevel] = useState<'short' | 'detailed'>(_session.detailLevel || 'detailed');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showLogs, setShowLogs] = useState(false);
  const [currentRun, setCurrentRun] = useState<AIAgentRun | null>(_session.currentRun || null);
  const [selections, setSelections] = useState<Record<string, boolean>>(_session.selections || {});
  const [isExecuting, setIsExecuting] = useState(false);
  const [executionResult, setExecutionResult] = useState<any>(null);
  const [copiedCaption, setCopiedCaption] = useState(false);

  const isGenerating = aiRunner.isGenerating;
  const generationLogs = aiRunner.logs;
  const etaSeconds = aiRunner.etaSeconds;
  const generationProgress = aiRunner.isGenerating
    ? {
        step: aiRunner.progress?.completed ?? 0,
        total: aiRunner.progress?.total ?? 1,
        message:
          aiRunner.logs[aiRunner.logs.length - 1]?.message ||
          'Analyzing request and building campaign framework...',
      }
    : null;

  // Persist active draft/preview session to sessionStorage so work survives reload,
  // but never persist already-executed runs or transient executionResult cards.
  useEffect(() => {
    const hasDraftRun = Boolean(currentRun && currentRun.status !== 'executed');
    if (!prompt && !hasDraftRun) {
      sessionStorage.removeItem(AI_SESSION_KEY);
      return;
    }
    try {
      sessionStorage.setItem(
        AI_SESSION_KEY,
        JSON.stringify({
          activeTab,
          prompt,
          detailLevel,
          currentRun: hasDraftRun ? currentRun : undefined,
          selections: hasDraftRun ? selections : undefined,
        })
      );
    } catch {
      // sessionStorage quota exceeded — ignore silently
    }
  }, [activeTab, prompt, detailLevel, currentRun, selections]);

  const resetBuilderToFresh = (targetTab: 'builder' | 'history' = 'builder') => {
    clearFinishedAiBuilderJob(activeWorkspace?.id, activeUser.id as string);
    sessionStorage.removeItem(AI_SESSION_KEY);
    setPrompt('');
    setCurrentRun(null);
    setSelections({});
    setExecutionResult(null);
    setShowLogs(false);
    setActiveTab(targetTab);
  };

  const clearAiSession = () => {
    resetBuilderToFresh('builder');
    showToast.success('AI session cleared. Ready for a new plan.');
  };

  const [historyRuns, setHistoryRuns] = useState<AIAgentRun[]>([]);
  const [historyCurrentPage, setHistoryCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 10;

  const activeUser = profile || { id: undefined, full_name: 'User', email: '', role: 'member' };
  const activeWorkspace = workspace || (demoWorkspace as any);

  const loadHistory = async () => {
    if (!activeWorkspace?.id || activeWorkspace.id === 'w1') return;
    try {
      const runs = await aiAgentService.listAgentRuns(activeWorkspace.id);
      setHistoryRuns(runs);
    } catch (err) {
      console.error(err);
    }
  };

  // Auto-purge any stale draft/preview from sessionStorage or localStorage if Recent Runs
  // confirms the run has already been Confirm & Execute-ed (status = 'executed' / 'confirmed').
  useEffect(() => {
    const targetId = currentRun?.id || aiRunner.currentRun?.id;
    if (!targetId || historyRuns.length === 0) return;
    const matched = historyRuns.find((r) => r.id === targetId);
    if (matched && (matched.status === 'executed' || matched.status === 'confirmed')) {
      clearFinishedAiBuilderJob(activeWorkspace?.id, activeUser?.id as string);
      sessionStorage.removeItem(AI_SESSION_KEY);
      if (currentRun?.id === targetId) {
        setCurrentRun(null);
        setSelections({});
        setPrompt('');
        setShowLogs(false);
        setExecutionResult(null);
      }
    }
  }, [historyRuns, currentRun?.id, aiRunner.currentRun?.id, activeWorkspace?.id, activeUser?.id]);

  useEffect(() => {
    if (activeWorkspace?.id && activeWorkspace.id !== 'w1') {
      settingsService.getUserPreferences(activeWorkspace.id).then((prefs) => {
        if (prefs.gemini_api_key) setApiKey(prefs.gemini_api_key);
      });
      loadHistory();
      if (activeUser?.id) {
        resumeAiBuilderJobIfNeeded(
          activeWorkspace.id,
          activeUser.id,
          activeUser.full_name || 'User',
          activeWorkspace.name || 'Workspace'
        );
      }
    }
  }, [activeWorkspace?.id, activeUser?.id]);

  useEffect(() => {
    if (activeTab === 'history' && activeWorkspace?.id && activeWorkspace.id !== 'w1') {
      loadHistory();
    }
  }, [activeTab, activeWorkspace?.id]);

  const initSelectionsForPlan = (plan: any) => {
    const next: Record<string, boolean> = {
      campaign: true,
      goals: true,
    };
    if (Array.isArray(plan?.tasks)) {
      plan.tasks.forEach((_: any, i: number) => {
        next[`task_${i}`] = true;
      });
    }
    setSelections(next);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setIsParsingFiles(true);
    try {
      const remaining = Math.max(0, 6 - knowledgeFiles.length);
      const selected = Array.from(files).slice(0, remaining);
      if (files.length > remaining) {
        showToast.info('Maksimal 6 file lampiran per kampanye.');
      }

      const extracted = await Promise.all(
        selected.map(async (file) => {
          try {
            const att = await extractAiAttachment(file);
            return {
              name: att.name,
              mimeType: att.mimeType,
              summary: att.summary,
              ...(att.extractedText ? { text: att.extractedText } : {}),
              ...(att.base64Data ? { data: att.base64Data } : {}),
            } as AiBuilderFile;
          } catch (err: any) {
            showToast.error(err?.message || `Gagal membaca ${file.name}`);
            return null;
          }
        })
      );

      const valid = extracted.filter((item): item is AiBuilderFile => Boolean(item));
      if (valid.length > 0) {
        setKnowledgeFiles((prev) => [...prev, ...valid]);
      }
    } finally {
      setIsParsingFiles(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const removeFile = (index: number) => {
    setKnowledgeFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleCancelGeneration = () => {
    cancelAiBuilderJob(activeWorkspace?.id, activeUser?.id as string);
    showToast.info('Plan generation cancelled.');
  };

  useEffect(() => {
    if (aiRunner.currentRun && aiRunner.currentRun.id !== currentRun?.id) {
      const matchedHistory = historyRuns.find((r) => r.id === aiRunner.currentRun?.id);
      if (
        aiRunner.currentRun.status === 'executed' ||
        matchedHistory?.status === 'executed' ||
        matchedHistory?.status === 'confirmed'
      ) {
        clearFinishedAiBuilderJob(activeWorkspace?.id, activeUser?.id as string);
        sessionStorage.removeItem(AI_SESSION_KEY);
        return;
      }
      setCurrentRun(aiRunner.currentRun);
      setExecutionResult(null);
      if (aiRunner.activeJob?.prompt && aiRunner.activeJob.prompt !== prompt) {
        setPrompt(aiRunner.activeJob.prompt);
      }
      if (aiRunner.activeJob?.detailLevel && aiRunner.activeJob.detailLevel !== detailLevel) {
        setDetailLevel(aiRunner.activeJob.detailLevel);
      }
      initSelectionsForPlan(aiRunner.currentRun.generated_plan);
      setActiveTab('builder');
      loadHistory();
    }
  }, [aiRunner.currentRun, historyRuns]);

  useEffect(() => {
    if (aiRunner.isGenerating && aiRunner.activeJob?.prompt && !prompt) {
      setPrompt(aiRunner.activeJob.prompt);
      setDetailLevel(aiRunner.activeJob.detailLevel);
      setShowLogs(true);
    }
  }, [aiRunner.isGenerating, aiRunner.activeJob?.id]);

  const handleGeneratePlan = async (overridePrompt?: string | any) => {
    const targetPrompt = typeof overridePrompt === 'string' ? overridePrompt : prompt;
    if (!targetPrompt.trim() || isGenerating) return;

    if (typeof overridePrompt === 'string' && targetPrompt !== prompt) {
      setPrompt(targetPrompt);
    }

    if (!activeWorkspace?.id || !activeUser?.id) {
      showToast.error('Workspace atau profil belum siap.');
      return;
    }

    setExecutionResult(null);
    setCurrentRun(null);
    setShowLogs(true);

    await startAiBuilderJob({
      workspaceId: activeWorkspace.id,
      userId: activeUser.id as string,
      userName: activeUser.full_name || 'User',
      workspaceName: activeWorkspace.name || 'Workspace',
      prompt: targetPrompt,
      detailLevel,
      model: selectedModel,
      apiKey,
      files: knowledgeFiles,
    });
  };

  const handleExecutePlan = async () => {
    if (!currentRun || isExecuting || !activeWorkspace?.id) return;
    try {
      setIsExecuting(true);
      const result = await aiAgentService.executeCampaignPlan(
        currentRun.id,
        activeWorkspace.id,
        activeUser.id as string,
        currentRun.generated_plan,
        selections
      );
      // Clear persisted draft/preview state immediately so the executed plan
      // moves to Recent Runs only and does not reopen as Plan Preview.
      clearFinishedAiBuilderJob(activeWorkspace.id, activeUser.id as string);
      sessionStorage.removeItem(AI_SESSION_KEY);
      setCurrentRun(null);
      setSelections({});
      setPrompt('');
      setShowLogs(false);
      setExecutionResult(result);
      if (Array.isArray(result.failedTasks) && result.failedTasks.length > 0) {
        showToast.info(
          `Campaign dibuat, tetapi ${result.failedTasks.length} task gagal disimpan.`
        );
      } else {
        showToast.success('Campaign created successfully!');
      }
      loadHistory();
    } catch (err: any) {
      console.error(err);
      showToast.error(err.message || 'Failed to execute plan');
    } finally {
      setIsExecuting(false);
    }
  };

  const toggleSelection = (key: string) => {
    setSelections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const getPriorityBadgeStyle = (priority?: string) => {
    const p = (priority || 'Medium').toLowerCase();
    if (p === 'high' || p === 'urgent') return 'bg-[#FEE2E2] text-[#B91C1C]';
    if (p === 'low') return 'bg-[#DCFCE7] text-[#15803D]';
    return 'bg-[#FFEDD5] text-[#C2410C]';
  };

  const getPreviewCaption = (plan: any) => {
    const title = plan?.campaign?.title || 'Campaign Launch';
    const desc =
      plan?.campaign?.description ||
      plan?.tasks?.[0]?.description ||
      'Structured campaign content deliverables and coordinated multi-channel rollout.';
    const firstTask = plan?.tasks?.[0]?.title;
    const hook = `[HOOK] ${title}`;
    const body = firstTask ? `${desc} Next deliverable: ${firstTask}.` : desc;
    const slugTag = title.replace(/[^a-zA-Z0-9]+/g, '').slice(0, 20) || 'Campaign';
    const tags = `#MediaFlowPro #${slugTag} #ContentStrategy`;
    return { hook, body, tags, fullText: `${hook}\n\n${body}\n\n${tags}` };
  };

  const handleCopyCaption = (captionText: string) => {
    navigator.clipboard.writeText(captionText);
    setCopiedCaption(true);
    showToast.success('Caption brief copied to clipboard.');
    setTimeout(() => setCopiedCaption(false), 1800);
  };

  const isPreviewMode = activeTab === 'builder' && Boolean(currentRun?.generated_plan) && !executionResult;

  const renderBuilderTab = () => {
    if (executionResult) {
      return (
        <div className="w-full">
          <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-8 text-center space-y-5">
            <div className="w-12 h-12 bg-[#DCFCE7] text-[#15803D] rounded-[12px] flex items-center justify-center mx-auto">
              <Check size={24} />
            </div>
            <div>
              <h2 className="text-[20px] font-bold text-[#14151A] dark:text-white">Campaign Inserted Successfully</h2>
              <p className="text-[13px] text-[#666D7C] dark:text-slate-400 mt-1">
                Your structured campaign, selected deliverables, subtasks, and publication goals are now live.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 sm:gap-3 py-4 border-y border-[#EAECEF] dark:border-slate-800">
              <div className="bg-[#FAFAFB] dark:bg-slate-800/40 rounded-[10px] p-2.5 sm:p-3">
                <div className="text-[20px] sm:text-[22px] font-bold text-[#14151A] dark:text-white tabular-nums">
                  {executionResult.tasks?.length || 0}
                </div>
                <div className="text-[10px] sm:text-[11px] font-semibold text-[#666D7C] uppercase tracking-wider mt-0.5 truncate">Tasks</div>
              </div>
              <div className="bg-[#FAFAFB] dark:bg-slate-800/40 rounded-[10px] p-2.5 sm:p-3">
                <div className="text-[20px] sm:text-[22px] font-bold text-[#14151A] dark:text-white tabular-nums">
                  {executionResult.subtasks || 0}
                </div>
                <div className="text-[10px] sm:text-[11px] font-semibold text-[#666D7C] uppercase tracking-wider mt-0.5 truncate">Subtasks</div>
              </div>
              <div className="bg-[#FAFAFB] dark:bg-slate-800/40 rounded-[10px] p-2.5 sm:p-3">
                <div className="text-[20px] sm:text-[22px] font-bold text-[#14151A] dark:text-white tabular-nums">
                  {executionResult.goals || 0}
                </div>
                <div className="text-[10px] sm:text-[11px] font-semibold text-[#666D7C] uppercase tracking-wider mt-0.5 truncate">Goals</div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => resetBuilderToFresh('builder')}
                className="h-[38px] px-4 rounded-[8px] font-semibold text-[12.5px] text-[#14151A] bg-[#F4F5F7] hover:bg-[#EAECEF] border border-[#EAECEF] transition-colors cursor-pointer"
              >
                Create New Blueprint
              </button>
              {executionResult.campaign?.id && (
                <button
                  type="button"
                  onClick={() => navigate(`/projects/${executionResult.campaign.id}`)}
                  className="h-[38px] px-5 rounded-[8px] font-semibold text-[12.5px] text-white bg-[#18181B] hover:bg-[#27272A] transition-colors cursor-pointer"
                >
                  Open Campaign
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }

    if (currentRun && currentRun.generated_plan && currentRun.status !== 'executed') {
      const plan = currentRun.generated_plan;
      const tasks = Array.isArray(plan.tasks) ? plan.tasks : [];
      const selectedTaskCount = tasks.filter((_: any, idx: number) => !!selections[`task_${idx}`]).length;
      const totalSubtasks = tasks.reduce(
        (sum: number, t: any) => sum + (Array.isArray(t.subtasks) ? t.subtasks.length : 0),
        0
      );
      const goals = Array.isArray(plan.publication_goals) ? plan.publication_goals : [];
      const caption = getPreviewCaption(plan);

      return (
        <div className="space-y-4">
          {/* Source Prompt & Attachment Bar matching TrgSx */}
          <div className="bg-[#FAFAFB] dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[11px] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <span className="px-2 py-0.5 rounded-[5px] bg-[#EEF2FF] text-[#4338CA] text-[10px] font-bold tracking-wider uppercase shrink-0">
                PROMPT
              </span>
              <p className="text-[12px] font-medium text-[#14151A] dark:text-slate-200 truncate">
                &ldquo;{currentRun.prompt || prompt}&rdquo;
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              {knowledgeFiles.map((f, idx) => (
                <span
                  key={idx}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-[7px] text-[11px] font-semibold text-[#14151A] dark:text-slate-200"
                >
                  <FileText size={12} className="text-[#666D7C]" />
                  {f.name}
                </span>
              ))}
              <button
                type="button"
                onClick={() => setCurrentRun(null)}
                className="px-2.5 py-1 bg-white dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-[7px] text-[11px] font-semibold text-[#666D7C] hover:text-[#14151A] cursor-pointer"
              >
                Edit Prompt
              </button>
            </div>
          </div>

          {/* Two-Column Preview Grid matching TrgSx (1fr + 390px) */}
          <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_390px] gap-[18px] items-start">
            {/* Left Main Preview */}
            <div className="min-w-0 space-y-4">
              {/* Campaign Details (Mandatory) Card */}
              {plan.campaign && (
                <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-[18px] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="w-[17px] h-[17px] rounded-[5px] bg-[#18181B] text-white flex items-center justify-center shrink-0">
                        <Check size={11} strokeWidth={3} />
                      </span>
                      <h3 className="text-[14px] font-bold text-[#14151A] dark:text-white">
                        Campaign Details (Mandatory)
                      </h3>
                    </div>
                    <span className="px-2 py-0.5 rounded-[6px] bg-[#DCFCE7] text-[#15803D] text-[10.5px] font-semibold">
                      Editable before insert
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-[#667085] block">
                        Campaign Title
                      </label>
                      <input
                        type="text"
                        value={plan.campaign.title || ''}
                        onChange={(e) => {
                          const newPlan = { ...plan, campaign: { ...plan.campaign, title: e.target.value } };
                          setCurrentRun({ ...currentRun, generated_plan: newPlan });
                        }}
                        className="w-full h-[36px] px-2.5 bg-[#F4F5F7] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-[8px] text-[12.5px] font-medium text-[#14151A] dark:text-white outline-none focus:border-[#7C6AF2]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-[#667085] block">
                        Description
                      </label>
                      <textarea
                        value={plan.campaign.description || ''}
                        onChange={(e) => {
                          const newPlan = { ...plan, campaign: { ...plan.campaign, description: e.target.value } };
                          setCurrentRun({ ...currentRun, generated_plan: newPlan });
                        }}
                        rows={2}
                        className="w-full px-2.5 py-1.5 bg-[#F4F5F7] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-[8px] text-[12px] text-[#14151A] dark:text-slate-200 outline-none focus:border-[#7C6AF2] resize-none"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Generated Tasks & Subtasks Preview */}
              {tasks.length > 0 && (
                <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-[18px] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <CheckSquare size={15} className="text-[#7C6AF2]" />
                      <h3 className="text-[14px] font-bold text-[#14151A] dark:text-white">
                        Tasks &amp; Subtasks to Insert ({selectedTaskCount} of {tasks.length} Selected)
                      </h3>
                    </div>
                    <span className="text-[11.5px] text-[#667085]">Toggle items before saving</span>
                  </div>

                  <div className="space-y-2.5">
                    {tasks.map((task: any, i: number) => {
                      const isChecked = !!selections[`task_${i}`];
                      return (
                        <div
                          key={i}
                          className={`rounded-[11px] border p-3 space-y-2 transition-colors ${
                            isChecked
                              ? 'bg-[#FAFAFB] dark:bg-slate-800/40 border-[#EAECEF] dark:border-slate-700'
                              : 'bg-white dark:bg-slate-900 border-[#EAECEF] dark:border-slate-800 opacity-70'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2.5">
                            <div className="flex items-start gap-2.5 flex-1 min-w-0">
                              <button
                                type="button"
                                onClick={() => toggleSelection(`task_${i}`)}
                                className={`mt-0.5 w-4 h-4 rounded-[4px] flex items-center justify-center shrink-0 border transition-colors cursor-pointer ${
                                  isChecked
                                    ? 'bg-[#18181B] border-[#18181B] text-white'
                                    : 'bg-white dark:bg-slate-800 border-[#D4D6DC] dark:border-slate-600'
                                }`}
                              >
                                {isChecked && <Check size={10} strokeWidth={3} />}
                              </button>
                              <input
                                type="text"
                                value={task.title}
                                onChange={(e) => {
                                  const nextTasks = [...tasks];
                                  nextTasks[i] = { ...nextTasks[i], title: e.target.value };
                                  setCurrentRun({
                                    ...currentRun,
                                    generated_plan: { ...plan, tasks: nextTasks },
                                  });
                                }}
                                className="flex-1 min-w-0 bg-transparent border-none text-[13px] font-semibold text-[#14151A] dark:text-white p-0 focus:outline-none"
                              />
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded-[5px] text-[10px] font-bold uppercase shrink-0 ${getPriorityBadgeStyle(task.priority)}`}
                            >
                              {task.priority || 'Medium'}
                            </span>
                          </div>

                          {task.description && (
                            <p className="text-[11.5px] text-[#666D7C] dark:text-slate-400 pl-6 leading-snug line-clamp-2">
                              {task.description}
                            </p>
                          )}

                          {Array.isArray(task.subtasks) && task.subtasks.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pl-6 pt-0.5">
                              {task.subtasks.map((sub: any, j: number) => (
                                <span
                                  key={j}
                                  className="px-2 py-0.5 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-700 rounded-[6px] text-[11px] text-[#14151A] dark:text-slate-300"
                                >
                                  {sub.title}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Right AI Outputs & Actions Column matching TrgSx */}
            <div className="min-w-0 space-y-4">
              {/* Publication Goals Preview */}
              <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-[18px] space-y-2.5">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleSelection('goals')}
                    className={`w-4 h-4 rounded-[4px] flex items-center justify-center shrink-0 border transition-colors cursor-pointer ${
                      selections['goals']
                        ? 'bg-[#18181B] border-[#18181B] text-white'
                        : 'bg-white border-[#D4D6DC]'
                    }`}
                  >
                    {selections['goals'] && <Check size={10} strokeWidth={3} />}
                  </button>
                  <h3 className="text-[14px] font-bold text-[#14151A] dark:text-white">
                    Publication Goals ({goals.length})
                  </h3>
                </div>

                {goals.length === 0 ? (
                  <p className="text-[12px] text-[#666D7C]">No publication goals generated for this plan.</p>
                ) : (
                  <div className="space-y-2">
                    {goals.map((g: any, i: number) => (
                      <div
                        key={i}
                        className="bg-[#FAFAFB] dark:bg-slate-800/40 border border-[#EAECEF] dark:border-slate-800 rounded-[9px] px-2.5 py-2"
                      >
                        <div className="text-[12.5px] font-semibold text-[#14151A] dark:text-white">{g.title}</div>
                        <div className="text-[11px] text-[#666D7C] mt-0.5">
                          Target: {g.target_value} {g.metric}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* AI Campaign Summary Brief + Pipeline Log + Actions */}
              <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-[18px] space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[14px] font-bold text-[#14151A] dark:text-white">
                    Campaign Summary Brief
                  </h3>
                  <span className="px-2 py-0.5 rounded-[5px] bg-[#EEF2FF] text-[#4338CA] text-[10px] font-bold uppercase">
                    Brief Preview
                  </span>
                </div>

                <div className="bg-[#FAFAFB] dark:bg-slate-800/40 border border-[#EAECEF] dark:border-slate-800 rounded-[10px] p-3 space-y-1.5">
                  <p className="text-[12px] font-bold text-[#14151A] dark:text-white leading-snug">{caption.hook}</p>
                  <p className="text-[12px] text-[#666D7C] dark:text-slate-300 leading-relaxed">{caption.body}</p>
                  <p className="text-[11px] font-semibold text-[#7C6AF2]">{caption.tags}</p>
                </div>

                <div className="bg-[#F0FDF4] border border-[#BBF7D0] rounded-[8px] px-2.5 py-2 space-y-1">
                  <p className="text-[11px] font-semibold text-[#15803D]">✓ Phase 1: Campaign blueprint structured</p>
                  <p className="text-[11px] font-semibold text-[#15803D]">
                    ✓ Phase 2: {tasks.length} tasks, {totalSubtasks} subtasks &amp; {goals.length} goals ready
                  </p>
                </div>

                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    onClick={handleExecutePlan}
                    disabled={isExecuting}
                    className="w-full h-[38px] bg-[#18181B] hover:bg-[#27272A] disabled:opacity-50 text-white rounded-[9px] text-[12.5px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    {isExecuting ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={13} />}
                    {isExecuting ? 'Inserting Campaign...' : 'Confirm & Insert into Campaign'}
                  </button>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopyCaption(caption.fullText)}
                      className="h-[32px] bg-[#F4F5F7] hover:bg-[#EAECEF] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-[7px] text-[11.5px] font-semibold text-[#14151A] dark:text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {copiedCaption ? <Check size={12} className="text-[#15803D]" /> : <Copy size={12} />}
                      {copiedCaption ? 'Copied' : 'Copy Caption'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleGeneratePlan(currentRun.prompt)}
                      disabled={isExecuting || isGenerating}
                      className="h-[32px] bg-[#F4F5F7] hover:bg-[#EAECEF] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-[7px] text-[11.5px] font-semibold text-[#14151A] dark:text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw size={12} /> Regenerate
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      );
    }

    // Composer Input View (before a plan is generated)
    return (
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-4 items-start">
        <div className="min-w-0 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-4 sm:p-5 space-y-4">
          <div className="flex items-start gap-3 pb-3 border-b border-[#EAECEF] dark:border-slate-800">
            <div className="w-9 h-9 rounded-[10px] bg-[#EEF2FF] text-[#7C6AF2] flex items-center justify-center shrink-0">
              <Sparkles size={18} />
            </div>
            <div>
              <h2 className="text-[15px] font-bold text-[#14151A] dark:text-white">
                AI Campaign Blueprint Builder
              </h2>
              <p className="text-[12.5px] text-[#666D7C] mt-0.5">
                Describe the campaign rollout or attach reference briefs (PDF, Word, Excel, CSV, TXT, Images) to generate tasks, subtasks, and publication goals.
              </p>
            </div>
          </div>

          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            disabled={isGenerating}
            placeholder="Example: Create a 2-week Madrasah Awareness rollout with video interviews, Instagram carousels, press release, and measurable goals."
            className="w-full min-h-[160px] p-3.5 bg-[#FAFAFB] dark:bg-slate-800/40 border border-[#EAECEF] dark:border-slate-700 rounded-[10px] text-[13.5px] text-[#14151A] dark:text-white placeholder-[#667085] focus:border-[#7C6AF2] focus:outline-none resize-y leading-relaxed"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#666D7C]">Detail Level:</span>
              <div className="inline-flex gap-1 p-[3px] rounded-[8px] bg-[#F4F5F7] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => setDetailLevel('short')}
                  disabled={isGenerating}
                  className={`px-2.5 py-1 rounded-[6px] text-[11.5px] font-semibold transition-colors cursor-pointer ${
                    detailLevel === 'short'
                      ? 'bg-white dark:bg-slate-900 text-[#14151A] dark:text-white border border-[#EAECEF] dark:border-slate-700'
                      : 'text-[#666D7C] border border-transparent'
                  }`}
                >
                  Brief (Fast)
                </button>
                <button
                  type="button"
                  onClick={() => setDetailLevel('detailed')}
                  disabled={isGenerating}
                  className={`px-2.5 py-1 rounded-[6px] text-[11.5px] font-semibold transition-colors cursor-pointer ${
                    detailLevel === 'detailed'
                      ? 'bg-white dark:bg-slate-900 text-[#14151A] dark:text-white border border-[#EAECEF] dark:border-slate-700'
                      : 'text-[#666D7C] border border-transparent'
                  }`}
                >
                  Detailed Plan
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <AiModelPicker
                workspaceId={activeWorkspace?.id}
                disabled={isGenerating}
                placement="down"
                align="right"
              />
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileUpload}
                className="hidden"
                multiple
                accept="image/*,.pdf,.docx,.xlsx,.xls,.csv,.tsv,.txt,.md,.json,.xml,.html,.log"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isGenerating || isParsingFiles}
                className="h-[36px] px-3 bg-white dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 hover:bg-[#F8F9FB] rounded-[8px] text-[12px] font-semibold text-[#14151A] dark:text-slate-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isParsingFiles ? <Loader2 size={14} className="animate-spin" /> : <Paperclip size={14} />}
                {isParsingFiles ? 'Reading files...' : 'Attach Files'}
              </button>
              <button
                type="button"
                onClick={() => handleGeneratePlan()}
                disabled={!prompt.trim() || isGenerating || isParsingFiles}
                className="h-[36px] px-4 bg-[#18181B] hover:bg-[#27272A] disabled:opacity-40 text-white rounded-[8px] text-[12.5px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                {isGenerating ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                Generate Plan
              </button>
            </div>
          </div>

          {knowledgeFiles.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {knowledgeFiles.map((f, i) => (
                <div
                  key={i}
                  className="flex items-center gap-1.5 px-2.5 py-1 bg-[#F8F9FB] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-[7px] text-[11.5px] font-semibold text-[#14151A] dark:text-slate-200"
                >
                  <FileText size={12} className="text-[#7C6AF2]" />
                  <span className="truncate max-w-[180px]">{f.name}</span>
                  <button
                    type="button"
                    onClick={() => removeFile(i)}
                    className="p-0.5 text-[#667085] hover:text-[#14151A] cursor-pointer"
                    title="Remove file"
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Generation Progress Card */}
          {generationProgress && (
            <div className="min-w-0 overflow-hidden p-4 bg-[#FAFAFB] dark:bg-slate-800/40 border border-[#EAECEF] dark:border-slate-700 rounded-[12px] space-y-3">
              <div className="flex items-center justify-between gap-3 min-w-0">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <Loader2 size={15} className="animate-spin text-[#7C6AF2] shrink-0" />
                  <span className="text-[12.5px] font-semibold text-[#14151A] dark:text-white truncate block">
                    {generationProgress.message}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCancelGeneration}
                  className="px-2.5 py-1 text-[11.5px] font-semibold text-[#B91C1C] bg-[#FEE2E2]/60 hover:bg-[#FEE2E2] rounded-[7px] cursor-pointer shrink-0"
                >
                  Cancel
                </button>
              </div>

              <div className="w-full bg-[#EAECEF] dark:bg-slate-700 rounded-full h-2 overflow-hidden">
                <div
                  className="h-full bg-[#7C6AF2] transition-all duration-500"
                  style={{ width: `${Math.max((generationProgress.step / generationProgress.total) * 100, 6)}%` }}
                />
              </div>

              {generationProgress.total > 1 && generationProgress.total < 100 && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium">
                  <button
                    type="button"
                    onClick={() => setShowLogs(!showLogs)}
                    className="flex items-center gap-1 text-[#7C6AF2] font-semibold cursor-pointer"
                  >
                    <Terminal size={12} />
                    {showLogs ? 'Hide Logs' : 'View AI Activity'}
                    {showLogs ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                  </button>
                  <div className="flex items-center gap-2">
                    {etaSeconds !== null && (
                      <span className="text-[#666D7C] font-mono bg-white border border-[#EAECEF] px-2 py-0.5 rounded-[5px] flex items-center gap-1">
                        <Timer size={10} />
                        {etaSeconds > 60 ? `~${Math.floor(etaSeconds / 60)}m ${etaSeconds % 60}s` : `~${etaSeconds}s`}
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-full bg-[#EEF2FF] text-[#4338CA] font-semibold">
                      Batch {generationProgress.step} / {generationProgress.total}
                    </span>
                  </div>
                </div>
              )}

              {showLogs && (
                <div className="min-w-0 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-700 rounded-[10px] p-3 max-h-[200px] overflow-y-auto overflow-x-hidden space-y-1.5">
                  {generationLogs.map((log, idx) => (
                    <div key={idx} className="min-w-0 text-[11px] text-[#666D7C] flex items-start gap-2">
                      <span className="font-mono text-[#667085] shrink-0">
                        {new Date(log.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                      </span>
                      <span className="min-w-0 flex-1 break-words text-[#14151A] dark:text-slate-300">{log.message}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Blueprint Templates Column */}
        <div className="min-w-0 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-[13.5px] font-bold text-[#14151A] dark:text-white">Prompt Blueprints</h3>
            <span className="px-2 py-0.5 rounded-full bg-[#EEF2FF] text-[#4338CA] text-[10.5px] font-semibold">
              Quick Fill
            </span>
          </div>
          <div className="space-y-2.5">
            {[
              {
                label: 'Madrasah Awareness Rollout',
                text: 'Create a 2-week Madrasah Awareness rollout with video interviews, Instagram carousels, press release, and measurable goals.',
              },
              {
                label: 'Product Launch Multi-Channel',
                text: 'Create a 2-week content campaign for a product launch on Instagram, YouTube, and Website with 10 design and publishing tasks.',
              },
              {
                label: 'Program Announcement Sprint',
                text: 'Create a 1-week content campaign to announce a new program launch, including carousels, press release, and short video.',
              },
            ].map((tpl, i) => (
              <button
                type="button"
                key={i}
                onClick={() => setPrompt(tpl.text)}
                className="w-full text-left p-3 rounded-[10px] border border-[#EAECEF] dark:border-slate-800 bg-[#FAFAFB] dark:bg-slate-800/40 hover:border-[#7C6AF2] transition-colors cursor-pointer"
              >
                <div className="text-[11px] font-bold text-[#7C6AF2] uppercase tracking-wider mb-1">
                  {tpl.label}
                </div>
                <p className="text-[12px] text-[#666D7C] dark:text-slate-300 leading-snug">&ldquo;{tpl.text}&rdquo;</p>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  };

  const renderHistoryTab = () => {
    const totalPages = Math.ceil(historyRuns.length / ITEMS_PER_PAGE);
    const paginatedRuns = historyRuns.slice((historyCurrentPage - 1) * ITEMS_PER_PAGE, historyCurrentPage * ITEMS_PER_PAGE);

    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-[16px] font-bold text-[#14151A] dark:text-white">AI Generation History</h2>
          <button
            type="button"
            onClick={loadHistory}
            className="h-[32px] px-3 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[8px] text-[12px] font-semibold text-[#14151A] dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw size={12} /> Refresh
          </button>
        </div>

        {historyRuns.length === 0 ? (
          <div className="text-center py-14 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] text-[#666D7C] text-[13px]">
            <History size={26} className="mx-auto mb-2 text-[#667085]" />
            No AI generation history yet.
          </div>
        ) : (
          <>
            <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] divide-y divide-[#EAECEF] dark:divide-slate-800 overflow-hidden">
              {paginatedRuns.map((run) => (
                <div
                  key={run.id}
                  className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FAFAFB] dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] text-[#667085] mb-0.5">
                      {new Date(run.created_at || '').toLocaleString()}
                    </div>
                    <div className="text-[13.5px] font-semibold text-[#14151A] dark:text-white line-clamp-1">
                      {run.prompt}
                    </div>
                    <span className="mt-1.5 px-2.5 py-0.5 rounded-full bg-[#F4F5F7] dark:bg-slate-800 text-[#666D7C] text-[11px] font-semibold inline-block capitalize">
                      {run.status}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {(run.status === 'draft' || run.status === 'previewed') && (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const fullRun = run.generated_plan?.campaign
                              ? run
                              : await aiAgentService.getAgentRun(run.id);
                            setCurrentRun(fullRun);
                            setPrompt(fullRun.prompt || '');
                            setExecutionResult(null);
                            initSelectionsForPlan(fullRun.generated_plan);
                            setActiveTab('builder');
                          } catch (err: any) {
                            showToast.error(err?.message || 'Gagal memuat detail rencana AI.');
                          }
                        }}
                        className="h-[30px] px-3 rounded-[7px] text-[12px] font-semibold bg-[#18181B] text-white cursor-pointer"
                      >
                        Resume Preview
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setCurrentRun(null);
                        setExecutionResult(null);
                        setPrompt(run.prompt || '');
                        setActiveTab('builder');
                      }}
                      className="h-[30px] px-3 rounded-[7px] text-[12px] font-semibold text-[#14151A] dark:text-slate-200 bg-[#F4F5F7] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw size={12} />
                      Load Prompt
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {totalPages > 1 && (
              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setHistoryCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={historyCurrentPage === 1}
                  className="h-[34px] px-3.5 text-[12.5px] font-semibold text-[#14151A] bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-700 rounded-[8px] disabled:opacity-40 cursor-pointer"
                >
                  Previous
                </button>
                <div className="text-[12.5px] text-[#666D7C] font-medium">
                  Page {historyCurrentPage} of {totalPages}
                </div>
                <button
                  type="button"
                  onClick={() => setHistoryCurrentPage((p) => Math.min(totalPages, p + 1))}
                  disabled={historyCurrentPage === totalPages}
                  className="h-[34px] px-3.5 text-[12.5px] font-semibold text-[#14151A] bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-700 rounded-[8px] disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </div>
    );
  };

  return (
    <div className="mobile-page-canvas flex-1 min-w-0 min-h-0 h-full bg-[#F8F9FB] sm:bg-white dark:bg-slate-950 flex flex-col overflow-hidden relative">
      {/* Main Content Scroll Area */}
      <div
        className={`flex-1 min-w-0 overflow-y-auto overflow-x-hidden ${
          activeTab === 'chat' ? 'flex flex-col' : 'px-4 sm:px-7 pt-3 sm:pt-6 pb-28 sm:pb-10'
        }`}
      >
        <div
          className={`${
            activeTab === 'chat'
              ? 'collapse-on-keyboard px-4 sm:px-7 pt-2.5 sm:pt-6 pb-2.5 sm:pb-3.5 border-b border-[#EAECEF] dark:border-slate-800 shrink-0'
              : 'min-w-0 w-full space-y-4 sm:space-y-5'
          }`}
        >
          <PageHeader
            breakpoint="xl"
            hideTextOnMobile={!isPreviewMode}
            title="AI Assistant"
            badge={
              isPreviewMode ? (
                <span className={`${PAGE_HEADER_BADGE_CLASS} bg-[#F4F1FE] dark:bg-indigo-950/60 text-[#7C6AF2] dark:text-indigo-300`}>
                  Plan Preview
                </span>
              ) : undefined
            }
            subtitle={
              isPreviewMode
                ? 'Review, edit, and select which AI-generated campaign details, tasks, subtasks, and publication goals to insert.'
                : 'Draft, preview, and publish structured campaign plans and deliverables with Gemini & DeepSeek AI.'
            }
            actionsClassName="flex flex-wrap items-center gap-2 sm:gap-2.5 shrink-0 w-full sm:w-auto min-w-0"
            actions={
              <>
              <div className="overflow-x-auto max-w-full min-w-0 scrollbar-hide">
                <div className="inline-flex gap-1 p-[3px] rounded-[9px] bg-[#F4F5F7] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 min-w-max">
                  <button
                    type="button"
                    onClick={() => setActiveTab('chat')}
                    className={`touch-hit px-3 py-1.5 rounded-[7px] text-[12px] transition-colors cursor-pointer ${
                      activeTab === 'chat'
                        ? 'bg-white dark:bg-slate-900 text-[#14151A] dark:text-white font-semibold border border-[#EAECEF] dark:border-slate-700'
                        : 'text-[#666D7C] font-medium hover:text-[#14151A] border border-transparent'
                    }`}
                  >
                    <span className="sm:hidden">Chat</span><span className="hidden sm:inline">Chat Assistant</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('builder')}
                    className={`touch-hit px-3 py-1.5 rounded-[7px] text-[12px] transition-colors cursor-pointer ${
                      activeTab === 'builder'
                        ? 'bg-white dark:bg-slate-900 text-[#14151A] dark:text-white font-semibold border border-[#EAECEF] dark:border-slate-700'
                        : 'text-[#666D7C] font-medium hover:text-[#14151A] border border-transparent'
                    }`}
                  >
                    <span className="sm:hidden">Builder</span><span className="hidden sm:inline">Campaign Builder</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('history')}
                    className={`touch-hit px-3 py-1.5 rounded-[7px] text-[12px] transition-colors cursor-pointer ${
                      activeTab === 'history'
                        ? 'bg-white dark:bg-slate-900 text-[#14151A] dark:text-white font-semibold border border-[#EAECEF] dark:border-slate-700'
                        : 'text-[#666D7C] font-medium hover:text-[#14151A] border border-transparent'
                    }`}
                  >
                    <span className="sm:hidden">Runs ({historyRuns.length})</span><span className="hidden sm:inline">Recent Runs ({historyRuns.length})</span>
                  </button>
                </div>
              </div>

              {/* Clear session button — only show when there's active session data */}
              {(currentRun || executionResult || prompt) && !isGenerating && (
                <button
                  type="button"
                  onClick={clearAiSession}
                  title="Clear current session and start fresh"
                  className="h-[34px] px-3 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 hover:bg-red-50 dark:hover:bg-red-950/30 text-[#666D7C] hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 rounded-[8px] text-[12px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <RefreshCw size={12} /> New Session
                </button>
              )}

              {isPreviewMode && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleGeneratePlan(currentRun?.prompt)}
                    disabled={isExecuting || isGenerating}
                    className="h-[34px] px-3 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 hover:bg-[#F8F9FB] text-[#14151A] dark:text-white rounded-[8px] text-[12px] font-semibold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw size={13} /> Regenerate
                  </button>
                  <button
                    type="button"
                    onClick={handleExecutePlan}
                    disabled={isExecuting}
                    className="h-[34px] px-3.5 bg-[#18181B] hover:bg-[#27272A] text-white rounded-[8px] text-[12.5px] font-semibold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    {isExecuting ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                    {isExecuting ? 'Executing...' : 'Confirm & Execute'}
                  </button>
                </div>
              )}
            </>
            }
          />

          {activeTab === 'builder' && renderBuilderTab()}
          {activeTab === 'history' && renderHistoryTab()}
        </div>

        {activeTab === 'chat' && (
          <div className="flex-1 min-h-0 flex flex-col">
            <ChatAssistant />
          </div>
        )}
      </div>
    </div>
  );
}
