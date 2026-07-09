import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { Task, UserProfile } from '../types';
import { taskService } from './taskService';
import { profileService } from './profileService';
import { isToday, isPast, parseISO, startOfWeek, isAfter } from 'date-fns';

// ---------- Constants ----------
const ACTIVE_STATUSES = ['Idea', 'Draft', 'In Design', 'In Review', 'Needs Revision', 'Approved', 'Scheduled'];
const COMPLETED_STATUSES = ['Published', 'Archived', 'Completed'];
const MAX_CAPACITY = 8; // 8 active tasks = 100% workload

export type CapacityStatus = 'Available' | 'Balanced' | 'Overloaded';
export type RiskLevel = 'None' | 'Low' | 'High';

export interface MemberCapacity {
  member: UserProfile;
  active_tasks_count: number;
  due_today_count: number;
  overdue_count: number;
  pending_review_count: number;
  published_this_week_count: number;
  capacity_status: CapacityStatus;
  risk_level: RiskLevel;
  workload_percentage: number;
  active_tasks: Task[];
  all_tasks: Task[];
}

export interface TeamCapacitySummary {
  total_members: number;
  available_members: number;
  balanced_members: number;
  overloaded_members: number;
  total_active_assignments: number;
  total_overdue_assignments: number;
}

// ---------- Capacity Helpers ----------
export function getCapacityStatus(activeCount: number): CapacityStatus {
  if (activeCount <= 3) return 'Available';
  if (activeCount <= 7) return 'Balanced';
  return 'Overloaded';
}

export function getRiskLevel(overdueCount: number): RiskLevel {
  if (overdueCount >= 3) return 'High';
  if (overdueCount >= 1) return 'Low';
  return 'None';
}

export function getWorkloadPercentage(activeCount: number): number {
  if (MAX_CAPACITY <= 0) return 0;
  return Math.min(Math.max(Math.round((activeCount / MAX_CAPACITY) * 100), 0), 100);
}

function isTaskActive(task: Task): boolean {
  return ACTIVE_STATUSES.includes(task.status);
}

function isTaskOverdue(task: Task): boolean {
  if (!task.due_date) return false;
  try {
    const due = parseISO(task.due_date);
    return isPast(due) && !isToday(due) && !COMPLETED_STATUSES.includes(task.status);
  } catch {
    return false;
  }
}

function isTaskDueToday(task: Task): boolean {
  if (!task.due_date) return false;
  try {
    return isToday(parseISO(task.due_date));
  } catch {
    return false;
  }
}

function isPublishedThisWeek(task: Task): boolean {
  if (task.status !== 'Published') return false;
  // If no updated_at or due_date, count it conservatively
  try {
    const weekStart = startOfWeek(new Date(), { weekStartsOn: 1 });
    // Use due_date as proxy for publish date
    if (task.due_date) {
      return isAfter(parseISO(task.due_date), weekStart);
    }
  } catch {
    // ignore
  }
  return false;
}

// ---------- Service ----------
export const teamCapacityService = {
  /**
   * List all workspace members with their profile data.
   */
  listWorkspaceMembersWithProfiles: async (workspaceId: string): Promise<UserProfile[]> => {
    if (isSupabaseConfigured && supabase) {
      // Try to join workspace_members with profiles
      const { data, error } = await supabase
        .from('workspace_members')
        .select('user_id, role, profiles!workspace_members_user_id_fkey(id, full_name, email, avatar_url, role)')
        .eq('workspace_id', workspaceId);

      if (error) {
        throw new Error(`Failed to load workspace members: ${error.message}`);
      }
      
      if (data) {
        return data
          .filter((d: any) => d.profiles)
          .map((d: any) => ({
            id: d.profiles.id || d.user_id,
            full_name: d.profiles.full_name || 'Unknown Member',
            email: d.profiles.email || '',
            avatar_url: d.profiles.avatar_url,
            role: d.role || d.profiles.role || 'member',
          }));
      }
      return [];
    }
    // Fallback only used when Supabase is NOT configured (demo mode)
    const profiles = await profileService.getProfiles();
    return Array.isArray(profiles) ? profiles : [];
  },

  /**
   * List all team_members mapping for the workspace.
   */
  listWorkspaceTeamMembersMapping: async (workspaceId: string): Promise<{ team_id: string, user_id: string }[]> => {
    if (!isSupabaseConfigured || !supabase) return [];
    const { data, error } = await supabase
      .from('team_members')
      .select('team_id, user_id')
      .eq('workspace_id', workspaceId);
    if (error) {
      console.error('Error fetching team members mapping:', error);
      return [];
    }
    return data || [];
  },

  /**
   * List all tasks for capacity calculation.
   */
  listTasksForCapacity: async (workspaceId: string): Promise<Task[]> => {
    return taskService.listTasks(workspaceId);
  },

  /**
   * Calculate capacity metrics for a single member.
   */
  calculateMemberCapacity: (member: UserProfile, tasks: Task[]): MemberCapacity => {
    const safeTasks = Array.isArray(tasks) ? tasks : [];
    const memberTasks = safeTasks.filter(t => t.assignee_id === member.id);
    const activeTasks = memberTasks.filter(t => isTaskActive(t));
    const overdueTasks = memberTasks.filter(t => isTaskOverdue(t));
    const dueTodayTasks = memberTasks.filter(t => isTaskDueToday(t));
    const pendingReviewTasks = memberTasks.filter(t => t.status === 'In Review');
    const publishedThisWeek = memberTasks.filter(t => isPublishedThisWeek(t));

    const activeCount = activeTasks.length;
    const overdueCount = overdueTasks.length;

    return {
      member,
      active_tasks_count: activeCount,
      due_today_count: dueTodayTasks.length,
      overdue_count: overdueCount,
      pending_review_count: pendingReviewTasks.length,
      published_this_week_count: publishedThisWeek.length,
      capacity_status: getCapacityStatus(activeCount),
      risk_level: getRiskLevel(overdueCount),
      workload_percentage: getWorkloadPercentage(activeCount),
      active_tasks: activeTasks,
      all_tasks: memberTasks,
    };
  },

  /**
   * Get full team capacity summary.
   */
  getTeamCapacitySummary: (capacities: MemberCapacity[]): TeamCapacitySummary => {
    const safe = Array.isArray(capacities) ? capacities : [];
    return {
      total_members: safe.length,
      available_members: safe.filter(c => c.capacity_status === 'Available').length,
      balanced_members: safe.filter(c => c.capacity_status === 'Balanced').length,
      overloaded_members: safe.filter(c => c.capacity_status === 'Overloaded').length,
      total_active_assignments: safe.reduce((sum, c) => sum + c.active_tasks_count, 0),
      total_overdue_assignments: safe.reduce((sum, c) => sum + c.overdue_count, 0),
    };
  },

  /**
   * Reassign a task to a new member.
   */
  reassignTask: async (taskId: string, newAssigneeId: string | null): Promise<void> => {
    await taskService.updateTask(taskId, { assignee_id: newAssigneeId || undefined } as any);
  },
};
