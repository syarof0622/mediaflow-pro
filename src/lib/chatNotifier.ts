/**
 * Browser/desktop notifications and sound for incoming chat messages (WhatsApp Web style):
 * the app marks messages as delivered the moment they arrive, and, when you are not looking at that chat,
 * tells you about them with a sound and (tab in the background) a system notification.
 */

export interface IncomingChatInfo {
  channelType?: string | null;
  muted?: boolean;
  content?: string | null;
  messageType?: string | null;
  attachmentName?: string | null;
  attachmentType?: string | null;
  isReplyToMe?: boolean;
}

/** Direct/private chats always notify; groups only when you are @mentioned or replied to; muted chats never. */
export function shouldNotifyChat(
  info: Pick<IncomingChatInfo, 'channelType' | 'muted' | 'isReplyToMe'> & { mentionsMe: boolean },
): boolean {
  if (info.muted) return false;
  if (info.channelType === 'private') return true;
  return info.mentionsMe || Boolean(info.isReplyToMe);
}

/** True when the text @mentions the user (by full name, first name or @all). */
export function mentionsUser(content: string | null | undefined, fullName?: string | null): boolean {
  const text = (content || '').toLowerCase();
  if (!text.includes('@')) return false;
  if (/(^|\s)@(all|everyone|semua)\b/.test(text)) return true;
  const name = (fullName || '').trim().toLowerCase();
  if (!name) return false;
  const escape = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const first = name.split(/\s+/)[0];
  // "@" must start a word, so an e-mail address such as a@budi.com is not a mention.
  const full = new RegExp(`(^|\\s)@${escape(name)}(?![\\w])`);
  const firstOnly = new RegExp(`(^|\\s)@${escape(first)}(?![\\w])`);
  return full.test(text) || (first.length >= 2 && firstOnly.test(text));
}

/** One-line preview for the notification body. */
export function buildChatPreview(info: Pick<IncomingChatInfo, 'content' | 'messageType' | 'attachmentName' | 'attachmentType'>): string {
  const text = (info.content || '').trim();
  let preview = text;
  if (info.messageType === 'attachment') {
    const label =
      info.attachmentType === 'image' ? '📷 Foto'
      : info.attachmentType === 'video' ? '🎥 Video'
      : info.attachmentType === 'audio' ? '🎵 Audio'
      : `📄 ${info.attachmentName || 'Dokumen'}`;
    preview = text ? `${label} · ${text}` : label;
  }
  if (!preview) preview = 'Pesan baru';
  return preview.length > 120 ? `${preview.slice(0, 117)}...` : preview;
}

export type ChatNotificationPermission = NotificationPermission | 'unsupported';

export function getChatNotificationPermission(): ChatNotificationPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

export async function requestChatNotificationPermission(): Promise<ChatNotificationPermission> {
  if (getChatNotificationPermission() === 'unsupported') return 'unsupported';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function showChatNotification(params: { title: string; body: string; tag: string; onOpen?: () => void }): void {
  if (getChatNotificationPermission() !== 'granted') return;
  try {
    // One notification per conversation: a newer message replaces the previous one instead of stacking.
    const n = new Notification(params.title, {
      body: params.body,
      tag: `chat-${params.tag}`,
      icon: '/favicon.ico',
      silent: true,
    });
    n.onclick = () => {
      window.focus();
      params.onOpen?.();
      n.close();
    };
  } catch {
    // Some mobile browsers only allow notifications through a service worker; the in-app toast still shows.
  }
}

let audioContext: AudioContext | null = null;

/** Short, soft two-note chime. Silently does nothing if the browser blocks audio before any interaction. */
export function playChatSound(): void {
  try {
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return;
    audioContext = audioContext || new Ctx();
    if (audioContext.state === 'suspended') void audioContext.resume();
    const ctx = audioContext;
    const start = ctx.currentTime;
    [880, 1175].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, start + i * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.12, start + i * 0.12 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + i * 0.12 + 0.18);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start + i * 0.12);
      osc.stop(start + i * 0.12 + 0.2);
    });
  } catch {
    // ignore
  }
}
