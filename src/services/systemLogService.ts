import { activityService } from './activityService';
import { errorLogService, type SystemErrorLog } from './errorLogService';

type ActivityLogRecord = {
  id: string;
  workspace_id: string;
  actor_id?: string | null;
  entity_type?: string | null;
  entity_id?: string | null;
  action: string;
  metadata?: Record<string, any>;
  created_at?: string;
  profiles?: {
    id?: string;
    full_name?: string;
    avatar_url?: string;
    email?: string;
  } | null;
};

export type SystemTimelineKind = 'error' | 'activity';

export interface SystemTimelineEntry {
  id: string;
  kind: SystemTimelineKind;
  workspace_id: string;
  user_id?: string | null;
  title: string;
  description?: string;
  created_at?: string;
  resolved?: boolean;
  url?: string;
  metadata?: Record<string, any>;
  entity_type?: string | null;
  entity_id?: string | null;
  action?: string;
  actor_name?: string;
  actor_email?: string;
}

export interface RecordSystemEventInput {
  workspaceId: string;
  actorId?: string | null;
  action: string;
  title?: string;
  description?: string;
  entityType?: string;
  entityId?: string | null;
  metadata?: Record<string, any>;
}

function normalizeErrorEntry(log: SystemErrorLog): SystemTimelineEntry {
  return {
    id: `error:${log.id}`,
    kind: 'error',
    workspace_id: log.workspace_id,
    user_id: log.user_id || null,
    title: log.error_message,
    description: log.stack_trace || log.context ? 'See details below.' : undefined,
    created_at: log.created_at,
    resolved: log.resolved,
    url: log.url,
    metadata: log.context || {},
  };
}

function normalizeActivityEntry(log: ActivityLogRecord): SystemTimelineEntry {
  const metadata = log.metadata || {};
  const action = log.action || 'event';
  const path = metadata.path || metadata.route || metadata.url;
  const pageTitle = metadata.page_title || metadata.title;
  let title = action;
  let description = '';

  if (action === 'page_view') {
    title = `Viewed ${path || 'page'}`;
    description = pageTitle ? `Page title: ${pageTitle}` : 'Navigation event recorded.';
  } else if (action === 'app_loaded') {
    title = 'App loaded';
    description = metadata.note || 'Application boot completed.';
  } else if (action === 'signed_out') {
    title = 'Signed out';
    description = metadata.note || 'User ended the current session.';
  } else if (action === 'workspace_switched') {
    title = 'Workspace switched';
    description = metadata.workspace_name ? `Active workspace: ${metadata.workspace_name}` : 'Workspace context changed.';
  } else if (action === 'settings_updated') {
    title = 'Settings updated';
    description = metadata.section ? `Section: ${metadata.section}` : 'A settings change was saved.';
  } else if (action === 'exported_workspace_data') {
    title = 'Workspace data exported';
    description = metadata.scope ? `Scope: ${metadata.scope}` : 'Backup generated successfully.';
  } else if (action === 'imported_workspace_data') {
    title = 'Workspace data imported';
    description = metadata.scope ? `Scope: ${metadata.scope}` : 'Backup restored successfully.';
  } else if (action === 'page_error') {
    title = metadata.message || 'Page error';
    description = metadata.source ? `Source: ${metadata.source}` : 'Unhandled issue recorded.';
  } else {
    title = metadata.label || action.replace(/_/g, ' ');
    description = metadata.note || metadata.message || '';
  }

  return {
    id: `activity:${log.id}`,
    kind: 'activity',
    workspace_id: log.workspace_id,
    user_id: log.actor_id || null,
    title,
    description,
    created_at: log.created_at,
    metadata,
    entity_type: log.entity_type || null,
    entity_id: log.entity_id || null,
    action,
    actor_name: log.profiles?.full_name || undefined,
    actor_email: log.profiles?.email || undefined,
  };
}

export const systemLogService = {
  async getTimeline(workspaceId: string, limit = 100): Promise<SystemTimelineEntry[]> {
    const [errors, activities] = await Promise.all([
      errorLogService.getLogs(workspaceId, limit),
      activityService.listActivity(workspaceId),
    ]);

    const combined = [
      ...(errors || []).map(normalizeErrorEntry),
      ...(activities || []).map(normalizeActivityEntry),
    ];

    return combined
      .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())
      .slice(0, limit);
  },

  async recordEvent(input: RecordSystemEventInput): Promise<void> {
    if (!input.workspaceId || !input.action) return;

    await activityService.logActivity({
      workspace_id: input.workspaceId,
      actor_id: input.actorId || null,
      entity_type: input.entityType || 'system',
      entity_id: input.entityId || null,
      action: input.action,
      metadata: input.metadata || {},
    });
  },

  async recordPageView(workspaceId: string, actorId?: string | null, pathname?: string, pageTitle?: string): Promise<void> {
    if (!workspaceId) return;
    // Keep high-frequency route navigation logs local-only to avoid bloating Supabase activity_logs & Egress
    activityService.logLocalOnlyActivity({
      workspace_id: workspaceId,
      actor_id: actorId || null,
      entity_type: 'system',
      entity_id: null,
      action: 'page_view',
      metadata: {
        path: pathname || window.location.pathname,
        page_title: pageTitle || document.title,
      },
    });
  },
};
