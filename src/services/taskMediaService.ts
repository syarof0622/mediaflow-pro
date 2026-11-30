import { supabase, isSupabaseConfigured } from '../lib/supabase';

export interface TaskMediaLink {
  id: string;
  workspace_id: string;
  task_id: string;
  url: string;
  platform: string;
  title?: string;
  description?: string;
  embed_url?: string;
  thumbnail_url?: string;
  duration_seconds?: number;
  added_by?: string;
  created_at: string;
  updated_at: string;
  profiles?: {
    full_name: string;
    avatar_url: string;
  };
}

export interface TaskMediaComment {
  id: string;
  workspace_id: string;
  task_id: string;
  media_link_id: string;
  user_id?: string;
  comment_text: string;
  timestamp_seconds?: number;
  timestamp_label?: string;
  parent_comment_id?: string;
  status: 'open' | 'resolved';
  created_at: string;
  updated_at: string;
  profiles?: {
    full_name: string;
    avatar_url: string;
  };
}

export const taskMediaService = {
  async getMediaLinksForTask(taskId: string): Promise<TaskMediaLink[]> {
    if (!isSupabaseConfigured || !supabase) return [];
    
    const { data, error } = await supabase
      .from('task_media_links')
      .select(`
        *,
        profiles (full_name, avatar_url),
        task_media_comments (count)
      `)
      .eq('task_id', taskId)
      .order('created_at', { ascending: false });
      
    if (error) throw error;
    
    return (data || []).map((link: any) => {
      let count = 0;
      if (link.task_media_comments && link.task_media_comments[0]) {
        count = parseInt(link.task_media_comments[0].count) || 0;
      }
      const { task_media_comments, ...rest } = link;
      return {
        ...rest,
        comment_count: count
      };
    });
  },

  async updateMediaLink(id: string, updates: Partial<TaskMediaLink>): Promise<TaskMediaLink> {
    if (!isSupabaseConfigured || !supabase) {
      return { id, ...updates } as TaskMediaLink;
    }
    
    try {
      const { data, error } = await supabase
        .from('task_media_links')
        .update(updates)
        .eq('id', id)
        .select()
        .single();
        
      if (error) throw error;
      return data;
    } catch (err) {
      console.warn('Supabase updateMediaLink error, returning local update:', err);
      return { id, ...updates } as TaskMediaLink;
    }
  },

  async addMediaLink(link: Partial<TaskMediaLink>): Promise<TaskMediaLink> {
    const fallbackLink: TaskMediaLink = {
      id: `link-${Date.now()}`,
      workspace_id: link.workspace_id || '',
      task_id: link.task_id || '',
      url: link.url || '',
      platform: link.platform || 'generic',
      title: link.title || link.url || '',
      added_by: link.added_by,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    if (!isSupabaseConfigured || !supabase) {
      return fallbackLink;
    }
    
    try {
      const { data, error } = await supabase
        .from('task_media_links')
        .insert([link])
        .select()
        .single();
        
      if (error) throw error;
      return data;
    } catch (err) {
      console.warn('Supabase addMediaLink error, falling back to local object:', err);
      return fallbackLink;
    }
  },

  async deleteMediaLink(id: string): Promise<void> {
    if (!isSupabaseConfigured || !supabase) return;
    
    try {
      const { error } = await supabase
        .from('task_media_links')
        .delete()
        .eq('id', id);
        
      if (error) console.warn('Supabase deleteMediaLink error:', error);
    } catch (err) {
      console.warn('Supabase deleteMediaLink error:', err);
    }
  },

  async getCommentsForMediaLink(mediaLinkId: string): Promise<TaskMediaComment[]> {
    if (!isSupabaseConfigured || !supabase) return [];
    
    const { data, error } = await supabase
      .from('task_media_comments')
      .select(`
        *,
        profiles (full_name, avatar_url)
      `)
      .eq('media_link_id', mediaLinkId)
      .order('timestamp_seconds', { ascending: true }) // Sort by timestamp first
      .order('created_at', { ascending: true }); // Then by creation
      
    if (error) throw error;
    return data || [];
  },

  async addComment(comment: Partial<TaskMediaComment>): Promise<TaskMediaComment> {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');
    
    // Clean up undefined values
    const payload: any = { ...comment };
    Object.keys(payload).forEach(key => {
      if (payload[key] === undefined) {
        delete payload[key];
      }
    });
    
    const { data, error } = await supabase
      .from('task_media_comments')
      .insert([payload])
      .select()
      .single();
      
    if (error) {
      console.error('TaskMediaService addComment error:', error);
      throw error;
    }
    return data;
  },

  async updateCommentStatus(id: string, status: 'open' | 'resolved'): Promise<void> {
    if (!isSupabaseConfigured || !supabase) return;
    
    const { error } = await supabase
      .from('task_media_comments')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', id);
      
    if (error) throw error;
  },

  async deleteComment(id: string): Promise<void> {
    if (!isSupabaseConfigured || !supabase) return;
    
    const { error } = await supabase
      .from('task_media_comments')
      .delete()
      .eq('id', id);
      
    if (error) throw error;
  }
};
