import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { Project, Task, UserProfile } from '../types';
import { mockUsers } from '../data/mockData';
import { useAuthStore } from '../store/authStore';
import { chatService } from './chatService';
import type { SocialMonitoringOverview } from '../types/socialMonitoring';
import {
  buildComprehensiveMediaReport,
  buildDirectoryMap,
  ComprehensiveMediaReportPackage,
  MediaReportQueryOptions,
  ReportDirectoryPerson,
  ReportExportFormat,
} from '../lib/mediaReportBuilder';

export interface ReportExportFile {
  name: string;
  created_at: string;
  size: number;
  url?: string;
}

export interface MediaReportFilters {
  dateRange: 'all' | 'today' | '7days' | '30days';
  campaign: string;
  channel: string;
  status: string;
}

export interface MediaReportTaskRow {
  taskId: string;
  taskName: string;
  campaignName: string;
  workOwner: string;
  createdBy: string;
  reviewedBy: string;
  channel: string;
  status: string;
  approvalStatus: string;
  priority: string;
  dueDate: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface MediaReportPersonGroup {
  personId: string | null;
  personName: string;
  personEmail: string | null;
  personRole: string | null;
  summary: {
    totalTasks: number;
    publishedTasks: number;
    inProgressTasks: number;
    overdueTasks: number;
  };
  tasks: MediaReportTaskRow[];
}

export interface MediaReportExportPackage {
  reportType: 'media_report';
  generatedAt: string;
  workspace: {
    id: string;
    name: string;
  };
  generatedBy: {
    id: string | null;
    name: string;
    email: string | null;
  };
  filters: MediaReportFilters;
  summary: {
    totalTasks: number;
    publishedTasks: number;
    inProgressTasks: number;
    overdueTasks: number;
    byStatus: Array<{ label: string; count: number }>;
    byChannel: Array<{ label: string; count: number }>;
    byPriority: Array<{ label: string; count: number }>;
  };
  byPerson: MediaReportPersonGroup[];
  tasks: MediaReportTaskRow[];
}

interface CachedReportExport {
  workspaceId: string;
  name: string;
  created_at: string;
  size: number;
  url?: string;
}

type DirectoryPerson = {
  id: string;
  name: string;
  email: string | null;
  role: string | null;
};

const REPORT_EXPORT_CACHE_PREFIX = 'report_export_history:';
const IN_PROGRESS_STATUSES = new Set(['Draft', 'In Design', 'In Review', 'Needs Revision', 'Approved', 'Scheduled']);

function getCacheKey(workspaceId: string) {
  return `${REPORT_EXPORT_CACHE_PREFIX}${workspaceId}`;
}

function readCachedExports(workspaceId: string): CachedReportExport[] {
  try {
    const raw = localStorage.getItem(getCacheKey(workspaceId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeCachedExport(workspaceId: string, file: CachedReportExport) {
  try {
    const existing = readCachedExports(workspaceId).filter(item => item.name !== file.name);
    const next = [file, ...existing].slice(0, 20);
    localStorage.setItem(getCacheKey(workspaceId), JSON.stringify(next));
  } catch {
    // Cache is best-effort only.
  }
}

function toISODate(value?: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function titleCase(value: string): string {
  return value
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, char => char.toUpperCase());
}

function normalizeLabel(value?: string | null, fallback = 'Unknown'): string {
  if (!value) return fallback;
  return titleCase(value);
}

function getWorkspaceName(workspaceId: string): string {
  const state = useAuthStore.getState();
  if (state.workspace?.id === workspaceId) {
    return state.workspace.name || 'Workspace';
  }

  const matchedWorkspace = state.allWorkspaces.find((workspace) => workspace.id === workspaceId);
  return matchedWorkspace?.name || 'Workspace';
}

function getCurrentPerson(): DirectoryPerson | null {
  const authState = useAuthStore.getState();
  const profile = authState.profile;
  if (!profile) return null;

  return {
    id: profile.id,
    name: profile.full_name || 'You',
    email: profile.email || null,
    role: profile.role || null,
  };
}

async function loadPeopleDirectory(workspaceId: string): Promise<Map<string, DirectoryPerson>> {
  const directory = new Map<string, DirectoryPerson>();

  if (!isSupabaseConfigured || !supabase) {
    for (const user of mockUsers) {
      directory.set(user.id, {
        id: user.id,
        name: user.full_name || 'Unknown',
        email: user.email || null,
        role: user.role || null,
      });
    }

    const currentPerson = getCurrentPerson();
    if (currentPerson) {
      directory.set(currentPerson.id, currentPerson);
    }

    return directory;
  }

  try {
    const dirProfiles = await chatService.listWorkspaceDirectory(workspaceId).catch(() => []);
    for (const dp of dirProfiles) {
      if (dp?.id) {
        directory.set(dp.id, {
          id: dp.id,
          name: dp.full_name || (dp.email ? dp.email.split('@')[0] : 'Teammate'),
          email: dp.email || null,
          role: (dp as any).role || null,
        });
      }
    }

    if (directory.size === 0) {
      const { data, error } = await supabase
        .from('workspace_members')
        .select(`
          user_id,
          role,
          profiles (
            id,
            full_name,
            email
          )
        `)
        .eq('workspace_id', workspaceId);

      if (error) throw error;

      for (const member of data || []) {
        const profile = (member as any).profiles || {};
        directory.set(member.user_id, {
          id: member.user_id,
          name: profile.full_name || (profile.email ? profile.email.split('@')[0] : 'Unknown'),
          email: profile.email || null,
          role: member.role || null,
        });
      }
    }

    const { data: authUser } = await supabase.auth.getUser();
    const currentPerson = getCurrentPerson();
    if (authUser?.user) {
      directory.set(authUser.user.id, {
        id: authUser.user.id,
        name: currentPerson?.name || authUser.user.user_metadata?.full_name || 'You',
        email: currentPerson?.email || authUser.user.email || null,
        role: currentPerson?.role || null,
      });
    } else if (currentPerson) {
      directory.set(currentPerson.id, currentPerson);
    }
  } catch {
    for (const user of mockUsers) {
      if (!directory.has(user.id)) {
        directory.set(user.id, {
          id: user.id,
          name: user.full_name || 'Unknown',
          email: user.email || null,
          role: user.role || null,
        });
      }
    }
  }

  return directory;
}

function getTaskOwner(task: Task, people: Map<string, DirectoryPerson>) {
  return people.get(task.assignee_id || '') || null;
}

function getTaskCreator(task: Task, people: Map<string, DirectoryPerson>) {
  return people.get(task.creator_id || '') || null;
}

function getTaskReviewer(task: Task, people: Map<string, DirectoryPerson>) {
  return people.get(task.reviewer_id || '') || null;
}

function buildReportRows(
  tasks: Task[],
  campaigns: Project[],
  people: Map<string, DirectoryPerson>
): MediaReportTaskRow[] {
  const campaignMap = new Map(campaigns.map((campaign) => [campaign.id, campaign.name]));

  return [...tasks]
    .sort((a, b) => {
      const ownerA = getTaskOwner(a, people)?.name || 'Unassigned';
      const ownerB = getTaskOwner(b, people)?.name || 'Unassigned';
      const ownerCompare = ownerA.localeCompare(ownerB, 'id', { sensitivity: 'base' });
      if (ownerCompare !== 0) return ownerCompare;

      const dueA = a.due_date ? new Date(a.due_date).getTime() : Number.MAX_SAFE_INTEGER;
      const dueB = b.due_date ? new Date(b.due_date).getTime() : Number.MAX_SAFE_INTEGER;
      if (dueA !== dueB) return dueA - dueB;

      return (a.title || '').localeCompare(b.title || '', 'id', { sensitivity: 'base' });
    })
    .map((task) => {
      const owner = getTaskOwner(task, people);
      const creator = getTaskCreator(task, people);
      const reviewer = getTaskReviewer(task, people);

      return {
        taskId: task.id,
        taskName: task.title || 'Untitled task',
        campaignName: campaignMap.get(task.project_id || '') || 'Unlinked campaign',
        workOwner: owner?.name || 'Unassigned',
        createdBy: creator?.name || 'Unknown',
        reviewedBy: reviewer?.name || 'Not assigned',
        channel: normalizeLabel(task.channel, 'General'),
        status: normalizeLabel(task.status, 'Idea'),
        approvalStatus: normalizeLabel(task.approval_status, 'Not set'),
        priority: normalizeLabel(task.priority, 'Medium'),
        dueDate: toISODate(task.due_date),
        createdAt: toISODate(task.created_at),
        updatedAt: toISODate(task.updated_at),
      };
    });
}

function buildGroupedReportRows(
  rows: MediaReportTaskRow[],
  people: Map<string, DirectoryPerson>
): MediaReportPersonGroup[] {
  const groupMap = new Map<string, MediaReportPersonGroup>();

  for (const row of rows) {
    const personKey = row.workOwner || 'Unassigned';
    if (!groupMap.has(personKey)) {
      const person = Array.from(people.values()).find(candidate => candidate.name === personKey);
      groupMap.set(personKey, {
        personId: person?.id || null,
        personName: personKey,
        personEmail: person?.email || null,
        personRole: person?.role || null,
        summary: {
          totalTasks: 0,
          publishedTasks: 0,
          inProgressTasks: 0,
          overdueTasks: 0,
        },
        tasks: [],
      });
    }

    const group = groupMap.get(personKey)!;
    group.tasks.push(row);
    group.summary.totalTasks += 1;

    if (row.status === 'Published') {
      group.summary.publishedTasks += 1;
    }

    if (IN_PROGRESS_STATUSES.has(row.status)) {
      group.summary.inProgressTasks += 1;
    }

    if (row.dueDate && new Date(row.dueDate) < new Date() && row.status !== 'Published' && row.status !== 'Scheduled') {
      group.summary.overdueTasks += 1;
    }
  }

  return [...groupMap.values()].sort((a, b) => a.personName.localeCompare(b.personName, 'id', { sensitivity: 'base' }));
}

function buildSummary(rows: MediaReportTaskRow[]) {
  const byStatus = new Map<string, number>();
  const byChannel = new Map<string, number>();
  const byPriority = new Map<string, number>();

  let publishedTasks = 0;
  let inProgressTasks = 0;
  let overdueTasks = 0;

  for (const row of rows) {
    const status = row.status || 'Idea';
    const channel = row.channel || 'General';
    const priority = row.priority || 'Medium';

    byStatus.set(status, (byStatus.get(status) || 0) + 1);
    byChannel.set(channel, (byChannel.get(channel) || 0) + 1);
    byPriority.set(priority, (byPriority.get(priority) || 0) + 1);

    if (status === 'Published') publishedTasks += 1;
    if (IN_PROGRESS_STATUSES.has(status)) inProgressTasks += 1;
    if (row.dueDate && new Date(row.dueDate) < new Date() && status !== 'Published' && status !== 'Scheduled') {
      overdueTasks += 1;
    }
  }

  return {
    totalTasks: rows.length,
    publishedTasks,
    inProgressTasks,
    overdueTasks,
    byStatus: [...byStatus.entries()].map(([label, count]) => ({ label, count })),
    byChannel: [...byChannel.entries()].map(([label, count]) => ({ label, count })),
    byPriority: [...byPriority.entries()].map(([label, count]) => ({ label, count })),
  };
}

async function buildMediaReportPackage(
  workspaceId: string,
  workspaceName: string,
  tasks: Task[],
  campaigns: Project[],
  filters: MediaReportFilters
): Promise<MediaReportExportPackage> {
  const people = await loadPeopleDirectory(workspaceId);
  const rows = buildReportRows(tasks, campaigns, people);
  const groupedRows = buildGroupedReportRows(rows, people);
  const summary = buildSummary(rows);
  const currentPerson = getCurrentPerson();

  return {
    reportType: 'media_report',
    generatedAt: new Date().toISOString(),
    workspace: {
      id: workspaceId,
      name: workspaceName || getWorkspaceName(workspaceId),
    },
    generatedBy: {
      id: currentPerson?.id || null,
      name: currentPerson?.name || 'Workspace User',
      email: currentPerson?.email || null,
    },
    filters,
    summary,
    byPerson: groupedRows,
    tasks: rows,
  };
}

function buildFallbackDownload(workspaceId: string, fileName: string) {
  const cached = readCachedExports(workspaceId).find(file => file.name === fileName);
  return cached?.url || null;
}

export const reportExportService = {
  /**
   * Sanitizes a single CSV field.
   * - Wraps in double-quotes
   * - Escapes existing double-quotes by doubling them
   * - Prefixes formula-injection chars (=, +, -, @, TAB, CR) with a single quote
   */
  sanitizeCsvField(value: string | null | undefined): string {
    const str = String(value ?? '');
    const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    return `"${safe.replace(/"/g, '""')}"`;
  },

  /**
   * Converts an array of tasks into a CSV string.
   * Kept for backwards compatibility, but the main export flow now uses JSON.
   */
  generateCSV(tasks: Task[]): string {
    if (!tasks || tasks.length === 0) return '';

    const headers = [
      'ID',
      'Title',
      'Project ID',
      'Campaign ID',
      'Channel',
      'Status',
      'Approval Status',
      'Priority',
      'Due Date',
      'Created At',
    ];

    const rows = tasks.map(task => [
      this.sanitizeCsvField(task.id),
      this.sanitizeCsvField(task.title),
      this.sanitizeCsvField(task.project_id),
      this.sanitizeCsvField((task as any).campaign_id),
      this.sanitizeCsvField(task.channel),
      this.sanitizeCsvField(task.status),
      this.sanitizeCsvField(task.approval_status),
      this.sanitizeCsvField(task.priority),
      this.sanitizeCsvField(task.due_date),
      this.sanitizeCsvField(task.created_at),
    ]);

    return [
      headers.join(','),
      ...rows.map(row => row.join(',')),
    ].join('\n');
  },

  /**
   * Builds a structured media report export and stores it in the best available location.
   */
  async uploadExport(
    workspaceId: string,
    workspaceName: string,
    tasks: Task[],
    campaigns: Project[],
    filters: MediaReportFilters
  ): Promise<string> {
    if (!workspaceId) throw new Error('Workspace ID is required for export');

    const reportData = await buildMediaReportPackage(workspaceId, workspaceName, tasks, campaigns, filters);
    const jsonContent = JSON.stringify(reportData, null, 2);
    const timestamp = Date.now();
    const fileName = `media_report_${timestamp}.json`;
    const blob = new Blob([jsonContent], { type: 'application/json' });
    const file = new File([blob], fileName, { type: 'application/json' });

    const { storageService: storage } = await import('./storageService');
    let url: string | null = null;

    if (storage.isCpanelStorageConfigured()) {
      try {
        const result = await storage.uploadToCpanel(file, workspaceId, `exports/${workspaceId}`);
        url = result.url;
      } catch (error: any) {
        const detail = error?.message || 'Unknown cPanel upload error';
        throw new Error(`Upload export ke cPanel gagal: ${detail}. File tidak diupload ke Supabase.`);
      }
    }

    if (!url && isSupabaseConfigured && supabase) {
      const filePath = `${workspaceId}/exports/${fileName}`;
      const { error: uploadError } = await supabase.storage
        .from('report-exports')
        .upload(filePath, file, {
          upsert: true,
          contentType: 'application/json',
        });

      if (!uploadError) {
        const { data, error: signedUrlError } = await supabase.storage
          .from('report-exports')
          .createSignedUrl(filePath, 60 * 60);

        if (signedUrlError) throw signedUrlError;
        url = data?.signedUrl || null;
      } else {
        console.warn('Supabase export upload failed, using local download fallback:', uploadError);
      }
    }

    if (!url) {
      const objectUrl = URL.createObjectURL(blob);
      setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
      url = objectUrl;
    }

    writeCachedExport(workspaceId, {
      workspaceId,
      name: fileName,
      created_at: reportData.generatedAt,
      size: blob.size,
      url,
    });

    return url;
  },

  /**
   * Generates a temporary secure download URL for an existing export file.
   */
  async getDownloadUrl(workspaceId: string, fileName: string): Promise<string> {
    const { storageService: storage } = await import('./storageService');

    if (storage.isCpanelStorageConfigured()) {
      try {
        const files = await storage.listCpanelFiles(workspaceId, `exports/${workspaceId}`);
        const match = files.find(file => file.name === fileName);
        if (match?.url) return match.url;
      } catch {
        // Try the storage fallback below.
      }
    }

    if (isSupabaseConfigured && supabase) {
      const filePath = `${workspaceId}/exports/${fileName}`;
      const { data, error } = await supabase.storage
        .from('report-exports')
        .createSignedUrl(filePath, 60 * 60);
      if (!error && data?.signedUrl) return data.signedUrl;
    }

    const cachedUrl = buildFallbackDownload(workspaceId, fileName);
    if (cachedUrl) return cachedUrl;

    throw new Error('Failed to generate secure download link');
  },

  /**
   * Lists recently generated exports for the workspace.
   */
  async listRecentExports(workspaceId: string): Promise<ReportExportFile[]> {
    const isSupportedExportFile = (name: string) =>
      /\.(pdf|xlsx|json|csv)$/i.test(name);
    const { storageService: storage } = await import('./storageService');

    if (storage.isCpanelStorageConfigured()) {
      try {
        const remoteFiles = await storage.listCpanelFiles(workspaceId, `exports/${workspaceId}`);
        if (remoteFiles.length > 0) {
          const cached = readCachedExports(workspaceId);
          return remoteFiles
            .filter(file => isSupportedExportFile(file.name))
            .map(file => ({
              ...file,
              url: file.url || cached.find(item => item.name === file.name)?.url,
            }));
        }
      } catch (error) {
        console.warn('Falling back to cached report export history:', error);
      }

      return readCachedExports(workspaceId)
        .filter(file => isSupportedExportFile(file.name))
        .map(file => ({
          name: file.name,
          created_at: file.created_at,
          size: file.size,
          url: file.url,
        }));
    }

    if (!isSupabaseConfigured || !supabase) {
      return readCachedExports(workspaceId)
        .filter(file => isSupportedExportFile(file.name))
        .map(file => ({
          name: file.name,
          created_at: file.created_at,
          size: file.size,
          url: file.url,
        }));
    }

    const folderPath = `${workspaceId}/exports`;
    const { data, error } = await supabase.storage
      .from('report-exports')
      .list(folderPath, {
        limit: 20,
        offset: 0,
        sortBy: { column: 'created_at', order: 'desc' },
      });

    if (error) {
      console.error('Error listing exports:', error);
      return readCachedExports(workspaceId)
        .filter(file => isSupportedExportFile(file.name))
        .map(file => ({
          name: file.name,
          created_at: file.created_at,
          size: file.size,
          url: file.url,
        }));
    }

    if (!data) return [];

    return data
      .filter(file => isSupportedExportFile(file.name))
      .map(file => ({
        name: file.name,
        created_at: file.created_at,
        size: file.metadata?.size || 0,
      }));
  },

  /**
   * Resolves all workspace directory members for report filtering.
   */
  async loadDirectory(workspaceId: string): Promise<ReportDirectoryPerson[]> {
    const map = await loadPeopleDirectory(workspaceId);
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'id', { sensitivity: 'base' }));
  },

  /**
   * Generates a formatted PDF, multi-sheet Excel (.xlsx), or JSON report,
   * triggers instant browser download, and persists metadata/file in storage history.
   */
  async exportFormattedReport(params: {
    workspaceId: string;
    workspaceName: string;
    tasks: Task[];
    campaigns: Project[];
    socialOverview?: SocialMonitoringOverview | null;
    format: ReportExportFormat;
    options: MediaReportQueryOptions;
  }): Promise<{ fileName: string; url: string; reportPackage: ComprehensiveMediaReportPackage }> {
    const { workspaceId, workspaceName, tasks, campaigns, socialOverview, format, options } = params;
    if (!workspaceId) throw new Error('Workspace ID is required for export');

    const rawDir = await loadPeopleDirectory(workspaceId);
    const dirMap = buildDirectoryMap([], Array.from(rawDir.values()));
    const currentPerson = getCurrentPerson();

    const reportPackage = buildComprehensiveMediaReport({
      workspaceId,
      workspaceName: workspaceName || getWorkspaceName(workspaceId),
      generatedBy: {
        name: currentPerson?.name || 'Workspace User',
        email: currentPerson?.email || null,
      },
      tasks,
      campaigns,
      peopleDirectory: dirMap,
      socialOverview,
      options,
    });

    let blob: Blob;
    let mimeType: string;
    if (format === 'pdf') {
      const { generateMediaReportPdfBlob } = await import('./reportPdfGenerator');
      blob = await generateMediaReportPdfBlob(reportPackage);
      mimeType = 'application/pdf';
    } else if (format === 'xlsx') {
      const { generateMediaReportExcelBlob } = await import('./reportExcelGenerator');
      blob = await generateMediaReportExcelBlob(reportPackage);
      mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    } else {
      blob = new Blob([JSON.stringify(reportPackage, null, 2)], { type: 'application/json' });
      mimeType = 'application/json';
    }

    const periodSlug =
      options.periodMode === 'monthly' && options.month
        ? options.month
        : options.periodMode;
    const userSlug =
      options.userIds.length === 1
        ? `_${reportPackage.selectedUsersLabel.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 24)}`
        : options.userIds.length > 1
          ? `_${options.userIds.length}_users`
          : '';
    const fileName = `media_report_${periodSlug}${userSlug}_${Date.now()}.${format}`;
    const file = new File([blob], fileName, { type: mimeType });

    // Trigger immediate client download so PDF/Excel always saves reliably
    const localUrl = URL.createObjectURL(blob);
    setTimeout(() => URL.revokeObjectURL(localUrl), 120_000);

    // Best-effort persist to cPanel or Supabase Storage for export history
    let persistedUrl: string = localUrl;
    try {
      const { storageService: storage } = await import('./storageService');
      if (storage.isCpanelStorageConfigured()) {
        const res = await storage.uploadToCpanel(file, workspaceId, `exports/${workspaceId}`);
        if (res?.url) persistedUrl = res.url;
      } else if (isSupabaseConfigured && supabase) {
        const filePath = `${workspaceId}/exports/${fileName}`;
        const { error: uploadErr } = await supabase.storage
          .from('report-exports')
          .upload(filePath, file, { upsert: true, contentType: mimeType });
        if (!uploadErr) {
          const { data } = await supabase.storage.from('report-exports').createSignedUrl(filePath, 60 * 60);
          if (data?.signedUrl) persistedUrl = data.signedUrl;
        }
      }
    } catch (storageErr) {
      console.warn('Export upload to storage skipped (local download succeeded):', storageErr);
    }

    writeCachedExport(workspaceId, {
      workspaceId,
      name: fileName,
      created_at: reportPackage.generatedAt,
      size: blob.size,
      url: persistedUrl,
    });

    return { fileName, url: localUrl, reportPackage };
  },

  /**
   * Exposed for testing or advanced consumers that want the structured report package.
   */
  async buildReportPackage(
    workspaceId: string,
    workspaceName: string,
    tasks: Task[],
    campaigns: Project[],
    filters: MediaReportFilters
  ): Promise<MediaReportExportPackage> {
    return buildMediaReportPackage(workspaceId, workspaceName, tasks, campaigns, filters);
  },
};
