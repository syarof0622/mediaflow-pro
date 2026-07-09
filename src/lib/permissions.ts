/**
 * Permission utilities for MediaFlow Pro
 * Role-based access control helpers for UI and service layer
 */

export type WorkspaceRole = 'owner' | 'admin' | 'editor' | 'member' | 'viewer' | 'guest';
export type CampaignRole = 'owner' | 'editor' | 'contributor' | 'reviewer' | 'viewer';

// ==========================================
// Workspace Role Checks
// ==========================================

export const isWorkspaceOwner = (role: string | null | undefined): boolean =>
  role === 'owner';

export const isWorkspaceAdmin = (role: string | null | undefined): boolean =>
  ['owner', 'admin'].includes(role || '');

export const isWorkspaceEditor = (role: string | null | undefined): boolean =>
  ['owner', 'admin', 'editor'].includes(role || '');

/**
 * Owner/admin/editor can see all workspace-wide data (all campaigns, reports, etc.)
 * Member/viewer/guest can only see data they're explicitly invited to.
 */
export const canViewAllWorkspaceData = (role: string | null | undefined): boolean =>
  isWorkspaceEditor(role);

export const canManageWorkspace = (role: string | null | undefined): boolean =>
  isWorkspaceAdmin(role);

export const canManageMembers = (role: string | null | undefined): boolean =>
  isWorkspaceAdmin(role);

export const canManageTeams = (role: string | null | undefined): boolean =>
  isWorkspaceEditor(role);

export const canCreateCampaign = (role: string | null | undefined): boolean =>
  isWorkspaceEditor(role);

export const canViewTeamCapacity = (role: string | null | undefined): boolean =>
  isWorkspaceEditor(role);

export const canViewReports = (role: string | null | undefined): boolean =>
  isWorkspaceEditor(role);

export const canViewWorkspaceAdmin = (role: string | null | undefined): boolean =>
  isWorkspaceAdmin(role);

export const canViewMediaPrograms = (role: string | null | undefined): boolean =>
  isWorkspaceEditor(role);

export const canViewGoals = (role: string | null | undefined): boolean =>
  isWorkspaceEditor(role);

export const canViewAutomations = (role: string | null | undefined): boolean =>
  isWorkspaceAdmin(role);

export const canViewTemplates = (role: string | null | undefined): boolean =>
  isWorkspaceEditor(role);

// ==========================================
// Campaign-Level Checks
// ==========================================

/**
 * Can the user manage (update/configure) a campaign?
 * Either workspace editor OR campaign member with editor/owner role.
 */
export const canManageCampaign = (
  workspaceRole: string | null | undefined,
  campaignRole?: string | null | undefined
): boolean => {
  if (isWorkspaceEditor(workspaceRole)) return true;
  if (campaignRole && ['owner', 'editor', 'contributor'].includes(campaignRole)) return true;
  return false;
};

// ==========================================
// Task-Level Checks
// ==========================================

/**
 * Can user edit a task?
 * Workspace editor OR task assignee/creator/reviewer OR campaign editor.
 */
export const canEditTask = (
  userId: string,
  task: { assignee_id?: string; creator_id?: string; reviewer_id?: string },
  workspaceRole: string | null | undefined,
  campaignRole?: string | null | undefined
): boolean => {
  if (isWorkspaceEditor(workspaceRole)) return true;
  if (task.assignee_id === userId) return true;
  if (task.creator_id === userId) return true;
  if (task.reviewer_id === userId) return true;
  if (campaignRole && ['owner', 'editor', 'contributor'].includes(campaignRole)) return true;
  return false;
};

/**
 * Can user delete a task?
 * Workspace admin OR task creator OR campaign manager.
 */
export const canDeleteTask = (
  userId: string,
  task: { creator_id?: string },
  workspaceRole: string | null | undefined,
  campaignRole?: string | null | undefined
): boolean => {
  if (isWorkspaceAdmin(workspaceRole)) return true;
  if (task.creator_id === userId) return true;
  if (campaignRole && ['owner', 'editor'].includes(campaignRole)) return true;
  return false;
};

// ==========================================
// Navigation / Route Visibility
// ==========================================

/**
 * Returns which sidebar nav items should be visible for the given role.
 * Member/viewer/guest see only their scoped content.
 */
export const getVisibleNavItems = (role: string | null | undefined) => ({
  dashboard: true, // everyone sees their own scoped dashboard
  myTasks: true,   // everyone sees own tasks
  inbox: true,
  projects: true,  // everyone sees campaigns they have access to
  portfolios: canViewMediaPrograms(role),
  goals: canViewGoals(role),
  workload: canViewTeamCapacity(role),
  reports: canViewReports(role),
  automations: canViewAutomations(role),
  forms: isWorkspaceEditor(role) || true, // forms visible to all (requester can submit)
  templates: canViewTemplates(role),
  admin: canViewWorkspaceAdmin(role),
  settings: true, // own profile settings
  help: true,
});

// ==========================================
// System-Level Roles
// ==========================================

export const isSuperAdmin = (profile: { is_super_admin?: boolean } | null | undefined): boolean =>
  !!profile?.is_super_admin;

// ==========================================
// License Plan Checks
// ==========================================

export type LicensePlan = 'Free' | 'Basic' | 'Standard' | 'Pro' | 'Enterprise';

const planHierarchy: Record<string, number> = {
  'free': 0,
  'basic': 1,
  'standard': 2,
  'pro': 3,
  'enterprise': 4
};

/**
 * Memeriksa apakah plan saat ini minimal sama dengan plan yang dibutuhkan.
 * Contoh: isPlanAtLeast('Pro', 'Standard') -> true
 * Contoh: isPlanAtLeast('Basic', 'Pro') -> false
 */
export const isPlanAtLeast = (currentPlan: string | undefined | null, requiredPlan: LicensePlan): boolean => {
  const current = (currentPlan || 'free').toLowerCase();
  const required = requiredPlan.toLowerCase();
  
  const currentLevel = planHierarchy[current] ?? 0;
  const requiredLevel = planHierarchy[required] ?? 0;
  
  return currentLevel >= requiredLevel;
};
