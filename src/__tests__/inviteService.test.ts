import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockDeleteResult = vi.fn();
const mockGetSession = vi.fn();
const mockFetch = vi.fn();

vi.stubGlobal('fetch', mockFetch);

vi.mock('../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      getSession: () => mockGetSession(),
    },
    from: () => ({
      delete: () => ({
        eq: () => ({
          select: (...args: unknown[]) => mockDeleteResult(...args),
        }),
      }),
    }),
  },
}));

vi.mock('../lib/runtimeConfig', () => ({
  getPublicAppOrigin: () => 'https://media.jtrends.web.id',
}));

describe('inviteService.deleteInviteLink', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: 'test-jwt-token' } },
    });
  });

  it('succeeds immediately when Supabase RLS deletes the row directly', async () => {
    mockDeleteResult.mockResolvedValueOnce({
      data: [{ id: 'invite-1' }],
      error: null,
    });

    const { inviteService } = await import('../services/inviteService');
    await expect(inviteService.deleteInviteLink('invite-1')).resolves.toBeUndefined();
    expect(mockDeleteResult).toHaveBeenCalledWith('id');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('falls back to /api/invite-manage.php when Supabase RLS silently removes 0 rows', async () => {
    mockDeleteResult.mockResolvedValueOnce({
      data: [],
      error: null,
    });
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true, deleted_id: 'invite-2' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const { inviteService } = await import('../services/inviteService');
    await expect(inviteService.deleteInviteLink('invite-2')).resolves.toBeUndefined();
    expect(mockFetch).toHaveBeenCalledWith(
      'https://media.jtrends.web.id/api/invite-manage.php',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer test-jwt-token',
        }),
        body: JSON.stringify({
          action: 'delete_invite',
          invite_id: 'invite-2',
        }),
      })
    );
  });

  it('throws when both Supabase RLS and PHP fallback fail to delete the invite', async () => {
    mockDeleteResult.mockResolvedValueOnce({
      data: [],
      error: null,
    });
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Insufficient permissions to delete invite links' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const { inviteService } = await import('../services/inviteService');
    await expect(inviteService.deleteInviteLink('invite-3')).rejects.toThrow(
      'Insufficient permissions to delete invite links'
    );
  });

  it('delegates workspaceAdminService.deleteInviteLink to inviteService', async () => {
    mockDeleteResult.mockResolvedValueOnce({
      data: [{ id: 'invite-4' }],
      error: null,
    });

    const { workspaceAdminService } = await import('../services/workspaceAdminService');
    await expect(workspaceAdminService.deleteInviteLink('invite-4')).resolves.toBe(true);
    expect(mockDeleteResult).toHaveBeenCalledWith('id');
  });
});
