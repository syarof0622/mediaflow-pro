// MediaFlow Pro MCP server: Streamable HTTP transport, stateless, JSON responses.
// Spec: https://modelcontextprotocol.io/specification (2025-06-18 / 2025-03-26 / 2024-11-05)
//
// Auth: "Authorization: Bearer mfp_..." personal access token created in
// Settings > Integrations. Only its SHA-256 hash is stored (mcp_access_tokens).

// deno-lint-ignore-file no-explicit-any
import { TOOLS, TOOL_MAP, ToolInputError, type Sql, type ToolDef } from './tools.ts';

export const SERVER_INFO = { name: 'mediaflow-pro', title: 'MediaFlow Pro', version: '1.0.0' };
export const SUPPORTED_PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const LATEST_PROTOCOL_VERSION = '2025-06-18';
const MAX_BODY_BYTES = 256 * 1024;
const RATE_LIMIT_PER_MINUTE = 120;
const TOKEN_RE = /^mfp_[A-Za-z0-9_-]{43}$/;

const INSTRUCTIONS =
  'MediaFlow Pro is a content and campaign planner. Start with list_workspaces, then list_campaigns or list_tasks. ' +
  'IDs are UUIDs. Dates are YYYY-MM-DD. Write tools (create_task, update_task, add_task_comment, create_subtask, ' +
  'set_subtask_completed) are only available to tokens with write scope; confirm changes with the user before calling them. ' +
  'Nothing can be deleted through this server.';

export interface TokenRow {
  id: string;
  user_id: string;
  scope: 'read' | 'write';
  expires_at: string | Date | null;
  revoked_at: string | Date | null;
  last_used_at: string | Date | null;
}

export interface ServerDeps {
  sql: Sql;
  now?: () => number;
  log?: (...args: unknown[]) => void;
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, content-type, accept, mcp-protocol-version, mcp-session-id, last-event-id',
  'Access-Control-Expose-Headers': 'www-authenticate',
  'Access-Control-Max-Age': '86400',
};

function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...CORS_HEADERS, ...extra },
  });
}

function rpcError(id: unknown, code: number, message: string) {
  return { jsonrpc: '2.0', id: id ?? null, error: { code, message } };
}

function unauthorized(message: string): Response {
  return json(rpcError(null, -32001, message), 401, {
    'WWW-Authenticate': `Bearer realm="mediaflow-pro", error="invalid_token", error_description="${message.replace(/"/g, "'")}"`,
  });
}

export async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function toolAnnotations(t: ToolDef) {
  return {
    title: t.title,
    readOnlyHint: !t.write,
    destructiveHint: false,
    idempotentHint: !t.write || t.name === 'update_task' || t.name === 'set_subtask_completed',
    openWorldHint: false,
  };
}

function visibleTools(scope: 'read' | 'write'): ToolDef[] {
  return TOOLS.filter((t) => scope === 'write' || !t.write);
}

function describePgError(err: any): string {
  const code = String(err?.code || '');
  if (code === '42501') return 'Permission denied: your role in this workspace does not allow this action.';
  if (code === '23503') return 'A referenced record (campaign, section or user) does not exist or is not accessible.';
  if (code === '25006') return 'This token is read-only.';
  if (code.startsWith('22') || code.startsWith('23') || code === 'P0001') return String(err?.message || 'Invalid value');
  return '';
}

function auditTarget(tool: string, args: Record<string, any>, result: any): { type: string; id: string | null } {
  if (tool === 'add_task_comment') return { type: 'content_task', id: args.task_id ?? null };
  if (tool === 'create_subtask' || tool === 'set_subtask_completed') return { type: 'task_subtask', id: result?.id ?? null };
  return { type: 'content_task', id: result?.id ?? args.task_id ?? null };
}

