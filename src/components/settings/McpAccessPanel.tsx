import React, { useEffect, useState } from 'react';
import { Bot, Copy, CheckCircle2, Loader2, Plus, ShieldCheck, Trash2, Ban, KeyRound, X } from 'lucide-react';
import { showToast } from '../../lib/toast';
import { isSupabaseConfigured } from '../../lib/supabase';
import {
  mcpTokenService,
  getMcpServerUrl,
  resolveMcpServerUrl,
  getMcpTokenStatus,
  buildMcpClientConfigs,
  type McpAccessToken,
  type McpTokenScope,
} from '../../services/mcpTokenService';

const INPUT_CLASS = 'h-10 w-full rounded-[9px] border border-[#EAECEF] bg-white px-3 text-[13px] text-[#14151A] focus:border-[#7C6AF2] focus:outline-none dark:border-slate-700 dark:bg-slate-800/50 dark:text-white transition-colors';
const LABEL_CLASS = 'block text-[12px] font-semibold text-[#14151A] dark:text-slate-300 mb-1.5';
const BTN_CLASS = 'inline-flex items-center justify-center gap-2 h-9 px-4 bg-[#18181B] hover:bg-[#27272A] text-white rounded-[8px] font-semibold text-[12.5px] transition-colors disabled:opacity-50 cursor-pointer';
const GHOST_BTN = 'inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[7px] border border-[#EAECEF] dark:border-slate-700 text-[12px] font-semibold text-[#14151A] dark:text-slate-200 hover:bg-[#F4F5F7] dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer';

const EXPIRY_OPTIONS: Array<{ label: string; days: number | null }> = [
  { label: '30 hari', days: 30 },
  { label: '90 hari', days: 90 },
  { label: '1 tahun', days: 365 },
  { label: 'Tanpa kedaluwarsa', days: null },
];

function formatDate(v: string | null): string {
  if (!v) return '—';
  return new Date(v).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

function CopyBlock({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      showToast.error('Gagal menyalin ke clipboard');
    }
  };
  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <span className="text-[11.5px] font-semibold text-[#666D7C] dark:text-slate-400">{label}</span>
        <button type="button" onClick={copy} className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#7C6AF2] hover:underline cursor-pointer">
          {copied ? <CheckCircle2 size={12} /> : <Copy size={12} />} {copied ? 'Tersalin' : 'Salin'}
        </button>
      </div>
      <pre className="text-[11.5px] leading-relaxed whitespace-pre-wrap break-all rounded-[8px] bg-[#F7F7F8] dark:bg-slate-950 border border-[#EAECEF] dark:border-slate-800 p-2.5 font-mono text-[#14151A] dark:text-slate-200">{value}</pre>
    </div>
  );
}

