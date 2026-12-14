import type { ChatChannelMember, ChatMessage } from '../../services/chatService';

/** First http(s) link in a message, without trailing punctuation. */
export function extractFirstUrl(text: string | null | undefined): string | null {
  if (!text) return null;
  const match = text.match(/https?:\/\/[^\s<>"']+/i);
  if (!match) return null;
  const url = match[0].replace(/[.,;:!?)\]}]+$/, '');
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

export interface LinkDescription {
  url: string;
  host: string;
  /** Short human label for well-known services, otherwise the host. */
  label: string;
}

/** What a link card can say about a URL without fetching the page (no network, no CORS). */
export function describeLink(url: string): LinkDescription | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const host = parsed.hostname.replace(/^www\./, '');
  const path = parsed.pathname;
  let label = host;
  if (host === 'drive.google.com') {
    label = path.includes('/folders/') ? 'Folder Google Drive' : path.includes('/file/') ? 'File Google Drive' : 'Google Drive';
  } else if (host === 'docs.google.com') {
    label = path.includes('/document') ? 'Google Docs' : path.includes('/spreadsheets') ? 'Google Sheets' : path.includes('/presentation') ? 'Google Slides' : path.includes('/forms') ? 'Google Forms' : 'Google Docs';
  } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtu.be') {
    label = 'Video YouTube';
  } else if (host === 'instagram.com') {
    label = 'Instagram';
  } else if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) {
    label = 'TikTok';
  } else if (host === 'wa.me' || host === 'api.whatsapp.com') {
    label = 'WhatsApp';
  } else if (host === 'meet.google.com') {
    label = 'Google Meet';
  } else if (host === 'zoom.us' || host.endsWith('.zoom.us')) {
    label = 'Zoom';
  }
  return { url, host, label };
}

/** Short text for the quoted block of a reply and for pinned-message bars. */
export function getReplySnippet(msg: Pick<ChatMessage, 'content' | 'message_type' | 'metadata' | 'deleted_at'>): string {
  if (msg.deleted_at) return 'Pesan ini telah dihapus';
  const text = (msg.content || '').trim();
  const att = msg.metadata?.attachment;
  if (msg.message_type === 'attachment' && att) {
    const icon = att.attachmentType === 'image' ? '📷 Foto' : att.attachmentType === 'video' ? '🎥 Video' : att.attachmentType === 'audio' ? '🎵 Audio' : `📄 ${att.name || 'Dokumen'}`;
    return text ? `${icon} · ${text}` : icon;
  }
  return text || '…';
}

export type FileKind = 'word' | 'excel' | 'powerpoint' | 'pdf' | 'archive' | 'text' | 'other';

const WORD_EXT = new Set(['doc', 'docx', 'dot', 'dotx', 'docm', 'rtf', 'odt']);
const EXCEL_EXT = new Set(['xls', 'xlsx', 'xlsm', 'xlsb', 'xlt', 'xltx', 'csv', 'ods']);
const POWERPOINT_EXT = new Set(['ppt', 'pptx', 'pps', 'ppsx', 'pot', 'potx', 'pptm', 'odp']);
const ARCHIVE_EXT = new Set(['zip', 'rar', '7z', 'tar', 'gz']);

/** Kind and label of a document attachment from its file name (Microsoft Office formats get their own look). */
export function getFileKind(name?: string | null): { kind: FileKind; ext: string } {
  const ext = (name?.includes('.') ? name.split('.').pop() || '' : '').toLowerCase();
  const label = ext.toUpperCase().slice(0, 4) || 'FILE';
  if (WORD_EXT.has(ext)) return { kind: 'word', ext: label };
  if (EXCEL_EXT.has(ext)) return { kind: 'excel', ext: label };
  if (POWERPOINT_EXT.has(ext)) return { kind: 'powerpoint', ext: label };
  if (ext === 'pdf') return { kind: 'pdf', ext: label };
  if (ARCHIVE_EXT.has(ext)) return { kind: 'archive', ext: label };
  if (['txt', 'md', 'json', 'eml', 'msg'].includes(ext)) return { kind: 'text', ext: label };
  return { kind: 'other', ext: label };
}

/** Tailwind classes for the icon tile of each kind. */
export const FILE_KIND_TILE: Record<FileKind, string> = {
  word: 'bg-blue-50 border-blue-200 text-blue-600 dark:bg-blue-950/40 dark:border-blue-900/40 dark:text-blue-300',
  excel: 'bg-emerald-50 border-emerald-200 text-emerald-600 dark:bg-emerald-950/40 dark:border-emerald-900/40 dark:text-emerald-300',
  powerpoint: 'bg-orange-50 border-orange-200 text-orange-600 dark:bg-orange-950/40 dark:border-orange-900/40 dark:text-orange-300',
  pdf: 'bg-rose-50 border-rose-200 text-rose-600 dark:bg-rose-950/40 dark:border-rose-900/40 dark:text-rose-300',
  archive: 'bg-amber-50 border-amber-200 text-amber-600 dark:bg-amber-950/40 dark:border-amber-900/40 dark:text-amber-300',
  text: 'bg-slate-100 border-slate-200 text-slate-600 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300',
  other: 'bg-slate-100 border-slate-200 text-slate-600 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300',
};

