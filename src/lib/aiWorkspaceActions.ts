import { marked } from 'marked';
import { aiAgentService } from '../services/aiAgentService';
import { aiWorkspaceContextService, WorkspaceFullSnapshot } from '../services/aiWorkspaceContextService';
import { brainstormingService } from '../services/brainstormingService';
import { campaignService } from '../services/campaignService';
import { creativeRequestService } from '../services/creativeRequestService';
import { goalService } from '../services/goalService';
import { mediaProgramService } from '../services/mediaProgramService';
import { meetingService } from '../services/meetingService';
import { notificationService } from '../services/notificationService';
import { sectionService } from '../services/sectionService';
import { subtaskService } from '../services/subtaskService';
import { taskService } from '../services/taskService';
import { invalidateQueryCachePrefix } from './queryCache';
import { useDemoStore } from '../store/demoStore';
import { Project, Task } from '../types';

export type WorkspaceActionType =
  | 'update_task'
  | 'create_task'
  | 'delete_task'
  | 'add_task_comment'
  | 'toggle_subtask'
  | 'create_subtask'
  | 'update_campaign'
  | 'create_campaign'
  | 'delete_campaign'
  | 'update_goal'
  | 'create_goal'
  | 'delete_goal'
  | 'update_media_program'
  | 'create_media_program'
  | 'update_creative_request'
  | 'create_creative_request'
  | 'create_section'
  | 'update_section'
  | 'create_brainstorming_idea'
  | 'create_meeting'
  | 'send_notification';

export const KNOWN_WORKSPACE_ACTION_TYPES = new Set<WorkspaceActionType>([
  'update_task',
  'create_task',
  'delete_task',
  'add_task_comment',
  'toggle_subtask',
  'create_subtask',
  'update_campaign',
  'create_campaign',
  'delete_campaign',
  'update_goal',
  'create_goal',
  'delete_goal',
  'update_media_program',
  'create_media_program',
  'update_creative_request',
  'create_creative_request',
  'create_section',
  'update_section',
  'create_brainstorming_idea',
  'create_meeting',
  'send_notification',
]);

export interface ProposedWorkspaceAction {
  id: string;
  type: WorkspaceActionType;
  summary: string;
  destructive?: boolean;
  // Target identifiers / fuzzy fallback names
  task_id?: string;
  task_title?: string;
  subtask_id?: string;
  subtask_title?: string;
  campaign_id?: string;
  campaign_name?: string;
  goal_id?: string;
  goal_title?: string;
  program_id?: string;
  program_name?: string;
  request_id?: string;
  request_title?: string;
  section_id?: string;
  section_name?: string;
  board_id?: string;
  board_title?: string;
  assignee_id?: string;
  assignee_name?: string;
  user_id?: string;
  user_name?: string;
  // Action payloads
  patch?: Record<string, any>;
  data?: Record<string, any>;
  content?: string;
  progress_note?: string;
  completed?: boolean;
  subtasks?: string[];
}

export interface WorkspaceActionRecordState {
  status: 'applied' | 'rejected' | 'error';
  message?: string;
  entityUrl?: string;
  updatedAt: string;
}

export interface WorkspaceActionExecutionContext {
  workspaceId: string;
  userId: string;
  userName?: string;
  snapshot?: WorkspaceFullSnapshot | null;
  currentCampaign?: Project | null;
  selectedTask?: Task | null;
  projects?: Project[];
}

export interface WorkspaceActionExecutionResult {
  actionId: string;
  ok: boolean;
  message: string;
  entityUrl?: string;
}

