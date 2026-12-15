export type Role = 'owner' | 'admin' | 'member' | 'guest';
export type TaskStatus = 'Idea' | 'Draft' | 'In Design' | 'In Review' | 'Needs Revision' | 'Approved' | 'Scheduled' | 'Published' | 'Archived';
export type TaskPriority = 'Low' | 'Medium' | 'High' | 'Urgent';
export type ProjectStatus = 'Planning' | 'In Progress' | 'In Review' | 'Approved' | 'Scheduled' | 'Published' | 'Archived';
export type ProjectHealth = 'On track' | 'At risk' | 'Off track';
export type ProjectPrivacy = 'Public workspace' | 'Team only' | 'Private' | 'Workspace';

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  avatar_url?: string;
  role: Role;
  job_title?: string;
  department?: string;
  is_super_admin?: boolean;
}

export interface Workspace {
  id: string;
  name: string;
  slug: string;
  logo_url?: string;
  owner_id: string;
  seo_title?: string;
  seo_description?: string;
  seo_favicon_url?: string;
  seo_og_image_url?: string;
  feature_flags?: Record<string, 'all' | 'owner_only' | 'hidden'>;
}

export interface Team {
  id: string;
  workspace_id: string;
  name: string;
  description?: string;
  color?: string;
  icon?: string;
  created_by?: string;
  created_at?: string;
  updated_at?: string;
  // UI helper props
  _count?: {
    members: number;
    campaigns: number;
  };
  _lead?: {
    id: string;
    full_name: string;
    avatar_url?: string;
  };
}

export interface Project {
  id: string;
  workspace_id: string;
  team_id?: string;
  name: string;
  slug?: string;
  description?: string;
  owner_id?: string;
  status: ProjectStatus | string;
  health?: ProjectHealth | string;
  privacy?: ProjectPrivacy | string;
  start_date?: string;
  due_date?: string;
  progress: number;
  color?: string;
  icon?: string;
  archived?: boolean;
  is_public?: boolean;
}

export type SectionCategory = 'backlog' | 'in_progress' | 'in_review' | 'finished';

export interface Section {
  id: string;
  project_id: string;
  campaign_id?: string;
  workspace_id?: string;
  name: string;
  position: number;
  color?: string | null;
  category?: SectionCategory | null;
}

export interface Task {
  id: string;
  workspace_id: string;
  project_id: string;
  section_id: string;
  title: string;
  description?: string;
  status: TaskStatus;
  priority: TaskPriority;
  assignee_id?: string;
  creator_id: string;
  due_date?: string;
  start_date?: string;
  position: number;
  parent_task_id?: string;
  subtasks?: Task[]; // For nested frontend rendering
  tags?: string[];
  comments_count?: number;
  attachments_count?: number;
  content_type?: string;
  approval_status?: string;
  channel?: string;
  reviewer_id?: string;
  /** Space separated tags, stored as "#tag #other" (content_tasks.hashtags). */
  hashtags?: string | null;
  /** Optional time of day for the due date (HH:mm[:ss]). */
  due_time?: string | null;
  /** Repeat rule; completing the task (status Published) creates the next occurrence. */
  recurrence?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface Subtask {
  id: string;
  workspace_id: string;
  campaign_id: string;
  task_id: string;
  title: string;
  description?: string;
  completed: boolean;
  status: 'todo' | 'in_progress' | 'done' | string;
  assignee_id?: string;
  due_date?: string;
  position: number;
  created_by?: string;
  completed_by?: string;
  completed_at?: string;
  created_at?: string;
  updated_at?: string;
  profiles?: {
    id: string;
    full_name: string;
    avatar_url?: string;
  };
}

// Add more types as needed.
export interface MediaProgram {
  id: string;
  workspace_id: string;
  name: string;
  description?: string;
  owner_id?: string;
  status: string;
  health: string;
  start_date?: string;
  due_date?: string;
  progress: number;
  color: string;
  created_at?: string;
  updated_at?: string;
}

export interface MediaProgramCampaign {
  id: string;
  media_program_id: string;
  campaign_id: string;
  created_at?: string;
}

export interface PublicationGoal {
  id: string;
  workspace_id: string;
  campaign_id?: string;
  owner_id?: string;
  title: string;
  description?: string;
  goal_type: string;
  target_value: number;
  current_value: number;
  unit: string;
  status: string;
  start_date?: string;
  due_date?: string;
  created_at?: string;
  updated_at?: string;
}

export interface CreativeRequest {
  id: string;
  workspace_id: string;
  requested_by?: string;
  campaign_id?: string;
  title: string;
  description?: string;
  request_type: string;
  status: string;
  priority: string;
  channel?: string;
  requester_name: string;
  requester_email: string;
  due_date?: string;
  created_task_id?: string;
  notes?: string;
  attachments?: Record<string, unknown>;
  created_at?: string;
  updated_at?: string;
}

export interface ContentTemplate {
  id: string;
  workspace_id: string;
  created_by?: string;
  name: string;
  description?: string;
  content_type?: string;
  channel?: string;
  template_data?: {
    default_priority?: string;
    default_status?: string;
    default_approval_status?: string;
    default_brief?: string;
    default_caption_structure?: string;
    default_checklist?: string[];
    default_notes?: string;
    default_hashtags?: string;
    estimated_duration?: string;
    required_assets?: string[];
    approval_steps?: string[];
  };
  is_shared?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface AutomationCondition {
  from_status?: string;
  to_status?: string;
  to_approval_status?: string;
  to_priority?: string;
  [key: string]: any;
}

export interface AutomationAction {
  type?: string;
  value?: string;
  body?: string;
  content?: string;
  status?: string;
  approval_status?: string;
  [key: string]: any;
}

export interface WorkflowAutomation {
  id: string;
  workspace_id: string;
  campaign_id?: string;
  name: string;
  trigger_type: string;
  conditions: AutomationCondition;
  actions: AutomationAction;
  enabled: boolean;
  created_by?: string;
  created_at?: string;
  updated_at?: string;
}



export interface TeamMember {
  id: string;
  workspace_id: string;
  team_id: string;
  user_id: string;
  role: string;
  created_at?: string;
  // UI helper props
  profiles?: {
    id: string;
    full_name: string;
    avatar_url?: string;
    role?: string;
  };
}

export interface CampaignMember {
  id: string;
  workspace_id: string;
  campaign_id: string;
  user_id: string;
  role: string;
  source: string;
  created_at?: string;
  // UI helper props
  profiles?: {
    id: string;
    full_name: string;
    avatar_url?: string;
    email?: string;
  };
}

export interface CampaignTeam {
  id: string;
  workspace_id: string;
  campaign_id: string;
  team_id: string;
  role: string;
  created_at?: string;
  // UI helper props
  teams?: {
    id: string;
    name: string;
    color: string;
  };
}

export interface InviteLink {
  id: string;
  workspace_id: string;
  campaign_id?: string;
  team_id?: string;
  created_by?: string;
  token: string;
  invite_type: string;
  role: string;
  require_login: boolean;
  max_uses?: number;
  use_count: number;
  expires_at?: string;
  disabled: boolean;
  created_at?: string;
  updated_at?: string;
  // UI helper props
  teams?: { name: string };
  campaigns?: { name: string };
  profiles?: { full_name: string };
}