export interface ReceiptMember {
  user_id: string;
  last_read_at?: string | null;
  last_delivered_at?: string | null;
  profiles?: { id?: string; full_name?: string | null; email?: string | null } | null;
}

const ts = (iso?: string | null) => (iso ? new Date(iso).getTime() || 0 : 0);

/**
 * Per-member state of a message, WhatsApp style:
 *  - read: the member opened the chat after the message was sent (last_read_at >= created_at)
 *  - delivered: their app received it (last_delivered_at >= created_at) but they have not opened it yet
 *  - pending: not received yet
 */
export function computeReceipts(
  msg: Pick<ChatMessage, 'created_at' | 'sender_id'>,
  members: Array<Pick<ChatChannelMember, 'user_id'> & ReceiptMember>,
): { readBy: ReceiptMember[]; deliveredTo: ReceiptMember[]; pending: ReceiptMember[] } {
  const sentAt = ts(msg.created_at);
  const readBy: ReceiptMember[] = [];
  const deliveredTo: ReceiptMember[] = [];
  const pending: ReceiptMember[] = [];
  for (const m of members) {
    if (!m.user_id || m.user_id === msg.sender_id) continue;
    if (ts(m.last_read_at) >= sentAt && ts(m.last_read_at) > 0) readBy.push(m);
    else if (ts(m.last_delivered_at) >= sentAt && ts(m.last_delivered_at) > 0) deliveredTo.push(m);
    else pending.push(m);
  }
  return { readBy, deliveredTo, pending };
}

/** True when every other member has read the message (blue ticks). */
export function isReadByAll(
  msg: Pick<ChatMessage, 'created_at' | 'sender_id'>,
  members: ReceiptMember[],
): boolean {
  const { readBy, deliveredTo, pending } = computeReceipts(msg, members);
  return readBy.length > 0 && deliveredTo.length === 0 && pending.length === 0;
}

/** True for errors caused by a missing connection (the message should wait and retry, not fail). */
export function isNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const anyErr = err as { status?: number; message?: string; name?: string } | null;
  if (anyErr && anyErr.status === 0) return true;
  const text = `${anyErr?.name || ''} ${anyErr?.message || (typeof err === 'string' ? err : '')}`;
  return /failed to fetch|networkerror|network request failed|network error|load failed|err_internet|timed? ?out|offline/i.test(text);
}

export type TickState = 'sending' | 'failed' | 'sent' | 'delivered' | 'read';

/**
 * Tick shown on your own message:
 *  clock = still sending / waiting for internet, one grey check = saved on the server,
 *  two grey checks = reached the other person's app, two blue checks = they read it.
 */
export function getTickState(
  msg: Pick<ChatMessage, 'created_at' | 'sender_id'> & { _status?: 'sending' | 'failed' },
  members: ReceiptMember[],
): TickState {
  if (msg._status === 'sending') return 'sending';
  if (msg._status === 'failed') return 'failed';
  const { readBy, deliveredTo, pending } = computeReceipts(msg, members);
  if (readBy.length + deliveredTo.length + pending.length === 0) return 'sent';
  if (pending.length > 0) return 'sent';
  return deliveredTo.length === 0 ? 'read' : 'delivered';
}

type KeyValueStore = Pick<Storage, 'getItem' | 'setItem'>;

function readIdList(store: KeyValueStore | undefined, key: string): string[] {
  try {
    const raw = store?.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function writeIdList(store: KeyValueStore | undefined, key: string, ids: string[]): void {
  try {
    store?.setItem(key, JSON.stringify(ids.slice(-500)));
  } catch {
    // storage full or blocked: the mark is only lost on reload
  }
}

const defaultStore = (): KeyValueStore | undefined => (typeof window !== 'undefined' ? window.localStorage : undefined);

export const starredKey = (userId: string) => `mfp:chat:starred:${userId}`;
export const pinnedKey = (userId: string, channelId: string) => `mfp:chat:pinned:${userId}:${channelId}`;

export function loadIds(key: string, store: KeyValueStore | undefined = defaultStore()): string[] {
  return readIdList(store, key);
}

export function toggleId(key: string, id: string, store: KeyValueStore | undefined = defaultStore()): string[] {
  const current = readIdList(store, key);
  const next = current.includes(id) ? current.filter((v) => v !== id) : [...current, id];
  writeIdList(store, key, next);
  return next;
}

export function setIds(key: string, ids: string[], store: KeyValueStore | undefined = defaultStore()): void {
  writeIdList(store, key, ids);
}

/** Plain-text version of several messages for "Copy" in select mode (oldest first). */
export function formatMessagesForCopy(
  msgs: Array<Pick<ChatMessage, 'content' | 'created_at' | 'message_type' | 'metadata' | 'deleted_at'> & { _sender?: string }>,
): string {
  return [...msgs]
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
    .map((m) => {
      const stamp = new Date(m.created_at).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
      return `[${stamp}] ${m._sender ? `${m._sender}: ` : ''}${getReplySnippet(m)}`;
    })
    .join('\n');
}