function normalizeStr(val: unknown): string {
  return String(val ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function findBestByTitle<T>(
  items: T[],
  getTitle: (item: T) => string | undefined | null,
  getId: (item: T) => string | undefined | null,
  targetId?: string,
  targetTitle?: string
): T | undefined {
  if (targetId) {
    const exactId = items.find((item) => getId(item) === targetId);
    if (exactId) return exactId;
  }
  const needle = normalizeStr(targetTitle);
  if (!needle) return undefined;

  const exact = items.find((item) => normalizeStr(getTitle(item)) === needle);
  if (exact) return exact;

  const contains = items.find((item) => normalizeStr(getTitle(item)).includes(needle));
  if (contains) return contains;

  return items.find((item) => {
    const hay = normalizeStr(getTitle(item));
    return hay.length >= 4 && needle.includes(hay);
  });
}

function normalizeActionObject(raw: any, index: number): ProposedWorkspaceAction | null {
  if (!raw || typeof raw !== 'object') return null;
  const rawType = String(raw.type || raw.action || '').trim() as WorkspaceActionType;
  if (!KNOWN_WORKSPACE_ACTION_TYPES.has(rawType)) return null;

  const patch =
    raw.patch && typeof raw.patch === 'object'
      ? { ...raw.patch }
      : raw.updates && typeof raw.updates === 'object'
        ? { ...raw.updates }
        : undefined;
  const data =
    raw.data && typeof raw.data === 'object'
      ? { ...raw.data }
      : raw.payload && typeof raw.payload === 'object'
        ? { ...raw.payload }
        : undefined;

  const destructive =
    Boolean(raw.destructive) ||
    rawType === 'delete_task' ||
    rawType === 'delete_campaign' ||
    rawType === 'delete_goal';

  const summary =
    String(raw.summary || raw.label || raw.description || '').trim() ||
    `${rawType.replace(/_/g, ' ')}${raw.task_title ? `: ${raw.task_title}` : raw.campaign_name ? `: ${raw.campaign_name}` : ''}`;

  return {
    id: String(raw.id || `act-${index}`),
    type: rawType,
    summary,
    destructive,
    task_id: raw.task_id ? String(raw.task_id).trim() : undefined,
    task_title: raw.task_title ? String(raw.task_title).trim() : undefined,
    subtask_id: raw.subtask_id ? String(raw.subtask_id).trim() : undefined,
    subtask_title: raw.subtask_title ? String(raw.subtask_title).trim() : undefined,
    campaign_id: raw.campaign_id ? String(raw.campaign_id).trim() : undefined,
    campaign_name: raw.campaign_name ? String(raw.campaign_name).trim() : undefined,
    goal_id: raw.goal_id ? String(raw.goal_id).trim() : undefined,
    goal_title: raw.goal_title ? String(raw.goal_title).trim() : undefined,
    program_id: raw.program_id ? String(raw.program_id).trim() : undefined,
    program_name: raw.program_name ? String(raw.program_name).trim() : undefined,
    request_id: raw.request_id ? String(raw.request_id).trim() : undefined,
    request_title: raw.request_title ? String(raw.request_title).trim() : undefined,
    section_id: raw.section_id ? String(raw.section_id).trim() : undefined,
    section_name: raw.section_name ? String(raw.section_name).trim() : undefined,
    board_id: raw.board_id ? String(raw.board_id).trim() : undefined,
    board_title: raw.board_title ? String(raw.board_title).trim() : undefined,
    assignee_id: raw.assignee_id ? String(raw.assignee_id).trim() : undefined,
    assignee_name: raw.assignee_name ? String(raw.assignee_name).trim() : undefined,
    user_id: raw.user_id ? String(raw.user_id).trim() : undefined,
    user_name: raw.user_name ? String(raw.user_name).trim() : undefined,
    patch,
    data,
    content: typeof raw.content === 'string' ? raw.content : undefined,
    progress_note: typeof raw.progress_note === 'string' ? raw.progress_note : undefined,
    completed: typeof raw.completed === 'boolean' ? raw.completed : undefined,
    subtasks: Array.isArray(raw.subtasks) ? raw.subtasks.map((s: any) => String(s).trim()).filter(Boolean) : undefined,
  };
}

function tryParseActionsJson(rawJson: string): ProposedWorkspaceAction[] {
  const cleaned = rawJson
    .trim()
    .replace(/,\s*([}\]])/g, '$1');
  if (!cleaned) return [];
  try {
    const parsed = JSON.parse(cleaned);
    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.actions)
        ? parsed.actions
        : parsed && typeof parsed === 'object'
          ? [parsed]
          : [];
    return list
      .map((item: any, idx: number) => normalizeActionObject(item, idx))
      .filter((item: ProposedWorkspaceAction | null): item is ProposedWorkspaceAction => Boolean(item));
  } catch {
    return [];
  }
}

/**
 * Extracts ` ```mfp-actions ... ``` ` (or JSON action blocks) from AI Markdown output
 * and returns clean display Markdown + structured actions ready for user confirmation.
 */
