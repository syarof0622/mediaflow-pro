import { analyzeSentiment } from '../lib/sentimentAnalysis';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { campaignService } from './campaignService';
import { mediaProgramService } from './mediaProgramService';
import { goalService } from './goalService';
import { creativeRequestService } from './creativeRequestService';
import { teamService } from './teamService';
import { workflowAutomationService } from './workflowAutomationService';
import { templateService } from './templateService';
import { brainstormingService } from './brainstormingService';
import { notificationService } from './notificationService';
import { chatService, ChatChannel } from './chatService';
import { socialMonitoringService } from './socialMonitoringService';
import { mockTasks } from '../data/mockData';
import type {
  ContentTemplate,
  CreativeRequest,
  MediaProgram,
  Project,
  PublicationGoal,
  Subtask,
  Task,
  Team,
  UserProfile,
  WorkflowAutomation,
} from '../types';
import type { BrainstormingBoard } from '../types/brainstorming';
import type { SocialMonitoringOverview } from '../types/socialMonitoring';

export interface CompactTaskComment {
  id: string;
  task_id: string;
  user_id?: string;
  author_name?: string;
  content: string;
  created_at: string;
}

export interface CompactTaskMediaLink {
  id: string;
  task_id: string;
  title?: string | null;
  platform?: string | null;
  url: string;
}

export interface WorkspaceFullSnapshot {
  workspaceId: string;
  fetchedAt: number;
  campaigns: Project[];
  mediaPrograms: MediaProgram[];
  allTasks: Task[]; // Includes both root tasks and nested parent_task_id subtasks
  legacySubtasks: Subtask[];
  taskComments: CompactTaskComment[];
  mediaLinks: CompactTaskMediaLink[];
  goals: PublicationGoal[];
  creativeRequests: CreativeRequest[];
  members: UserProfile[];
  teams: Team[];
  automations: WorkflowAutomation[];
  templates: ContentTemplate[];
  boards: BrainstormingBoard[];
  notifications: any[];
  chatChannels: ChatChannel[];
  socialOverview: SocialMonitoringOverview | null;
}

const SNAPSHOT_TTL_MS = 90_000;
const snapshotCache = new Map<string, WorkspaceFullSnapshot>();
const inflightRequests = new Map<string, Promise<WorkspaceFullSnapshot>>();

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const invalidate = () => snapshotCache.clear();
  document.addEventListener('task-created', invalidate);
  document.addEventListener('task-updated', invalidate);
}

function cleanStr(val: unknown, maxLen = 90): string {
  const s = String(val ?? '')
    .replace(/data:image\/[a-z0-9+.-]+;base64,[A-Za-z0-9+/=]+/gi, '[image]')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\|/g, '/')
    .trim();
  if (!s) return '';
  return s.length > maxLen ? `${s.slice(0, maxLen - 1)}…` : s;
}

function shortDate(iso?: string | null): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  return d.toISOString().slice(0, 10);
}

function clampSection(lines: string[], maxChars: number): string {
  let out = '';
  for (const line of lines) {
    const next = out ? `${out}\n${line}` : line;
    if (next.length > maxChars) break;
    out = next;
  }
  return out;
}

async function fetchAllWorkspaceTasksAndSubtasks(workspaceId: string): Promise<Task[]> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('content_tasks')
      .select(
        'id,workspace_id,campaign_id,parent_task_id,section_id,title,status,priority,approval_status,assignee_id,creator_id,due_date,start_date,content_type,channel,hashtags,position,updated_at',
      )
      .eq('workspace_id', workspaceId)
      .order('updated_at', { ascending: false })
      .limit(500);
    if (!error && Array.isArray(data)) {
      return data.map((t: any) => ({ ...t, project_id: t.campaign_id })) as Task[];
    }
  }
  return mockTasks.filter((t) => t.workspace_id === workspaceId);
}

async function fetchTaskDetailsBatch(taskIds: string[]): Promise<{
  legacySubtasks: Subtask[];
  taskComments: CompactTaskComment[];
  mediaLinks: CompactTaskMediaLink[];
}> {
  if (!isSupabaseConfigured || !supabase || taskIds.length === 0) {
    return { legacySubtasks: [], taskComments: [], mediaLinks: [] };
  }
  const scopedIds = taskIds.slice(0, 120);
  const [subRes, comRes, medRes] = await Promise.allSettled([
    supabase
      .from('task_subtasks')
      .select('id,workspace_id,campaign_id,task_id,title,completed,status,assignee_id,position')
      .in('task_id', scopedIds)
      .limit(400),
    supabase
      .from('task_comments')
      .select('id,task_id,user_id,content,created_at,profiles(full_name)')
      .in('task_id', scopedIds)
      .order('created_at', { ascending: false })
      .limit(80),
    supabase
      .from('task_media_links')
      .select('id,task_id,title,platform,url')
      .in('task_id', scopedIds)
      .limit(80),
  ]);

  const legacySubtasks =
    subRes.status === 'fulfilled' && !subRes.value.error && Array.isArray(subRes.value.data)
      ? (subRes.value.data as Subtask[])
      : [];

  const taskComments =
    comRes.status === 'fulfilled' && !comRes.value.error && Array.isArray(comRes.value.data)
      ? comRes.value.data.map((c: any) => ({
          id: String(c.id),
          task_id: String(c.task_id),
          user_id: c.user_id,
          author_name: c.profiles?.full_name || 'User',
          content: String(c.content || ''),
          created_at: String(c.created_at || ''),
        }))
      : [];

  const mediaLinks =
    medRes.status === 'fulfilled' && !medRes.value.error && Array.isArray(medRes.value.data)
      ? (medRes.value.data as CompactTaskMediaLink[])
      : [];

  return { legacySubtasks, taskComments, mediaLinks };
}