export function createMcpHandler(deps: ServerDeps) {
  const { sql } = deps;
  const now = deps.now ?? (() => Date.now());
  const log = deps.log ?? ((...a: unknown[]) => console.log(...a));
  const buckets = new Map<string, { windowStart: number; count: number }>();

  function rateLimited(tokenId: string): boolean {
    const t = now();
    const b = buckets.get(tokenId);
    if (!b || t - b.windowStart >= 60_000) {
      buckets.set(tokenId, { windowStart: t, count: 1 });
      if (buckets.size > 5000) buckets.clear();
      return false;
    }
    b.count += 1;
    return b.count > RATE_LIMIT_PER_MINUTE;
  }

  async function authenticate(req: Request): Promise<TokenRow | Response> {
    const header = req.headers.get('authorization') || '';
    const m = header.match(/^Bearer\s+(\S+)$/i);
    if (!m) return unauthorized('Missing bearer token. Create one in MediaFlow Pro: Settings > Integrations > MCP.');
    const token = m[1];
    if (!TOKEN_RE.test(token)) return unauthorized('Malformed token');
    const hash = await sha256Hex(token);
    const rows: TokenRow[] = await sql`
      SELECT id, user_id, scope, expires_at, revoked_at, last_used_at
      FROM public.mcp_access_tokens WHERE token_hash = ${hash}`;
    const row = rows[0];
    if (!row) return unauthorized('Unknown token');
    if (row.revoked_at) return unauthorized('Token has been revoked');
    if (row.expires_at && new Date(row.expires_at).getTime() <= now()) return unauthorized('Token has expired');
    const last = row.last_used_at ? new Date(row.last_used_at).getTime() : 0;
    if (now() - last > 60_000) {
      sql`UPDATE public.mcp_access_tokens SET last_used_at = now() WHERE id = ${row.id}`.catch((e: unknown) =>
        log('mcp: last_used_at update failed', e)
      );
    }
    return row;
  }

  async function callTool(token: TokenRow, name: string, args: Record<string, any>) {
    const tool = TOOL_MAP.get(name);
    if (!tool) return { isError: true, content: [{ type: 'text', text: `Unknown tool: ${name}` }] };
    if (tool.write && token.scope !== 'write') {
      return {
        isError: true,
        content: [{ type: 'text', text: 'This token is read-only. Create a token with write scope to use this tool.' }],
      };
    }
    const claims = JSON.stringify({ sub: token.user_id, role: 'authenticated', aud: 'authenticated', mcp_token_id: token.id });
    try {
      const result = await sql.begin(tool.write ? 'read write' : 'read only', async (tx: Sql) => {
        await tx`SELECT set_config('request.jwt.claims', ${claims}, true),
                        set_config('request.jwt.claim.sub', ${token.user_id}, true),
                        set_config('request.jwt.claim.role', 'authenticated', true)`;
        await tx.unsafe('SET LOCAL ROLE authenticated');
        await tx.unsafe("SET LOCAL statement_timeout = '8s'");
        return await tool.run(tx, args, { userId: token.user_id, scope: token.scope });
      });
      if (tool.write) {
        const target = auditTarget(name, args, result);
        const r: any = result;
        sql`INSERT INTO public.activity_logs (workspace_id, actor_id, entity_type, entity_id, action, metadata)
            SELECT coalesce(${r?.workspace_id ?? null}::uuid,
                            (SELECT workspace_id FROM public.content_tasks WHERE id = ${args.task_id ?? r?.task_id ?? r?.id ?? null}::uuid)),
                   ${token.user_id}::uuid, ${target.type}, ${target.id}::uuid,
                   ${'mcp.' + name}, ${sql.json({ via: 'mcp', tool: name, token_id: token.id })}`
          .catch((e: unknown) => log('mcp: audit insert failed', e));
      }
      const payload = Array.isArray(result) ? { count: result.length, items: result } : result;
      return { content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }] };
    } catch (err: any) {
      if (err instanceof ToolInputError) return { isError: true, content: [{ type: 'text', text: err.message }] };
      const msg = describePgError(err);
      if (!msg) log('mcp: tool failed', name, err?.code, err?.message);
      return { isError: true, content: [{ type: 'text', text: msg || 'The tool failed because of a server error.' }] };
    }
  }

  async function handleMessage(token: TokenRow, msg: any): Promise<unknown | null> {
    if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0') return rpcError(msg?.id, -32600, 'Invalid Request');
    const isRequest = 'id' in msg && msg.id !== null && typeof msg.method === 'string';
    if (!isRequest) return null; // notification or client response: acknowledged with 202
    const { id, method } = msg;
    const params = msg.params && typeof msg.params === 'object' ? msg.params : {};
    switch (method) {
      case 'initialize': {
        const requested = typeof params.protocolVersion === 'string' ? params.protocolVersion : '';
        return {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: SUPPORTED_PROTOCOL_VERSIONS.includes(requested) ? requested : LATEST_PROTOCOL_VERSION,
            capabilities: { tools: { listChanged: false } },
            serverInfo: SERVER_INFO,
            instructions: INSTRUCTIONS,
          },
        };
      }
      case 'ping':
        return { jsonrpc: '2.0', id, result: {} };
      case 'tools/list':
        return {
          jsonrpc: '2.0',
          id,
          result: {
            tools: visibleTools(token.scope).map((t) => ({
              name: t.name,
              title: t.title,
              description: t.description,
              inputSchema: t.inputSchema,
              annotations: toolAnnotations(t),
            })),
          },
        };
      case 'tools/call': {
        if (typeof params.name !== 'string') return rpcError(id, -32602, 'params.name is required');
        const args = params.arguments && typeof params.arguments === 'object' && !Array.isArray(params.arguments)
          ? params.arguments
          : {};
        if (!TOOL_MAP.has(params.name)) return rpcError(id, -32602, `Unknown tool: ${params.name}`);
        return { jsonrpc: '2.0', id, result: await callTool(token, params.name, args) };
      }
      case 'resources/list':
        return { jsonrpc: '2.0', id, result: { resources: [] } };
      case 'prompts/list':
        return { jsonrpc: '2.0', id, result: { prompts: [] } };
      default:
        return rpcError(id, -32601, `Method not found: ${method}`);
    }
  }

  return async function handler(req: Request): Promise<Response> {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
    if (req.method !== 'POST') {
      return json(rpcError(null, -32000, 'Method not allowed. This server only accepts POST (stateless Streamable HTTP).'), 405, {
        Allow: 'POST, OPTIONS',
      });
    }

    const auth = await authenticate(req);
    if (auth instanceof Response) return auth;
    if (rateLimited(auth.id)) {
      return json(rpcError(null, -32029, 'Rate limit exceeded (120 requests per minute). Try again shortly.'), 429, {
        'Retry-After': '60',
      });
    }

    const raw = await req.text();
    if (raw.length > MAX_BODY_BYTES) return json(rpcError(null, -32600, 'Request body too large'), 413);
    let body: any;
    try {
      body = JSON.parse(raw);
    } catch {
      return json(rpcError(null, -32700, 'Parse error'), 400);
    }

    if (Array.isArray(body)) {
      if (!body.length || body.length > 20) return json(rpcError(null, -32600, 'Batch must contain 1 to 20 messages'), 400);
      const out = [];
      for (const m of body) {
        const r = await handleMessage(auth, m);
        if (r) out.push(r);
      }
      return out.length ? json(out) : new Response(null, { status: 202, headers: CORS_HEADERS });
    }

    const res = await handleMessage(auth, body);
    if (!res) return new Response(null, { status: 202, headers: CORS_HEADERS });
    return json(res);
  };
}