export function parseAiWorkspaceActions(rawText: string): {
  displayMarkdown: string;
  actions: ProposedWorkspaceAction[];
} {
  if (!rawText) return { displayMarkdown: '', actions: [] };

  const actions: ProposedWorkspaceAction[] = [];
  let display = rawText;

  // 1. Primary fenced block: ```mfp-actions ... ```
  display = display.replace(/```mfp-actions\s*([\s\S]*?)```/gi, (_, jsonBody: string) => {
    const parsed = tryParseActionsJson(jsonBody);
    if (parsed.length > 0) {
      actions.push(...parsed);
    }
    return '';
  });

  // 2. Strip incomplete trailing ```mfp-actions while streaming/truncated
  display = display.replace(/```mfp-actions[\s\S]*$/gi, '');

  // 3. Fallback: ```json block ONLY if it strictly parses as valid workspace actions
  if (actions.length === 0) {
    display = display.replace(/```json\s*([\s\S]*?)```/gi, (fullMatch: string, jsonBody: string) => {
      const parsed = tryParseActionsJson(jsonBody);
      if (parsed.length > 0) {
        actions.push(...parsed);
        return '';
      }
      return fullMatch;
    });
  }

  // Re-index deterministically so action_states keys stay unique
  const indexed = actions.map((act, idx) => ({ ...act, id: `act-${idx}` }));
  return {
    displayMarkdown: display.replace(/\n{3,}/g, '\n\n').trim(),
    actions: indexed,
  };
}

export function getActionEntityBadge(type: WorkspaceActionType): { label: string; badgeClass: string } {
  switch (type) {
    case 'create_task':
    case 'update_task':
    case 'delete_task':
      return { label: 'Task', badgeClass: 'bg-[#EEF2FF] text-[#4F46E5] dark:bg-indigo-950/60 dark:text-indigo-300' };
    case 'add_task_comment':
      return { label: 'Progress / Komentar', badgeClass: 'bg-[#ECFDF5] text-[#047857] dark:bg-emerald-950/60 dark:text-emerald-300' };
    case 'toggle_subtask':
    case 'create_subtask':
      return { label: 'Subtask', badgeClass: 'bg-[#F0F9FF] text-[#0369A1] dark:bg-sky-950/60 dark:text-sky-300' };
    case 'create_campaign':
    case 'update_campaign':
    case 'delete_campaign':
      return { label: 'Campaign', badgeClass: 'bg-[#F5F3FF] text-[#7C3AED] dark:bg-violet-950/60 dark:text-violet-300' };
    case 'create_goal':
    case 'update_goal':
    case 'delete_goal':
      return { label: 'Goal', badgeClass: 'bg-[#FFF7ED] text-[#C2410C] dark:bg-orange-950/60 dark:text-orange-300' };
    case 'create_media_program':
    case 'update_media_program':
      return { label: 'Media Program', badgeClass: 'bg-[#FDF2F8] text-[#BE185D] dark:bg-pink-950/60 dark:text-pink-300' };
    case 'create_creative_request':
    case 'update_creative_request':
      return { label: 'Creative Request', badgeClass: 'bg-[#FEFCE8] text-[#A16207] dark:bg-amber-950/60 dark:text-amber-300' };
    case 'create_section':
    case 'update_section':
      return { label: 'Board Column', badgeClass: 'bg-[#F1F5F9] text-[#334155] dark:bg-slate-800 dark:text-slate-300' };
    case 'create_brainstorming_idea':
      return { label: 'Brainstorming', badgeClass: 'bg-[#F3E8FF] text-[#7E22CE] dark:bg-purple-950/60 dark:text-purple-300' };
    case 'create_meeting':
      return { label: 'Meeting', badgeClass: 'bg-[#ECFEFF] text-[#0E7490] dark:bg-cyan-950/60 dark:text-cyan-300' };
    case 'send_notification':
      return { label: 'Notifikasi', badgeClass: 'bg-[#F4F5F7] text-[#374151] dark:bg-slate-800 dark:text-slate-300' };
  }
}

export function getActionChangeChips(action: ProposedWorkspaceAction): string[] {
  const src = action.patch || action.data || {};
  const chips: string[] = [];
  const skipKeys = new Set(['description', 'content_brief', 'revision_notes', 'nodes']);

  for (const [k, v] of Object.entries(src)) {
    if (skipKeys.has(k) || v === undefined || v === null || v === '') continue;
    const valStr = typeof v === 'object' ? JSON.stringify(v) : String(v);
    chips.push(`${k}: ${valStr.length > 40 ? `${valStr.slice(0, 38)}...` : valStr}`);
  }
  if (action.assignee_name && !src.assignee_id) chips.push(`assignee: ${action.assignee_name}`);
  if (action.completed !== undefined) chips.push(action.completed ? 'status: Selesai' : 'status: Belum selesai');
  if (action.content) {
    const clean = action.content.trim();
    chips.push(`catatan: "${clean.length > 48 ? `${clean.slice(0, 45)}...` : clean}"`);
  }
  if (action.progress_note) {
    const clean = action.progress_note.trim();
    chips.push(`komentar: "${clean.length > 48 ? `${clean.slice(0, 45)}...` : clean}"`);
  }
  return chips.slice(0, 5);
}

async function toRichHtmlIfMarkdown(text?: string | null): Promise<string | undefined> {
  if (!text || typeof text !== 'string') return undefined;
  const trimmed = text.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('<')) return trimmed;
  return (await marked.parse(trimmed)) as string;
}

function normalizeIsoDate(raw?: string | null): string | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw === '') return null;
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  return s;
}

function resolveMemberId(
  snapshot: WorkspaceFullSnapshot | null | undefined,
  explicitId?: string,
  nameOrEmail?: string
): string | undefined {
  if (explicitId) return explicitId;
  if (!nameOrEmail || !snapshot?.members?.length) return undefined;
  const needle = normalizeStr(nameOrEmail);
  const found = snapshot.members.find(
    (m) =>
      normalizeStr(m.full_name) === needle ||
      normalizeStr(m.email) === needle ||
      normalizeStr(m.full_name).includes(needle)
  );
  return found?.id;
}

