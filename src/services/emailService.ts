import { supabase, isSupabaseConfigured } from '../lib/supabase';

export interface SendEmailOptions {
  workspaceId: string;
  to: string;
  subject: string;
  templateType: 'test' | 'task_assigned' | 'alert';
  templateData: any;
}

export const emailService = {
  async sendEmail(options: SendEmailOptions): Promise<{ success: boolean; message?: string; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      console.warn('Email service: Supabase not configured');
      return { success: false, error: 'Supabase not configured' };
    }

    try {
      const { data, error } = await supabase.functions.invoke('send-email', {
        body: options
      });

      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || 'Unknown error from email function');

      return { success: true, message: data.message };
    } catch (err: any) {
      console.error('Failed to send email:', err);
      return { success: false, error: err.message || 'Failed to dispatch email' };
    }
  }
};
