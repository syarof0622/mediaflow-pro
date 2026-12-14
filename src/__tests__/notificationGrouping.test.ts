import { describe, expect, it } from 'vitest';
import { groupChatNotifications } from '../lib/notificationGrouping';

const chat = (id: string, channel: string, minute: number, extra: Record<string, unknown> = {}) => ({
  id,
  type: 'direct_message',
  entity_type: 'chat_channel',
  entity_id: channel,
  read_at: null,
  body: `pesan ${id}`,
  created_at: new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString(),
  ...extra,
});

describe('groupChatNotifications', () => {
  it('collapses unread messages of one conversation into a single entry with the newest preview', () => {
    const grouped = groupChatNotifications([chat('a', 'c1', 3), chat('b', 'c1', 5), chat('c', 'c1', 4)]);
    expect(grouped).toHaveLength(1);
    expect(grouped[0].id).toBe('b');
    expect(grouped[0].count).toBe(3);
    expect(grouped[0].groupedIds.sort()).toEqual(['a', 'b', 'c']);
  });

  it('keeps separate conversations and non-chat notifications apart', () => {
    const grouped = groupChatNotifications([
      chat('a', 'c1', 1),
      chat('b', 'c2', 2),
      { id: 't', type: 'task_assigned', entity_type: 'task', entity_id: 'x', read_at: null, created_at: '2026-01-01T00:00:00Z' },
    ]);
    expect(grouped.map((g) => g.id)).toEqual(['a', 'b', 't']);
    expect(grouped.every((g) => g.count === 1)).toBe(true);
  });

  it('does not fold already-read notifications and sums the server-side message_count', () => {
    const grouped = groupChatNotifications([
      chat('a', 'c1', 1, { message_count: 4 }),
      chat('b', 'c1', 2, { message_count: 2 }),
      chat('r', 'c1', 0, { read_at: '2026-01-01T00:10:00Z' }),
    ]);
    expect(grouped).toHaveLength(2);
    expect(grouped.find((g) => g.id === 'b')?.count).toBe(6);
    expect(grouped.find((g) => g.id === 'r')?.count).toBe(1);
  });
});
