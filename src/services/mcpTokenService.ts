import { supabase, isSupabaseConfigured, getSupabaseUrl } from '../lib/supabase';

/**
 * Personal access tokens for the MediaFlow MCP server (supabase/functions/mcp).
 * The plain token is generated in the browser, shown once, and only its
 * SHA-256 hash is stored (table mcp_access_tokens, migration 061).
 */

export type McpTokenScope = 'read' | 'write';

export interface McpAccessToken {
  id: string;
  name: string;
  token_prefix: string;
  scope: McpTokenScope;
  created_at: string;
  expires_at: string | null;
  last_used_at: string | null;
  revoked_at: string | null;
}

export const MCP_TOKEN_PATTERN = /^mfp_[A-Za-z0-9_-]{43}$/;

/** Direct URL of the Edge Function. Always works. */
export function getMcpServerUrl(): string {
  const base = getSupabaseUrl();
  return base ? `${base}/functions/v1/mcp` : '';
}

/**
 * Preferred URL: the app's own domain (<origin>/mcp, proxied by nginx to the Edge Function).
 * Used only when that proxy answers like the MCP server does (CORS preflight -> 204); otherwise,
 * for example before nginx is configured, the direct Supabase URL is returned.
 */
export async function resolveMcpServerUrl(
  origin: string = typeof window !== 'undefined' ? window.location.origin : '',
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const direct = getMcpServerUrl();
  if (!origin || !/^https:\/\//.test(origin)) return direct;
  try {
    const res = await fetchImpl(`${origin}/mcp`, { method: 'OPTIONS', cache: 'no-store' });
    if (res.status === 204) return `${origin}/mcp`;
  } catch {
    // proxy not reachable: fall back to the direct URL
  }
  return direct;
}

function base64Url(bytes: Uint8Array): string {
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** 32 random bytes -> "mfp_" + 43 base64url characters. */
export function generateMcpToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return `mfp_${base64Url(bytes)}`;
}

export async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function getMcpTokenStatus(token: McpAccessToken, now = Date.now()): 'active' | 'revoked' | 'expired' {
  if (token.revoked_at) return 'revoked';
  if (token.expires_at && new Date(token.expires_at).getTime() <= now) return 'expired';
  return 'active';
}

export function buildMcpClientConfigs(serverUrl: string, token: string) {
  const header = `Authorization: Bearer ${token}`;
  return {
    claudeCode: `claude mcp add --transport http mediaflow ${serverUrl} --header "${header}"`,
    jsonConfig: JSON.stringify(
      {
        mcpServers: {
          mediaflow: {
            command: 'npx',
            args: ['-y', 'mcp-remote', serverUrl, '--header', `Authorization:Bearer ${token}`],
          },
        },
      },
      null,
      2,
    ),
  };
}

const COLUMNS = 'id, name, token_prefix, scope, created_at, expires_at, last_used_at, revoked_at';

export const mcpTokenService = {
  async list(): Promise<McpAccessToken[]> {
    if (!isSupabaseConfigured || !supabase) return [];
    const { data, error } = await supabase
      .from('mcp_access_tokens')
      .select(COLUMNS)
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) throw error;
    return (data || []) as McpAccessToken[];
  },

  /** Creates a token and returns the plain value. It cannot be retrieved again. */
  async create(input: { name: string; scope: McpTokenScope; expiresInDays: number | null }): Promise<{ token: string; record: McpAccessToken }> {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase is not configured');
    const name = input.name.trim();
    if (!name || name.length > 80) throw new Error('Token name must be 1-80 characters');
    if (input.scope !== 'read' && input.scope !== 'write') throw new Error('Invalid scope');
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) throw new Error('Not signed in');

    const token = generateMcpToken();
    const expires_at = input.expiresInDays
      ? new Date(Date.now() + input.expiresInDays * 86400000).toISOString()
      : null;
    const { data, error } = await supabase
      .from('mcp_access_tokens')
      .insert({
        user_id: auth.user.id,
        name,
        scope: input.scope,
        token_prefix: token.slice(0, 12),
        token_hash: await sha256Hex(token),
        expires_at,
      })
      .select(COLUMNS)
      .single();
    if (error) throw error;
    return { token, record: data as McpAccessToken };
  },

  async revoke(id: string): Promise<void> {
    if (!isSupabaseConfigured || !supabase) return;
    const { error } = await supabase
      .from('mcp_access_tokens')
      .update({ revoked_at: new Date().toISOString() })
      .eq('id', id);
    if (error) throw error;
  },

  async remove(id: string): Promise<void> {
    if (!isSupabaseConfigured || !supabase) return;
    const { error } = await supabase.from('mcp_access_tokens').delete().eq('id', id);
    if (error) throw error;
  },
};
