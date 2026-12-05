import { describe, it, expect } from 'vitest';
import {
  aiWorkspaceContextService,
  type WorkspaceFullSnapshot,
} from '../services/aiWorkspaceContextService';
import type { Task } from '../types';

function makeSnapshot(): WorkspaceFullSnapshot {
  const overdueDate = new Date(Date.now() - 3 * 86400 * 1000).toISOString();
  const futureDate = new Date(Date.now() + 5 * 86400 * 1000).toISOString();

  const tasks: Task[] = [
    {
      id: 'task-1',
      workspace_id: 'ws-1',
      project_id: 'camp-1',
      section_id: 'sec-1',
      title: 'Desain Poster Penerimaan Santri',
      description: 'Buat 3 variasi visual vertical untuk IG Story & Feed.',
      status: 'In Review',
      priority: 'Urgent',
      approval_status: 'Review Requested',
      assignee_id: 'user-1',
      creator_id: 'user-1',
      due_date: overdueDate,
      position: 0,
      channel: 'Instagram',
    },
    {
      id: 'task-1-sub',
      workspace_id: 'ws-1',
      project_id: 'camp-1',
      section_id: 'sec-1',
      parent_task_id: 'task-1',
      title: 'Cek tipografi headline',
      status: 'Published',
      priority: 'Medium',
      creator_id: 'user-1',
      position: 1,
    },
    {
      id: 'task-2',
      workspace_id: 'ws-1',
      project_id: 'camp-1',
      section_id: 'sec-1',
      title: 'Video Liputan Profil Madrasah',
      status: 'Draft',
      priority: 'High',
      assignee_id: 'user-2',
      creator_id: 'user-1',
      due_date: futureDate,
      position: 2,
      channel: 'YouTube',
    },
  ];

  return {
    workspaceId: 'ws-1',
    fetchedAt: Date.now(),
    campaigns: [
      {
        id: 'camp-1',
        workspace_id: 'ws-1',
        name: 'Kampanye PPDB Nasional',
        status: 'In Progress',
        health: 'At risk',
        progress: 45,
        due_date: futureDate,
      },
    ],
    mediaPrograms: [
      {
        id: 'prog-1',
        workspace_id: 'ws-1',
        name: 'Program Publikasi Tahunan',
        status: 'Active',
        health: 'On track',
        progress: 60,
        color: '#7C6AF2',
      },
    ],
    allTasks: tasks,
    legacySubtasks: [
      {
        id: 'sub-legacy-1',
        workspace_id: 'ws-1',
        campaign_id: 'camp-1',
        task_id: 'task-1',
        title: 'Export file PNG 1080x1920',
        completed: false,
        status: 'todo',
        position: 0,
      },
    ],
    taskComments: [
      {
        id: 'com-1',
        task_id: 'task-1',
        user_id: 'user-2',
        author_name: 'Rina',
        content: 'Tolong perbesar logo di pojok kanan atas.',
        created_at: new Date().toISOString(),
      },
    ],
    mediaLinks: [],
    goals: [
      {
        id: 'goal-1',
        workspace_id: 'ws-1',
        campaign_id: 'camp-1',
        title: 'Total Reach 100K',
        goal_type: 'reach',
        target_value: 100000,
        current_value: 42000,
        unit: 'views',
        status: 'In Progress',
      },
    ],
    creativeRequests: [
      {
        id: 'req-1',
        workspace_id: 'ws-1',
        title: 'Spanduk Utama Gerbang',
        request_type: 'Design',
        status: 'Pending',
        priority: 'High',
        requester_name: 'Humas',
        requester_email: 'humas@example.com',
      },
    ],
    members: [
      { id: 'user-1', email: 'ali@example.com', full_name: 'Ali Rahman', role: 'owner' },
      { id: 'user-2', email: 'rina@example.com', full_name: 'Rina Sari', role: 'member' },
    ],
    teams: [{ id: 'team-1', workspace_id: 'ws-1', name: 'Tim Kreatif' }],
    automations: [
      {
        id: 'auto-1',
        workspace_id: 'ws-1',
        name: 'Notif Review Otomatis',
        trigger_type: 'status_changed',
        conditions: {},
        actions: {},
        enabled: true,
      },
    ],
    templates: [
      {
        id: 'tpl-1',
        workspace_id: 'ws-1',
        name: 'Template Carousel Edukasi',
        content_type: 'Carousel',
        channel: 'Instagram',
      },
    ],
    boards: [
      {
        id: 'brd-1',
        workspace_id: 'ws-1',
        name: 'Ide Konten Ramadan',
        nodes: [{ id: 'n1', type: 'idea', position: { x: 0, y: 0 }, data: { label: 'Video Dokumenter' } }],
        edges: [],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    ],
    notifications: [{ id: 'n1', is_read: false, type: 'approval', title: 'Butuh review Poster' }],
    chatChannels: [{ id: 'ch-1', workspace_id: 'ws-1', name: 'umum', channel_type: 'workspace', is_private: false } as any],
    socialOverview: {
      db_ready: true,
      can_edit: true,
      connections: [
        {
          platform: 'website',
          display_name: 'Portal Utama',
          handle: 'goodnewsfrompesantren.id',
          status: 'connected',
          followers_count: 350,
          config: { site_url: 'https://goodnewsfrompesantren.id', probe: { online: true, latency_ms: 134 } },
          web_stats: { active_visitors: 4, unique_visitors: 350, total_pageviews: 920 },
        },
      ],
      metrics: [],
      mentions: [],
      logs: [],
    },
  };
}

describe('aiWorkspaceContextService', () => {
  it('exposes full macro inventory while staying strictly within token budget on focused prompts', () => {
    const snapshot = makeSnapshot();
    const focused = aiWorkspaceContextService.buildTokenEfficientPromptContext({
      snapshot,
      promptText: 'Bagaimana kondisi website goodnewsfrompesantren dan jumlah visitor sekarang?',
      user: { id: 'user-1', full_name: 'Ali Rahman', role: 'owner' },
      workspaceName: 'Media Pusat',
    });

    expect(focused).toContain('Programs=1 | Campaigns=1 | Tasks=2 (Overdue=1, Review=1, Mine=2)');
    expect(focused).toContain('Kampanye PPDB Nasional');
    expect(focused).toContain('Website(goodnewsfrompesantren.id:Online 134ms, active:4, 30d:350, views:920)');
    expect(focused).toContain('SOCIAL MONITORING & WEBSITE TRACKER DETAILS');
    // Unrelated micro sections (automations / templates / brainstorming) omitted on web question
    expect(focused).not.toContain('=== WORKFLOW AUTOMATIONS ===');
    expect(focused).not.toContain('=== CONTENT TEMPLATES ===');
    expect(focused.length).toBeLessThanOrEqual(7300);
  });

  it('drills down into matched task subtasks and comments without dumping raw JSON', () => {
    const snapshot = makeSnapshot();
    const taskQuery = aiWorkspaceContextService.buildTokenEfficientPromptContext({
      snapshot,
      promptText: 'Cek subtask dan komentar pada Poster Penerimaan Santri',
      user: { id: 'user-1', full_name: 'Ali Rahman', role: 'owner' },
    });

    expect(taskQuery).toContain('DETAILED TASK & SUBTASK FOCUS');
    expect(taskQuery).toContain('[x] Cek tipografi headline');
    expect(taskQuery).toContain('[ ] Export file PNG 1080x1920');
    expect(taskQuery).toContain('Tolong perbesar logo di pojok kanan atas.');
  });

  it('loads all modules within audit ceiling when asked for full workspace audit', () => {
    const snapshot = makeSnapshot();
    const audit = aiWorkspaceContextService.buildTokenEfficientPromptContext({
      snapshot,
      promptText: 'Audit semua isi aplikasi lengkap',
      user: { id: 'user-1', full_name: 'Ali Rahman', role: 'owner' },
    });

    expect(audit).toContain('=== MEDIA PROGRAMS ===');
    expect(audit).toContain('=== PUBLICATION GOALS ===');
    expect(audit).toContain('=== CREATIVE REQUESTS ===');
    expect(audit).toContain('=== WORKFLOW AUTOMATIONS ===');
    expect(audit).toContain('=== BRAINSTORMING BOARDS ===');
    expect(audit.length).toBeLessThanOrEqual(11600);
  });

  it('generates real-data local fallbacks with zero dummy records', () => {
    const snapshot = makeSnapshot();
    const fallback = aiWorkspaceContextService.buildRealDataLocalFallback({
      snapshot,
      promptText: 'summarize pending approvals',
      userName: 'Ali Rahman',
      myTasks: snapshot.allTasks.filter((t) => !t.parent_task_id),
      stats: { total: 2, overdue: 1, pending: 1 },
    });

    expect(fallback).toContain('Desain Poster Penerimaan Santri');
    expect(fallback).not.toContain('Publication Banner Design Draft');
  });
});
