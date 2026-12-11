import { describe, expect, it } from 'vitest';
import {
  extractChatMentionTargets,
  extractNameFromProfile,
  formatChannelWhatsAppTitle,
  formatWhatsAppTimestamp,
  getChannelSubtitle,
  resolveChatSenderName,
  resolvePrivateChannelPartnerName,
} from '../lib/chatDisplayHelpers';

describe('chatDisplayHelpers', () => {
  it('extractNameFromProfile ignores placeholder names and falls back to email prefix', () => {
    expect(extractNameFromProfile({ full_name: 'Syarofuddin Ahmad', email: 'syarof@example.com' })).toBe('Syarofuddin Ahmad');
    expect(extractNameFromProfile({ full_name: 'Unknown User', email: 'husain@example.com' })).toBe('husain');
    expect(extractNameFromProfile({ full_name: '', email: 'ali.team@example.com' })).toBe('ali.team');
    expect(extractNameFromProfile(null)).toBeNull();
  });

  it('resolvePrivateChannelPartnerName resolves DM partner from profiles or "A & B" channel title', () => {
    const channel = {
      name: 'Syarofuddin & Husain',
      channel_type: 'private' as const,
      metadata: {
        dm_user_ids: ['u-syarof', 'u-husain'],
        dm_partner_id: 'u-syarof',
      },
    };

    expect(
      resolvePrivateChannelPartnerName(channel, { id: 'u-husain', full_name: 'Husain Malik' }, [
        { id: 'u-syarof', full_name: 'Syarofuddin' },
      ])
    ).toBe('Syarofuddin');

    // Even when directory profiles are missing (e.g. RLS withheld), strips own name cleanly
    expect(resolvePrivateChannelPartnerName(channel, { id: 'u-husain', full_name: 'Husain' }, [])).toBe('Syarofuddin');
    expect(resolvePrivateChannelPartnerName(channel, { id: 'u-syarof', full_name: 'Syarofuddin' }, [])).toBe('Husain');
  });

  it('resolveChatSenderName avoids Unknown User when sender join is null', () => {
    const dmChannel = {
      name: 'Syarofuddin & Husain',
      channel_type: 'private' as const,
      metadata: {
        dm_user_ids: ['u-syarof', 'u-husain'],
        dm_partner_id: 'u-syarof',
      },
    };

    expect(
      resolveChatSenderName({
        sender: null,
        senderId: 'u-syarof',
        channel: dmChannel,
        currentUser: { id: 'u-husain', full_name: 'Husain' },
        knownProfiles: [],
        channelMembers: [],
      })
    ).toBe('Syarofuddin');

    expect(
      resolveChatSenderName({
        sender: null,
        senderId: 'u-team-2',
        channel: { name: 'general', channel_type: 'workspace', metadata: null },
        currentUser: { id: 'u-husain', full_name: 'Husain' },
        knownProfiles: [{ id: 'u-team-2', full_name: 'Rina Putri', email: 'rina@media.id' }],
        channelMembers: [],
      })
    ).toBe('Rina Putri');
  });

  it('extractChatMentionTargets matches @fullName, @firstName, and @email without duplicates', () => {
    const profiles = [
      { id: 'u-1', full_name: 'Syarofuddin', email: 'syarof@team.id' },
      { id: 'u-2', full_name: 'Husain Malik', email: 'husain@team.id' },
      { id: 'u-3', full_name: 'Rina', email: 'rina.design@team.id' },
    ];

    const targets = extractChatMentionTargets(
      'Halo @Syarofuddin, tolong cek bersama @rina.design dan @Syarofuddin',
      'u-2',
      profiles
    );

    expect(targets.map((t) => t.id)).toEqual(['u-1', 'u-3']);
  });

  it('formatChannelWhatsAppTitle and getChannelSubtitle produce clean WhatsApp labels without slugs', () => {
    expect(
      formatChannelWhatsAppTitle(
        {
          name: 'campaign-policy-socialization-campaign',
          channel_type: 'campaign',
          campaign_id: 'camp-1',
        },
        null,
        [],
        [{ id: 'camp-1', name: 'Policy Socialization Campaign' }]
      )
    ).toBe('Policy Socialization Campaign');

    expect(
      formatChannelWhatsAppTitle({
        name: 'campaign-event-documentation-week',
        channel_type: 'campaign',
      })
    ).toBe('Event Documentation Week');

    expect(
      getChannelSubtitle({
        channel_type: 'private',
        description: 'Direct message thread between u1 and u2',
      })
    ).toBe('Direct message');

    expect(formatWhatsAppTimestamp(new Date().toISOString())).toMatch(/^\d{2}:\d{2}$/);
  });
});
