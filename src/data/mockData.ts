import { Project, Section, Task, UserProfile, Workspace, Team } from '../types';
import { addDays, subDays } from 'date-fns';

const today = new Date().toISOString();

export const mockUsers: UserProfile[] = [
  { id: 'u1', email: 'strategist@mediaflow.pro', full_name: 'Content Strategist', role: 'admin', avatar_url: 'https://i.pravatar.cc/150?u=u1' },
  { id: 'u2', email: 'designer@mediaflow.pro', full_name: 'Graphic Designer', role: 'member', avatar_url: 'https://i.pravatar.cc/150?u=u2' },
  { id: 'u3', email: 'social@mediaflow.pro', full_name: 'Social Media Specialist', role: 'member', avatar_url: 'https://i.pravatar.cc/150?u=u3' },
  { id: 'u4', email: 'pr@mediaflow.pro', full_name: 'PR Officer', role: 'member', avatar_url: 'https://i.pravatar.cc/150?u=u4' },
  { id: 'u5', email: 'video@mediaflow.pro', full_name: 'Video Editor', role: 'member', avatar_url: 'https://i.pravatar.cc/150?u=u5' },
];

export const mockWorkspace: Workspace = {
  id: 'w1',
  name: 'MediaFlow Pro',
  slug: 'mediaflow-pro',
  owner_id: 'u1',
};

export const mockTeams: Team[] = [
  { id: 't1', workspace_id: 'w1', name: 'Editorial' },
  { id: 't2', workspace_id: 'w1', name: 'Design' },
  { id: 't3', workspace_id: 'w1', name: 'PR & Comms' },
];

export const mockProjects: Project[] = [
  {
    id: 'p1',
    workspace_id: 'w1',
    team_id: 't1',
    name: 'Madrasah Awareness Campaign',
    description: 'Promoting excellence and global standards in education.',
    owner_id: 'u1',
    status: 'On track',
    privacy: 'Public workspace',
    progress: 45,
    due_date: addDays(new Date(), 14).toISOString(),
    color: '#4F46E5',
    icon: 'Megaphone',
  },
  {
    id: 'p2',
    workspace_id: 'w1',
    team_id: 't3',
    name: 'Student Achievement Publication',
    owner_id: 'u4',
    status: 'At risk',
    privacy: 'Team only',
    progress: 25,
    due_date: addDays(new Date(), 5).toISOString(),
    color: '#F59E0B',
    icon: 'Award',
  },
  {
    id: 'p3',
    workspace_id: 'w1',
    team_id: 't2',
    name: 'Event Documentation Week',
    owner_id: 'u5',
    status: 'On track',
    privacy: 'Private',
    progress: 80,
    due_date: addDays(new Date(), 2).toISOString(),
    color: '#10B981',
    icon: 'Camera',
  },
  {
    id: 'p4',
    workspace_id: 'w1',
    team_id: 't1',
    name: 'Policy Socialization Campaign',
    owner_id: 'u1',
    status: 'Off track',
    privacy: 'Public workspace',
    progress: 10,
    due_date: subDays(new Date(), 1).toISOString(),
    color: '#EF4444',
    icon: 'FileText',
  }
];

export const mockSections: Section[] = [
  // p1
  { id: 's1', project_id: 'p1', name: 'Idea', position: 0 },
  { id: 's2', project_id: 'p1', name: 'Draft', position: 1 },
  { id: 's3', project_id: 'p1', name: 'In Design', position: 2 },
  { id: 's4', project_id: 'p1', name: 'In Review', position: 3 },
  { id: 's5', project_id: 'p1', name: 'Scheduled', position: 4 },
  { id: 's6', project_id: 'p1', name: 'Published', position: 5 },
  // p2
  { id: 's7', project_id: 'p2', name: 'Draft', position: 0 },
  { id: 's8', project_id: 'p2', name: 'In Review', position: 1 },
  // p3
  { id: 's9', project_id: 'p3', name: 'Shooting', position: 0 },
  // p4
  { id: 's10', project_id: 'p4', name: 'Draft', position: 0 },
];

