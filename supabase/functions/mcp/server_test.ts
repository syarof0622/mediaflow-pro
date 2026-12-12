// Protocol/auth tests for the MCP server with a fake SQL client.
// Run: deno test supabase/functions/mcp/server_test.ts
// deno-lint-ignore-file no-explicit-any
import { createMcpHandler, sha256Hex, SERVER_INFO } from './server.ts';

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error('Assertion failed: ' + msg);
}

const READ_TOKEN = 'mfp_' + 'r'.repeat(43);
const WRITE_TOKEN = 'mfp_' + 'w'.repeat(43);
const REVOKED_TOKEN = 'mfp_' + 'x'.repeat(43);
const USER = '11111111-1111-4111-8111-111111111111';

interface Call { text: string; values: unknown[] }

async function makeFakeSql() {
  const hashes: Record<string, any> = {
    [await sha256Hex(READ_TOKEN)]: { id: 'tok-r', user_id: USER, scope: 'read', expires_at: null, revoked_at: null, last_used_at: null },
    [await sha256Hex(WRITE_TOKEN)]: { id: 'tok-w', user_id: USER, scope: 'write', expires_at: null, revoked_at: null, last_used_at: new Date() },
    [await sha256Hex(REVOKED_TOKEN)]: { id: 'tok-x', user_id: USER, scope: 'write', expires_at: null, revoked_at: new Date(), last_used_at: null },
  };
  const calls: Call[] = [];
  const begins: string[] = [];
  const respond = (text: string, values: unknown[]): any[] => {
    calls.push({ text, values });
    if (text.includes('FROM public.mcp_access_tokens WHERE token_hash')) {
      const row = hashes[values[0] as string];
      return row ? [row] : [];
    }
    if (text.includes('FROM workspace_members wm')) return [{ id: 'ws1', name: 'Demo', role: 'owner' }];
    if (text.includes('SELECT id, workspace_id FROM campaigns')) return [{ id: values[0], workspace_id: 'ws1' }];
    if (text.includes('INSERT INTO content_tasks')) return [{ id: 'new-task', workspace_id: 'ws1', title: 'x' }];
    return [];
  };
  const tag = (strings: TemplateStringsArray | Record<string, unknown>, ...values: unknown[]): any => {
    if (!Array.isArray(strings)) return { __row: strings };
    return Promise.resolve(respond((strings as TemplateStringsArray).join('$'), values));
  };
  const sql: any = tag;
  sql.json = (v: unknown) => v;
  sql.unsafe = (text: string, values: unknown[] = []) => Promise.resolve(respond(text, values));
  sql.begin = async (mode: string, fn: (tx: any) => Promise<unknown>) => {
    begins.push(mode);
    return await fn(sql);
  };
  return { sql, calls, begins };
}

async function rpc(handler: (r: Request) => Promise<Response>, token: string | null, body: unknown) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await handler(new Request('http://x/mcp', { method: 'POST', headers, body: JSON.stringify(body) }));
  const text = await res.text();
  return { status: res.status, headers: res.headers, body: text ? JSON.parse(text) : null };
}

Deno.test('rejects missing, malformed, unknown and revoked tokens', async () => {
  const { sql } = await makeFakeSql();
  const h = createMcpHandler({ sql, log: () => {} });
  const ping = { jsonrpc: '2.0', id: 1, method: 'ping' };
  for (const t of [null, 'abc', 'mfp_' + 'z'.repeat(43), REVOKED_TOKEN]) {
    const r = await rpc(h, t, ping);
    assert(r.status === 401, `status 401 for ${t}`);
    assert(r.headers.get('www-authenticate')?.startsWith('Bearer'), 'www-authenticate header');
  }
});

Deno.test('initialize negotiates protocol version', async () => {
  const { sql } = await makeFakeSql();
  const h = createMcpHandler({ sql, log: () => {} });
  const r = await rpc(h, READ_TOKEN, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
  assert(r.status === 200, 'status 200');
  assert(r.body.result.protocolVersion === '2025-03-26', 'echo supported version');
  assert(r.body.result.serverInfo.name === SERVER_INFO.name, 'server info');
  const r2 = await rpc(h, READ_TOKEN, { jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '1999-01-01' } });
  assert(r2.body.result.protocolVersion === '2025-06-18', 'fallback to latest');
});

Deno.test('notifications get 202 and GET gets 405', async () => {
  const { sql } = await makeFakeSql();
  const h = createMcpHandler({ sql, log: () => {} });
  const r = await rpc(h, READ_TOKEN, { jsonrpc: '2.0', method: 'notifications/initialized' });
  assert(r.status === 202, 'notification 202');
  const g = await h(new Request('http://x/mcp', { method: 'GET', headers: { authorization: `Bearer ${READ_TOKEN}` } }));
  assert(g.status === 405, 'GET 405');
  const o = await h(new Request('http://x/mcp', { method: 'OPTIONS' }));
  assert(o.status === 204 && o.headers.get('access-control-allow-origin') === '*', 'CORS preflight');
});

