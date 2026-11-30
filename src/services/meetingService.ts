import { supabase, isSupabaseConfigured } from '../lib/supabase';

export interface Meeting {
  id: string;
  workspace_id: string;
  campaign_id?: string | null;
  media_program_id?: string | null;
  task_id?: string | null;
  channel_id?: string | null;
  created_by?: string | null;
  title: string;
  description?: string;
  agenda?: string;
  start_time: string;
  end_time: string;
  timezone: string;
  meeting_url?: string;
  location?: string;
  status: 'scheduled' | 'completed' | 'cancelled';
  created_at: string;
  updated_at: string;
  participants?: MeetingParticipant[];
}

export interface MeetingParticipant {
  id: string;
  workspace_id: string;
  meeting_id: string;
  user_id: string;
  response_status: 'pending' | 'accepted' | 'declined' | 'tentative';
  created_at: string;
  updated_at: string;
  profile?: {
    id: string;
    full_name: string;
    email: string;
    avatar_url: string;
  };
}

export const meetingService = {
  listMeetings: async (workspaceId: string): Promise<Meeting[]> => {
    if (!isSupabaseConfigured || !supabase) return [];
    
    const { data, error } = await supabase
      .from('meetings')
      .select('*')
      .eq('workspace_id', workspaceId)
      .order('start_time', { ascending: true });

    if (error) {
      console.error('Error listing meetings:', error);
      throw error;
    }
    return data || [];
  },

  listMeetingsByContext: async (contextType: string, contextId: string): Promise<Meeting[]> => {
    if (!isSupabaseConfigured || !supabase) return [];

    let query = supabase.from('meetings').select('*');

    if (contextType === 'campaign') {
      query = query.eq('campaign_id', contextId);
    } else if (contextType === 'media_program') {
      query = query.eq('media_program_id', contextId);
    } else if (contextType === 'task') {
      query = query.eq('task_id', contextId);
    } else if (contextType === 'workspace') {
      query = query.eq('channel_id', contextId); // general/workspace channel id
    } else {
      return [];
    }

    const { data, error } = await query.order('start_time', { ascending: true });

    if (error) {
      console.error(`Error listing meetings by context (${contextType}:${contextId}):`, error);
      throw error;
    }
    return data || [];
  },

  getMeeting: async (meetingId: string): Promise<Meeting | null> => {
    if (!isSupabaseConfigured || !supabase) return null;

    const { data: meeting, error: meetingError } = await supabase
      .from('meetings')
      .select('*')
      .eq('id', meetingId)
      .maybeSingle();

    if (meetingError) {
      console.error('Error fetching meeting:', meetingError);
      throw meetingError;
    }

    if (!meeting) return null;

    // Fetch participants with profiles
    const { data: participants, error: partError } = await supabase
      .from('meeting_participants')
      .select('*, profile:user_id(id, full_name, email, avatar_url)')
      .eq('meeting_id', meetingId);

    if (partError) {
      console.error('Error fetching meeting participants:', partError);
      throw partError;
    }

    return {
      ...meeting,
      participants: (participants || []).map((p: any) => ({
        ...p,
        profile: p.profile
      }))
    };
  },

  createMeeting: async (payload: Partial<Meeting>): Promise<Meeting> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase is not configured');

    const { data: { user } } = await supabase.auth.getUser();

    const insertPayload = {
      ...payload,
      created_by: user?.id,
      status: payload.status || 'scheduled'
    };

    const { data, error } = await supabase
      .from('meetings')
      .insert([insertPayload])
      .select()
      .single();

    if (error) {
      console.error('Error creating meeting:', error);
      throw error;
    }

    // Automatically add creator as an accepted participant
    if (data && user?.id) {
      const { error: participantError } = await supabase.from('meeting_participants').insert([{
        workspace_id: data.workspace_id,
        meeting_id: data.id,
        user_id: user.id,
        response_status: 'accepted'
      }]);
      if (participantError) {
        await supabase.from('meetings').delete().eq('id', data.id);
        throw participantError;
      }
    }

    return data;
  },

  updateMeeting: async (meetingId: string, updates: Partial<Meeting>): Promise<Meeting> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase is not configured');

    const { data, error } = await supabase
      .from('meetings')
      .update({
        ...updates,
        updated_at: new Date().toISOString()
      })
      .eq('id', meetingId)
      .select()
      .single();

    if (error) {
      console.error('Error updating meeting:', error);
      throw error;
    }
    return data;
  },

  cancelMeeting: async (meetingId: string): Promise<Meeting> => {
    return meetingService.updateMeeting(meetingId, { status: 'cancelled' });
  },

  addMeetingParticipant: async (meetingId: string, userId: string): Promise<MeetingParticipant> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase is not configured');

    // Get meeting info to fetch workspace_id
    const { data: meeting } = await supabase
      .from('meetings')
      .select('workspace_id')
      .eq('id', meetingId)
      .single();

    const { data, error } = await supabase
      .from('meeting_participants')
      .insert([{
        workspace_id: meeting?.workspace_id,
        meeting_id: meetingId,
        user_id: userId,
        response_status: 'pending'
      }])
      .select()
      .single();

    if (error) {
      console.error('Error adding meeting participant:', error);
      throw error;
    }
    return data;
  },

  removeMeetingParticipant: async (meetingId: string, userId: string): Promise<void> => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase is not configured');

    const { error } = await supabase
      .from('meeting_participants')
      .delete()
      .eq('meeting_id', meetingId)
      .eq('user_id', userId);

    if (error) {
      console.error('Error removing meeting participant:', error);
      throw error;
    }
  },

  updateParticipantResponse: async (meetingId: string, responseStatus: string): Promise<void> => {
    if (!isSupabaseConfigured || !supabase) return;

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    // Check if participant row exists first (upsert behavior)
    const { data: existing } = await supabase
      .from('meeting_participants')
      .select('id')
      .eq('meeting_id', meetingId)
      .eq('user_id', user.id)
      .maybeSingle();

    if (existing) {
      const { error } = await supabase
        .from('meeting_participants')
        .update({
          response_status: responseStatus,
          updated_at: new Date().toISOString()
        })
        .eq('meeting_id', meetingId)
        .eq('user_id', user.id);

      if (error) {
        console.error('Error updating participant response:', error);
        throw error;
      }
    } else {
      // Fetch meeting to get workspace_id
      const { data: meeting } = await supabase
        .from('meetings')
        .select('workspace_id')
        .eq('id', meetingId)
        .single();

      const { error } = await supabase
        .from('meeting_participants')
        .insert([{
          workspace_id: meeting?.workspace_id,
          meeting_id: meetingId,
          user_id: user.id,
          response_status: responseStatus
        }]);

      if (error) {
        console.error('Error inserting participant response:', error);
        throw error;
      }
    }
  },

  createMeetingNotifications: async (meetingId: string): Promise<void> => {
    if (!isSupabaseConfigured || !supabase) return;

    // Fetch meeting details
    const { data: meeting } = await supabase
      .from('meetings')
      .select('title, workspace_id, created_by')
      .eq('id', meetingId)
      .single();

    if (!meeting) return;

    // Fetch participants
    const { data: participants } = await supabase
      .from('meeting_participants')
      .select('user_id')
      .eq('meeting_id', meetingId);

    if (!participants) return;

    // Create a meeting_scheduled notification for each participant except the creator
    for (const p of participants) {
      if (p.user_id === meeting.created_by) continue;

      await supabase.from('notifications').insert([{
        workspace_id: meeting.workspace_id,
        user_id: p.user_id,
        type: 'meeting_scheduled',
        title: 'Meeting scheduled',
        body: `"${meeting.title}" has been scheduled.`,
        entity_type: 'meeting',
        entity_id: meetingId
      }]);
    }
  }
};
