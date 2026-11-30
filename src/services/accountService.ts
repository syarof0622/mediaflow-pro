import { useDemoStore } from '../store/demoStore';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { useAppStore } from '../store/appStore';
import { useAuthStore } from '../store/authStore';
import { storageService } from './storageService';

export interface AccountDeletionImpact {
  ownedWorkspaces: Array<{ id: string; name: string }>;
  membershipCount: number;
  authoredTaskCount: number;
  createdCampaignCount: number;
}

export const accountService = {
  async getDeletionImpact(userId: string): Promise<AccountDeletionImpact> {
    if (!userId) {
      return {
        ownedWorkspaces: [],
        membershipCount: 0,
        authoredTaskCount: 0,
        createdCampaignCount: 0,
      };
    }

    if (isSupabaseConfigured && supabase) {
      const [
        { data: ownedWorkspaces, error: ownedError },
        { count: membershipCount, error: membershipError },
        { count: authoredTaskCount, error: authoredTaskError },
        { count: createdCampaignCount, error: createdCampaignError },
      ] = await Promise.all([
        supabase
          .from('workspaces')
          .select('id, name')
          .eq('owner_id', userId)
          .order('created_at', { ascending: false }),
        supabase
          .from('workspace_members')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', userId)
          .eq('status', 'active'),
        supabase
          .from('content_tasks')
          .select('id', { count: 'exact', head: true })
          .or(`assignee_id.eq.${userId},creator_id.eq.${userId},reviewer_id.eq.${userId}`),
        supabase
          .from('campaigns')
          .select('id', { count: 'exact', head: true })
          .eq('owner_id', userId),
      ]);

      if (ownedError) throw ownedError;
      if (membershipError) throw membershipError;
      if (authoredTaskError) throw authoredTaskError;
      if (createdCampaignError) throw createdCampaignError;

      return {
        ownedWorkspaces: ownedWorkspaces || [],
        membershipCount: membershipCount || 0,
        authoredTaskCount: authoredTaskCount || 0,
        createdCampaignCount: createdCampaignCount || 0,
      };
    }

    const state = useDemoStore.getState();
    const ownedWorkspaces = state.currentWorkspace?.owner_id === userId
      ? [{ id: state.currentWorkspace.id, name: state.currentWorkspace.name }]
      : [];

    return {
      ownedWorkspaces,
      membershipCount: ownedWorkspaces.length > 0 ? 1 : 0,
      authoredTaskCount: state.tasks.filter(task => task.creator_id === userId).length,
      createdCampaignCount: state.projects.filter(project => project.owner_id === userId).length,
    };
  },

  async deleteCurrentAccount(userId: string, avatarUrl?: string): Promise<void> {
    if (!userId) {
      throw new Error('Missing account identity.');
    }

    if (isSupabaseConfigured && supabase) {
      const { data: ownedWorkspaces, error: ownedError } = await supabase
        .from('workspaces')
        .select('id, name')
        .eq('owner_id', userId)
        .limit(1);

      if (ownedError) throw ownedError;
      if ((ownedWorkspaces || []).length > 0) {
        throw new Error('Transfer or delete the workspaces you own before deleting your account.');
      }

      if (avatarUrl && storageService.isCpanelFileUrl(avatarUrl)) {
        await storageService.deleteFromCpanel(avatarUrl).catch(() => false);
      }

      const { error } = await supabase.rpc('delete_current_account_data', {
        target_user_uuid: userId,
      });

      if (error) throw error;

      await supabase.auth.signOut();
      return;
    }

    await useAuthStore.getState().signOut();
  },
};
