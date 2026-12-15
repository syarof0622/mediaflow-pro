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
  return n.entity_type === 'chat_channel' && Boolean(n.entity_id) && CHAT_TYPES.has(n.type || '');
}

const time = (iso?: string) => (iso ? new Date(iso).getTime() || 0 : 0);

/**
 * One entry per conversation, read or unread. The entry carries the newest message as preview and time. It is
 * "unread" while any folded notification is unread, and `count` only counts messages still waiting (1 once
 * everything is read), so history from the same person never piles up as repeated rows.
 */
export function groupChatNotifications<T extends GroupableNotification>(items: T[]): Array<GroupedNotification<T>> {
  const result: Array<GroupedNotification<T>> = [];
  const buckets = new Map<string, T[]>();

  for (const item of items) {
    if (!isGroupableChatNotification(item)) {
      result.push({ ...item, count: Math.max(1, Number(item.message_count) || 1), groupedIds: [item.id] });
      continue;
    }
    const key = `${item.entity_id}:${item.type}`;
    const bucket = buckets.get(key);
    if (bucket) bucket.push(item);
    else buckets.set(key, [item]);
  }

  for (const bucket of buckets.values()) {
    const newest = bucket.reduce((best, cur) => (time(cur.created_at) > time(best.created_at) ? cur : best), bucket[0]);
    const unread = bucket.filter((b) => !b.read_at);
    const waiting = unread.reduce((sum, b) => sum + Math.max(1, Number(b.message_count) || 1), 0);
    result.push({
      ...newest,
      read_at: unread.length ? null : newest.read_at,
      count: unread.length ? waiting : 1,
      groupedIds: (unread.length ? unread : bucket).map((b) => b.id),
    });
  }
  return result;
}
