import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { cachedQuery, invalidateQueryCachePrefix } from '../lib/queryCache';
import { getPublicAppOrigin } from '../lib/runtimeConfig';
import { emailService } from './emailService';

export const notificationService = {
  createNotification: async (payload: any): Promise<void> => {
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase
        .from('notifications')
        .insert([payload]);
      if (error) console.error("Could not create notification", error);
      invalidateQueryCachePrefix('notifications:');

      // Trigger Email Notification
      if (payload.workspace_id && payload.user_id && payload.type) {
        try {
          const { data: userProfile } = await supabase
            .from('profiles')
            .select('email')
            .eq('id', payload.user_id)
            .single();

          if (userProfile?.email) {
             let templateType: 'test' | 'task_assigned' | 'alert' = 'alert';
             if (payload.type === 'task_assigned') templateType = 'task_assigned';

             // Fire-and-forget email trigger
             emailService.sendEmail({
               workspaceId: payload.workspace_id,
               to: userProfile.email,
               subject: payload.title || 'New Notification from MediaFlow Pro',
               templateType,
               templateData: {
                 message: payload.body,
                 taskTitle: payload.title, // or extract from body if needed
                 actionUrl: `${getPublicAppOrigin()}/tasks/${payload.entity_id}`
               }
             }).catch(e => console.error('Silent email fail:', e));
          }
        } catch (e) {
          console.error("Failed to trigger email notification:", e);
        }
      }
    }
  },
  
  listNotifications: async (userId: string): Promise<any[]> => {
    if (isSupabaseConfigured && supabase) {
      return cachedQuery(`notifications:${userId}`, async () => {
        const { data, error } = await supabase.rpc('get_my_notifications');
        if (error) throw error;
        return data || [];
      }, 20_000);
    }
    return [];
  },
  
  listMyNotifications: async (userId: string): Promise<any[]> => {
    return notificationService.listNotifications(userId);
  },
  
  markAsRead: async (id: string): Promise<void> => {
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.rpc('mark_notification_read_rpc', { p_notification_id: id });
      if (error) throw error;
      invalidateQueryCachePrefix('notifications:');
      return;
    }
  },

  markNotificationAsRead: async (id: string): Promise<void> => {
    return notificationService.markAsRead(id);
  },

  deleteAllNotifications: async (userId: string): Promise<void> => {
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase
        .from('notifications')
        .delete()
        .eq('user_id', userId);
      if (error) throw error;
      invalidateQueryCachePrefix('notifications:');
    }
  }
};
