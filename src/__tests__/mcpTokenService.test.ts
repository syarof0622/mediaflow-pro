import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  generateMcpToken,
  sha256Hex,
  getMcpTokenStatus,
  buildMcpClientConfigs,
  MCP_TOKEN_PATTERN,
  resolveMcpServerUrl,
  type McpAccessToken,
} from '../services/mcpTokenService';

const base: McpAccessToken = {
  id: 't1', name: 'x', token_prefix: 'mfp_abcdefgh', scope: 'read',
  created_at: '2026-01-01T00:00:00Z', expires_at: null, last_used_at: null, revoked_at: null,
};

describe('mcpTokenService', () => {
  it('generates unique tokens in the format the MCP server accepts', () => {
    const a = generateMcpToken();
    const b = generateMcpToken();
    expect(a).toMatch(MCP_TOKEN_PATTERN);
    expect(b).toMatch(MCP_TOKEN_PATTERN);
    expect(a).not.toBe(b);
    // Same regex as supabase/functions/mcp/server.ts
    const server = readFileSync(resolve(__dirname, '../../supabase/functions/mcp/server.ts'), 'utf8');
    expect(server).toContain('const TOKEN_RE = /^mfp_[A-Za-z0-9_-]{43}$/;');
  });

  it('hashes with SHA-256 hex, matching the DB check constraint', async () => {
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(await sha256Hex(generateMcpToken())).toMatch(/^[0-9a-f]{64}$/);
  });

  it('reports token status', () => {
    expect(getMcpTokenStatus(base)).toBe('active');
    expect(getMcpTokenStatus({ ...base, revoked_at: '2026-01-02T00:00:00Z' })).toBe('revoked');
    expect(getMcpTokenStatus({ ...base, expires_at: '2026-01-02T00:00:00Z' }, Date.parse('2026-02-01'))).toBe('expired');
    expect(getMcpTokenStatus({ ...base, expires_at: '2026-03-02T00:00:00Z' }, Date.parse('2026-02-01'))).toBe('active');
  });

  it('builds client configs with the bearer header', () => {
    const token = generateMcpToken();
    const c = buildMcpClientConfigs('https://p.supabase.co/functions/v1/mcp', token);
    expect(c.claudeCode).toContain(`--header "Authorization: Bearer ${token}"`);
    const json = JSON.parse(c.jsonConfig);
    expect(json.mcpServers.mediaflow.args).toContain('https://p.supabase.co/functions/v1/mcp');
    expect(json.mcpServers.mediaflow.args).toContain(`Authorization:Bearer ${token}`);
  });

  it('migration 061 stores only hashes and keeps RLS on', () => {
    const sql = readFileSync(resolve(__dirname, '../../supabase/migrations/061_mcp_access_tokens.sql'), 'utf8');
    expect(sql).toMatch(/ENABLE ROW LEVEL SECURITY/);
    expect(sql).toMatch(/token_hash\s+text NOT NULL UNIQUE/);
    expect(sql).not.toMatch(/\btoken\s+text\b/);
    expect(sql).toMatch(/GRANT UPDATE \(name, revoked_at\)/);
  });

  it('prefers the own-domain URL only when the proxy answers like the MCP server', async () => {
    const ok = (async () => new Response(null, { status: 204 })) as unknown as typeof fetch;
    const spa = (async () => new Response('<html></html>', { status: 200 })) as unknown as typeof fetch;
    const down = (async () => { throw new Error('offline'); }) as unknown as typeof fetch;
    expect(await resolveMcpServerUrl('https://media.example.com', ok)).toBe('https://media.example.com/mcp');
    // before nginx is configured the SPA fallback answers 200 -> keep the direct URL
    expect(await resolveMcpServerUrl('https://media.example.com', spa)).not.toBe('https://media.example.com/mcp');
    expect(await resolveMcpServerUrl('https://media.example.com', down)).not.toBe('https://media.example.com/mcp');
    expect(await resolveMcpServerUrl('http://localhost:5173', ok)).not.toContain('localhost');
  });
});
