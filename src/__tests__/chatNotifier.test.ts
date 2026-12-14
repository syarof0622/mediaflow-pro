import { describe, expect, it } from 'vitest';
import { buildChatPreview, mentionsUser, shouldNotifyChat } from '../lib/chatNotifier';

describe('chat notifier rules', () => {
  it('notifies direct chats, but groups only on mention/reply, and never muted chats', () => {
    expect(shouldNotifyChat({ channelType: 'private', mentionsMe: false })).toBe(true);
    expect(shouldNotifyChat({ channelType: 'workspace', mentionsMe: false })).toBe(false);
    expect(shouldNotifyChat({ channelType: 'workspace', mentionsMe: true })).toBe(true);
    expect(shouldNotifyChat({ channelType: 'team', mentionsMe: false, isReplyToMe: true })).toBe(true);
    expect(shouldNotifyChat({ channelType: 'private', mentionsMe: true, muted: true })).toBe(false);
  });

  it('detects @mentions by name, first name and @all', () => {
    expect(mentionsUser('halo @Syarofuddin Ahmad cek ya', 'Syarofuddin Ahmad')).toBe(true);
    expect(mentionsUser('halo @syarofuddin', 'Syarofuddin Ahmad')).toBe(true);
    expect(mentionsUser('@all rapat jam 3', 'Budi')).toBe(true);
    expect(mentionsUser('halo budi', 'Budi')).toBe(false);
    expect(mentionsUser('email a@budi.com', 'Budi')).toBe(false);
  });

  it('builds a one-line preview for text and attachments', () => {
    expect(buildChatPreview({ content: 'tes' })).toBe('tes');
    expect(buildChatPreview({ content: '', messageType: 'attachment', attachmentType: 'image' })).toBe('📷 Foto');
    expect(buildChatPreview({ content: 'lihat', messageType: 'attachment', attachmentName: 'a.pptx' })).toBe('📄 a.pptx · lihat');
    expect(buildChatPreview({ content: 'x'.repeat(300) }).length).toBe(120);
    expect(buildChatPreview({ content: '' })).toBe('Pesan baru');
  });
});
