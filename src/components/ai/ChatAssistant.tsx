import { useDemoStore } from '../../store/demoStore';
import React, { useState, useEffect, useRef } from 'react';
import {
  Sparkles,
  ArrowUp,
  Loader2,
  CheckSquare,
  Copy,
  Check,
  Settings,
  Plus,
  FolderKanban,
  RotateCcw,
  Globe,
  ExternalLink,
  Wrench,
  PanelLeft,
  Trash2,
  Maximize2,
  Minimize2,
  Paperclip,
  ChevronDown,
  FileText,
  FileSpreadsheet,
  Image as ImageIcon,
  Mic,
  Square,
  X,
  CheckCircle2,
  ShieldAlert,
} from 'lucide-react';
import { AiMarkdownRenderer } from './AiMarkdownRenderer';
import { AiModelPicker } from './AiModelPicker';
import { MobileSheetLayer, isInsideMenuSheet } from '../ui/MobileSheetLayer';
import { AiSkillsModal } from './AiSkillsModal';
import { AiChatSidebar } from './AiChatSidebar';
import { useAppStore } from '../../store/appStore';
import { useAuthStore, WorkspaceInfo } from '../../store/authStore';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { taskService } from '../../services/taskService';
import { sectionService } from '../../services/sectionService';
import { settingsService } from '../../services/settingsService';
import {
  aiWorkspaceContextService,
  WorkspaceFullSnapshot,
} from '../../services/aiWorkspaceContextService';
import { useSelectedAiModel } from '../../hooks/useSelectedAiModel';
import { useVoiceDictation } from '../../hooks/useVoiceDictation';
import { clearQueryCache } from '../../lib/queryCache';
import {
  AiExtractedAttachment,
  extractAiAttachment,
} from '../../lib/aiFileExtractor';
import {
  clearActiveChatThread,
  clearAiChatHistory,
  deleteChatMessage,
  deleteChatSessions,
  getDisplayContextWindowTokens,
  renameChatSession,
  resumeAiChatJobIfNeeded,
  sendChatMessageJob,
  startNewChatSession,
  switchChatSession,
  togglePinChatSession,
  updateChatMessageActionStates,
  useAiChatRunner,
} from '../../lib/aiChatRunner';
import {
  executeWorkspaceActions,
  getActionChangeChips,
  getActionEntityBadge,
  parseAiWorkspaceActions,
  ProposedWorkspaceAction,
} from '../../lib/aiWorkspaceActions';
import {
  AiSkill,
  buildSkillsPromptSection,
  loadAiSkills,
  matchSkillsForContext,
  normalizeSkillsList,
  saveAiSkills,
} from '../../lib/aiSkills';
import { marked } from 'marked';
import { Task, Project } from '../../types';
import { showToast } from '../../lib/toast';

