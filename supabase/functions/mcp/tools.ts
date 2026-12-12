// MediaFlow Pro MCP tool definitions and handlers.
// Every handler runs inside a transaction that has already switched to the
// caller's identity (role "authenticated" + request.jwt.claims), so RLS decides
// what is visible or writable, exactly like the web app.

// deno-lint-ignore-file no-explicit-any
export type Sql = any;

export interface ToolContext {
  userId: string;
  scope: 'read' | 'write';
}

export interface ToolDef {
  name: string;
  title: string;
  description: string;
  write: boolean;
  inputSchema: Record<string, unknown>;
  run: (tx: Sql, args: Record<string, any>, ctx: ToolContext) => Promise<unknown>;
}

export class ToolInputError extends Error {}

export const TASK_STATUSES = ['Idea', 'Draft', 'In Design', 'In Review', 'Needs Revision', 'Approved', 'Scheduled', 'Published', 'Archived'];
export const TASK_PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const uuidProp = (description: string) => ({ type: 'string', format: 'uuid', description });
const dateProp = (description: string) => ({ type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', description });

export function optUuid(args: Record<string, any>, key: string): string | null {
  const v = args[key];
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'string' || !UUID_RE.test(v)) throw new ToolInputError(`${key} must be a UUID`);
  return v.toLowerCase();
}

export function reqUuid(args: Record<string, any>, key: string): string {
  const v = optUuid(args, key);
  if (!v) throw new ToolInputError(`${key} is required`);
  return v;
}

export function optDate(args: Record<string, any>, key: string): string | null {
  const v = args[key];
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'string' || !DATE_RE.test(v) || Number.isNaN(Date.parse(v))) {
    throw new ToolInputError(`${key} must be a date in YYYY-MM-DD format`);
  }
  return v;
}

export function optText(args: Record<string, any>, key: string, max: number): string | null {
  const v = args[key];
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string') throw new ToolInputError(`${key} must be a string`);
  const t = v.trim();
  if (t.length > max) throw new ToolInputError(`${key} is longer than ${max} characters`);
  return t;
}

export function reqText(args: Record<string, any>, key: string, max: number): string {
  const v = optText(args, key, max);
  if (!v) throw new ToolInputError(`${key} is required`);
  return v;
}

export function optEnum(args: Record<string, any>, key: string, allowed: string[]): string | null {
  const v = args[key];
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'string') throw new ToolInputError(`${key} must be a string`);
  const match = allowed.find((a) => a.toLowerCase() === v.trim().toLowerCase());
  if (!match) throw new ToolInputError(`${key} must be one of: ${allowed.join(', ')}`);
  return match;
}

export function limitArg(args: Record<string, any>, def: number, max: number): number {
  const v = args.limit;
  if (v === undefined || v === null) return def;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1) throw new ToolInputError('limit must be a positive integer');
  return Math.min(n, max);
}

function rowOrThrow(rows: any[], what: string): any {
  if (!rows.length) throw new ToolInputError(`${what} not found or you do not have access to it`);
  return rows[0];
}

const TASK_LIST_COLUMNS = `t.id, t.title, t.status, t.priority, t.channel, t.content_type, t.approval_status,
  t.start_date, t.due_date, t.scheduled_at, t.published_at, t.archived,
  t.workspace_id, t.campaign_id, c.name AS campaign_name, t.section_id, s.name AS section_name,
  t.assignee_id, pa.full_name AS assignee_name, t.updated_at`;

