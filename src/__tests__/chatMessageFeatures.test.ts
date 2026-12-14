import { describe, it, expect } from 'vitest';
import {
  extractFirstUrl,
  describeLink,
  getReplySnippet,
  computeReceipts,
  isReadByAll,
  getTickState,
  isNetworkError,
  getFileKind,
  toggleId,
  loadIds,
  formatMessagesForCopy,
} from '../components/chat/chatMessageFeatures';

const memoryStore = () => {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
};

describe('chat message features', () => {
  it('finds the first link and drops trailing punctuation', () => {
    expect(extractFirstUrl('lihat https://drive.google.com/drive/folders/abc123, ya')).toBe('https://drive.google.com/drive/folders/abc123');
    expect(extractFirstUrl('tanpa link')).toBeNull();
    expect(extractFirstUrl('javascript:alert(1)')).toBeNull();
    expect(extractFirstUrl('(https://example.com/x).')).toBe('https://example.com/x');
  });

  it('labels well-known links without fetching them', () => {
    expect(describeLink('https://drive.google.com/drive/folders/1ck')?.label).toBe('Folder Google Drive');
    expect(describeLink('https://docs.google.com/spreadsheets/d/1')?.label).toBe('Google Sheets');
    expect(describeLink('https://www.example.org/a/b')).toMatchObject({ host: 'example.org', label: 'example.org' });
    expect(describeLink('not a url')).toBeNull();
  });

  it('summarises messages for quotes and pinned bars', () => {
    expect(getReplySnippet({ content: 'halo', message_type: 'text', metadata: {}, deleted_at: null })).toBe('halo');
    expect(getReplySnippet({ content: '', message_type: 'attachment', metadata: { attachment: { attachmentType: 'image' } }, deleted_at: null })).toBe('📷 Foto');
    expect(getReplySnippet({ content: 'ini', message_type: 'attachment', metadata: { attachment: { attachmentType: 'pdf', name: 'a.pdf' } }, deleted_at: null })).toBe('📄 a.pdf · ini');
    expect(getReplySnippet({ content: 'x', message_type: 'text', metadata: {}, deleted_at: '2026-01-01' })).toBe('Pesan ini telah dihapus');
  });

  it('separates read, delivered-not-read and not-yet-received members', () => {
    const msg = { created_at: '2026-12-14T10:00:00Z', sender_id: 'me' };
    const members = [
      { user_id: 'me', last_read_at: '2026-12-14T11:00:00Z' },
      { user_id: 'a', last_read_at: '2026-12-14T10:05:00Z', last_delivered_at: '2026-12-14T10:05:00Z' },
      { user_id: 'b', last_read_at: '2026-12-14T09:00:00Z', last_delivered_at: '2026-12-14T10:01:00Z' },
      { user_id: 'c', last_read_at: null, last_delivered_at: null },
    ];
    const r = computeReceipts(msg, members);
    expect(r.readBy.map((m) => m.user_id)).toEqual(['a']);
    expect(r.deliveredTo.map((m) => m.user_id)).toEqual(['b']);
    expect(r.pending.map((m) => m.user_id)).toEqual(['c']);
    expect(isReadByAll(msg, members)).toBe(false);
    expect(isReadByAll(msg, [members[0], members[1]])).toBe(true);
    expect(isReadByAll(msg, [members[0]])).toBe(false); // nobody else in the chat
  });

  it('derives the WhatsApp tick: clock, one grey, two grey, two blue', () => {
    const base = { created_at: '2026-12-14T10:00:00Z', sender_id: 'me' };
    const other = (extra: object) => [{ user_id: 'me' }, { user_id: 'x', ...extra }];
    expect(getTickState({ ...base, _status: 'sending' }, other({}))).toBe('sending');
    expect(getTickState({ ...base, _status: 'failed' }, other({}))).toBe('failed');
    expect(getTickState(base, other({}))).toBe('sent');
    expect(getTickState(base, other({ last_delivered_at: '2026-12-14T10:00:05Z' }))).toBe('delivered');
    expect(getTickState(base, other({ last_delivered_at: '2026-12-14T10:00:05Z', last_read_at: '2026-12-14T10:01:00Z' }))).toBe('read');
    // a read stamp alone (older data without last_delivered_at) still counts as delivered + read
    expect(getTickState(base, other({ last_read_at: '2026-12-14T10:01:00Z' }))).toBe('read');
    // stamps from BEFORE the message was sent do not count
    expect(getTickState(base, other({ last_delivered_at: '2026-12-14T09:00:00Z', last_read_at: '2026-12-14T09:00:00Z' }))).toBe('sent');
    expect(getTickState(base, [{ user_id: 'me' }])).toBe('sent');
  });

  it('group chat: two grey ticks need every member, blue needs every member to have read', () => {
    const base = { created_at: '2026-12-14T10:00:00Z', sender_id: 'me' };
    const delivered = { last_delivered_at: '2026-12-14T10:00:05Z' };
    const read = { ...delivered, last_read_at: '2026-12-14T10:01:00Z' };
    expect(getTickState(base, [{ user_id: 'a', ...delivered }, { user_id: 'b' }])).toBe('sent');
    expect(getTickState(base, [{ user_id: 'a', ...delivered }, { user_id: 'b', ...delivered }])).toBe('delivered');
    expect(getTickState(base, [{ user_id: 'a', ...read }, { user_id: 'b', ...delivered }])).toBe('delivered');
    expect(getTickState(base, [{ user_id: 'a', ...read }, { user_id: 'b', ...read }])).toBe('read');
  });

  it('recognises connection problems so the message waits instead of failing', () => {
    expect(isNetworkError(new TypeError('Failed to fetch'))).toBe(true);
    expect(isNetworkError({ status: 0, message: 'x' })).toBe(true);
    expect(isNetworkError(new Error('NetworkError when attempting to fetch resource'))).toBe(true);
    expect(isNetworkError(new Error('File type .exe is not allowed'))).toBe(false);
  });

  it('gives Microsoft Office formats their own kind', () => {
    expect(getFileKind('Laporan.DOCX').kind).toBe('word');
    expect(getFileKind('data.xlsm').kind).toBe('excel');
    expect(getFileKind('deck.pptx')).toEqual({ kind: 'powerpoint', ext: 'PPTX' });
    expect(getFileKind('lama.ppt').kind).toBe('powerpoint');
    expect(getFileKind('a.pdf').kind).toBe('pdf');
    expect(getFileKind('arsip.zip').kind).toBe('archive');
    expect(getFileKind('noext')).toEqual({ kind: 'other', ext: 'FILE' });
  });

  it('toggles stars and pins in storage and ignores corrupt data', () => {
    const store = memoryStore();
    expect(toggleId('k', 'm1', store)).toEqual(['m1']);
    expect(toggleId('k', 'm2', store)).toEqual(['m1', 'm2']);
    expect(toggleId('k', 'm1', store)).toEqual(['m2']);
    expect(loadIds('k', store)).toEqual(['m2']);
    store.setItem('bad', '{not json');
    expect(loadIds('bad', store)).toEqual([]);
  });

  it('formats several messages oldest first for copying', () => {
    const text = formatMessagesForCopy([
      { content: 'kedua', created_at: '2026-12-14T10:02:00Z', message_type: 'text', metadata: {}, deleted_at: null, _sender: 'B' },
      { content: 'pertama', created_at: '2026-12-14T10:01:00Z', message_type: 'text', metadata: {}, deleted_at: null, _sender: 'A' },
    ]);
    const lines = text.split('\n');
    expect(lines[0]).toContain('A: pertama');
    expect(lines[1]).toContain('B: kedua');
  });
});