export function ChatAssistant() {
  const { selectedTaskId } = useAppStore();
  const { projects, currentWorkspace: demoWorkspace } = useDemoStore();
  const {
    profile,
    workspace: authWorkspace,
    allWorkspaces,
    switchWorkspace,
    refreshWorkspaces,
  } = useAuthStore();
  const { projectId } = useParams<{ projectId: string }>();
  const location = useLocation();

  const [chatInput, setChatInput] = useState('');
  const [isCreatingTasks, setIsCreatingTasks] = useState(false);
  const [executingActionKey, setExecutingActionKey] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isSkillsOpen, setIsSkillsOpen] = useState(false);
  const [isHistorySidebarOpen, setIsHistorySidebarOpen] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('mfp:ai_history_sidebar_open');
      if (saved !== null) return saved === 'true';
    } catch {
      // ignore storage errors
    }
    return typeof window !== 'undefined' ? window.innerWidth >= 1024 : true;
  });
  const [isFolderMenuOpen, setIsFolderMenuOpen] = useState(false);

  const toggleHistorySidebar = (force?: boolean) => {
    setIsHistorySidebarOpen((prev) => {
      const next = typeof force === 'boolean' ? force : !prev;
      try {
        localStorage.setItem('mfp:ai_history_sidebar_open', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };
  const [pendingAttachments, setPendingAttachments] = useState<AiExtractedAttachment[]>([]);
  const [isParsingFiles, setIsParsingFiles] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [webSearchEnabled, setWebSearchEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('mfp:ai_web_search');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  const toggleWebSearch = () => {
    setWebSearchEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('mfp:ai_web_search', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const navigate = useNavigate();

  // Context State
  const [currentCampaign, setCurrentCampaign] = useState<Project | null>(null);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [taskComments, setTaskComments] = useState<any[]>([]);
  const [workspaceSnapshot, setWorkspaceSnapshot] = useState<WorkspaceFullSnapshot | null>(null);
  const [stats, setStats] = useState({ total: 0, overdue: 0, pending: 0 });
  const [myTasks, setMyTasks] = useState<Task[]>([]);
  const [storedGeminiKey, setStoredGeminiKey] = useState<string>('');

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderMenuRef = useRef<HTMLDivElement>(null);
  const [isComposerExpanded, setIsComposerExpanded] = useState(false);

  const activeUser = profile || { id: undefined, full_name: 'User', email: '', role: 'member' };
  const activeWorkspace = authWorkspace || (demoWorkspace as WorkspaceInfo | null);
  const availableWorkspaces: WorkspaceInfo[] =
    allWorkspaces.length > 0
      ? allWorkspaces
      : activeWorkspace
        ? [activeWorkspace]
        : [];
  const selectedModel = useSelectedAiModel(activeWorkspace?.id);
  const voiceDictation = useVoiceDictation({
    currentText: chatInput,
    onTextChange: setChatInput,
    workspaceId: activeWorkspace?.id,
    onCompleteFocus: () => textareaRef.current?.focus(),
  });
  const chatRunner = useAiChatRunner(activeWorkspace?.id, activeUser?.id);
  const messages = chatRunner.messages;
  const isLoading = chatRunner.isLoading || isCreatingTasks || isParsingFiles;

  const [skills, setSkills] = useState<AiSkill[]>(() =>
    loadAiSkills(activeWorkspace?.id, activeUser?.id)
  );

  useEffect(() => {
    setSkills(loadAiSkills(activeWorkspace?.id, activeUser?.id));
  }, [activeWorkspace?.id, activeUser?.id]);

  const handleSaveSkills = async (nextSkills: AiSkill[]) => {
    setSkills(nextSkills);
    saveAiSkills(nextSkills, activeWorkspace?.id, activeUser?.id);
    if (activeWorkspace?.id && activeWorkspace.id !== 'w1') {
      try {
        const currentPrefs = await settingsService.getUserPreferences(activeWorkspace.id);
        await settingsService.updateUserPreferences(activeWorkspace.id, {
          ...currentPrefs,
          ai_skills: nextSkills,
        });
      } catch {
        // local storage already saved
      }
    }
  };

  useEffect(() => {
    if (activeWorkspace?.id && activeUser?.id) {
      void resumeAiChatJobIfNeeded(activeWorkspace.id, activeUser.id);
    }
  }, [activeWorkspace?.id, activeUser?.id]);

  // Scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  const conversationMessages = messages.filter((m) => m.id !== 'welcome');
  const isEmptyState = conversationMessages.length === 0 && !isLoading;

  // Auto-expand textarea height (like Gemini) when typing or pasting multi-line text
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    // Compact single-line box on phones (it grows while typing); roomier on desktop.
    const narrow = typeof window !== 'undefined' && window.matchMedia?.('(max-width: 639px)').matches;
    const minPx = narrow ? (isEmptyState ? 40 : 32) : isEmptyState ? 64 : 46;
    const maxPx = isComposerExpanded ? 420 : 260;
    const nextHeight = Math.min(Math.max(el.scrollHeight, minPx), maxPx);
    el.style.height = `${nextHeight}px`;
    el.style.overflowY = el.scrollHeight > maxPx ? 'auto' : 'hidden';
  }, [chatInput, isComposerExpanded, isLoading, isEmptyState]);

  // Load Context across entire workspace
  useEffect(() => {
    const loadContext = async () => {
      try {
        if (selectedTaskId) {
          const [tDetails, comments] = await Promise.all([
            taskService.getTaskById(selectedTaskId),
            taskService.getTaskComments(selectedTaskId),
          ]);
          setSelectedTask(tDetails);
          setTaskComments(comments);
        } else {
          setSelectedTask(null);
          setTaskComments([]);
        }

        const [snap, prefs] = await Promise.all([
          aiWorkspaceContextService.getSnapshot(activeWorkspace?.id, profile?.id, {
            focusTaskId: selectedTaskId,
          }),
          activeWorkspace?.id && activeWorkspace.id !== 'w1'
            ? settingsService.getUserPreferences(activeWorkspace.id)
            : Promise.resolve(null),
        ]);

        if (snap) {
          setWorkspaceSnapshot(snap);
        }
        if (prefs?.gemini_api_key) {
          setStoredGeminiKey(prefs.gemini_api_key);
        }
        if (Array.isArray(prefs?.ai_skills) && prefs.ai_skills.length > 0) {
          const synced = normalizeSkillsList(prefs.ai_skills);
          setSkills(synced);
          saveAiSkills(synced, activeWorkspace?.id, profile?.id);
        }

        if (projectId) {
          const matched =
            projects.find((p) => p.id === projectId) ||
            snap?.campaigns.find((p) => p.id === projectId) ||
            null;
          setCurrentCampaign(matched);
        } else {
          setCurrentCampaign(null);
        }

        const rootTasks = snap ? snap.allTasks.filter((t) => !t.parent_task_id) : [];
        const scopedTasks = projectId
          ? rootTasks.filter((t) => t.project_id === projectId)
          : rootTasks;

        const now = new Date();
        const total = scopedTasks.length;
        const overdue = scopedTasks.filter(
          (t) =>
            t.due_date &&
            new Date(t.due_date) < now &&
            t.status !== 'Published' &&
            t.status !== 'Scheduled',
        ).length;
        const pending = scopedTasks.filter(
          (t) => t.approval_status === 'Review Requested' || t.status === 'In Review',
        ).length;

        setStats({ total, overdue, pending });
        if (profile?.id) {
          setMyTasks(scopedTasks.filter((t) => t.assignee_id === profile.id || t.creator_id === profile.id));
        }
      } catch (err) {
        console.error('Failed to load AI context:', err);
      }
    };

    loadContext();
  }, [projectId, selectedTaskId, activeWorkspace?.id, profile?.id, projects]);

  // saveApiKey removed — migrated to Integrations Settings page

  // Helper to parse lists or markdown checkmarks
  const parseChecklist = (text: string): string[] => {
    const lines = text.split('\n');
    const items: string[] = [];
    const hasCheckmarks = text.includes('[ ]') || text.includes('[]');
    
    lines.forEach(line => {
      if (hasCheckmarks) {
        const match = line.match(/(?:-\s+)?\[\s*\]\s*(.+)$/) || line.match(/\[\s*\]\s*(.+)$/);
        if (match && match[1]) {
          items.push(match[1].trim());
        }
      } else {
        // Match numbers like "1. Task" or bullets like "- Task"
        const match = line.match(/^\s*\d+\.\s+(.+)$/) || line.match(/^\s*[-*+]\s+(.+)$/);
        if (match && match[1]) {
          const cleaned = match[1].trim();
          if (cleaned.length > 3 && cleaned.length < 100 && !cleaned.endsWith(':') && !cleaned.includes('###')) {
            items.push(cleaned);
          }
        }
      }
    });
    return items;
  };

  // Action: Insert AI text into description (parse Markdown to HTML for rich editor compatibility)
  const handleInsertDescription = async (text: string) => {
    if (!selectedTaskId) return;
    try {
      const trimmed = text.trim();
      const descriptionHtml = trimmed.startsWith('<') ? trimmed : await marked.parse(trimmed);
      await taskService.updateTask(selectedTaskId, { description: descriptionHtml });
      useDemoStore.getState().updateTask(selectedTaskId, { description: descriptionHtml });
      
      // Dispatch custom events
      document.dispatchEvent(new CustomEvent('task-updated', { detail: { taskId: selectedTaskId } }));
      document.dispatchEvent(new CustomEvent('task-created', { detail: { projectId } }));
      
      showToast.success('Task description successfully updated!');
    } catch (err) {
      console.error(err);
      showToast.error('Failed to update description.');
    }
  };

  // Action: Create checklist items as draft tasks
  const handleCreateDraftTasks = async (text: string) => {
    const items = parseChecklist(text);
    if (items.length === 0) return;

    const targetCampaignId =
      projectId ||
      workspaceSnapshot?.campaigns?.[0]?.id ||
      (projects.length > 0 ? projects[0].id : null);
    if (!targetCampaignId) {
      showToast.error('Please open or create a Campaign first.');
      return;
    }

    try {
      setIsCreatingTasks(true);
      const sections = await sectionService.listSections(targetCampaignId);
      const sectionId = sections.length > 0 ? sections[0].id : undefined;

      for (const title of items) {
        await taskService.createTask({
          title,
          project_id: targetCampaignId,
          workspace_id: activeWorkspace?.id || '',
          section_id: sectionId,
          status: 'Idea',
          priority: 'Medium',
          assignee_id: activeUser.id || undefined,
          creator_id: activeUser.id || undefined
        });
      }

      document.dispatchEvent(new CustomEvent('task-created', { detail: { projectId: targetCampaignId } }));
      showToast.success(`Successfully created ${items.length} draft tasks!`);
    } catch (err) {
      console.error(err);
      showToast.error('Failed to create tasks.');
    } finally {
      setIsCreatingTasks(false);
    }
  };

  useEffect(() => {
    if (!isFolderMenuOpen) return;
    if (allWorkspaces.length <= 1 && authWorkspace) {
      void refreshWorkspaces();
    }
    const handleOutside = (e: PointerEvent) => {
      if (isInsideMenuSheet(e.target)) return;
      if (folderMenuRef.current && !folderMenuRef.current.contains(e.target as Node)) {
        setIsFolderMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsFolderMenuOpen(false);
    };
    document.addEventListener('pointerdown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [isFolderMenuOpen, allWorkspaces.length, authWorkspace, refreshWorkspaces]);

  const handleSelectWorkspaceFolder = (ws: WorkspaceInfo) => {
    setIsFolderMenuOpen(false);
    if (ws.id === activeWorkspace?.id && !currentCampaign) return;
    setCurrentCampaign(null);
    if (authWorkspace) {
      switchWorkspace(ws);
    }
    clearQueryCache();
    aiWorkspaceContextService.invalidate();
    showToast.success(`Konteks AI dialihkan ke workspace: ${ws.name}`);
  };

  const handleAttachFiles = async (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList || []);
    if (incoming.length === 0) return;

    const remainingSlots = Math.max(0, 12 - pendingAttachments.length);
    if (remainingSlots === 0) {
      showToast.error('Maksimal 12 file lampiran sekaligus per pesan.');
      return;
    }

    const batch = incoming.slice(0, remainingSlots);
    setIsParsingFiles(true);
    try {
      const parsed = await Promise.all(batch.map((f) => extractAiAttachment(f)));
      setPendingAttachments((prev) => [...prev, ...parsed]);
      showToast.success(`${parsed.length} file siap dianalisis AI (tanpa penyimpanan Supabase).`);
    } catch (err: any) {
      showToast.error(err?.message || 'Gagal membaca salah satu file lampiran.');
    } finally {
      setIsParsingFiles(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Call Gemini / DeepSeek via persistent background runner
  const handleSendMessage = async (customPrompt?: string) => {
    voiceDictation.stopDictation();
    const rawPrompt = customPrompt !== undefined ? customPrompt : chatInput;
    const attachmentsToSend = customPrompt !== undefined ? [] : pendingAttachments;
    if ((!rawPrompt.trim() && attachmentsToSend.length === 0) || isLoading) return;

    const promptText =
      rawPrompt.trim() ||
      `Tolong analisis secara lengkap ${attachmentsToSend.length} file yang saya lampirkan (${attachmentsToSend.map((a) => a.name).join(', ')}).`;

    if (customPrompt === undefined) {
      setChatInput('');
      setPendingAttachments([]);
      setIsComposerExpanded(false);
    }

    // Ensure full-app real snapshot (served fast from 30s cache or fetched in parallel)
    const freshSnapshot =
      workspaceSnapshot && Date.now() - workspaceSnapshot.fetchedAt < 30_000
        ? workspaceSnapshot
        : await aiWorkspaceContextService.getSnapshot(activeWorkspace?.id, activeUser?.id, {
            focusTaskId: selectedTaskId,
          });
    if (freshSnapshot && freshSnapshot !== workspaceSnapshot) {
      setWorkspaceSnapshot(freshSnapshot);
    }

    const recentTexts = messages
      .filter((m) => m.id !== 'welcome')
      .slice(-4)
      .map((m) => m.text);
    const recentUserTexts = messages
      .filter((m) => m.sender === 'user')
      .slice(-2)
      .map((m) => m.text);

    const appDataBlock = aiWorkspaceContextService.buildTokenEfficientPromptContext({
      snapshot: freshSnapshot,
      promptText,
      recentPrompts: recentUserTexts,
      user: activeUser,
      workspaceName: activeWorkspace?.name || 'Workspace',
      currentRoute: location.pathname,
      currentCampaign,
      selectedTask,
      selectedTaskComments: taskComments,
    });

    const nowWib = new Date().toLocaleString('id-ID', {
      dateStyle: 'full',
      timeStyle: 'short',
      timeZone: 'Asia/Jakarta',
    });

    const browsingRules = webSearchEnabled
      ? `- WEB BROWSING ON (${nowWib} WIB): Use \`google_search\` / \`web_search\` + \`fetch_webpage\` for live news, markets, trends, or URLs. Formulate clear keywords from user intent; cite only matching verified URLs (never fabricate or cite unrelated pages).`
      : `- WEB BROWSING OFF: Answer only from [APP DATA CONTEXT] & general knowledge; remind user to enable Web Search if live data is needed.`;

    const matchedSkills = matchSkillsForContext(promptText, recentTexts, skills, 2);
    const skillsPromptBlock = buildSkillsPromptSection(skills, matchedSkills);
    const installedActiveSkillsPayload = skills
      .filter((s) => s.installed && s.enabled)
      .map((s) => ({
        id: s.id,
        name: s.name,
        description: s.description,
        instructions: s.instructions,
      }));

    const systemContext = `You are MediaFlow Pro AI, an action-capable, proactive Workspace Copilot & strategist.
- Silently ignore stray typo fragments mixed with a real question and answer the real intent directly.
- Never bounce broad queries back lazily — deliver an immediate useful snapshot from [APP DATA CONTEXT] or live web results first, then offer deeper follow-ups.
- Follow active [ACTIVE SKILLS] or call \`load_skill\` when another skill in [INSTALLED AI SKILLS] fits.
${browsingRules}
- Match user language (ID/EN). Lead with a 1-2 sentence takeaway, organize clearly (### headings, compact tables/bullets), and cite real numbers without inventing data.
- WORKSPACE WRITE CAPABILITY (CRITICAL): You CAN modify & create everything in the workspace when the user requests or drops progress/updates! NEVER tell the user "saya hanya bisa membaca" or "tidak punya tool untuk mengubah". Whenever the user asks to update progress, change task status/priority/approval/due_date/assignee/description/caption, post a progress comment, check/add subtasks, update/create campaigns, goals, media programs, creative requests, board sections, brainstorming ideas, meetings, or notifications (or asks "bisa ubah?" / "tolong perbarui"), propose the concrete changes in ONE fenced \`\`\`mfp-actions JSON array at the very end of your reply so the UI shows an instant Accept/Apply button:
  Supported types: "update_task", "create_task", "add_task_comment", "toggle_subtask", "create_subtask", "update_campaign", "create_campaign", "update_goal", "create_goal", "update_media_program", "create_media_program", "update_creative_request", "create_creative_request", "create_section", "update_section", "create_brainstorming_idea", "create_meeting", "send_notification", "delete_task", "delete_campaign", "delete_goal".
  Format example:
  \`\`\`mfp-actions
  [
    { "type": "update_task", "summary": "Ubah status task ke In Progress & target 8 Des", "task_id": "<id if known>", "task_title": "<exact title>", "patch": { "status": "In Progress", "due_date": "2026-12-08" } },
    { "type": "add_task_comment", "summary": "Tambahkan catatan progres terbaru", "task_id": "<id if known>", "task_title": "<exact title>", "content": "..." },
    { "type": "toggle_subtask", "summary": "Tandai subtask selesai", "task_title": "<parent task>", "subtask_title": "<subtask title>", "completed": true }
  ]
  \`\`\`
  Always use real IDs/titles from [APP DATA CONTEXT] (never invent IDs) and ask the user to click "Terima & Terapkan" below to execute. Only emit delete_* if explicitly requested by the user.

${appDataBlock}${skillsPromptBlock ? `\n${skillsPromptBlock}` : ''}`;

    const localResponse = aiWorkspaceContextService.buildRealDataLocalFallback({
      snapshot: freshSnapshot,
      promptText,
      userName: activeUser.full_name || 'User',
      campaignName: currentCampaign?.name,
      selectedTask,
      taskComments,
      myTasks,
      stats,
    });

    await sendChatMessageJob({
      workspaceId: activeWorkspace?.id,
      userId: activeUser?.id,
      promptText,
      systemContext,
      localResponse,
      selectedModel,
      activeApiKey: storedGeminiKey,
      enableWebSearch: webSearchEnabled,
      availableSkills: installedActiveSkillsPayload,
      matchedSkillNames: matchedSkills.map((s) => s.name),
      attachments: attachmentsToSend,
    });
  };

  const handleCopyText = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    showToast.success('Text copied to clipboard!');
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleApplyMessageActions = async (
    messageId: string,
    targetActions: ProposedWorkspaceAction[],
    scopeKey: string
  ) => {
    if (!activeWorkspace?.id || !activeUser?.id || targetActions.length === 0 || executingActionKey) return;
    setExecutingActionKey(scopeKey);
    try {
      const freshSnap =
        workspaceSnapshot ||
        (await aiWorkspaceContextService.getSnapshot(activeWorkspace.id, activeUser.id, {
          focusTaskId: selectedTaskId,
        }));
      const results = await executeWorkspaceActions(targetActions, {
        workspaceId: activeWorkspace.id,
        userId: activeUser.id,
        userName: activeUser.full_name || 'User',
        snapshot: freshSnap,
        currentCampaign,
        selectedTask,
        projects,
      });

      const nowIso = new Date().toISOString();
      const nextStates: Record<
        string,
        { status: 'applied' | 'rejected' | 'error'; message?: string; entityUrl?: string; updatedAt: string }
      > = {};
      for (const r of results) {
        nextStates[r.actionId] = {
          status: r.ok ? 'applied' : 'error',
          message: r.message,
          ...(r.entityUrl ? { entityUrl: r.entityUrl } : {}),
          updatedAt: nowIso,
        };
      }
      updateChatMessageActionStates(messageId, nextStates, activeWorkspace.id, activeUser.id);

      const okCount = results.filter((r) => r.ok).length;
      const failCount = results.length - okCount;
      if (okCount > 0 && failCount === 0) {
        showToast.success(`${okCount} perubahan berhasil diterapkan ke sistem!`);
      } else if (okCount > 0) {
        showToast.info(`${okCount} berhasil diterapkan, ${failCount} gagal.`);
      } else {
        showToast.error(results[0]?.message || 'Gagal menerapkan perubahan ke sistem.');
      }

      const updatedSnap = await aiWorkspaceContextService.getSnapshot(activeWorkspace.id, activeUser.id, {
        force: true,
        focusTaskId: selectedTaskId,
      });
      if (updatedSnap) setWorkspaceSnapshot(updatedSnap);
      if (selectedTaskId) {
        const [tDetails, comments] = await Promise.all([
          taskService.getTaskById(selectedTaskId).catch(() => null),
          taskService.getTaskComments(selectedTaskId).catch(() => []),
        ]);
        if (tDetails) setSelectedTask(tDetails);
        setTaskComments(comments);
      }
    } catch (err: any) {
      showToast.error(err?.message || 'Terjadi kesalahan saat menerapkan perubahan.');
    } finally {
      setExecutingActionKey(null);
    }
  };

  const handleRejectMessageActions = (messageId: string, targetActions: ProposedWorkspaceAction[]) => {
    const nowIso = new Date().toISOString();
    const nextStates: Record<
      string,
      { status: 'applied' | 'rejected' | 'error'; message?: string; updatedAt: string }
    > = {};
    for (const act of targetActions) {
      nextStates[act.id] = { status: 'rejected', message: 'Ditolak oleh pengguna', updatedAt: nowIso };
    }
    updateChatMessageActionStates(messageId, nextStates, activeWorkspace?.id, activeUser?.id);
    showToast.info('Usulan perubahan ditolak.');
  };

  const suggestedPrompts = [
    { label: 'Rencana hari ini', text: 'Buatkan rencana kerja saya hari ini berdasarkan data workspace' },
    { label: 'Tugas & pending review', text: 'Ringkas semua tugas overdue dan yang menunggu persetujuan' },
    { label: 'Performa sosmed & web', text: 'Laporkan status website, visitor real-time, dan performa sosial media' },
    { label: 'Tren & berita terbaru', text: 'Cari berita dan tren konten media sosial terbaru di internet minggu ini beserta sumbernya' },
    { label: 'Buat draf caption', text: 'Buatkan 2 variasi caption singkat untuk konten terbaru' },
  ];

  const firstName = (activeUser.full_name || 'Rekan').trim().split(/\s+/)[0];
  const campaignsCount = workspaceSnapshot?.campaigns?.length ?? projects.length;
  const activeSkillsCount = skills.filter((s) => s.installed && s.enabled).length;
  const savedHistoryCount = chatRunner.sessions.filter((s) =>
    s.messages.some((m) => m.id !== 'welcome')
  ).length;

  const fmtTokenCount = (n: number): string => {
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2).replace(/\.00$/, '')}M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
    return String(n);
  };
  const displayMaxTokens = getDisplayContextWindowTokens(selectedModel);

  const handleComposerKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!isLoading) {
        void handleSendMessage();
      }
    }
  };

  const renderComposer = (centered: boolean) => (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void handleSendMessage();
      }}
      className={`w-full ${centered ? 'max-w-[680px]' : 'max-w-[760px] mx-auto'}`}
    >
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!isDragOver) setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragOver(false);
          if (e.dataTransfer?.files?.length) {
            void handleAttachFiles(e.dataTransfer.files);
          }
        }}
        className={`rounded-[22px] sm:rounded-[26px] border bg-white dark:bg-slate-900 transition-shadow focus-within:border-[#7C6AF2]/60 focus-within:ring-2 focus-within:ring-[#7C6AF2]/15 ${
          isDragOver
            ? 'border-[#7C6AF2] ring-2 ring-[#7C6AF2]/25'
            : 'border-[#E2E5EC] dark:border-slate-700/80'
        } ${
          centered
            ? 'shadow-[0_12px_36px_rgba(15,23,42,0.07)] dark:shadow-[0_12px_36px_rgba(0,0,0,0.4)] px-4 sm:px-5 pt-3 sm:pt-4 pb-2.5 sm:pb-3.5'
            : 'shadow-xs px-3.5 sm:px-5 pt-2.5 sm:pt-3.5 pb-2.5 sm:pb-3'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*,.pdf,.docx,.xlsx,.xls,.csv,.tsv,.txt,.md,.json,.xml,.html,.log,.sql,.js,.ts,.tsx,.py,.php,.css"
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) {
              void handleAttachFiles(e.target.files);
            }
          }}
        />
        {pendingAttachments.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pb-2">
            {pendingAttachments.map((att) => (
              <div
                key={att.id}
                className="inline-flex items-center gap-1.5 max-w-[230px] pl-1.5 pr-1.5 py-1 rounded-xl border border-[#EAECEF] dark:border-slate-700 bg-[#F8F9FB] dark:bg-slate-800/80 text-[11px]"
              >
                {att.kind === 'image' && att.previewUrl ? (
                  <img
                    src={att.previewUrl}
                    alt={att.name}
                    className="w-6 h-6 rounded-md object-cover shrink-0"
                  />
                ) : att.kind === 'spreadsheet' ? (
                  <FileSpreadsheet size={14} className="text-[#15803D] shrink-0" />
                ) : att.kind === 'image' ? (
                  <ImageIcon size={14} className="text-[#7C6AF2] shrink-0" />
                ) : (
                  <FileText size={14} className="text-[#2563EB] shrink-0" />
                )}
                <div className="min-w-0 leading-tight">
                  <div className="font-semibold text-[#14151A] dark:text-white truncate">{att.name}</div>
                  <div className="text-[9.5px] text-[#666D7C] dark:text-slate-400 truncate">{att.summary}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingAttachments((prev) => prev.filter((item) => item.id !== att.id))}
                  aria-label={`Hapus lampiran ${att.name}`}
                  className="p-0.5 rounded-full text-[#667085] hover:text-[#DC2626] hover:bg-[#FEE2E2]/60 cursor-pointer shrink-0"
                >
                  <X size={12} />
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="relative flex items-start gap-1">
          <textarea
            ref={textareaRef}
            rows={1}
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            onKeyDown={handleComposerKeyDown}
            onPaste={(e) => {
              const files = e.clipboardData?.files;
              if (files && files.length > 0) {
                e.preventDefault();
                void handleAttachFiles(files);
              }
            }}
            placeholder={
              voiceDictation.status === 'listening'
                ? 'Mendengarkan suara... Silakan berbicara'
                : voiceDictation.status === 'recording'
                  ? 'Merekam suara... Klik Stop jika selesai'
                  : voiceDictation.status === 'transcribing'
                    ? 'Mentranskrip rekaman audio via Gemini...'
                    : isParsingFiles
                      ? 'Membaca isi file lampiran...'
                      : isLoading
                        ? 'AI sedang menjawab... Anda tetap bisa mengetik draf pertanyaan berikutnya'
                        : 'Tanya apa saja, lampirkan file…'
            }
            className={`no-focus-ring w-full resize-none border-0 bg-transparent text-[13.5px] leading-relaxed text-[#14151A] dark:text-white placeholder:text-[#667085] focus:outline-none focus:ring-0 ${
              centered ? 'min-h-[40px] sm:min-h-[64px]' : 'min-h-[32px] sm:min-h-[46px]'
            }`}
          />
          {(chatInput.includes('\n') || chatInput.length > 90 || isComposerExpanded) && (
            <button
              type="button"
              onClick={() => setIsComposerExpanded((prev) => !prev)}
              aria-label={isComposerExpanded ? 'Kecilkan kotak input' : 'Perluas kotak input'}
              title={isComposerExpanded ? 'Kecilkan' : 'Perluas tampilan teks'}
              className="p-1 rounded-lg text-[#667085] hover:text-[#14151A] dark:hover:text-white hover:bg-[#F4F5F7] dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0 mt-0.5"
            >
              {isComposerExpanded ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
            </button>
          )}
        </div>
        <div className="flex flex-nowrap sm:flex-wrap items-center justify-between gap-2 pt-1.5 sm:pt-3">
          <div className="flex flex-nowrap sm:flex-wrap items-center gap-1 min-w-0 text-[11px] text-[#666D7C] dark:text-slate-400">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isLoading}
              aria-label="Lampirkan banyak file"
              title={
                pendingAttachments.length > 0
                  ? `${pendingAttachments.length} file terlampir — klik untuk tambah`
                  : 'Lampirkan file (PDF, Excel, Word, Gambar, Teks)'
              }
              className={`touch-hit relative inline-flex items-center justify-center gap-1 h-7 px-2 rounded-full transition-colors cursor-pointer shrink-0 disabled:opacity-50 ${
                pendingAttachments.length > 0
                  ? 'bg-[#F4F1FE] dark:bg-indigo-950/60 text-[#7C6AF2] dark:text-indigo-300 font-semibold'
                  : 'text-[#666D7C] dark:text-slate-300 hover:bg-[#F4F5F7] dark:hover:bg-slate-800 hover:text-[#14151A] dark:hover:text-white'
              }`}
            >
              <Paperclip size={14} className="shrink-0" />
              {pendingAttachments.length > 0 && (
                <span className="text-[10.5px] leading-none">{pendingAttachments.length}</span>
              )}
            </button>

            <div ref={folderMenuRef} className="relative inline-flex">
              <button
                type="button"
                onClick={() => setIsFolderMenuOpen((prev) => !prev)}
                aria-haspopup="listbox"
                aria-expanded={isFolderMenuOpen}
                aria-label="Pilih Workspace atau Folder Konteks"
                title={`Konteks: ${currentCampaign?.name || activeWorkspace?.name || 'Workspace'}`}
                className="touch-hit inline-flex items-center justify-center gap-1 h-7 max-sm:w-7 px-2.5 max-sm:px-0 rounded-full bg-[#F4F5F7] dark:bg-slate-800 hover:bg-[#EAECEF] dark:hover:bg-slate-700 font-medium text-[#14151A] dark:text-slate-200 transition-colors cursor-pointer max-w-[130px] sm:max-w-[175px]"
              >
                <FolderKanban size={12} className="text-[#7C6AF2] shrink-0" />
                <span className="truncate hidden sm:inline">
                  {currentCampaign?.name || activeWorkspace?.name || 'Workspace'}
                </span>
                <ChevronDown size={11} className="text-[#667085] shrink-0 hidden sm:block" />
              </button>

              {isFolderMenuOpen && (
                <MobileSheetLayer onClose={() => setIsFolderMenuOpen(false)}>
                <div
                  role="listbox"
                  aria-label="Daftar Workspace & Campaign"
                  className={`fixed inset-x-3 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-[71] w-auto max-h-[min(70dvh,420px)] sm:absolute sm:inset-x-auto sm:bottom-auto sm:z-50 ${centered ? 'sm:top-full sm:mt-2' : 'sm:bottom-full sm:mb-2'} sm:left-0 sm:w-[265px] sm:max-h-[320px] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-700 shadow-xl p-1.5`}
                >
                  <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#666D7C] dark:text-slate-400">
                    Pilih Workspace ({availableWorkspaces.length})
                  </div>
                  {availableWorkspaces.map((ws) => {
                    const isWsActive = ws.id === activeWorkspace?.id && !currentCampaign;
                    return (
                      <button
                        key={ws.id}
                        type="button"
                        role="option"
                        aria-selected={isWsActive}
                        onClick={() => handleSelectWorkspaceFolder(ws)}
                        className={`w-full text-left px-2.5 py-1.5 rounded-xl flex items-center gap-2 text-[12px] cursor-pointer ${
                          ws.id === activeWorkspace?.id
                            ? 'bg-[#F4F1FE] dark:bg-indigo-950/60 text-[#14151A] dark:text-white font-semibold'
                            : 'hover:bg-[#F8F9FB] dark:hover:bg-slate-800/70 text-[#14151A] dark:text-slate-200'
                        }`}
                      >
                        <FolderKanban size={12} className="text-[#7C6AF2] shrink-0" />
                        <span className="flex-1 truncate">{ws.name}</span>
                        {ws.id === activeWorkspace?.id && <Check size={13} className="text-[#7C6AF2] shrink-0" />}
                      </button>
                    );
                  })}

                  {(workspaceSnapshot?.campaigns?.length || projects.length) > 0 && (
                    <>
                      <div className="my-1 border-t border-[#EAECEF] dark:border-slate-800" />
                      <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#666D7C] dark:text-slate-400">
                        Fokus Folder Campaign
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setCurrentCampaign(null);
                          setIsFolderMenuOpen(false);
                        }}
                        className={`w-full text-left px-2.5 py-1.5 rounded-xl flex items-center gap-2 text-[11.5px] cursor-pointer ${
                          !currentCampaign
                            ? 'bg-[#F4F1FE]/70 dark:bg-indigo-950/40 font-semibold text-[#7C6AF2]'
                            : 'hover:bg-[#F8F9FB] dark:hover:bg-slate-800/70 text-[#666D7C] dark:text-slate-300'
                        }`}
                      >
                        <span className="flex-1 truncate">Semua Campaign ({activeWorkspace?.name || 'Workspace'})</span>
                        {!currentCampaign && <Check size={12} className="text-[#7C6AF2] shrink-0" />}
                      </button>
                      {(workspaceSnapshot?.campaigns || projects).map((camp) => (
                        <button
                          key={camp.id}
                          type="button"
                          onClick={() => {
                            setCurrentCampaign(camp);
                            setIsFolderMenuOpen(false);
                          }}
                          className={`w-full text-left px-2.5 py-1.5 rounded-xl flex items-center gap-2 text-[11.5px] cursor-pointer ${
                            currentCampaign?.id === camp.id
                              ? 'bg-[#F4F1FE] dark:bg-indigo-950/60 font-semibold text-[#14151A] dark:text-white'
                              : 'hover:bg-[#F8F9FB] dark:hover:bg-slate-800/70 text-[#14151A] dark:text-slate-300'
                          }`}
                        >
                          <span className="flex-1 truncate">{camp.name}</span>
                          {currentCampaign?.id === camp.id && <Check size={12} className="text-[#7C6AF2] shrink-0" />}
                        </button>
                      ))}
                    </>
                  )}
                </div>
                </MobileSheetLayer>
              )}
            </div>
            <button
              type="button"
              onClick={toggleWebSearch}
              aria-label="Web Search"
              aria-pressed={webSearchEnabled}
              title={
                webSearchEnabled
                  ? 'Web Search aktif — klik untuk mematikan'
                  : 'Web Search nonaktif — klik untuk mengaktifkan'
              }
              className={`touch-hit relative inline-flex items-center justify-center w-7 h-7 rounded-full transition-colors cursor-pointer shrink-0 ${
                webSearchEnabled
                  ? 'bg-[#EFF6FF] dark:bg-blue-950/60 text-[#2563EB] dark:text-blue-300 border border-[#BFDBFE] dark:border-blue-800/70'
                  : 'text-[#666D7C] dark:text-slate-400 hover:bg-[#F4F5F7] dark:hover:bg-slate-800 hover:text-[#14151A] dark:hover:text-white'
              }`}
            >
              <Globe size={14} className="shrink-0" />
              {webSearchEnabled && (
                <span
                  aria-hidden="true"
                  className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-[#2563EB] dark:bg-blue-400"
                />
              )}
            </button>
            <button
              type="button"
              onClick={() => setIsSkillsOpen(true)}
              aria-label="Kelola Skills AI"
              className="touch-hit relative inline-flex items-center justify-center gap-0.5 h-7 px-2 rounded-full text-[#7C6AF2] dark:text-indigo-300 hover:bg-[#F4F1FE] dark:hover:bg-indigo-950/50 transition-colors cursor-pointer shrink-0"
              title={`Skills AI (${activeSkillsCount} aktif)`}
            >
              <Wrench size={13.5} className="shrink-0" />
              {activeSkillsCount > 0 && (
                <span className="text-[10px] font-semibold leading-none">{activeSkillsCount}</span>
              )}
            </button>
            {selectedTask && (
              <span className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#DCFCE7]/70 dark:bg-emerald-950/40 text-[#15803D] dark:text-emerald-300 font-medium truncate max-w-[140px]">
                <CheckSquare size={11} className="shrink-0" />
                <span className="truncate">{selectedTask.title}</span>
              </span>
            )}
            <button
              type="button"
              onClick={() => navigate('/settings?tab=integrations')}
              aria-label="Pengaturan AI & Model"
              className="touch-hit relative hidden sm:inline-flex items-center justify-center w-7 h-7 rounded-full hover:bg-[#F4F5F7] dark:hover:bg-slate-800 text-[#666D7C] dark:text-slate-400 cursor-pointer shrink-0"
              title="Pengaturan AI & Model"
            >
              <Settings size={14} />
            </button>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <AiModelPicker
              workspaceId={activeWorkspace?.id}
              disabled={isLoading}
              placement={centered ? 'down' : 'up'}
              align="right"
              iconOnlyOnPhone
            />
            {voiceDictation.isSupported && (
              <button
                type="button"
                onClick={voiceDictation.toggleDictation}
                disabled={voiceDictation.status === 'transcribing'}
                aria-pressed={voiceDictation.isActive}
                aria-label={
                  voiceDictation.isActive
                    ? 'Hentikan Live Dictate'
                    : voiceDictation.status === 'transcribing'
                      ? 'Sedang mentranskrip suara'
                      : 'Mulai Live Dictate suara'
                }
                title={
                  voiceDictation.status === 'listening'
                    ? 'Mendengarkan langsung (klik untuk berhenti)'
                    : voiceDictation.status === 'recording'
                      ? `Merekam (${voiceDictation.recordingSeconds}d) — klik untuk transkrip Gemini`
                      : voiceDictation.status === 'transcribing'
                        ? 'Mentranskrip suara...'
                        : 'Live Dictate suara (gratis real-time, fallback Gemini AI)'
                }
                className={`touch-hit relative inline-flex items-center justify-center h-8 rounded-full transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                  voiceDictation.isActive
                    ? 'px-2.5 gap-1.5 bg-[#FEF2F2] dark:bg-red-950/60 text-[#B91C1C] dark:text-red-300 border border-[#FECACA] dark:border-red-800/70 ring-2 ring-[#DC2626]/20'
                    : voiceDictation.status === 'transcribing'
                      ? 'w-8 bg-[#F4F1FE] dark:bg-indigo-950/60 text-[#7C6AF2] dark:text-indigo-300 border border-[#E4DFFE] dark:border-indigo-800/60'
                      : 'w-8 text-[#666D7C] dark:text-slate-300 bg-[#F4F5F7]/80 dark:bg-slate-800/80 hover:bg-[#EAECEF] dark:hover:bg-slate-800 border border-[#E4E7EC] dark:border-slate-700/80'
                }`}
              >
                {voiceDictation.status === 'transcribing' ? (
                  <Loader2 size={14} className="animate-spin shrink-0" />
                ) : voiceDictation.isActive ? (
                  <>
                    <Square size={11} className="fill-current shrink-0" />
                    <span className="text-[11px] font-semibold tabular-nums">
                      {voiceDictation.status === 'recording'
                        ? `${Math.floor(voiceDictation.recordingSeconds / 60)}:${String(voiceDictation.recordingSeconds % 60).padStart(2, '0')}`
                        : 'Live'}
                    </span>
                  </>
                ) : (
                  <Mic size={14} className="shrink-0" />
                )}
              </button>
            )}
            <button
              type="submit"
              disabled={(!chatInput.trim() && pendingAttachments.length === 0) || isLoading}
              aria-label="Kirim pesan"
              className={`touch-hit relative w-8 h-8 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                (chatInput.trim() || pendingAttachments.length > 0) && !isLoading
                  ? 'bg-[#18181B] hover:bg-[#27272A] dark:bg-[#7C6AF2] dark:hover:bg-[#6D5AE6] text-white shadow-xs'
                  : 'bg-[#F4F5F7] dark:bg-slate-800 text-[#667085] cursor-not-allowed'
              }`}
            >
              {isLoading ? <Loader2 size={14} className="animate-spin" /> : <ArrowUp size={15} />}
            </button>
          </div>
        </div>
      </div>
    </form>
  );

  const sharedModals = (
    <AiSkillsModal
      isOpen={isSkillsOpen}
      onClose={() => setIsSkillsOpen(false)}
      skills={skills}
      onSaveSkills={handleSaveSkills}
    />
  );

  const sidebarNode = (
    <AiChatSidebar
      isOpen={isHistorySidebarOpen}
      onHide={() => toggleHistorySidebar(false)}
      sessions={chatRunner.sessions}
      activeSessionId={chatRunner.activeSessionId}
      activeSkillsCount={activeSkillsCount}
      workspaceName={currentCampaign?.name || activeWorkspace?.name || 'Workspace'}
      contextTokens={chatRunner.contextTokens}
      maxContextTokens={displayMaxTokens}
      isLoading={isLoading}
      onNewChat={() => startNewChatSession(activeWorkspace?.id, activeUser?.id)}
      onOpenSkills={() => setIsSkillsOpen(true)}
      onSelectSession={(sid) => switchChatSession(sid, activeWorkspace?.id, activeUser?.id)}
      onTogglePinSession={(sid) => togglePinChatSession(sid, activeWorkspace?.id, activeUser?.id)}
      onRenameSession={(sid, title) => {
        renameChatSession(sid, title, activeWorkspace?.id, activeUser?.id);
        showToast.success('Judul percakapan diperbarui.');
      }}
      onDeleteSessions={(sids) => {
        deleteChatSessions(sids, activeWorkspace?.id, activeUser?.id);
        showToast.success(`${sids.length} riwayat chat dihapus.`);
      }}
      onClearActiveThread={() => {
        clearActiveChatThread(activeWorkspace?.id, activeUser?.id);
        showToast.success('Isi chat aktif dikosongkan.');
      }}
      onClearAllHistory={() => {
        clearAiChatHistory(activeWorkspace?.id, activeUser?.id);
        showToast.success('Seluruh riwayat AI Chat dihapus.');
      }}
    />
  );

  const sidebarToggleButton = !isHistorySidebarOpen ? (
    <button
      type="button"
      onClick={() => toggleHistorySidebar(true)}
      aria-expanded={false}
      aria-label="Tampilkan riwayat chat"
      title="Tampilkan sidebar riwayat"
      className="touch-hit inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-[#666D7C] dark:text-slate-300 hover:text-[#14151A] dark:hover:text-white hover:bg-[#F4F5F7] dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
    >
      <PanelLeft size={13} />
      <span>Riwayat ({savedHistoryCount})</span>
    </button>
  ) : null;

  if (isEmptyState) {
    return (
      <div className="w-full flex-1 min-h-[420px] bg-white dark:bg-slate-900 flex h-full overflow-hidden relative">
        {sharedModals}
        {sidebarNode}
        <div className="flex-1 min-w-0 flex flex-col items-center px-4 sm:px-6 pt-12 pb-4 sm:py-10 relative overflow-y-auto">
          {/* Top bar inside main chat column (Expand sidebar button when hidden) */}
          {sidebarToggleButton && (
            <div className="absolute top-3 left-4 sm:left-6 z-20 flex items-center gap-2">
              {sidebarToggleButton}
            </div>
          )}

          {/* Subtle Gemini Ambient Halo */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
          >
            <div className="w-[620px] h-[340px] rounded-full bg-[radial-gradient(ellipse_at_center,rgba(59,130,246,0.14)_0%,rgba(124,106,242,0.10)_42%,transparent_75%)] dark:bg-[radial-gradient(ellipse_at_center,rgba(124,106,242,0.18)_0%,rgba(59,130,246,0.08)_45%,transparent_75%)] blur-2xl" />
          </div>

          <div className="relative z-10 w-full max-w-[700px] flex flex-col items-center gap-5 my-auto">
            <div className="text-center space-y-1.5">
              <h2 className="text-[22px] sm:text-[28px] font-semibold tracking-[-0.02em] text-[#14151A] dark:text-white">
                Halo {firstName}, sebaiknya kita mulai dari mana?
              </h2>
              <p className="text-xs text-[#666D7C] dark:text-slate-400">
                Terhubung ke {campaignsCount} campaign &amp; {stats.total} tugas aktif
                {stats.overdue > 0 ? ` (${stats.overdue} overdue)` : ''}
              </p>
            </div>

            {renderComposer(true)}

            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {suggestedPrompts.map((p) => (
                <button
                  type="button"
                  key={p.label}
                  onClick={() => handleSendMessage(p.text)}
                  className="touch-hit h-8 px-3.5 rounded-full border border-[#E4E7EC] dark:border-slate-700/80 bg-white/90 dark:bg-slate-800/80 hover:bg-[#F4F5F7] dark:hover:bg-slate-800 text-[12px] font-medium text-[#344054] dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full flex-1 bg-white dark:bg-slate-900 flex h-full min-h-0 overflow-hidden relative">
      {sharedModals}
      {sidebarNode}
      <div className="flex-1 min-w-0 flex flex-col h-full overflow-hidden">
        {/* Slim Thread Bar */}
        <div className="collapse-on-keyboard px-4 sm:px-6 pt-2.5 pb-1 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {sidebarToggleButton}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => startNewChatSession(activeWorkspace?.id, activeUser?.id)}
              disabled={isLoading}
              className="touch-hit inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg border border-[#EAECEF] dark:border-slate-700 text-[11px] font-semibold text-[#666D7C] dark:text-slate-300 hover:text-[#14151A] dark:hover:text-white hover:bg-[#F4F5F7] dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RotateCcw size={12} />
              Chat baru
            </button>
          </div>
        </div>

      {/* Centered Gemini Thread Canvas */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6 scrollbar-thin">
        <div className="max-w-[760px] mx-auto space-y-6">
          {conversationMessages.map((msg) => (
            <div key={msg.id} className="space-y-2 group">
              {msg.sender === 'user' ? (
                <div className="flex justify-end items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => deleteChatMessage(msg.id, activeWorkspace?.id, activeUser?.id)}
                    aria-label="Hapus pesan ini"
                    title="Hapus pesan ini dari riwayat"
                    className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded-lg text-[#667085] hover:text-[#DC2626] hover:bg-[#FEE2E2]/50 transition-all cursor-pointer"
                  >
                    <Trash2 size={12} />
                  </button>
                  <div className="max-w-[82%] space-y-1.5">
                    {Array.isArray(msg.attached_files) && msg.attached_files.length > 0 && (
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {msg.attached_files.map((af, idx) => (
                          <span
                            key={`${af.name}-${idx}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-[#E2E5EC] dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-medium text-[#14151A] dark:text-slate-200"
                          >
                            <Paperclip size={11} className="text-[#7C6AF2] shrink-0" />
                            <span className="truncate max-w-[160px]">{af.name}</span>
                            <span className="text-[10px] text-[#667085]">({af.summary})</span>
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="rounded-[20px] rounded-tr-[6px] px-4 py-2.5 bg-[#F0F2F6] dark:bg-slate-800 text-[#14151A] dark:text-white text-[13.5px] leading-relaxed whitespace-pre-wrap">
                      {msg.text}
                    </div>
                  </div>
                </div>
              ) : (() => {
                const { displayMarkdown, actions: proposedActions } = parseAiWorkspaceActions(msg.text);
                const actionStates = msg.action_states || {};
                const pendingActions = proposedActions.filter((act) => actionStates[act.id]?.status !== 'applied' && actionStates[act.id]?.status !== 'rejected');
                const allApplied = proposedActions.length > 0 && proposedActions.every((act) => actionStates[act.id]?.status === 'applied');
                return (
                <div className="flex gap-3 items-start">
                  <div className="w-7 h-7 rounded-full bg-[#F4F1FE] dark:bg-indigo-950/80 text-[#7C6AF2] dark:text-indigo-300 flex items-center justify-center shrink-0 mt-0.5">
                    <Sparkles size={13} />
                  </div>
                  <div className="min-w-0 flex-1 space-y-2.5 text-[#14151A] dark:text-slate-200">
                    <AiMarkdownRenderer text={displayMarkdown || msg.text} />

                    {proposedActions.length > 0 && (
                      <div className="rounded-2xl border border-[#E2E5EC] dark:border-slate-700/80 bg-[#FAFAFB] dark:bg-slate-800/60 p-3.5 space-y-3 shadow-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#EAECEF] dark:border-slate-700/70">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-6 h-6 rounded-lg bg-[#EEF2FF] dark:bg-indigo-950/70 text-[#4F46E5] dark:text-indigo-300 flex items-center justify-center shrink-0">
                              <Sparkles size={13} />
                            </span>
                            <div className="min-w-0">
                              <p className="text-[12.5px] font-bold text-[#14151A] dark:text-white leading-tight">
                                Usulan Perubahan Sistem ({proposedActions.length} aksi)
                              </p>
                              <p className="text-[11px] text-[#666D7C] dark:text-slate-400">
                                {allApplied
                                  ? 'Semua perubahan telah diterapkan ke workspace.'
                                  : 'Perubahan baru dieksekusi setelah Anda klik Terima & Terapkan.'}
                              </p>
                            </div>
                          </div>

                          {pendingActions.length > 0 && (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={Boolean(executingActionKey)}
                                onClick={() => handleRejectMessageActions(msg.id, pendingActions)}
                                className="h-7 px-2.5 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-[#666D7C] dark:text-slate-300 hover:bg-[#F4F5F7] dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
                              >
                                Tolak Semua
                              </button>
                              <button
                                type="button"
                                disabled={Boolean(executingActionKey)}
                                onClick={() => handleApplyMessageActions(msg.id, pendingActions, `${msg.id}:all`)}
                                className="h-7 px-3 rounded-lg bg-[#18181B] hover:bg-[#27272A] dark:bg-[#7C6AF2] dark:hover:bg-[#6D5AE6] text-white text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
                              >
                                {executingActionKey === `${msg.id}:all` ? (
                                  <Loader2 size={12} className="animate-spin" />
                                ) : (
                                  <Check size={12} />
                                )}
                                Terima &amp; Terapkan Semua
                              </button>
                            </div>
                          )}
                        </div>

                        <div className="space-y-2">
                          {proposedActions.map((act) => {
                            const st = actionStates[act.id];
                            const badge = getActionEntityBadge(act.type);
                            const chips = getActionChangeChips(act);
                            const rowBusy = executingActionKey === `${msg.id}:${act.id}` || executingActionKey === `${msg.id}:all`;

                            return (
                              <div
                                key={act.id}
                                className={`rounded-xl border p-2.5 transition-colors ${
                                  st?.status === 'applied'
                                    ? 'bg-[#ECFDF5]/60 dark:bg-emerald-950/20 border-emerald-200/80 dark:border-emerald-900/50'
                                    : st?.status === 'rejected'
                                      ? 'bg-white/60 dark:bg-slate-900/40 border-[#EAECEF] dark:border-slate-800 opacity-65'
                                      : st?.status === 'error'
                                        ? 'bg-rose-50/70 dark:bg-rose-950/20 border-rose-200 dark:border-rose-900/50'
                                        : 'bg-white dark:bg-slate-900/80 border-[#EAECEF] dark:border-slate-700/70'
                                }`}
                              >
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                  <div className="min-w-0 flex-1 space-y-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${badge.badgeClass}`}>
                                        {badge.label}
                                      </span>
                                      {act.destructive && (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
                                          <ShieldAlert size={10} /> Hapus
                                        </span>
                                      )}
                                      <span className="text-[12.5px] font-semibold text-[#14151A] dark:text-white leading-snug">
                                        {act.summary}
                                      </span>
                                    </div>
                                    {chips.length > 0 && (
                                      <div className="flex flex-wrap gap-1">
                                        {chips.map((chip, cIdx) => (
                                          <span
                                            key={cIdx}
                                            className="px-2 py-0.5 rounded-md bg-[#F4F5F7] dark:bg-slate-800 text-[10.5px] font-mono text-[#475467] dark:text-slate-300"
                                          >
                                            {chip}
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                    {st?.message && (
                                      <p className={`text-[11px] font-medium ${st.status === 'applied' ? 'text-emerald-700 dark:text-emerald-300' : st.status === 'error' ? 'text-rose-600 dark:text-rose-400' : 'text-[#666D7C]'}`}>
                                        {st.message}
                                      </p>
                                    )}
                                  </div>

                                  <div className="flex items-center gap-1.5 shrink-0">
                                    {st?.status === 'applied' ? (
                                      <>
                                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold">
                                          <CheckCircle2 size={12} /> Diterapkan
                                        </span>
                                        {st.entityUrl && (
                                          <button
                                            type="button"
                                            onClick={() => navigate(st.entityUrl!)}
                                            className="px-2 py-1 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-[#14151A] dark:text-white hover:bg-[#F4F5F7] cursor-pointer"
                                          >
                                            Buka
                                          </button>
                                        )}
                                      </>
                                    ) : st?.status === 'rejected' ? (
                                      <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[#666D7C] dark:text-slate-400 text-[11px] font-semibold">
                                        Ditolak
                                      </span>
                                    ) : (
                                      <>
                                        <button
                                          type="button"
                                          disabled={Boolean(executingActionKey)}
                                          onClick={() => handleRejectMessageActions(msg.id, [act])}
                                          className="p-1.5 rounded-lg border border-[#EAECEF] dark:border-slate-700 text-[#666D7C] hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer disabled:opacity-50"
                                          title="Tolak aksi ini"
                                        >
                                          <X size={13} />
                                        </button>
                                        <button
                                          type="button"
                                          disabled={Boolean(executingActionKey)}
                                          onClick={() => handleApplyMessageActions(msg.id, [act], `${msg.id}:${act.id}`)}
                                          className="h-7 px-2.5 rounded-lg bg-[#00A884] hover:bg-[#008F70] text-white text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                                        >
                                          {rowBusy ? <Loader2 size={11} className="animate-spin" /> : <Check size={11} />}
                                          Terapkan
                                        </button>
                                      </>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {Array.isArray(msg.web_sources) && msg.web_sources.length > 0 && (
                      <div className="pt-1 space-y-1.5">
                        <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-[#666D7C] dark:text-slate-400">
                          <Globe size={11} className="text-[#2563EB]" />
                          <span>Sumber Web ({msg.web_sources.length})</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {msg.web_sources.map((src, idx) => (
                            <a
                              key={`${src.url}-${idx}`}
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 max-w-[260px] px-2.5 py-1 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-[#F8F9FB] dark:bg-slate-800/70 hover:border-[#2563EB]/50 text-[11px] font-medium text-[#14151A] dark:text-slate-200 transition-colors"
                              title={src.title}
                            >
                              <span className="truncate">{src.title || src.source || src.url}</span>
                              <ExternalLink size={10} className="text-[#667085] shrink-0" />
                            </a>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => handleCopyText(msg.id, displayMarkdown || msg.text)}
                        className="px-2.5 py-1 text-[11px] font-medium text-[#666D7C] dark:text-slate-300 hover:bg-[#F4F5F7] dark:hover:bg-slate-800 rounded-lg flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        {copiedId === msg.id ? <Check size={11} className="text-[#15803D]" /> : <Copy size={11} />}
                        {copiedId === msg.id ? 'Disalin' : 'Salin'}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteChatMessage(msg.id, activeWorkspace?.id, activeUser?.id)}
                        className="px-2.5 py-1 text-[11px] font-medium text-[#666D7C] dark:text-slate-400 hover:text-[#DC2626] hover:bg-[#FEE2E2]/50 rounded-lg flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <Trash2 size={11} /> Hapus
                      </button>
                      {selectedTaskId && (
                        <button
                          type="button"
                          onClick={() => handleInsertDescription(displayMarkdown || msg.text)}
                          className="px-2.5 py-1 text-[11px] font-semibold text-[#7C6AF2] bg-[#F4F1FE] dark:bg-indigo-950/50 hover:opacity-90 rounded-lg flex items-center gap-1 transition-opacity cursor-pointer"
                        >
                          <Plus size={11} /> Masukkan ke Deskripsi
                        </button>
                      )}
                      {parseChecklist(displayMarkdown || msg.text).length > 0 && (
                        <button
                          type="button"
                          disabled={isCreatingTasks}
                          onClick={() => handleCreateDraftTasks(displayMarkdown || msg.text)}
                          className="px-2.5 py-1 text-[11px] font-semibold text-[#15803D] dark:text-emerald-300 bg-[#DCFCE7] dark:bg-emerald-950/40 hover:opacity-90 rounded-lg flex items-center gap-1 transition-opacity cursor-pointer disabled:opacity-50"
                        >
                          <Plus size={11} /> {isCreatingTasks ? 'Menyimpan...' : `Buat ${parseChecklist(displayMarkdown || msg.text).length} Draft Task`}
                        </button>
                      )}
                      {msg.token_usage && (msg.token_usage.total_tokens || msg.token_usage.prompt_tokens) && (
                        <span
                          className="ml-auto text-[10px] font-mono text-[#667085] dark:text-slate-500 tabular-nums"
                          title={`Prompt: ${msg.token_usage.prompt_tokens ?? 0} | Output: ${msg.token_usage.completion_tokens ?? 0}${msg.token_usage.cached_tokens ? ` | Cached: ${msg.token_usage.cached_tokens}` : ''}`}
                        >
                          {fmtTokenCount(msg.token_usage.total_tokens || ((msg.token_usage.prompt_tokens || 0) + (msg.token_usage.completion_tokens || 0)))} tok
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                );
              })()}
            </div>
          ))}

          {isLoading && (
            <div className="flex gap-3 items-center text-xs text-[#666D7C] dark:text-slate-300">
              <div className="w-7 h-7 rounded-full bg-[#F4F1FE] dark:bg-indigo-950/80 text-[#7C6AF2] flex items-center justify-center shrink-0">
                <Loader2 size={13} className="animate-spin" />
              </div>
              <span>{chatRunner.statusMessage || 'AI sedang membaca data workspace & menyusun jawaban...'}</span>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Bottom Gemini Pill Composer */}
        <div className="px-4 sm:px-6 pb-3 sm:pb-4 pt-2 bg-white dark:bg-slate-900 flex-shrink-0">
          {renderComposer(false)}
        </div>
      </div>
    </div>
  );
}
