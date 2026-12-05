import type { ChatChannel, ChatChannelMember } from '../services/chatService';

export interface ChatProfileSummary {
  id?: string | null;
  full_name?: string | null;
  email?: string | null;
  avatar_url?: string | null;
}

const INVALID_DISPLAY_NAMES = new Set(['unknown user', 'unknown', 'user', 'someone', '']);

/**
 * Extracts the cleanest non-placeholder display name from a user profile object.
 */
export function extractNameFromProfile(profile?: ChatProfileSummary | null): string | null {
  if (!profile) return null;
  const rawName = typeof profile.full_name === 'string' ? profile.full_name.trim() : '';
  if (rawName && !INVALID_DISPLAY_NAMES.has(rawName.toLowerCase())) {
    return rawName;
  }

  const email = typeof profile.email === 'string' ? profile.email.trim() : '';
  if (email.includes('@')) {
    const localPart = email.split('@')[0]?.trim();
    if (localPart) return localPart;
  }
  return null;
}

function stripOwnNameFromDmTitle(
  channelName: string | undefined | null,
  currentUser?: ChatProfileSummary | null
): string | null {
  const title = (channelName || '').trim();
  if (!title.includes(' & ')) return title || null;

  const parts = title.split(' & ').map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) return title;

  const myFull = (currentUser?.full_name || '').trim().toLowerCase();
  const myFirst = myFull ? myFull.split(/\s+/)[0] : '';
  const myEmailLocal = (currentUser?.email || '').split('@')[0]?.trim().toLowerCase() || '';

  const candidates = new Set([myFull, myFirst, myEmailLocal].filter(Boolean));
  const otherPart = parts.find((p) => !candidates.has(p.toLowerCase()));
  return otherPart || parts[0];
}

/**
 * Resolves the display title for a private DM channel to the conversation partner's name.
 */
export function resolvePrivateChannelPartnerName(
  channel: Pick<ChatChannel, 'name' | 'channel_type' | 'metadata'> | null | undefined,
  currentUser?: ChatProfileSummary | null,
  knownProfiles: ChatProfileSummary[] = []
): string {
  if (!channel) return '';
  if (channel.channel_type !== 'private') return channel.name;

  const dmUserIds = Array.isArray(channel.metadata?.dm_user_ids)
    ? (channel.metadata.dm_user_ids as string[])
    : [];
  const dmPartnerId =
    (typeof channel.metadata?.dm_partner_id === 'string' ? channel.metadata.dm_partner_id : null) ||
    dmUserIds.find((id) => id && id !== currentUser?.id) ||
    null;

  if (dmPartnerId) {
    const partnerProfile = knownProfiles.find((p) => p.id === dmPartnerId);
    const partnerName = extractNameFromProfile(partnerProfile);
    if (partnerName) return partnerName;
  }

  return stripOwnNameFromDmTitle(channel.name, currentUser) || channel.name || 'Direct Message';
}

interface ResolveSenderParams {
  sender?: ChatProfileSummary | null;
  senderId?: string | null;
  channel?: Pick<ChatChannel, 'name' | 'channel_type' | 'metadata'> | null;
  currentUser?: ChatProfileSummary | null;
  knownProfiles?: ChatProfileSummary[];
  channelMembers?: ChatChannelMember[];
}

/**
 * Resolves a message sender's name across joined sender data, channel members,
 * workspace directory, current user profile, and DM channel title metadata.
 */
export function resolveChatSenderName({
  sender,
  senderId,
  channel,
  currentUser,
  knownProfiles = [],
  channelMembers = [],
}: ResolveSenderParams): string {
  const direct = extractNameFromProfile(sender);
  if (direct) return direct;

  if (senderId) {
    const memberMatch = channelMembers.find((m) => m.user_id === senderId)?.profiles;
    const memberName = extractNameFromProfile(memberMatch);
    if (memberName) return memberName;

    const dirMatch = knownProfiles.find((p) => p.id === senderId);
    const dirName = extractNameFromProfile(dirMatch);
    if (dirName) return dirName;

    if (currentUser?.id && currentUser.id === senderId) {
      const selfName = extractNameFromProfile(currentUser);
      if (selfName) return selfName;
    }
  }

  if (channel?.channel_type === 'private' && (!currentUser?.id || senderId !== currentUser.id)) {
    const dmPartner = resolvePrivateChannelPartnerName(channel, currentUser, knownProfiles);
    if (dmPartner && !INVALID_DISPLAY_NAMES.has(dmPartner.toLowerCase())) {
      return dmPartner;
    }
  }

  return 'Teammate';
}

/**
 * Finds all workspace profiles explicitly mentioned via `@name` or `@emailPrefix`.
 */
export function extractChatMentionTargets<T extends ChatProfileSummary>(
  content: string,
  senderId: string | undefined | null,
  profiles: T[]
): T[] {
  if (!content || !content.includes('@') || !profiles.length) return [];

  const contentLower = content.toLowerCase();
  const seenIds = new Set<string>();
  const matched: T[] = [];

  for (const profile of profiles) {
    const id = profile.id || undefined;
    if (!id || id === senderId || seenIds.has(id)) continue;

    const fullNameLower = profile.full_name ? profile.full_name.trim().toLowerCase() : '';
    const firstNameLower = fullNameLower ? fullNameLower.split(/\s+/)[0] : '';
    const emailPrefixLower = profile.email ? profile.email.split('@')[0]?.trim().toLowerCase() : '';

    const matchesFullName = Boolean(fullNameLower && contentLower.includes(`@${fullNameLower}`));
    const matchesFirstName = Boolean(
      firstNameLower &&
        (contentLower.includes(`@${firstNameLower} `) ||
          contentLower.endsWith(`@${firstNameLower}`) ||
          contentLower.includes(`@${firstNameLower},`) ||
          contentLower.includes(`@${firstNameLower}.`))
    );
    const matchesEmail = Boolean(emailPrefixLower && contentLower.includes(`@${emailPrefixLower}`));

    if (matchesFullName || matchesFirstName || matchesEmail) {
      seenIds.add(id);
      matched.push(profile);
    }
  }

  return matched;
}