Deno.test('read tokens only see and run read tools', async () => {
  const { sql, begins } = await makeFakeSql();
  const h = createMcpHandler({ sql, log: () => {} });
  const list = await rpc(h, READ_TOKEN, { jsonrpc: '2.0', id: 1, method: 'tools/list' });
  const names = list.body.result.tools.map((t: any) => t.name);
  assert(names.includes('list_tasks') && !names.includes('create_task'), 'read tools only');
  assert(list.body.result.tools.every((t: any) => t.annotations.readOnlyHint === true), 'readOnlyHint');

  const denied = await rpc(h, READ_TOKEN, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'create_task', arguments: { campaign_id: USER, title: 'x' } } });
  assert(denied.body.result.isError === true, 'write tool denied for read token');
  assert(begins.length === 0, 'no transaction opened for denied call');

  const ok = await rpc(h, READ_TOKEN, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'list_workspaces', arguments: {} } });
  assert(!ok.body.result.isError, 'read tool succeeds');
  assert(JSON.parse(ok.body.result.content[0].text).items[0].name === 'Demo', 'result payload');
  assert(begins[0] === 'read only', 'read tools run in read-only transaction');
});

Deno.test('tool calls switch to the user role before querying', async () => {
  const { sql, calls } = await makeFakeSql();
  const h = createMcpHandler({ sql, log: () => {} });
  await rpc(h, WRITE_TOKEN, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'list_workspaces', arguments: {} } });
  const iClaims = calls.findIndex((c) => c.text.includes("set_config('request.jwt.claims'"));
  const iRole = calls.findIndex((c) => c.text === 'SET LOCAL ROLE authenticated');
  const iQuery = calls.findIndex((c) => c.text.includes('FROM workspace_members wm'));
  assert(iClaims >= 0 && iRole > iClaims && iQuery > iRole, 'claims, then role, then query');
  assert(JSON.parse(calls[iClaims].values[0] as string).sub === USER, 'claims carry the token owner');
});

Deno.test('write tool validates input and writes with creator = token owner', async () => {
  const { sql, calls, begins } = await makeFakeSql();
  const h = createMcpHandler({ sql, log: () => {} });
  const bad = await rpc(h, WRITE_TOKEN, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'create_task', arguments: { campaign_id: 'nope', title: 'x' } } });
  assert(bad.body.result.isError && /UUID/.test(bad.body.result.content[0].text), 'uuid validation');
  const badStatus = await rpc(h, WRITE_TOKEN, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'create_task', arguments: { campaign_id: USER, title: 'x', status: 'Done' } } });
  assert(badStatus.body.result.isError && /status must be one of/.test(badStatus.body.result.content[0].text), 'status validation');
  const ok = await rpc(h, WRITE_TOKEN, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'create_task', arguments: { campaign_id: USER, title: ' Post Reel ', status: 'draft' } } });
  assert(!ok.body.result.isError, 'create ok: ' + JSON.stringify(ok.body));
  const insert = calls.find((c) => c.text.includes('INSERT INTO content_tasks'))!;
  const row = (insert.values[0] as any).__row;
  assert(row.creator_id === USER && row.title === 'Post Reel' && row.status === 'Draft' && row.workspace_id === 'ws1', 'insert row');
  assert(begins.includes('read write'), 'write transaction');
  await new Promise((r) => setTimeout(r, 0));
  assert(calls.some((c) => c.text.includes('INSERT INTO public.activity_logs')), 'audit log written');
});

Deno.test('unknown method and tool return JSON-RPC errors; rate limit applies', async () => {
  const { sql } = await makeFakeSql();
  let t = 0;
  const h = createMcpHandler({ sql, log: () => {}, now: () => t });
  const m = await rpc(h, READ_TOKEN, { jsonrpc: '2.0', id: 1, method: 'foo/bar' });
  assert(m.body.error.code === -32601, 'method not found');
  const u = await rpc(h, READ_TOKEN, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'drop_db' } });
  assert(u.body.error.code === -32602, 'unknown tool');
  let last = 0;
  for (let i = 0; i < 125; i++) last = (await rpc(h, READ_TOKEN, { jsonrpc: '2.0', id: i, method: 'ping' })).status;
  assert(last === 429, 'rate limited');
  t = 61_000;
  assert((await rpc(h, READ_TOKEN, { jsonrpc: '2.0', id: 1, method: 'ping' })).status === 200, 'window resets');
});
