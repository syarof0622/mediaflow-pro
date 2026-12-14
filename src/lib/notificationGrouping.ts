/**
 * WhatsApp-style inbox: unread chat notifications of the same conversation collapse into ONE entry that shows
 * the latest message and how many messages are waiting (instead of "Pesan baru dari X" repeated per message).
 */
export interface GroupableNotification {
  id: string;
  type?: string;
  entity_type?: string;
  entity_id?: string;
  read_at?: string | null;
  created_at?: string;
  message_count?: number | null;
}

export type GroupedNotification<T extends GroupableNotification> = T & {
  /** Number of messages this entry stands for (>= 1). */
  count: number;
  /** Every notification id folded into this entry, so one click can mark them all as read. */
  groupedIds: string[];
};

const CHAT_TYPES = new Set(['direct_message', 'chat_mention', 'chat_reply']);

export function isGroupableChatNotification(n: GroupableNotification): boolean {
  return n.entity_type === 'chat_channel' && Boolean(n.entity_id) && !n.read_at && CHAT_TYPES.has(n.type || '');
}

const time = (iso?: string) => (iso ? new Date(iso).getTime() || 0 : 0);

export function groupChatNotifications<T extends GroupableNotification>(items: T[]): Array<GroupedNotification<T>> {
  const result: Array<GroupedNotification<T>> = [];
  const byKey = new Map<string, GroupedNotification<T>>();

  for (const item of items) {
    const rows = Math.max(1, Number(item.message_count) || 1);
    if (!isGroupableChatNotification(item)) {
      result.push({ ...item, count: rows, groupedIds: [item.id] });
      continue;
    }
    const key = `${item.entity_id}:${item.type}`;
    const existing = byKey.get(key);
    if (!existing) {
      const entry = { ...item, count: rows, groupedIds: [item.id] };
      byKey.set(key, entry);
      result.push(entry);
      continue;
    }
    existing.count += rows;
    existing.groupedIds.push(item.id);
    // The newest row supplies the preview text and the time.
    if (time(item.created_at) > time(existing.created_at)) {
      const { count, groupedIds } = existing;
      const index = result.indexOf(existing);
      const merged = { ...item, count, groupedIds };
      result[index] = merged;
      byKey.set(key, merged);
    }
  }
  return result;
}
