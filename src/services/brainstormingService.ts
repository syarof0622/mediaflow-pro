import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { cachedQuery, invalidateQueryCachePrefix } from '../lib/queryCache';
import { BrainstormingBoard } from '../types/brainstorming';

// Exclude heavy canvas `nodes` and `edges` JSONB payloads when listing boards;
// `getBoard` / `getSharedBoard` fetches the full canvas on demand.
const BOARD_LIST_COLUMNS = `
  id,workspace_id,name,description,is_public,created_by,created_at,updated_at,
  _creator:profiles!brainstorming_boards_created_by_fkey(id, full_name, avatar_url)
`;
const BOARD_LIST_COLUMNS_BASE =
  'id,workspace_id,name,description,created_by,created_at,updated_at';

export const brainstormingService = {
  async listBoards(workspaceId: string): Promise<BrainstormingBoard[]> {
    if (!isSupabaseConfigured) return [];

    return cachedQuery(`boards:${workspaceId}`, async () => {
      const { data, error } = await supabase
        .from('brainstorming_boards')
        .select(BOARD_LIST_COLUMNS)
        .eq('workspace_id', workspaceId)
        .order('updated_at', { ascending: false })
        .limit(100);

      if (!error && data) {
        return data as unknown as BrainstormingBoard[];
      }

      // Fallback when migration 055 (is_public) or creator FK join isn't available
      const fallback = await supabase
        .from('brainstorming_boards')
        .select(BOARD_LIST_COLUMNS_BASE)
        .eq('workspace_id', workspaceId)
        .order('updated_at', { ascending: false })
        .limit(100);

      if (fallback.error) throw fallback.error;
      return (fallback.data || []) as unknown as BrainstormingBoard[];
    }, 45_000);
  },

  async getBoard(boardId: string): Promise<BrainstormingBoard> {
    const { data, error } = await supabase
      .from('brainstorming_boards')
      .select(`
        *,
        _creator:profiles!brainstorming_boards_created_by_fkey(id, full_name, avatar_url)
      `)
      .eq('id', boardId)
      .single();

    if (!error && data) return data;

    // Fallback without profile foreign-key join in case cross-user profile RLS restricts join
    const { data: plainBoard, error: plainErr } = await supabase
      .from('brainstorming_boards')
      .select('*')
      .eq('id', boardId)
      .single();

    if (plainErr) throw plainErr;
    return plainBoard;
  },

  async getSharedBoard(boardId: string): Promise<{
    access: 'member' | 'public' | 'denied';
    share_mode: 'teams' | 'public';
    board: BrainstormingBoard | null;
    error?: string;
  }> {
    if (!isSupabaseConfigured) {
      return { access: 'denied', share_mode: 'teams', board: null, error: 'Supabase not configured' };
    }

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.access_token) {
        headers.Authorization = `Bearer ${session.access_token}`;
      }
    } catch {
      // Proceed unauthenticated for public share resolution
    }

    try {
      const res = await fetch('/api/brainstorm-share.php', {
        method: 'POST',
        headers,
        body: JSON.stringify({ action: 'get', board_id: boardId }),
      });
      const contentType = res.headers.get('content-type') || '';
      const raw = await res.text();
      if (!/^\s*</.test(raw) && contentType.includes('json') && raw) {
        const parsed = JSON.parse(raw);
        if (res.ok && parsed?.board) {
          return {
            access: parsed.access === 'member' ? 'member' : 'public',
            share_mode: parsed.share_mode === 'public' ? 'public' : 'teams',
            board: parsed.board as BrainstormingBoard,
          };
        }
        return {
          access: 'denied',
          share_mode: parsed?.share_mode === 'public' ? 'public' : 'teams',
          board: null,
          error: parsed?.error || 'Access denied',
        };
      }
    } catch {
      // Fallback to direct Supabase query when backend share endpoint is unreachable
    }

    try {
      const board = await this.getBoard(boardId);
      return {
        access: 'member',
        share_mode: board.is_public ? 'public' : 'teams',
        board,
      };
    } catch (err: any) {
      return {
        access: 'denied',
        share_mode: 'teams',
        board: null,
        error: err?.message || 'Board tidak ditemukan atau memerlukan akses Teams.',
      };
    }
  },

  async setShareMode(boardId: string, shareMode: 'teams' | 'public'): Promise<'teams' | 'public'> {
    if (!isSupabaseConfigured) return shareMode;

    const { data: { session } } = await supabase.auth.getSession();
    if (session?.access_token) {
      const res = await fetch('/api/brainstorm-share.php', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ action: 'set_mode', board_id: boardId, share_mode: shareMode }),
      });
      const contentType = res.headers.get('content-type') || '';
      const raw = await res.text();
      if (!/^\s*</.test(raw) && contentType.includes('json') && raw) {
        const parsed = JSON.parse(raw);
        if (!res.ok) {
          throw new Error(parsed?.error || `HTTP ${res.status}`);
        }
        return parsed?.share_mode === 'public' ? 'public' : 'teams';
      }
    }

    // Direct Supabase fallback if PHP endpoint is not active in local dev
    await this.updateBoard(boardId, { is_public: shareMode === 'public' } as any);
    return shareMode;
  },

  async createBoard(payload: Partial<BrainstormingBoard>): Promise<BrainstormingBoard> {
    const { data, error } = await supabase
      .from('brainstorming_boards')
      .insert(payload)
      .select()
      .single();

    if (error) throw error;
    invalidateQueryCachePrefix('boards:');
    return data;
  },

  async updateBoard(boardId: string, updates: Partial<BrainstormingBoard>): Promise<void> {
    const { error } = await supabase
      .from('brainstorming_boards')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('id', boardId);

    if (error) throw error;
    invalidateQueryCachePrefix('boards:');
  },

  async deleteBoard(boardId: string): Promise<void> {
    // 1. Fetch board to get nodes (and imageUrls) to delete associated files
    const { data: board } = await supabase
      .from('brainstorming_boards')
      .select('nodes, workspace_id')
      .eq('id', boardId)
      .single();

    if (board && Array.isArray(board.nodes)) {
      const imageUrls = board.nodes
        .map((n: any) => n.data?.imageUrl)
        .filter(Boolean);

      // Extract paths from URLs
      const pathsToDelete: string[] = [];
      const cpanelUrlsToDelete: string[] = [];
      
      imageUrls.forEach((url: string) => {
        // e.g. https://.../storage/v1/object/public/media-assets/WORKSPACE_ID/assets/filename.jpg
        const match = url.match(/media-assets\/(.+)$/);
        if (match && match[1]) {
          pathsToDelete.push(match[1]);
        } else {
          cpanelUrlsToDelete.push(url);
        }
      });

      if (pathsToDelete.length > 0) {
        // We gracefully handle storage errors, board should still be deleted
        const { error: storageError } = await supabase.storage.from('media-assets').remove(pathsToDelete);
        if (storageError) console.error('Failed to delete board images:', storageError);
      }
      
      if (cpanelUrlsToDelete.length > 0) {
        const { storageService: storage } = await import('./storageService');
        {
          for (const url of cpanelUrlsToDelete) {
             await storage.deleteFile(url, board.workspace_id);
          }
        }
      }
    }

    // 2. Delete the actual board
    const { error } = await supabase
      .from('brainstorming_boards')
      .delete()
      .eq('id', boardId);

    if (error) throw error;
    invalidateQueryCachePrefix('boards:');
  }
};
