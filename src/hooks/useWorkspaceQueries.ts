import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '../lib/queryKeys';
import { isSupabaseConfigured } from '../lib/supabase';
import { campaignService } from '../services/campaignService';
import { taskService } from '../services/taskService';
import { profileService } from '../services/profileService';
import { Project, Task, UserProfile } from '../types';

export type TaskStageSummary = Pick<Task, 'id' | 'status' | 'approval_status' | 'assignee_id'>;

export function useTaskStageSummaries(workspaceId?: string | null) {
  return useQuery<TaskStageSummary[]>({
    queryKey: queryKeys.taskStageSummaries(workspaceId || ''),
    queryFn: () => taskService.listTaskStageSummaries(workspaceId!),
    enabled: Boolean(isSupabaseConfigured && workspaceId),
    staleTime: 45_000,
  });
}

export function useWorkspaceCampaigns(workspaceId?: string | null) {
  return useQuery<Project[]>({
    queryKey: queryKeys.campaigns(workspaceId || ''),
    queryFn: () => campaignService.listCampaigns(workspaceId!),
    enabled: Boolean(isSupabaseConfigured && workspaceId),
    staleTime: 45_000,
  });
}

export function useWorkspaceTasks(workspaceId?: string | null) {
  return useQuery<Task[]>({
    queryKey: queryKeys.tasks(workspaceId || ''),
    queryFn: () => taskService.listTasks(workspaceId!),
    enabled: Boolean(isSupabaseConfigured && workspaceId),
    staleTime: 45_000,
  });
}

export function useWorkspaceProfiles(enabled = true) {
  return useQuery<UserProfile[]>({
    queryKey: queryKeys.profiles(),
    queryFn: () => profileService.getProfiles(),
    enabled: Boolean(isSupabaseConfigured && enabled),
    staleTime: 2 * 60_000,
  });
}