export const mockTasks: Task[] = [
  {
    id: 't1', workspace_id: 'w1', project_id: 'p1', section_id: 's2',
    title: 'Write Instagram carousel caption', description: 'Highlight 5 key facts.', status: 'Draft', priority: 'High',
    assignee_id: 'u1', creator_id: 'u1', due_date: addDays(new Date(), 2).toISOString(), position: 0, comments_count: 2, attachments_count: 1,
  },
  {
    id: 't2', workspace_id: 'w1', project_id: 'p1', section_id: 's3',
    title: 'Design campaign key visual', status: 'In Design', priority: 'Medium',
    assignee_id: 'u2', creator_id: 'u1', due_date: today, position: 0,
  },
  {
    id: 't3', workspace_id: 'w1', project_id: 'p1', section_id: 's4',
    title: 'Approve final campaign assets', status: 'In Review', priority: 'Urgent',
    assignee_id: 'u3', creator_id: 'u2', due_date: subDays(new Date(), 1).toISOString(), position: 0,
  },
  {
    id: 't4', workspace_id: 'w1', project_id: 'p1', section_id: 's6',
    title: 'Launch teaser video', status: 'Published', priority: 'High',
    assignee_id: 'u1', creator_id: 'u1', due_date: subDays(new Date(), 5).toISOString(), position: 0,
  },
  {
    id: 't5', workspace_id: 'w1', project_id: 'p2', section_id: 's8',
    title: 'Review press release draft', status: 'In Review', priority: 'High',
    assignee_id: 'u4', creator_id: 'u2', due_date: addDays(new Date(), 1).toISOString(), position: 0,
  },
  {
    id: 't6', workspace_id: 'w1', project_id: 'p2', section_id: 's7',
    title: 'Draft public announcement', status: 'Draft', priority: 'Medium',
    assignee_id: 'u2', creator_id: 'u2', due_date: addDays(new Date(), 3).toISOString(), position: 0,
  },
  {
    id: 't7', workspace_id: 'w1', project_id: 'p3', section_id: 's9',
    title: 'Edit event recap video', status: 'In Design', priority: 'Urgent',
    assignee_id: 'u5', creator_id: 'u5', due_date: subDays(new Date(), 2).toISOString(), position: 0,
  },
  {
    id: 't8', workspace_id: 'w1', project_id: 'p3', section_id: 's9',
    title: 'Upload photo documentation', status: 'Idea', priority: 'High',
    assignee_id: 'u5', creator_id: 'u5', due_date: today, position: 1,
  },
  {
    id: 't9', workspace_id: 'w1', project_id: 'p4', section_id: 's10',
    title: 'Schedule weekly content', status: 'Draft', priority: 'Medium',
    assignee_id: 'u5', creator_id: 'u4', due_date: addDays(new Date(), 4).toISOString(), position: 0,
  },
  {
    id: 't10', workspace_id: 'w1', project_id: 'p1', section_id: 's2',
    title: 'Prepare social media report', status: 'Draft', priority: 'Low',
    assignee_id: 'u1', creator_id: 'u3', due_date: addDays(new Date(), 7).toISOString(), position: 1,
  },
  {
    id: 't11', workspace_id: 'w1', project_id: 'p1', section_id: 's3',
    title: 'Create YouTube thumbnail', status: 'In Design', priority: 'Medium',
    assignee_id: 'u1', creator_id: 'u5', due_date: addDays(new Date(), 1).toISOString(), position: 1,
  },
  {
    id: 't12', workspace_id: 'w1', project_id: 'p4', section_id: 's10',
    title: 'Monitor public responses', status: 'Draft', priority: 'Low',
    assignee_id: 'u5', creator_id: 'u4', due_date: addDays(new Date(), 6).toISOString(), position: 1,
  }
];