async function resolveSectionIdForStatus(
  campaignId: string | undefined,
  sectionId?: string,
  sectionName?: string,
  statusHint?: string
): Promise<string | undefined> {
  if (sectionId) return sectionId;
  if (!campaignId) return undefined;
  try {
    const sections = await sectionService.listSections(campaignId);
    if (!sections.length) return undefined;
    const targetName = normalizeStr(sectionName || statusHint);
    if (targetName) {
      const exact = sections.find((s) => normalizeStr(s.name) === targetName);
      if (exact) return exact.id;
      const partial = sections.find(
        (s) => normalizeStr(s.name).includes(targetName) || targetName.includes(normalizeStr(s.name))
      );
      if (partial) return partial.id;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export async function executeWorkspaceAction(
  action: ProposedWorkspaceAction,
  ctx: WorkspaceActionExecutionContext
): Promise<WorkspaceActionExecutionResult> {
  const { workspaceId, userId, snapshot, currentCampaign, selectedTask, projects = [] } = ctx;
  if (!workspaceId) {
    return { actionId: action.id, ok: false, message: 'Workspace aktif belum dipilih.' };
  }

  const allTasks = [
    ...(selectedTask ? [selectedTask] : []),
    ...(snapshot?.allTasks || []),
  ];
  const allCampaigns = snapshot?.campaigns?.length ? snapshot.campaigns : projects;

  try {
    switch (action.type) {
      case 'update_task': {
        const target = findBestByTitle(
          allTasks,
          (t) => t.title,
          (t) => t.id,
          action.task_id,
          action.task_title
        );
        if (!target) {
          return {
            actionId: action.id,
            ok: false,
            message: `Task "${action.task_title || action.task_id || '?'}" tidak ditemukan di workspace.`,
          };
        }

        const rawPatch = { ...(action.patch || {}) };
        const updates: Partial<Task> & Record<string, any> = {};

        if (rawPatch.title) updates.title = String(rawPatch.title).trim();
        if (rawPatch.status) updates.status = rawPatch.status;
        if (rawPatch.priority) updates.priority = rawPatch.priority;
        if (rawPatch.approval_status) updates.approval_status = rawPatch.approval_status;
        if (rawPatch.content_type !== undefined) updates.content_type = rawPatch.content_type;
        if (rawPatch.channel !== undefined) updates.channel = rawPatch.channel;
        if (rawPatch.caption !== undefined) updates.caption = rawPatch.caption;
        if (rawPatch.content_brief !== undefined) updates.content_brief = rawPatch.content_brief;
        if (rawPatch.revision_notes !== undefined) updates.revision_notes = rawPatch.revision_notes;
        if (rawPatch.archived !== undefined) updates.archived = Boolean(rawPatch.archived);
        if (rawPatch.due_date !== undefined) updates.due_date = normalizeIsoDate(rawPatch.due_date) as any;
        if (rawPatch.start_date !== undefined) updates.start_date = normalizeIsoDate(rawPatch.start_date) as any;

        const resolvedAssignee = resolveMemberId(
          snapshot,
          rawPatch.assignee_id || action.assignee_id,
          rawPatch.assignee_name || action.assignee_name
        );
        if (resolvedAssignee) updates.assignee_id = resolvedAssignee;

        if (typeof rawPatch.description === 'string' && rawPatch.description.trim()) {
          updates.description = await toRichHtmlIfMarkdown(rawPatch.description);
        } else if (typeof rawPatch.append_description === 'string' && rawPatch.append_description.trim()) {
          const fullExisting = await taskService.getTaskById(target.id).catch(() => target);
          const appendedHtml = await toRichHtmlIfMarkdown(rawPatch.append_description);
          updates.description = [fullExisting?.description || '', appendedHtml].filter(Boolean).join('\n');
        }

        const matchedSectionId = await resolveSectionIdForStatus(
          target.project_id || (target as any).campaign_id,
          rawPatch.section_id || action.section_id,
          rawPatch.section_name || action.section_name,
          updates.status
        );
        if (matchedSectionId) updates.section_id = matchedSectionId;

        if (Object.keys(updates).length > 0) {
          await taskService.updateTask(target.id, updates);
          useDemoStore.getState().updateTask(target.id, updates);
        }

        const extraComment = action.progress_note || rawPatch.progress_note || rawPatch.comment;
        if (typeof extraComment === 'string' && extraComment.trim()) {
          await taskService.createTaskComment({
            task_id: target.id,
            user_id: userId,
            content: extraComment.trim(),
          });
        }

        document.dispatchEvent(new CustomEvent('task-updated', { detail: { taskId: target.id } }));
        document.dispatchEvent(new CustomEvent('task-created', { detail: { projectId: target.project_id } }));
        return {
          actionId: action.id,
          ok: true,
          message: `Task "${target.title}" berhasil diperbarui.`,
          entityUrl: target.project_id ? `/projects/${target.project_id}` : '/my-tasks',
        };
      }

      case 'create_task': {
        const d = { ...(action.data || action.patch || {}) };
        const camp =
          findBestByTitle(
            allCampaigns,
            (c) => c.name,
            (c) => c.id,
            action.campaign_id || d.campaign_id || d.project_id,
            action.campaign_name || d.campaign_name
          ) ||
          currentCampaign ||
          allCampaigns[0];

        if (!camp?.id) {
          return { actionId: action.id, ok: false, message: 'Campaign target belum ada. Buat campaign terlebih dahulu.' };
        }

        const sections = await sectionService.listSections(camp.id).catch(() => []);
        const statusStr = String(d.status || 'Idea');
        const matchedSectionId =
          (await resolveSectionIdForStatus(camp.id, action.section_id || d.section_id, action.section_name || d.section_name, statusStr)) ||
          sections[0]?.id;

        const assigneeId = resolveMemberId(
          snapshot,
          d.assignee_id || action.assignee_id,
          d.assignee_name || action.assignee_name
        ) || userId;

        const descriptionHtml = await toRichHtmlIfMarkdown(d.description);
        const created = await taskService.createTask({
          workspace_id: workspaceId,
          project_id: camp.id,
          section_id: matchedSectionId,
          title: String(d.title || action.task_title || 'New AI Task').trim(),
          description: descriptionHtml,
          status: (d.status || 'Idea') as any,
          priority: (d.priority || 'Medium') as any,
          approval_status: d.approval_status,
          assignee_id: assigneeId,
          creator_id: userId,
          due_date: normalizeIsoDate(d.due_date) as any,
          start_date: normalizeIsoDate(d.start_date) as any,
          content_type: d.content_type,
          channel: d.channel,
          caption: d.caption,
          content_brief: d.content_brief,
        } as any);

        const subtasksList = action.subtasks || (Array.isArray(d.subtasks) ? d.subtasks : []);
        for (const subTitle of subtasksList) {
          if (typeof subTitle === 'string' && subTitle.trim()) {
            await subtaskService.createSubtask({
              task_id: created.id,
              workspace_id: workspaceId,
              title: subTitle.trim(),
              completed: false,
            }).catch(() => {});
          }
        }

        document.dispatchEvent(new CustomEvent('task-created', { detail: { projectId: camp.id } }));
        return {
          actionId: action.id,
          ok: true,
          message: `Task "${created.title}" berhasil dibuat di ${camp.name}.`,
          entityUrl: `/projects/${camp.id}`,
        };
      }

      case 'delete_task': {
        const target = findBestByTitle(allTasks, (t) => t.title, (t) => t.id, action.task_id, action.task_title);
        if (!target) {
          return { actionId: action.id, ok: false, message: `Task "${action.task_title || action.task_id || '?'}" tidak ditemukan.` };
        }
        await taskService.deleteTask(target.id);
        document.dispatchEvent(new CustomEvent('task-updated', { detail: { taskId: target.id } }));
        document.dispatchEvent(new CustomEvent('task-created', { detail: { projectId: target.project_id } }));
        return { actionId: action.id, ok: true, message: `Task "${target.title}" berhasil dihapus.` };
      }

      case 'add_task_comment': {
        const target =
          findBestByTitle(allTasks, (t) => t.title, (t) => t.id, action.task_id, action.task_title) || selectedTask;
        if (!target) {
          return { actionId: action.id, ok: false, message: `Task "${action.task_title || action.task_id || '?'}" tidak ditemukan.` };
        }
        const text = (action.content || action.progress_note || action.data?.content || action.patch?.content || '').trim();
        if (!text) {
          return { actionId: action.id, ok: false, message: 'Isi komentar / catatan progres kosong.' };
        }
        await taskService.createTaskComment({
          task_id: target.id,
          user_id: userId,
          content: text,
        });
        document.dispatchEvent(new CustomEvent('task-updated', { detail: { taskId: target.id } }));
        return {
          actionId: action.id,
          ok: true,
          message: `Catatan progres ditambahkan ke "${target.title}".`,
          entityUrl: target.project_id ? `/projects/${target.project_id}` : '/my-tasks',
        };
      }

      case 'toggle_subtask': {
        const parentTask = findBestByTitle(allTasks, (t) => t.title, (t) => t.id, action.task_id, action.task_title) || selectedTask;
        const legacyPool = parentTask
          ? (snapshot?.legacySubtasks || []).filter((s) => s.task_id === parentTask.id)
          : snapshot?.legacySubtasks || [];
        const legacyMatch = findBestByTitle(legacyPool, (s) => s.title, (s) => s.id, action.subtask_id, action.subtask_title);

        if (legacyMatch) {
          const nextDone = action.completed !== undefined ? action.completed : !legacyMatch.completed;
          await subtaskService.toggleSubtaskComplete(legacyMatch.id, nextDone);
          document.dispatchEvent(new CustomEvent('task-updated', { detail: { taskId: legacyMatch.task_id } }));
          return {
            actionId: action.id,
            ok: true,
            message: `Subtask "${legacyMatch.title}" ditandai ${nextDone ? 'selesai' : 'belum selesai'}.`,
          };
        }

        const nestedPool = (snapshot?.allTasks || []).filter(
          (t) => Boolean(t.parent_task_id) && (!parentTask || t.parent_task_id === parentTask.id)
        );
        const nestedMatch = findBestByTitle(nestedPool, (t) => t.title, (t) => t.id, action.subtask_id, action.subtask_title);
        if (nestedMatch) {
          const nextDone = action.completed !== undefined ? action.completed : nestedMatch.status !== 'Published';
          const nextStatus = (nextDone ? 'Published' : 'In Design') as Task['status'];
          await taskService.updateTask(nestedMatch.id, { status: nextStatus });
          document.dispatchEvent(new CustomEvent('task-updated', { detail: { taskId: nestedMatch.parent_task_id || nestedMatch.id } }));
          return {
            actionId: action.id,
            ok: true,
            message: `Subtask "${nestedMatch.title}" diubah menjadi ${nextStatus}.`,
          };
        }

        return {
          actionId: action.id,
          ok: false,
          message: `Subtask "${action.subtask_title || action.subtask_id || '?'}" tidak ditemukan.`,
        };
      }

      case 'create_subtask': {
        const parentTask =
          findBestByTitle(allTasks, (t) => t.title, (t) => t.id, action.task_id, action.task_title) || selectedTask;
        if (!parentTask) {
          return { actionId: action.id, ok: false, message: 'Task induk tidak ditemukan untuk membuat subtask.' };
        }
        const subTitle = String(action.subtask_title || action.data?.title || action.content || '').trim();
        if (!subTitle) {
          return { actionId: action.id, ok: false, message: 'Judul subtask tidak boleh kosong.' };
        }
        await subtaskService.createSubtask({
          task_id: parentTask.id,
          workspace_id: workspaceId,
          title: subTitle,
          completed: Boolean(action.completed),
        });
        document.dispatchEvent(new CustomEvent('task-updated', { detail: { taskId: parentTask.id } }));
        return {
          actionId: action.id,
          ok: true,
          message: `Subtask "${subTitle}" ditambahkan ke "${parentTask.title}".`,
        };
      }

      case 'update_campaign': {
        const camp =
          findBestByTitle(allCampaigns, (c) => c.name, (c) => c.id, action.campaign_id, action.campaign_name) ||
          currentCampaign;
        if (!camp) {
          return {
            actionId: action.id,
            ok: false,
            message: `Campaign "${action.campaign_name || action.campaign_id || '?'}" tidak ditemukan.`,
          };
        }
        const rawPatch = { ...(action.patch || {}) };
        const updates: Partial<Project> = {};
        if (rawPatch.name) updates.name = String(rawPatch.name).trim();
        if (rawPatch.description !== undefined) updates.description = rawPatch.description;
        if (rawPatch.status) updates.status = rawPatch.status;
        if (rawPatch.health) updates.health = rawPatch.health;
        if (typeof rawPatch.progress === 'number') updates.progress = rawPatch.progress;
        if (rawPatch.archived !== undefined) updates.archived = Boolean(rawPatch.archived);
        if (rawPatch.due_date !== undefined) updates.due_date = normalizeIsoDate(rawPatch.due_date) as any;
        if (rawPatch.start_date !== undefined) updates.start_date = normalizeIsoDate(rawPatch.start_date) as any;

        await campaignService.updateCampaign(camp.id, updates);
        invalidateQueryCachePrefix('campaigns:');
        document.dispatchEvent(new CustomEvent('task-updated', { detail: { projectId: camp.id } }));
        return {
          actionId: action.id,
          ok: true,
          message: `Campaign "${camp.name}" berhasil diperbarui.`,
          entityUrl: `/projects/${camp.id}`,
        };
      }

      case 'create_campaign': {
        const d = { ...(action.data || action.patch || {}) };
        const name = String(d.name || d.title || action.campaign_name || 'New Campaign').trim();
        const created = await campaignService.createCampaign({
          workspace_id: workspaceId,
          owner_id: userId,
          name,
          description: d.description || '',
          campaign_type: d.campaign_type || d.objective || 'Social Media',
          status: (d.status || 'Planning') as any,
          health: (d.health || 'On track') as any,
          start_date: normalizeIsoDate(d.start_date) as any,
          due_date: normalizeIsoDate(d.due_date) as any,
        } as any);
        invalidateQueryCachePrefix('campaigns:');
        return {
          actionId: action.id,
          ok: true,
          message: `Campaign "${created.name}" berhasil dibuat.`,
          entityUrl: `/projects/${created.id}`,
        };
      }

      case 'delete_campaign': {
        const camp = findBestByTitle(allCampaigns, (c) => c.name, (c) => c.id, action.campaign_id, action.campaign_name);
        if (!camp) {
          return { actionId: action.id, ok: false, message: `Campaign "${action.campaign_name || action.campaign_id || '?'}" tidak ditemukan.` };
        }
        await campaignService.deleteCampaign(camp.id);
        invalidateQueryCachePrefix('campaigns:');
        return { actionId: action.id, ok: true, message: `Campaign "${camp.name}" berhasil dihapus.` };
      }

      case 'update_goal': {
        const goals = snapshot?.goals || [];
        const goal = findBestByTitle(goals, (g) => g.title, (g) => g.id, action.goal_id, action.goal_title);
        if (!goal) {
          return { actionId: action.id, ok: false, message: `Goal "${action.goal_title || action.goal_id || '?'}" tidak ditemukan.` };
        }
        const rawPatch = { ...(action.patch || {}) };
        if (rawPatch.due_date !== undefined) rawPatch.due_date = normalizeIsoDate(rawPatch.due_date);
        await goalService.updateGoal(goal.id, rawPatch, workspaceId);
        return {
          actionId: action.id,
          ok: true,
          message: `Publication Goal "${goal.title}" berhasil diperbarui.`,
          entityUrl: '/goals',
        };
      }

      case 'create_goal': {
        const d = { ...(action.data || action.patch || {}) };
        const camp = findBestByTitle(
          allCampaigns,
          (c) => c.name,
          (c) => c.id,
          action.campaign_id || d.campaign_id,
          action.campaign_name || d.campaign_name
        );
        const created = await goalService.createGoal({
          workspace_id: workspaceId,
          campaign_id: camp?.id || null,
          title: String(d.title || action.goal_title || 'New Publication Goal').trim(),
          description: d.description || '',
          goal_type: d.goal_type || 'Content Output',
          target_value: Number(d.target_value ?? 10),
          current_value: Number(d.current_value ?? 0),
          unit: d.unit || 'items',
          status: (d.status || 'On Track') as any,
          due_date: normalizeIsoDate(d.due_date) as any,
          owner_id: userId,
        });
        return {
          actionId: action.id,
          ok: true,
          message: `Publication Goal "${created.title}" berhasil dibuat.`,
          entityUrl: '/goals',
        };
      }

      case 'delete_goal': {
        const goals = snapshot?.goals || [];
        const goal = findBestByTitle(goals, (g) => g.title, (g) => g.id, action.goal_id, action.goal_title);
        if (!goal) {
          return { actionId: action.id, ok: false, message: `Goal "${action.goal_title || action.goal_id || '?'}" tidak ditemukan.` };
        }
        await goalService.deleteGoal(goal.id, workspaceId);
        return { actionId: action.id, ok: true, message: `Goal "${goal.title}" berhasil dihapus.` };
      }

      case 'update_media_program': {
        const programs = snapshot?.mediaPrograms || [];
        const prog = findBestByTitle(programs, (p) => p.name, (p) => p.id, action.program_id, action.program_name);
        if (!prog) {
          return { actionId: action.id, ok: false, message: `Media Program "${action.program_name || action.program_id || '?'}" tidak ditemukan.` };
        }
        const rawPatch = { ...(action.patch || {}) };
        if (rawPatch.due_date !== undefined) rawPatch.due_date = normalizeIsoDate(rawPatch.due_date);
        await mediaProgramService.updateProgram(prog.id, rawPatch, workspaceId);
        return { actionId: action.id, ok: true, message: `Media Program "${prog.name}" diperbarui.`, entityUrl: '/portfolios' };
      }

      case 'create_media_program': {
        const d = { ...(action.data || action.patch || {}) };
        const created = await mediaProgramService.createProgram({
          workspace_id: workspaceId,
          name: String(d.name || d.title || action.program_name || 'New Media Program').trim(),
          description: d.description || '',
          status: d.status || 'Active',
          health: d.health || 'On track',
          due_date: normalizeIsoDate(d.due_date) as any,
          owner_id: userId,
        });
        return { actionId: action.id, ok: true, message: `Media Program "${created.name}" dibuat.`, entityUrl: '/portfolios' };
      }

      case 'update_creative_request': {
        const reqs = snapshot?.creativeRequests || [];
        const reqItem = findBestByTitle(reqs, (r) => r.title, (r) => r.id, action.request_id, action.request_title);
        if (!reqItem) {
          return { actionId: action.id, ok: false, message: `Creative Request "${action.request_title || action.request_id || '?'}" tidak ditemukan.` };
        }
        await creativeRequestService.updateRequest(reqItem.id, action.patch || {}, workspaceId);
        return { actionId: action.id, ok: true, message: `Creative Request "${reqItem.title}" diperbarui.`, entityUrl: '/requests' };
      }

      case 'create_creative_request': {
        const d = { ...(action.data || action.patch || {}) };
        const created = await creativeRequestService.createRequest({
          workspace_id: workspaceId,
          title: String(d.title || action.request_title || 'New Creative Request').trim(),
          description: d.description || '',
          request_type: d.request_type || 'Design',
          priority: d.priority || 'Medium',
          status: d.status || 'New Request',
          requester_name: ctx.userName || 'Team',
          due_date: normalizeIsoDate(d.due_date) as any,
        });
        return { actionId: action.id, ok: true, message: `Creative Request "${created.title}" dibuat.`, entityUrl: '/requests' };
      }

      case 'create_section': {
        const camp =
          findBestByTitle(allCampaigns, (c) => c.name, (c) => c.id, action.campaign_id, action.campaign_name) ||
          currentCampaign;
        if (!camp) {
          return { actionId: action.id, ok: false, message: 'Campaign target tidak ditemukan untuk membuat kolom board.' };
        }
        const d = { ...(action.data || action.patch || {}) };
        const existing = await sectionService.listSections(camp.id).catch(() => []);
        const secName = String(d.name || action.section_name || 'New Column').trim();
        await sectionService.createSection({
          project_id: camp.id,
          name: secName,
          position: existing.length,
          ...(d.color ? { color: d.color } : {}),
          ...(d.category ? { category: d.category } : {}),
        });
        document.dispatchEvent(new CustomEvent('sections-updated', { detail: { projectId: camp.id } }));
        return { actionId: action.id, ok: true, message: `Kolom "${secName}" dibuat di ${camp.name}.`, entityUrl: `/projects/${camp.id}` };
      }

      case 'update_section': {
        const camp =
          findBestByTitle(allCampaigns, (c) => c.name, (c) => c.id, action.campaign_id, action.campaign_name) ||
          currentCampaign;
        if (!camp) return { actionId: action.id, ok: false, message: 'Campaign target tidak ditemukan.' };
        const sections = await sectionService.listSections(camp.id);
        const sec = findBestByTitle(sections, (s) => s.name, (s) => s.id, action.section_id, action.section_name);
        if (!sec) return { actionId: action.id, ok: false, message: `Kolom "${action.section_name || '?'}" tidak ditemukan.` };
        await sectionService.updateSection(sec.id, action.patch || {});
        document.dispatchEvent(new CustomEvent('sections-updated', { detail: { projectId: camp.id } }));
        return { actionId: action.id, ok: true, message: `Kolom "${sec.name}" diperbarui.`, entityUrl: `/projects/${camp.id}` };
      }

      case 'create_brainstorming_idea': {
        const boards = snapshot?.boards || [];
        const d = { ...(action.data || action.patch || {}) };
        let board = findBestByTitle(boards, (b) => b.name, (b) => b.id, action.board_id, action.board_title);
        if (!board) {
          board = await brainstormingService.createBoard({
            workspace_id: workspaceId,
            name: String(action.board_title || d.board_name || 'AI Brainstorming Ideas').trim(),
            description: 'Created from AI Assistant',
            created_by: userId,
            nodes: [],
            edges: [],
          });
        } else {
          board = await brainstormingService.getBoard(board.id);
        }

        const existingNodes = Array.isArray(board.nodes) ? board.nodes : [];
        const newNode = {
          id: `node-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          type: 'stickyNote',
          position: { x: 140 + (existingNodes.length % 4) * 260, y: 140 + Math.floor(existingNodes.length / 4) * 200 },
          data: {
            title: String(d.title || 'New Idea').trim(),
            label: String(d.title || 'New Idea').trim(),
            description: String(d.description || action.content || '').trim(),
            color: d.color || 'yellow',
            category: d.category || 'IDEA',
          },
        };
        await brainstormingService.updateBoard(board.id, { nodes: [...existingNodes, newNode] as any });
        return {
          actionId: action.id,
          ok: true,
          message: `Ide "${newNode.data.title}" ditambahkan ke board "${board.name}".`,
          entityUrl: `/brainstorming/${board.id}`,
        };
      }

      case 'create_meeting': {
        const d = { ...(action.data || action.patch || {}) };
        const created = await meetingService.createMeeting({
          workspace_id: workspaceId,
          title: String(d.title || 'Team Sync').trim(),
          description: d.description || '',
          agenda: d.agenda || '',
          start_time: String(d.start_time || new Date(Date.now() + 86_400_000).toISOString()),
          end_time: String(d.end_time || new Date(Date.now() + 90_000_000).toISOString()),
          location: d.location || 'Online',
          meeting_url: d.meeting_url || '',
        });
        return { actionId: action.id, ok: true, message: `Meeting "${created.title}" dijadwalkan.`, entityUrl: '/chat' };
      }

      case 'send_notification': {
        const targetUid =
          resolveMemberId(snapshot, action.user_id || action.assignee_id, action.user_name || action.assignee_name) || userId;
        const d = { ...(action.data || action.patch || {}) };
        await notificationService.createNotification({
          workspace_id: workspaceId,
          user_id: targetUid,
          type: 'ai_update',
          title: String(d.title || action.summary || 'Update dari AI Assistant'),
          body: String(action.content || d.body || action.summary),
          entity_type: 'workspace',
          entity_id: workspaceId,
        });
        document.dispatchEvent(new CustomEvent('notifications-updated'));
        return { actionId: action.id, ok: true, message: 'Notifikasi tim terkirim.' };
      }
    }
  } catch (err: any) {
    return {
      actionId: action.id,
      ok: false,
      message: err?.message || `Gagal menjalankan aksi ${action.type}.`,
    };
  }
}

export async function executeWorkspaceActions(
  actions: ProposedWorkspaceAction[],
  ctx: WorkspaceActionExecutionContext
): Promise<WorkspaceActionExecutionResult[]> {
  const results: WorkspaceActionExecutionResult[] = [];
  for (const act of actions) {
    results.push(await executeWorkspaceAction(act, ctx));
  }
  aiWorkspaceContextService.invalidate(ctx.workspaceId);
  await aiAgentService
    .logAgentAction({
      workspace_id: ctx.workspaceId,
      action_type: 'chat_assistant_actions',
      status: results.every((r) => r.ok) ? 'success' : 'failed',
    })
    .catch(() => {});
  return results;
}