export const TOOLS: ToolDef[] = [
  {
    name: 'list_workspaces',
    title: 'List workspaces',
    description: 'List the MediaFlow workspaces you belong to, with your role in each. Call this first to get workspace IDs.',
    write: false,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    run: async (tx, _args, ctx) => {
      return await tx`
        SELECT w.id, w.name, w.slug, wm.role, wm.status
        FROM workspace_members wm
        JOIN workspaces w ON w.id = wm.workspace_id
        WHERE wm.user_id = ${ctx.userId}
        ORDER BY w.name`;
    },
  },
  {
    name: 'list_members',
    title: 'List workspace members',
    description: 'List members of a workspace (id, name, role). Use the id as assignee_id when creating or updating tasks.',
    write: false,
    inputSchema: {
      type: 'object',
      properties: { workspace_id: uuidProp('Workspace ID from list_workspaces') },
      required: ['workspace_id'],
      additionalProperties: false,
    },
    run: async (tx, args) => {
      const ws = reqUuid(args, 'workspace_id');
      return await tx`
        SELECT wm.user_id AS id, p.full_name AS name, p.job_title, wm.role, wm.status
        FROM workspace_members wm
        LEFT JOIN profiles p ON p.id = wm.user_id
        WHERE wm.workspace_id = ${ws}
        ORDER BY p.full_name NULLS LAST
        LIMIT 500`;
    },
  },
  {
    name: 'list_campaigns',
    title: 'List campaigns',
    description: 'List campaigns (projects) you can access, optionally filtered by workspace and status.',
    write: false,
    inputSchema: {
      type: 'object',
      properties: {
        workspace_id: uuidProp('Only campaigns in this workspace'),
        status: { type: 'string', description: 'Campaign status, e.g. Planning, In Progress, Published' },
        include_archived: { type: 'boolean', default: false },
        limit: { type: 'integer', minimum: 1, maximum: 200, default: 50 },
      },
      additionalProperties: false,
    },
    run: async (tx, args) => {
      const ws = optUuid(args, 'workspace_id');
      const status = optText(args, 'status', 40);
      const archived = args.include_archived === true;
      const limit = limitArg(args, 50, 200);
      return await tx`
        SELECT id, workspace_id, name, campaign_type, status, health, priority, privacy,
               start_date, due_date, progress, archived, updated_at
        FROM campaigns
        WHERE (${ws}::uuid IS NULL OR workspace_id = ${ws}::uuid)
          AND (${status}::text IS NULL OR lower(status) = lower(${status}::text))
          AND (${archived} OR coalesce(archived, false) = false)
        ORDER BY updated_at DESC NULLS LAST
        LIMIT ${limit}`;
    },
  },
  {
    name: 'list_sections',
    title: 'List campaign sections',
    description: 'List the sections (board columns) of a campaign. Use the id as section_id when creating tasks.',
    write: false,
    inputSchema: {
      type: 'object',
      properties: { campaign_id: uuidProp('Campaign ID') },
      required: ['campaign_id'],
      additionalProperties: false,
    },
    run: async (tx, args) => {
      const cid = reqUuid(args, 'campaign_id');
      return await tx`
        SELECT id, name, position, category FROM sections
        WHERE campaign_id = ${cid} ORDER BY position NULLS LAST, created_at`;
    },
  },
  {
    name: 'list_tasks',
    title: 'List content tasks',
    description:
      'Search content tasks you can access. Filter by workspace, campaign, status, assignee ("me" or a user id), due date range or text. ' +
      'Use this for the content calendar too (due_from/due_to).',
    write: false,
    inputSchema: {
      type: 'object',
      properties: {
        workspace_id: uuidProp('Only tasks in this workspace'),
        campaign_id: uuidProp('Only tasks in this campaign'),
        status: { type: 'string', enum: TASK_STATUSES },
        priority: { type: 'string', enum: TASK_PRIORITIES },
        assignee: { type: 'string', description: '"me" or a user id' },
        due_from: dateProp('Due date on or after (YYYY-MM-DD)'),
        due_to: dateProp('Due date on or before (YYYY-MM-DD)'),
        search: { type: 'string', description: 'Text to look for in the title' },
        include_archived: { type: 'boolean', default: false },
        limit: { type: 'integer', minimum: 1, maximum: 100, default: 50 },
      },
      additionalProperties: false,
    },
    run: async (tx, args, ctx) => {
      const ws = optUuid(args, 'workspace_id');
      const cid = optUuid(args, 'campaign_id');
      const status = optEnum(args, 'status', TASK_STATUSES);
      const priority = optEnum(args, 'priority', TASK_PRIORITIES);
      let assignee: string | null = null;
      if (typeof args.assignee === 'string' && args.assignee.trim().toLowerCase() === 'me') assignee = ctx.userId;
      else assignee = optUuid(args, 'assignee');
      const from = optDate(args, 'due_from');
      const to = optDate(args, 'due_to');
      const search = optText(args, 'search', 200);
      const like = search ? `%${search.replace(/[\\%_]/g, (m) => '\\' + m)}%` : null;
      const archived = args.include_archived === true;
      const limit = limitArg(args, 50, 100);
      return await tx.unsafe(
        `SELECT ${TASK_LIST_COLUMNS}
         FROM content_tasks t
         LEFT JOIN campaigns c ON c.id = t.campaign_id
         LEFT JOIN sections s ON s.id = t.section_id
         LEFT JOIN profiles pa ON pa.id = t.assignee_id
         WHERE ($1::uuid IS NULL OR t.workspace_id = $1::uuid)
           AND ($2::uuid IS NULL OR t.campaign_id = $2::uuid)
           AND ($3::text IS NULL OR t.status = $3::text)
           AND ($4::text IS NULL OR t.priority = $4::text)
           AND ($5::uuid IS NULL OR t.assignee_id = $5::uuid)
           AND ($6::date IS NULL OR t.due_date >= $6::date)
           AND ($7::date IS NULL OR t.due_date <= $7::date)
           AND ($8::text IS NULL OR t.title ILIKE $8::text)
           AND ($9::boolean OR coalesce(t.archived, false) = false)
         ORDER BY t.due_date ASC NULLS LAST, t.updated_at DESC NULLS LAST
         LIMIT ${limit}`,
        [ws, cid, status, priority, assignee, from, to, like, archived],
      );
    },
  },
  {
    name: 'get_task',
    title: 'Get task details',
    description: 'Get one content task with its description, brief, caption, subtasks and latest comments.',
    write: false,
    inputSchema: {
      type: 'object',
      properties: { task_id: uuidProp('Task ID') },
      required: ['task_id'],
      additionalProperties: false,
    },
    run: async (tx, args) => {
      const id = reqUuid(args, 'task_id');
      const task = rowOrThrow(
        await tx.unsafe(
          `SELECT ${TASK_LIST_COLUMNS}, t.description, t.content_brief, t.caption, t.hashtags, t.revision_notes,
                  t.creator_id, t.reviewer_id, t.created_at
           FROM content_tasks t
           LEFT JOIN campaigns c ON c.id = t.campaign_id
           LEFT JOIN sections s ON s.id = t.section_id
           LEFT JOIN profiles pa ON pa.id = t.assignee_id
           WHERE t.id = $1`,
          [id],
        ),
        'Task',
      );
      const subtasks = await tx`
        SELECT id, title, completed, status, assignee_id, due_date FROM task_subtasks
        WHERE task_id = ${id} ORDER BY position NULLS LAST, created_at`;
      const comments = await tx`
        SELECT tc.id, tc.content, tc.created_at, tc.user_id, p.full_name AS author
        FROM task_comments tc LEFT JOIN profiles p ON p.id = tc.user_id
        WHERE tc.task_id = ${id} ORDER BY tc.created_at DESC LIMIT 20`;
      return { ...task, subtasks, comments: comments.reverse() };
    },
  },
  {
    name: 'list_goals',
    title: 'List publication goals',
    description: 'List publication goals with target and current values.',
    write: false,
    inputSchema: {
      type: 'object',
      properties: {
        workspace_id: uuidProp('Only goals in this workspace'),
        campaign_id: uuidProp('Only goals of this campaign'),
        limit: { type: 'integer', minimum: 1, maximum: 200, default: 50 },
      },
      additionalProperties: false,
    },
    run: async (tx, args) => {
      const ws = optUuid(args, 'workspace_id');
      const cid = optUuid(args, 'campaign_id');
      const limit = limitArg(args, 50, 200);
      return await tx`
        SELECT id, workspace_id, campaign_id, title, goal_type, target_value, current_value, unit,
               status, start_date, due_date
        FROM publication_goals
        WHERE (${ws}::uuid IS NULL OR workspace_id = ${ws}::uuid)
          AND (${cid}::uuid IS NULL OR campaign_id = ${cid}::uuid)
        ORDER BY due_date ASC NULLS LAST
        LIMIT ${limit}`;
    },
  },
  {
    name: 'list_meetings',
    title: 'List meetings',
    description: 'List meetings in a time range (defaults to the next 14 days).',
    write: false,
    inputSchema: {
      type: 'object',
      properties: {
        workspace_id: uuidProp('Only meetings in this workspace'),
        from: dateProp('Start date (YYYY-MM-DD), default today'),
        to: dateProp('End date (YYYY-MM-DD), default 14 days after from'),
        limit: { type: 'integer', minimum: 1, maximum: 200, default: 50 },
      },
      additionalProperties: false,
    },
    run: async (tx, args) => {
      const ws = optUuid(args, 'workspace_id');
      const from = optDate(args, 'from') ?? new Date().toISOString().slice(0, 10);
      const to = optDate(args, 'to') ?? new Date(Date.parse(from) + 14 * 86400000).toISOString().slice(0, 10);
      const limit = limitArg(args, 50, 200);
      return await tx`
        SELECT id, workspace_id, campaign_id, task_id, title, agenda, start_time, end_time, timezone,
               meeting_url, location, status
        FROM meetings
        WHERE (${ws}::uuid IS NULL OR workspace_id = ${ws}::uuid)
          AND start_time >= ${from}::date
          AND start_time < (${to}::date + 1)
        ORDER BY start_time
        LIMIT ${limit}`;
    },
  },
  {
    name: 'create_task',
    title: 'Create content task',
    description: 'Create a new content task in a campaign. Requires a token with write scope.',
    write: true,
    inputSchema: {
      type: 'object',
      properties: {
        campaign_id: uuidProp('Campaign to create the task in'),
        title: { type: 'string', maxLength: 300 },
        description: { type: 'string', maxLength: 20000 },
        status: { type: 'string', enum: TASK_STATUSES, default: 'Idea' },
        priority: { type: 'string', enum: TASK_PRIORITIES, default: 'Medium' },
        section_id: uuidProp('Section (board column) ID from list_sections'),
        assignee_id: uuidProp('User ID from list_members'),
        channel: { type: 'string', description: 'e.g. Instagram, TikTok, YouTube', maxLength: 80 },
        content_type: { type: 'string', description: 'e.g. Reel, Carousel, Article', maxLength: 80 },
        start_date: dateProp('YYYY-MM-DD'),
        due_date: dateProp('YYYY-MM-DD'),
      },
      required: ['campaign_id', 'title'],
      additionalProperties: false,
    },
    run: async (tx, args, ctx) => {
      const cid = reqUuid(args, 'campaign_id');
      const camp = rowOrThrow(await tx`SELECT id, workspace_id FROM campaigns WHERE id = ${cid}`, 'Campaign');
      const sectionId = optUuid(args, 'section_id');
      if (sectionId) {
        rowOrThrow(await tx`SELECT id FROM sections WHERE id = ${sectionId} AND campaign_id = ${cid}`, 'Section in this campaign');
      }
      const row = {
        workspace_id: camp.workspace_id,
        campaign_id: cid,
        section_id: sectionId,
        title: reqText(args, 'title', 300),
        description: optText(args, 'description', 20000),
        status: optEnum(args, 'status', TASK_STATUSES) ?? 'Idea',
        priority: optEnum(args, 'priority', TASK_PRIORITIES) ?? 'Medium',
        assignee_id: optUuid(args, 'assignee_id'),
        channel: optText(args, 'channel', 80),
        content_type: optText(args, 'content_type', 80),
        start_date: optDate(args, 'start_date'),
        due_date: optDate(args, 'due_date'),
        creator_id: ctx.userId,
      };
      const [created] = await tx`INSERT INTO content_tasks ${tx(row)} RETURNING id, title, status, priority, due_date, campaign_id, workspace_id`;
      return created;
    },
  },
  {
    name: 'update_task',
    title: 'Update content task',
    description: 'Change fields of a content task (status, priority, dates, assignee, text). Only the fields you pass are changed. Requires write scope.',
    write: true,
    inputSchema: {
      type: 'object',
      properties: {
        task_id: uuidProp('Task ID'),
        title: { type: 'string', maxLength: 300 },
        description: { type: 'string', maxLength: 20000 },
        content_brief: { type: 'string', maxLength: 20000 },
        caption: { type: 'string', maxLength: 5000 },
        hashtags: { type: 'string', maxLength: 2000 },
        status: { type: 'string', enum: TASK_STATUSES },
        priority: { type: 'string', enum: TASK_PRIORITIES },
        section_id: uuidProp('Move to this section of the same campaign'),
        assignee_id: { type: ['string', 'null'], description: 'User ID, or null to unassign' },
        channel: { type: 'string', maxLength: 80 },
        content_type: { type: 'string', maxLength: 80 },
        start_date: { type: ['string', 'null'], description: 'YYYY-MM-DD or null' },
        due_date: { type: ['string', 'null'], description: 'YYYY-MM-DD or null' },
      },
      required: ['task_id'],
      additionalProperties: false,
    },
    run: async (tx, args) => {
      const id = reqUuid(args, 'task_id');
      const current = rowOrThrow(await tx`SELECT id, campaign_id FROM content_tasks WHERE id = ${id}`, 'Task');
      const patch: Record<string, unknown> = {};
      const textFields: Array<[string, number]> = [
        ['title', 300], ['description', 20000], ['content_brief', 20000], ['caption', 5000],
        ['hashtags', 2000], ['channel', 80], ['content_type', 80],
      ];
      for (const [k, max] of textFields) if (k in args) patch[k] = optText(args, k, max);
      if ('title' in patch && !patch.title) throw new ToolInputError('title cannot be empty');
      if ('status' in args) patch.status = optEnum(args, 'status', TASK_STATUSES);
      if ('priority' in args) patch.priority = optEnum(args, 'priority', TASK_PRIORITIES);
      if ('assignee_id' in args) patch.assignee_id = optUuid(args, 'assignee_id');
      if ('start_date' in args) patch.start_date = optDate(args, 'start_date');
      if ('due_date' in args) patch.due_date = optDate(args, 'due_date');
      if ('section_id' in args) {
        const sid = optUuid(args, 'section_id');
        if (sid) rowOrThrow(await tx`SELECT id FROM sections WHERE id = ${sid} AND campaign_id = ${current.campaign_id}`, 'Section in this campaign');
        patch.section_id = sid;
      }
      if (patch.status === null) delete patch.status;
      if (patch.priority === null) delete patch.priority;
      if (patch.status === 'Published') patch.published_at = new Date().toISOString();
      if (!Object.keys(patch).length) throw new ToolInputError('Pass at least one field to change');
      patch.updated_at = new Date().toISOString();
      const rows = await tx`
        UPDATE content_tasks SET ${tx(patch)} WHERE id = ${id}
        RETURNING id, workspace_id, title, status, priority, due_date, assignee_id, section_id, updated_at`;
      return rowOrThrow(rows, 'Task you are allowed to edit');
    },
  },
  {
    name: 'add_task_comment',
    title: 'Comment on a task',
    description: 'Add a comment to a content task as yourself. Requires write scope.',
    write: true,
    inputSchema: {
      type: 'object',
      properties: { task_id: uuidProp('Task ID'), content: { type: 'string', maxLength: 5000 } },
      required: ['task_id', 'content'],
      additionalProperties: false,
    },
    run: async (tx, args, ctx) => {
      const id = reqUuid(args, 'task_id');
      rowOrThrow(await tx`SELECT id FROM content_tasks WHERE id = ${id}`, 'Task');
      const content = reqText(args, 'content', 5000);
      const [row] = await tx`
        INSERT INTO task_comments (task_id, user_id, content) VALUES (${id}, ${ctx.userId}, ${content})
        RETURNING id, task_id, content, created_at`;
      return row;
    },
  },
  {
    name: 'create_subtask',
    title: 'Add subtask',
    description: 'Add a checklist subtask to a content task. Requires write scope.',
    write: true,
    inputSchema: {
      type: 'object',
      properties: {
        task_id: uuidProp('Parent task ID'),
        title: { type: 'string', maxLength: 300 },
        due_date: dateProp('YYYY-MM-DD'),
        assignee_id: uuidProp('User ID'),
      },
      required: ['task_id', 'title'],
      additionalProperties: false,
    },
    run: async (tx, args, ctx) => {
      const id = reqUuid(args, 'task_id');
      const task = rowOrThrow(await tx`SELECT id, workspace_id, campaign_id FROM content_tasks WHERE id = ${id}`, 'Task');
      if (!task.campaign_id) throw new ToolInputError('This task is not in a campaign, so it cannot have subtasks');
      const [{ next }] = await tx`SELECT coalesce(max(position), -1) + 1 AS next FROM task_subtasks WHERE task_id = ${id}`;
      const row = {
        workspace_id: task.workspace_id,
        campaign_id: task.campaign_id,
        task_id: id,
        title: reqText(args, 'title', 300),
        due_date: optDate(args, 'due_date'),
        assignee_id: optUuid(args, 'assignee_id'),
        position: next,
        completed: false,
        status: 'todo',
        created_by: ctx.userId,
      };
      const [created] = await tx`INSERT INTO task_subtasks ${tx(row)} RETURNING id, workspace_id, task_id, title, completed, due_date`;
      return created;
    },
  },
  {
    name: 'set_subtask_completed',
    title: 'Check or uncheck subtask',
    description: 'Mark a subtask as completed or not completed. Requires write scope.',
    write: true,
    inputSchema: {
      type: 'object',
      properties: { subtask_id: uuidProp('Subtask ID'), completed: { type: 'boolean' } },
      required: ['subtask_id', 'completed'],
      additionalProperties: false,
    },
    run: async (tx, args, ctx) => {
      const id = reqUuid(args, 'subtask_id');
      if (typeof args.completed !== 'boolean') throw new ToolInputError('completed must be true or false');
      const done = args.completed;
      const rows = await tx`
        UPDATE task_subtasks
        SET completed = ${done},
            status = ${done ? 'done' : 'todo'},
            completed_by = ${done ? ctx.userId : null},
            completed_at = ${done ? new Date().toISOString() : null},
            updated_at = now()
        WHERE id = ${id}
        RETURNING id, workspace_id, task_id, title, completed`;
      return rowOrThrow(rows, 'Subtask you are allowed to edit');
    },
  },
];

export const TOOL_MAP = new Map(TOOLS.map((t) => [t.name, t]));