export function McpAccessPanel() {
  const [tokens, setTokens] = useState<McpAccessToken[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [scope, setScope] = useState<McpTokenScope>('read');
  const [expiryIndex, setExpiryIndex] = useState(1);
  const [creating, setCreating] = useState(false);
  const [newToken, setNewToken] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [serverUrl, setServerUrl] = useState(getMcpServerUrl());

  useEffect(() => {
    let cancelled = false;
    resolveMcpServerUrl().then((url) => {
      if (!cancelled && url) setServerUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const load = async () => {
    setLoading(true);
    try {
      setTokens(await mcpTokenService.list());
      setLoadError(null);
    } catch (err: any) {
      setLoadError(err?.message || 'Gagal memuat token');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isSupabaseConfigured) load();
    else setLoading(false);
  }, []);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const { token } = await mcpTokenService.create({ name, scope, expiresInDays: EXPIRY_OPTIONS[expiryIndex].days });
      setNewToken(token);
      setShowForm(false);
      setName('');
      setScope('read');
      await load();
    } catch (err: any) {
      showToast.error(err?.message || 'Gagal membuat token');
    } finally {
      setCreating(false);
    }
  };

  const revoke = async (t: McpAccessToken) => {
    if (!window.confirm(`Cabut token "${t.name}"? Aplikasi AI yang memakainya akan langsung kehilangan akses.`)) return;
    setBusyId(t.id);
    try {
      await mcpTokenService.revoke(t.id);
      showToast.success('Token dicabut');
      await load();
    } catch (err: any) {
      showToast.error(err?.message || 'Gagal mencabut token');
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (t: McpAccessToken) => {
    if (!window.confirm(`Hapus token "${t.name}" dari daftar?`)) return;
    setBusyId(t.id);
    try {
      await mcpTokenService.remove(t.id);
      await load();
    } catch (err: any) {
      showToast.error(err?.message || 'Gagal menghapus token');
    } finally {
      setBusyId(null);
    }
  };

  if (!isSupabaseConfigured) return null;

  const configs = newToken && serverUrl ? buildMcpClientConfigs(serverUrl, newToken) : null;

  return (
    <div className="rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4" data-testid="mcp-access-panel">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0 bg-[#F5F3FF] text-[#6D28D9]">
            <Bot size={18} />
          </div>
          <div className="min-w-0">
            <h3 className="text-[14px] font-bold text-[#14151A] dark:text-white">MCP Server (Claude, ChatGPT, Cursor, dll.)</h3>
            <p className="text-[12.5px] text-[#666D7C] dark:text-slate-400 mt-0.5">
              Hubungkan asisten AI favoritmu ke workspace ini. AI hanya bisa melihat dan mengubah data yang memang bisa kamu akses.
              Tidak ada tool untuk menghapus data.
            </p>
          </div>
        </div>
        {!showForm && (
          <button type="button" className={BTN_CLASS} onClick={() => { setShowForm(true); setNewToken(null); }}>
            <Plus size={14} /> Buat token
          </button>
        )}
      </div>

      {serverUrl && <CopyBlock label="URL server MCP" value={serverUrl} />}

      {showForm && (
        <form onSubmit={create} className="rounded-[10px] border border-[#EAECEF] dark:border-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-bold text-[#14151A] dark:text-white">Token baru</span>
            <button type="button" onClick={() => setShowForm(false)} className="text-[#666D7C] hover:text-[#14151A] cursor-pointer" aria-label="Tutup"><X size={16} /></button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={LABEL_CLASS} htmlFor="mcp-token-name">Nama</label>
              <input id="mcp-token-name" className={INPUT_CLASS} value={name} maxLength={80} required placeholder="mis. Claude Desktop laptop" onChange={(e) => setName(e.target.value)} />
            </div>
            <div>
              <label className={LABEL_CLASS} htmlFor="mcp-token-scope">Akses</label>
              <select id="mcp-token-scope" className={INPUT_CLASS} value={scope} onChange={(e) => setScope(e.target.value as McpTokenScope)}>
                <option value="read">Baca saja</option>
                <option value="write">Baca & tulis (buat/ubah task, komentar)</option>
              </select>
            </div>
            <div>
              <label className={LABEL_CLASS} htmlFor="mcp-token-expiry">Kedaluwarsa</label>
              <select id="mcp-token-expiry" className={INPUT_CLASS} value={expiryIndex} onChange={(e) => setExpiryIndex(Number(e.target.value))}>
                {EXPIRY_OPTIONS.map((o, i) => <option key={o.label} value={i}>{o.label}</option>)}
              </select>
            </div>
          </div>
          <div className="flex justify-end">
            <button type="submit" className={BTN_CLASS} disabled={creating || !name.trim()}>
              {creating ? <Loader2 size={14} className="animate-spin" /> : <KeyRound size={14} />} Buat token
            </button>
          </div>
        </form>
      )}

      {newToken && configs && (
        <div className="rounded-[10px] border border-[#FDE68A] bg-[#FFFBEB] dark:bg-amber-950/20 dark:border-amber-900/50 p-4 space-y-3" data-testid="mcp-new-token">
          <div className="flex items-start gap-2">
            <ShieldCheck size={16} className="text-[#B45309] mt-0.5 shrink-0" />
            <p className="text-[12.5px] text-[#92400E] dark:text-amber-200">
              Salin token ini sekarang. Token hanya ditampilkan sekali dan tidak bisa dilihat lagi. Perlakukan seperti password.
            </p>
          </div>
          <CopyBlock label="Token" value={newToken} />
          <CopyBlock label="Claude Code (terminal)" value={configs.claudeCode} />
          <CopyBlock label="Claude Desktop / Cursor (JSON config)" value={configs.jsonConfig} />
          <div className="flex justify-end">
            <button type="button" className={GHOST_BTN} onClick={() => setNewToken(null)}>Sudah disalin</button>
          </div>
        </div>
      )}

      <div>
        <div className="text-[12px] font-semibold text-[#666D7C] dark:text-slate-400 mb-2">Token kamu</div>
        {loading ? (
          <div className="flex items-center gap-2 text-[12.5px] text-[#666D7C]"><Loader2 size={14} className="animate-spin" /> Memuat…</div>
        ) : loadError ? (
          <div className="text-[12.5px] text-rose-600">{loadError}</div>
        ) : tokens.length === 0 ? (
          <div className="text-[12.5px] text-[#666D7C] dark:text-slate-400">Belum ada token.</div>
        ) : (
          <ul className="divide-y divide-[#EAECEF] dark:divide-slate-800 border border-[#EAECEF] dark:border-slate-800 rounded-[10px]">
            {tokens.map((t) => {
              const status = getMcpTokenStatus(t);
              return (
                <li key={t.id} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[13px] font-semibold text-[#14151A] dark:text-white truncate">{t.name}</span>
                      <span className="text-[10.5px] font-bold uppercase rounded px-1.5 py-0.5 bg-[#F4F5F7] dark:bg-slate-800 text-[#14151A] dark:text-slate-200">
                        {t.scope === 'write' ? 'Baca & tulis' : 'Baca saja'}
                      </span>
                      {status !== 'active' && (
                        <span className="text-[10.5px] font-bold uppercase rounded px-1.5 py-0.5 bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
                          {status === 'revoked' ? 'Dicabut' : 'Kedaluwarsa'}
                        </span>
                      )}
                    </div>
                    <div className="text-[11.5px] text-[#666D7C] dark:text-slate-400 mt-0.5 font-mono">
                      {t.token_prefix}… · dibuat {formatDate(t.created_at)} · terakhir dipakai {formatDate(t.last_used_at)}
                      {t.expires_at ? ` · berlaku s.d. ${formatDate(t.expires_at)}` : ''}
                    </div>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    {status === 'active' ? (
                      <button type="button" className={GHOST_BTN} disabled={busyId === t.id} onClick={() => revoke(t)}>
                        <Ban size={13} /> Cabut
                      </button>
                    ) : (
                      <button type="button" className={GHOST_BTN} disabled={busyId === t.id} onClick={() => remove(t)}>
                        <Trash2 size={13} /> Hapus
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