export const aiWorkspaceContextService = {
  invalidate(workspaceId?: string) {
    if (workspaceId) snapshotCache.delete(workspaceId);
    else snapshotCache.clear();
  },

  async getSnapshot(
    workspaceId?: string | null,
    userId?: string | null,
    opts?: { force?: boolean; focusTaskId?: string | null },
  ): Promise<WorkspaceFullSnapshot | null> {
    if (!workspaceId || workspaceId === 'w1') return null;

    if (!opts?.force) {
      const cached = snapshotCache.get(workspaceId);
      if (cached && Date.now() - cached.fetchedAt < SNAPSHOT_TTL_MS) {
        return cached;
      }
      const existingInflight = inflightRequests.get(workspaceId);
      if (existingInflight) return existingInflight;
    }

    const promise = (async (): Promise<WorkspaceFullSnapshot> => {
      const [
        campaignsRes,
        programsRes,
        tasksRes,
        goalsRes,
        requestsRes,
        membersRes,
        teamsRes,
        automationsRes,
        templatesRes,
        boardsRes,
        notificationsRes,
        chatChannelsRes,
        socialRes,
      ] = await Promise.allSettled([
        campaignService.listCampaigns(workspaceId),
        mediaProgramService.listPrograms(workspaceId),
        fetchAllWorkspaceTasksAndSubtasks(workspaceId),
        goalService.listGoals(workspaceId),
        creativeRequestService.listRequests(workspaceId),
        teamService.listWorkspaceMembers(workspaceId),
        teamService.listTeams(workspaceId),
        workflowAutomationService.listAutomations(workspaceId),
        templateService.listContentTemplates(workspaceId),
        brainstormingService.listBoards(workspaceId),
        userId ? notificationService.listNotifications(userId) : Promise.resolve([]),
        chatService.listChatChannels(workspaceId),
        socialMonitoringService.getOverview(workspaceId),
      ]);

      const allTasks = tasksRes.status === 'fulfilled' && Array.isArray(tasksRes.value) ? tasksRes.value : [];
      const rootTasks = allTasks.filter((t) => !t.parent_task_id);
      const priorityIds = [
        ...(opts?.focusTaskId ? [opts.focusTaskId] : []),
        ...rootTasks.map((t) => t.id),
      ];
      const uniqueIds = Array.from(new Set(priorityIds));
      const { legacySubtasks, taskComments, mediaLinks } = await fetchTaskDetailsBatch(uniqueIds);

      const snapshot: WorkspaceFullSnapshot = {
        workspaceId,
        fetchedAt: Date.now(),
        campaigns: campaignsRes.status === 'fulfilled' ? campaignsRes.value || [] : [],
        mediaPrograms: programsRes.status === 'fulfilled' ? programsRes.value || [] : [],
        allTasks,
        legacySubtasks,
        taskComments,
        mediaLinks,
        goals: goalsRes.status === 'fulfilled' ? goalsRes.value || [] : [],
        creativeRequests: requestsRes.status === 'fulfilled' ? requestsRes.value || [] : [],
        members: membersRes.status === 'fulfilled' ? membersRes.value || [] : [],
        teams: teamsRes.status === 'fulfilled' ? teamsRes.value || [] : [],
        automations: automationsRes.status === 'fulfilled' ? automationsRes.value || [] : [],
        templates: templatesRes.status === 'fulfilled' ? templatesRes.value || [] : [],
        boards: boardsRes.status === 'fulfilled' ? boardsRes.value || [] : [],
        notifications: notificationsRes.status === 'fulfilled' ? notificationsRes.value || [] : [],
        chatChannels: chatChannelsRes.status === 'fulfilled' ? chatChannelsRes.value || [] : [],
        socialOverview: socialRes.status === 'fulfilled' ? socialRes.value : null,
      };

      snapshotCache.set(workspaceId, snapshot);
      return snapshot;
    })();

    inflightRequests.set(workspaceId, promise);
    try {
      return await promise;
    } finally {
      inflightRequests.delete(workspaceId);
    }
  },

  /**
   * Build compact (~400–2800 tokens max) real-data context:
   * - Tier 1: Macro app index across EVERY module so AI sees the entire workspace.
   * - Tier 2: Precision drill-down into micro records (tasks, subtasks, comments, analytics, etc.)
   *           only for modules/entities relevant to the user's query or current screen.
   */
  buildTokenEfficientPromptContext(params: {
    snapshot: WorkspaceFullSnapshot | null;
    promptText: string;
    recentPrompts?: string[];
    user: { id?: string; full_name?: string; email?: string; role?: string };
    workspaceName?: string;
    currentRoute?: string;
    currentCampaign?: Project | null;
    selectedTask?: Task | null;
    selectedTaskComments?: any[];
  }): string {
    const {
      snapshot,
      promptText,
      recentPrompts = [],
      user,
      workspaceName,
      currentRoute,
      currentCampaign,
      selectedTask,
      selectedTaskComments = [],
    } = params;

    const headerLines = [
      '[APP DATA CONTEXT — REAL WORKSPACE STATE]',
      `User: ${user.full_name || 'User'} (${user.role || 'member'}) | Workspace: ${workspaceName || 'Workspace'} | Date: ${new Date().toISOString().slice(0, 10)}${currentRoute ? ` | Page: ${currentRoute}` : ''}`,
      currentCampaign
        ? `OpenCampaign: ${cleanStr(currentCampaign.name, 60)} [id:${currentCampaign.id}] (${currentCampaign.status || 'Active'}, ${currentCampaign.health || 'On Track'}, ${currentCampaign.progress ?? 0}%)`
        : 'OpenCampaign: None (Workspace Overview)',
      selectedTask
        ? `OpenTask: ${cleanStr(selectedTask.title, 70)} [id:${selectedTask.id}] [${selectedTask.status}|${selectedTask.priority}|Approval:${selectedTask.approval_status || '-'}|Due:${shortDate(selectedTask.due_date)}]`
        : 'OpenTask: None',
    ];

    if (!snapshot) {
      return `${headerLines.join('\n')}\nNote: Real-time workspace tables unavailable in local preview.\n[END CONTEXT]`;
    }

    const q = `${promptText} ${recentPrompts.slice(-2).join(' ')}`.toLowerCase();
    const isFullAudit =
      /\b(semua|seluruh|keseluruhan|audit|lengkap|all data|everything|overview|ringkas aplikasi|isi aplikasi|dashboard)\b/i.test(
        q,
      );

    const isActionIntent =
      /\b(ubah|ganti|update|perbarui|edit|revisi|pindah|geser|lempar|buatkan|buat|tambah|tambahkan|hapus|centang|selesai|approve|setujui|assign|tugaskan|catatan|progres|tolong|jadwalkan|reschedule)\b/i.test(
        q,
      );

    const wantsTasks =
      isFullAudit ||
      isActionIntent ||
      Boolean(currentCampaign || selectedTask) ||
      /\b(task|tugas|subtask|checklist|jadwal|plan|rencana|deadline|overdue|telat|review|approval|persetujuan|kanban|kalender|calendar|produksi|publish|konten|status|progress|laporan|report|kerja|brief|caption)\b/i.test(
        q,
      );

    const wantsCommentsOrChat =
      isFullAudit ||
      isActionIntent ||
      Boolean(selectedTask) ||
      /\b(komentar|comment|revisi|diskusi|chat|pesan|inbox|notif|notifikasi|message)\b/i.test(q);

    const wantsSocialWeb =
      isFullAudit ||
      /\b(social|sosial|sosmed|instagram|\big\b|tiktok|youtube|\byt\b|web|website|site|visitor|pengunjung|traffic|uptime|latency|online|down|views|reach|engagement|\ber\b|mention|komentar publik|monitor)\b/i.test(
        q,
      );

    const wantsGoalsPrograms =
      isFullAudit ||
      isActionIntent ||
      /\b(goal|target|kpi|publikasi|program|media program|pencapaian|capaian)\b/i.test(q);

    const wantsRequests =
      isFullAudit || isActionIntent || /\b(request|permintaan|creative|desain|order|tiket)\b/i.test(q);

    const wantsTeam =
      isFullAudit ||
      isActionIntent ||
      /\b(tim|team|anggota|member|siapa|beban|kapasitas|workload|assign|pic|staf|karyawan)\b/i.test(q);

    const wantsTools =
      isFullAudit ||
      isActionIntent ||
      /\b(automation|otomatis|otomasi|rule|template|brainstorm|ide|board|alur)\b/i.test(q);

    // Lookup maps
    const campaignNameById = new Map<string, string>();
    snapshot.campaigns.forEach((c) => campaignNameById.set(c.id, cleanStr(c.name, 42)));

    const memberNameById = new Map<string, string>();
    snapshot.members.forEach((m) => memberNameById.set(m.id, cleanStr(m.full_name || m.email, 28)));

    const rootTasks = snapshot.allTasks.filter((t) => !t.parent_task_id);
    const childTasksByParent = new Map<string, Task[]>();
    snapshot.allTasks.forEach((t) => {
      if (t.parent_task_id) {
        const list = childTasksByParent.get(t.parent_task_id) || [];
        list.push(t);
        childTasksByParent.set(t.parent_task_id, list);
      }
    });
    const legacySubsByTask = new Map<string, Subtask[]>();
    snapshot.legacySubtasks.forEach((s) => {
      const list = legacySubsByTask.get(s.task_id) || [];
      list.push(s);
      legacySubsByTask.set(s.task_id, list);
    });

    const commentsByTask = new Map<string, CompactTaskComment[]>();
    snapshot.taskComments.forEach((c) => {
      const list = commentsByTask.get(c.task_id) || [];
      list.push(c);
      commentsByTask.set(c.task_id, list);
    });

    const linksByTask = new Map<string, CompactTaskMediaLink[]>();
    snapshot.mediaLinks.forEach((l) => {
      const list = linksByTask.get(l.task_id) || [];
      list.push(l);
      linksByTask.set(l.task_id, list);
    });

    const getSubStats = (taskId: string) => {
      const nested = childTasksByParent.get(taskId) || [];
      const legacy = legacySubsByTask.get(taskId) || [];
      const items = [
        ...nested.map((n) => ({
          title: cleanStr(n.title, 48),
          done: n.status === 'Published' || n.status === 'Approved' || n.status === 'Scheduled',
          status: n.status,
        })),
        ...legacy.map((l) => ({
          title: cleanStr(l.title, 48),
          done: Boolean(l.completed),
          status: l.completed ? 'Done' : 'Open',
        })),
      ];
      return {
        total: items.length,
        done: items.filter((i) => i.done).length,
        items,
      };
    };

    const nowMs = Date.now();
    const isCompletedStatus = (s?: string) => s === 'Published' || s === 'Scheduled';
    const overdueTasks = rootTasks.filter(
      (t) => t.due_date && new Date(t.due_date).getTime() < nowMs && !isCompletedStatus(t.status),
    );
    const pendingReviewTasks = rootTasks.filter(
      (t) => t.approval_status === 'Review Requested' || t.status === 'In Review',
    );
    const myTasks = user.id
      ? rootTasks.filter((t) => t.assignee_id === user.id || t.creator_id === user.id)
      : [];

    const tasksByCampaign = new Map<string, { total: number; done: number; overdue: number }>();
    rootTasks.forEach((t) => {
      const cid = t.project_id || '';
      if (!cid) return;
      const cur = tasksByCampaign.get(cid) || { total: 0, done: 0, overdue: 0 };
      cur.total += 1;
      if (isCompletedStatus(t.status)) cur.done += 1;
      if (t.due_date && new Date(t.due_date).getTime() < nowMs && !isCompletedStatus(t.status)) cur.overdue += 1;
      tasksByCampaign.set(cid, cur);
    });

    // Always detect entity names mentioned in promptText so user can ask about ANY campaign/task/board/program by name!
    const queryTokens = q
      .split(/[^a-z0-9]+/i)
      .filter((w) => w.length >= 3);
    const matchesQuery = (text?: string | null): boolean => {
      if (!text || queryTokens.length === 0) return false;
      const lower = text.toLowerCase();
      return queryTokens.some((tok) => lower.includes(tok));
    };

    const matchedCampaignIds = new Set<string>();
    snapshot.campaigns.forEach((c) => {
      if (matchesQuery(c.name)) matchedCampaignIds.add(c.id);
    });
    if (currentCampaign?.id) matchedCampaignIds.add(currentCampaign.id);

    const matchedTaskIds = new Set<string>();
    if (selectedTask?.id) matchedTaskIds.add(selectedTask.id);
    rootTasks.forEach((t) => {
      if (matchesQuery(t.title) || matchesQuery(t.channel)) matchedTaskIds.add(t.id);
    });

    // ── TIER 1: COMPACT MACRO INDEX (ADAPTIVE TO SAVE TOKENS ON GENERAL/WEB QUERIES) ─
    const hasSpecificTarget =
      isFullAudit ||
      wantsTasks ||
      wantsCommentsOrChat ||
      wantsSocialWeb ||
      wantsGoalsPrograms ||
      wantsRequests ||
      wantsTeam ||
      wantsTools ||
      matchedCampaignIds.size > 0 ||
      matchedTaskIds.size > 0 ||
      Boolean(currentCampaign || selectedTask);

    const macroCountsLine = `Counts: Programs=${snapshot.mediaPrograms.length} | Campaigns=${snapshot.campaigns.length} | Tasks=${rootTasks.length} (Overdue=${overdueTasks.length}, Review=${pendingReviewTasks.length}, Mine=${myTasks.length}) | Goals=${snapshot.goals.length} | CreativeReq=${snapshot.creativeRequests.length} | Team=${snapshot.members.length}`;

    if (!hasSpecificTarget) {
      return `${headerLines.join('\n')}\n${macroCountsLine}\nNote: General/external query — workspace inventory omitted to save tokens.\n[END CONTEXT]`;
    }

    const tier1: string[] = [
      '',
      '=== WORKSPACE INVENTORY (MACRO -> MICRO SUMMARY) ===',
      `${macroCountsLine} | Automations=${snapshot.automations.filter((a) => a.enabled).length}/${snapshot.automations.length} | Templates=${snapshot.templates.length} | Brainstorm=${snapshot.boards.length} | ChatChannels=${snapshot.chatChannels.length} | UnreadInbox=${snapshot.notifications.filter((n) => !n.is_read).length}`,
    ];

    if (snapshot.mediaPrograms.length > 0) {
      tier1.push(
        `Programs: ${snapshot.mediaPrograms.slice(0, 12).map((p) => `${cleanStr(p.name, 36)}(${p.status || 'Active'},${p.progress ?? 0}%)`).join(', ')}`,
      );
    }

    if (snapshot.campaigns.length > 0) {
      tier1.push('Campaigns (Name | Status | Health | Progress | TasksDone/Total | Due):');
      snapshot.campaigns.slice(0, 20).forEach((c) => {
        const agg = tasksByCampaign.get(c.id) || { total: 0, done: 0, overdue: 0 };
        tier1.push(
          `- ${cleanStr(c.name, 46)} [id:${c.id}] | ${c.status || 'Active'} | ${c.health || 'On track'} | ${c.progress ?? 0}% | ${agg.done}/${agg.total}${agg.overdue > 0 ? ` (${agg.overdue} overdue)` : ''} | due:${shortDate(c.due_date)}`,
        );
      });
    }

    if (snapshot.goals.length > 0) {
      tier1.push(
        `Goals: ${snapshot.goals
          .slice(0, 8)
          .map((g) => `${cleanStr(g.title, 34)}(${g.current_value}/${g.target_value} ${g.unit || ''},${g.status})`)
          .join('; ')}`,
      );
    }

    if (snapshot.creativeRequests.length > 0) {
      const pendingReq = snapshot.creativeRequests.filter(
        (r) => !['Completed', 'Converted', 'Rejected'].includes(r.status),
      );
      tier1.push(
        `CreativeRequests(${snapshot.creativeRequests.length}, open:${pendingReq.length}): ${pendingReq
          .slice(0, 5)
          .map((r) => `${cleanStr(r.title, 32)}[${r.priority}|${r.status}]`)
          .join('; ')}`,
      );
    }

    if (snapshot.members.length > 0) {
      const openByUser = new Map<string, number>();
      rootTasks.forEach((t) => {
        if (t.assignee_id && !isCompletedStatus(t.status)) {
          openByUser.set(t.assignee_id, (openByUser.get(t.assignee_id) || 0) + 1);
        }
      });
      tier1.push(
        `TeamMembers: ${snapshot.members
          .slice(0, 15)
          .map((m) => `${cleanStr(m.full_name, 24)}[id:${m.id}](${m.role || 'member'},${openByUser.get(m.id) || 0} open)`)
          .join(', ')}`,
      );
    }

    if (snapshot.socialOverview) {
      const conns = snapshot.socialOverview.connections || [];
      if (conns.length > 0) {
        const summary = conns.map((c) => {
          if (c.platform === 'website') {
            const p = c.config?.probe;
            const ws = c.web_stats;
            const state = c.status === 'connected' ? `Online ${p?.latency_ms ?? '-'}ms` : c.status;
            return `Website(${c.handle || cleanStr(c.display_name, 24)}:${state}, active:${ws?.active_visitors ?? 0}, 30d:${c.followers_count || 0}, views:${ws?.total_pageviews ?? 0})`;
          }
          return `${c.platform}(${cleanStr(c.handle || c.display_name, 22)}:${c.status}, followers:${c.followers_count || 0})`;
        });
        tier1.push(`Social&Web: ${summary.join(' | ')}`);
      }
    }

    if (overdueTasks.length > 0 || pendingReviewTasks.length > 0) {
      const attention: string[] = [];
      overdueTasks.slice(0, 6).forEach((t) => {
        attention.push(
          `OVERDUE:${cleanStr(t.title, 42)}[${campaignNameById.get(t.project_id || '') || '-'}|${memberNameById.get(t.assignee_id || '') || 'Unassigned'}|due:${shortDate(t.due_date)}]`,
        );
      });
      pendingReviewTasks.slice(0, 6).forEach((t) => {
        attention.push(
          `REVIEW:${cleanStr(t.title, 42)}[${campaignNameById.get(t.project_id || '') || '-'}|${t.priority}|due:${shortDate(t.due_date)}]`,
        );
      });
      tier1.push(`AttentionQueue: ${attention.join(' ; ')}`);
    }

    // ── TIER 2: TARGETED MICRO DRILL-DOWN (ONLY WHEN RELEVANT -> ZERO WASTE) ─
    const tier2: string[] = [];

    // Always show FULL detail for selectedTask + any tasks explicitly matched by title in prompt
    const microTasks = rootTasks.filter((t) => matchedTaskIds.has(t.id)).slice(0, 6);
    if (microTasks.length > 0 || selectedTask) {
      tier2.push('\n=== DETAILED TASK & SUBTASK FOCUS ===');
      const seen = new Set<string>();
      const orderedMicro = [...(selectedTask ? [selectedTask] : []), ...microTasks].filter((t) => {
        if (seen.has(t.id)) return false;
        seen.add(t.id);
        return true;
      });
      orderedMicro.forEach((t) => {
        const sub = getSubStats(t.id);
        const tComments =
          selectedTask?.id === t.id && selectedTaskComments.length > 0
            ? selectedTaskComments.map((c: any) => ({
                author_name: c.profiles?.full_name || 'User',
                content: String(c.content || ''),
                created_at: String(c.created_at || ''),
              }))
            : commentsByTask.get(t.id) || [];
        const links = linksByTask.get(t.id) || [];
        tier2.push(
          `Task "${cleanStr(t.title, 70)}" [id:${t.id}] | Campaign:${campaignNameById.get(t.project_id || '') || '-'} | Status:${t.status} | Prio:${t.priority} | Approval:${t.approval_status || '-'} | Assignee:${memberNameById.get(t.assignee_id || '') || 'Unassigned'} | Channel:${t.channel || '-'} | Start:${shortDate(t.start_date)} | Due:${shortDate(t.due_date)}`,
        );
        const taskDesc = selectedTask?.id === t.id ? selectedTask.description : t.description;
        if (taskDesc) {
          tier2.push(`  Desc: ${cleanStr(taskDesc, 300)}`);
        }
        if (sub.items.length > 0) {
          tier2.push(
            `  Subtasks(${sub.done}/${sub.total}): ${sub.items.slice(0, 12).map((s) => `[${s.done ? 'x' : ' '}] ${s.title}`).join('; ')}`,
          );
        }
        if (tComments.length > 0) {
          tier2.push(
            `  Comments(${tComments.length}): ${tComments.slice(0, 5).map((c) => `${cleanStr(c.author_name, 20)}: "${cleanStr(c.content, 110)}"`).join(' | ')}`,
          );
        }
        if (links.length > 0) {
          tier2.push(
            `  MediaLinks: ${links.slice(0, 4).map((l) => `${l.platform || 'link'}:${cleanStr(l.url, 80)}`).join(', ')}`,
          );
        }
      });
    }

    if (wantsTasks || matchedCampaignIds.size > 0) {
      const relevantTasks = [...rootTasks]
        .filter((t) => (matchedCampaignIds.size > 0 && !isFullAudit ? matchedCampaignIds.has(t.project_id || '') || !isCompletedStatus(t.status) : true))
        .sort((a, b) => {
          const aMatch = matchedCampaignIds.has(a.project_id || '') ? 2 : 0;
          const bMatch = matchedCampaignIds.has(b.project_id || '') ? 2 : 0;
          if (aMatch !== bMatch) return bMatch - aMatch;
          const aOpen = isCompletedStatus(a.status) ? 0 : 1;
          const bOpen = isCompletedStatus(b.status) ? 0 : 1;
          if (aOpen !== bOpen) return bOpen - aOpen;
          const prioScore = (p?: string) => (p === 'Urgent' ? 4 : p === 'High' ? 3 : p === 'Medium' ? 2 : 1);
          return prioScore(b.priority) - prioScore(a.priority);
        })
        .slice(0, isFullAudit ? 50 : 32);

      if (relevantTasks.length > 0) {
        tier2.push('\n=== TASK LEDGER (Campaign | Title | Status | Prio | Approval | Assignee | Due | Subtasks) ===');
        relevantTasks.forEach((t) => {
          const sub = getSubStats(t.id);
          const camp = campaignNameById.get(t.project_id || '') || '-';
          const who = memberNameById.get(t.assignee_id || '') || 'Unassigned';
          const subText = sub.total > 0 ? `${sub.done}/${sub.total}` : '0';
          tier2.push(
            `- ${camp} | ${cleanStr(t.title, 54)} [id:${t.id}] | ${t.status} | ${t.priority} | ${t.approval_status || '-'} | ${who} | ${shortDate(t.due_date)} | sub:${subText}`,
          );
          if (sub.total > 0 && (matchedCampaignIds.has(t.project_id || '') || t.priority === 'High' || t.priority === 'Urgent')) {
            tier2.push(
              `  ↳ subtasks: ${sub.items.slice(0, 6).map((s) => `[${s.done ? 'x' : ' '}] ${cleanStr(s.title, 38)}`).join(', ')}`,
            );
          }
        });
      }
    }

    if (wantsGoalsPrograms) {
      if (snapshot.mediaPrograms.length > 0) {
        tier2.push('\n=== MEDIA PROGRAMS ===');
        snapshot.mediaPrograms.slice(0, 12).forEach((p) => {
          tier2.push(`- ${cleanStr(p.name, 50)} | ${p.status || 'Active'} | ${p.health || '-'} | ${p.progress ?? 0}% | due:${shortDate(p.due_date)} | ${cleanStr(p.description, 100)}`);
        });
      }
      if (snapshot.goals.length > 0) {
        tier2.push('\n=== PUBLICATION GOALS ===');
        snapshot.goals.slice(0, 15).forEach((g) => {
          const camp = g.campaign_id ? campaignNameById.get(g.campaign_id) || '-' : 'Workspace';
          tier2.push(
            `- ${cleanStr(g.title, 50)} [id:${g.id}] | ${g.goal_type} | ${g.current_value}/${g.target_value} ${g.unit || ''} | ${g.status} | ${camp} | due:${shortDate(g.due_date)}`,
          );
        });
      }
    }

    if (wantsRequests && snapshot.creativeRequests.length > 0) {
      tier2.push('\n=== CREATIVE REQUESTS ===');
      snapshot.creativeRequests.slice(0, 20).forEach((r) => {
        tier2.push(
          `- ${cleanStr(r.title, 50)} | ${r.request_type} | ${r.priority} | ${r.status} | by:${cleanStr(r.requester_name, 25)} | due:${shortDate(r.due_date)}${r.description ? ` | ${cleanStr(r.description, 90)}` : ''}`,
        );
      });
    }

    if (wantsTeam && snapshot.members.length > 0) {
      tier2.push('\n=== TEAM WORKLOAD & CHANNELS ===');
      snapshot.members.slice(0, 25).forEach((m) => {
        const assigned = rootTasks.filter((t) => t.assignee_id === m.id);
        const open = assigned.filter((t) => !isCompletedStatus(t.status)).length;
        const done = assigned.filter((t) => isCompletedStatus(t.status)).length;
        const od = assigned.filter(
          (t) => t.due_date && new Date(t.due_date).getTime() < nowMs && !isCompletedStatus(t.status),
        ).length;
        tier2.push(`- ${cleanStr(m.full_name, 30)} (${m.role || 'member'}) | open:${open} | done:${done} | overdue:${od}`);
      });
      if (snapshot.teams.length > 0) {
        tier2.push(`Teams: ${snapshot.teams.map((tm) => cleanStr(tm.name, 30)).join(', ')}`);
      }
    }

    if (wantsCommentsOrChat) {
      const taskTitleMap = new Map<string, string>();
      snapshot.allTasks.forEach((t) => taskTitleMap.set(t.id, cleanStr(t.title, 40)));
      if (snapshot.taskComments.length > 0) {
        tier2.push('\n=== RECENT TASK COMMENTS ===');
        snapshot.taskComments.slice(0, 15).forEach((c) => {
          tier2.push(
            `- [${taskTitleMap.get(c.task_id) || 'Task'}] ${cleanStr(c.author_name, 24)}: "${cleanStr(c.content, 120)}"`,
          );
        });
      }
      const unreadNotifs = snapshot.notifications.slice(0, 12);
      if (unreadNotifs.length > 0) {
        tier2.push('\n=== INBOX NOTIFICATIONS (LATEST) ===');
        unreadNotifs.forEach((n: any) => {
          tier2.push(
            `- [${n.is_read ? 'read' : 'UNREAD'}|${n.type || 'info'}] ${cleanStr(n.title || n.message, 110)} (${shortDate(n.created_at)})`,
          );
        });
      }
      if (snapshot.chatChannels.length > 0) {
        tier2.push(
          `TeamChatChannels(${snapshot.chatChannels.length}): ${snapshot.chatChannels
            .slice(0, 15)
            .map((ch) => `#${cleanStr(ch.name, 26)}(${ch.channel_type || 'workspace'})`)
            .join(', ')}`,
        );
      }
    }

    if (wantsSocialWeb && snapshot.socialOverview) {
      const ov = snapshot.socialOverview;
      tier2.push('\n=== SOCIAL MONITORING & WEBSITE TRACKER DETAILS ===');
      (ov.connections || []).forEach((c) => {
        if (c.platform === 'website') {
          const p = c.config?.probe;
          const ws = c.web_stats;
          tier2.push(
            `- Website: ${c.config?.site_url || c.handle || c.display_name} | Status:${c.status} (HTTP ${p?.http_status ?? '-'}, ${p?.latency_ms ?? '-'}ms, SSL:${p?.ssl ? 'Yes' : 'No'}, Script:${p?.script_detected ? 'Installed' : 'NotDetected'}) | ActiveNow:${ws?.active_visitors ?? 0} | Visitors30d:${c.followers_count || 0} | Pageviews:${ws?.total_pageviews ?? 0}`,
          );
        } else {
          tier2.push(
            `- ${c.platform.toUpperCase()}: ${c.display_name} (${c.handle || '-'}) | Status:${c.status} | Followers:${c.followers_count || 0} | LastSync:${shortDate(c.last_synced_at)}`,
          );
        }
      });
      if ((ov.metrics || []).length > 0) {
        tier2.push('Top Tracked Posts/Pages (Platform | Title | Views | Reach | Likes | Comments | ER%):');
        ov.metrics.slice(0, 12).forEach((m) => {
          tier2.push(
            `- ${m.platform} | ${cleanStr(m.title, 48)} | views:${m.views} | reach:${m.reach} | likes:${m.likes} | comments:${m.comments} | ER:${m.engagement_rate}%`,
          );
        });
      }
      if ((ov.mentions || []).length > 0) {
        tier2.push('Recent Mentions/Comments:');
        ov.mentions.slice(0, 8).forEach((mn) => {
          tier2.push(
            `- [${analyzeSentiment(mn.comment_text).label}|${mn.platform}] ${cleanStr(mn.author_handle, 24)}: "${cleanStr(mn.comment_text, 95)}"`,
          );
        });
      }
    }

    if (wantsTools) {
      if (snapshot.automations.length > 0) {
        tier2.push('\n=== WORKFLOW AUTOMATIONS ===');
        snapshot.automations.slice(0, 12).forEach((a) => {
          tier2.push(`- ${cleanStr(a.name, 45)} | trigger:${a.trigger_type} | ${a.enabled ? 'ENABLED' : 'paused'}`);
        });
      }
      if (snapshot.templates.length > 0) {
        tier2.push('\n=== CONTENT TEMPLATES ===');
        snapshot.templates.slice(0, 15).forEach((tp) => {
          tier2.push(`- ${cleanStr(tp.name, 45)} | type:${tp.content_type || '-'} | channel:${tp.channel || '-'}`);
        });
      }
      if (snapshot.boards.length > 0) {
        tier2.push('\n=== BRAINSTORMING BOARDS ===');
        snapshot.boards.slice(0, 10).forEach((b) => {
          const nodeTitles = (b.nodes || [])
            .slice(0, 5)
            .map((n: any) => cleanStr(n?.data?.label || n?.data?.title || n?.type, 26))
            .filter(Boolean)
            .join(', ');
          tier2.push(`- ${cleanStr(b.name, 45)} [id:${b.id}] (${(b.nodes || []).length} nodes)${nodeTitles ? `: ${nodeTitles}` : ''}`);
        });
      }
    }

    const budgetChars = isFullAudit ? 11_500 : 7_200;
    const headerPart = headerLines.join('\n');
    const tier1Part = clampSection(tier1, 3_600);
    const remainingBudget = Math.max(800, budgetChars - headerPart.length - tier1Part.length - 40);
    const tier2Part = clampSection(tier2, remainingBudget);

    return `${headerPart}\n${tier1Part}${tier2Part ? `\n${tier2Part}` : ''}\n[END CONTEXT]`;
  },

  /**
   * Compact real-data context for Campaign Blueprint Builder (~250–450 tokens max).
   */
  async buildCompactBuilderContext(workspaceId?: string | null): Promise<{
    existing_campaigns: string[];
    media_programs: string[];
    publication_goals: string[];
    team_members: string[];
  }> {
    const snap = await aiWorkspaceContextService.getSnapshot(workspaceId);
    if (!snap) {
      return { existing_campaigns: [], media_programs: [], publication_goals: [], team_members: [] };
    }
    return {
      existing_campaigns: snap.campaigns
        .slice(0, 12)
        .map((c) => `${cleanStr(c.name, 42)} (${c.status || 'Active'}, ${c.progress ?? 0}%)`),
      media_programs: snap.mediaPrograms
        .slice(0, 8)
        .map((p) => `${cleanStr(p.name, 40)} (${p.status || 'Active'}, ${p.progress ?? 0}%)`),
      publication_goals: snap.goals
        .slice(0, 8)
        .map((g) => `${cleanStr(g.title, 40)} (${g.current_value}/${g.target_value} ${g.unit || ''})`),
      team_members: snap.members
        .slice(0, 12)
        .map((m) => `${cleanStr(m.full_name, 26)} (${m.role || 'member'})`),
    };
  },

  /**
   * Real-data offline/rate-limit local response generator (zero dummy/placeholder records).
   */
  buildRealDataLocalFallback(params: {
    snapshot: WorkspaceFullSnapshot | null;
    promptText: string;
    userName: string;
    campaignName?: string | null;
    selectedTask?: Task | null;
    taskComments?: any[];
    myTasks: Task[];
    stats: { total: number; overdue: number; pending: number };
  }): string {
    const { snapshot, promptText, userName, campaignName, selectedTask, taskComments = [], myTasks, stats } = params;
    const query = promptText.toLowerCase();
    const rootTasks = (snapshot?.allTasks || []).filter((t) => !t.parent_task_id);
    const campaigns = snapshot?.campaigns || [];
    const nowMs = Date.now();
    const isCompleted = (s?: string) => s === 'Published' || s === 'Scheduled';
    const overdueList = rootTasks.filter(
      (t) => t.due_date && new Date(t.due_date).getTime() < nowMs && !isCompleted(t.status),
    );
    const pendingList = rootTasks.filter(
      (t) => t.approval_status === 'Review Requested' || t.status === 'In Review',
    );

    if (query.includes('plan') || query.includes('rencana') || query.includes('jadwal')) {
      const topFocus = [...overdueList, ...pendingList, ...myTasks].slice(0, 5);
      return `### 📅 Rencana Kerja Hari Ini (${campaignName || 'Seluruh Workspace'})
Berikut prioritas nyata berdasarkan data workspace Anda (**${stats.total}** total tugas, **${stats.overdue}** overdue, **${stats.pending}** menunggu review):

${topFocus.length > 0 ? topFocus.map((t, i) => `${i + 1}. **${t.title}** — Status: *${t.status}* | Priority: *${t.priority}* | Due: ${shortDate(t.due_date)}`).join('\n') : '- Belum ada tugas aktif di antrean prioritas saat ini.'}`;
    }

    if (query.includes('tugas') || query.includes('task') || query.includes('tugasku')) {
      if (myTasks.length === 0) {
        return `### 📋 Laporan Tugas — ${userName}
Saat ini tidak ada tugas yang ditugaskan langsung kepada Anda (${stats.total} total tugas di workspace).`;
      }
      return `### 📋 Daftar Tugas Saya (${myTasks.length} tugas)
${myTasks
  .slice(0, 8)
  .map((t, idx) => `${idx + 1}. **${t.title}** — *${t.status}* | ${t.priority} | Due: ${shortDate(t.due_date)}`)
  .join('\n')}
${myTasks.length > 8 ? `\n*(dan ${myTasks.length - 8} tugas lainnya)*` : ''}`;
    }

    if (query.includes('summarize') || query.includes('pending') || query.includes('persetujuan') || query.includes('approval')) {
      if (pendingList.length === 0) {
        return `### ✅ Status Persetujuan (Review)
Tidak ada tugas yang sedang menunggu persetujuan (*Review Requested* / *In Review*) saat ini.`;
      }
      return `### 📋 Ringkasan Menunggu Persetujuan (${pendingList.length} Tugas)
${pendingList
  .slice(0, 10)
  .map((t, i) => `${i + 1}. **${t.title}** — Priority: *${t.priority}* | Status: *${t.status}* | Due: ${shortDate(t.due_date)}`)
  .join('\n')}`;
    }

    if (query.includes('comment') || query.includes('komentar') || query.includes('ringkas komen')) {
      const commentsSource = taskComments.length > 0 ? taskComments : snapshot?.taskComments || [];
      if (commentsSource.length === 0) {
        return `### 💬 Ringkasan Komentar
Belum ada komentar terbaru pada tugas di workspace ini.`;
      }
      return `### 💬 Komentar Terbaru (${commentsSource.length})
${commentsSource
  .slice(0, 8)
  .map((c: any) => `- **${c.profiles?.full_name || c.author_name || 'User'}**: "${cleanStr(c.content, 140)}"`)
  .join('\n')}`;
    }

    if (query.includes('report') || query.includes('laporan') || query.includes('status') || query.includes('audit') || query.includes('semua')) {
      return `### 📊 Ringkasan Workspace Nyata (${campaignName || 'Entire Workspace'})
* **Campaign Aktif:** ${campaigns.length} (${campaigns.slice(0, 5).map((c) => `${c.name} ${c.progress ?? 0}%`).join(', ') || 'Belum ada'})
* **Tugas:** ${stats.total} total | **${stats.overdue}** overdue | **${stats.pending}** menunggu approval
* **Publication Goals:** ${snapshot?.goals.length ?? 0} | **Creative Requests:** ${snapshot?.creativeRequests.length ?? 0}
* **Team Members:** ${snapshot?.members.length ?? 0} | **Social/Web Channels:** ${snapshot?.socialOverview?.connections?.length ?? 0}`;
    }

    return `### 🤖 AI Assistant — Ringkasan Cepat Data Nyata
* **Workspace:** ${campaignName || 'Overview'} | **Tugas:** ${stats.total} aktif (${stats.overdue} overdue, ${stats.pending} menunggu approval)
* **Campaign (${campaigns.length}):** ${campaigns.slice(0, 4).map((c) => c.name).join(', ') || 'Belum ada campaign'}
${selectedTask ? `* **Tugas Aktif:** **${selectedTask.title}** (*${selectedTask.status}*)\n` : ''}
Tanyakan detail apa pun — seperti tugas per campaign, subtask, komentar, progress goal, creative request, anggota tim, atau traffic website/social media.`;
  },
};
