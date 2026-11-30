import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { BrainstormingBoard } from '../types/brainstorming';

export const brainstormingService = {
  async listBoards(workspaceId: string): Promise<BrainstormingBoard[]> {
    if (!isSupabaseConfigured) return [];

    const { data, error } = await supabase
      .from('brainstorming_boards')
      .select(`
        *,
        _creator:profiles!brainstorming_boards_created_by_fkey(id, full_name, avatar_url)
      `)
      .eq('workspace_id', workspaceId)
      .order('updated_at', { ascending: false });

    if (error) throw error;
    return data || [];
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

    if (error) throw error;
    return data;
  },

  async createBoard(payload: Partial<BrainstormingBoard>): Promise<BrainstormingBoard> {
    const { data, error } = await supabase
      .from('brainstorming_boards')
      .insert(payload)
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  async updateBoard(boardId: string, updates: Partial<BrainstormingBoard>): Promise<void> {
    const { error } = await supabase
      .from('brainstorming_boards')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('id', boardId);

    if (error) throw error;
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
  }
};
