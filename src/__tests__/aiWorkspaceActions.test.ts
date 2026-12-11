import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  executeWorkspaceActions,
  getActionChangeChips,
  parseAiWorkspaceActions,
} from '../lib/aiWorkspaceActions';

const mockUpdateTask = vi.fn();
const mockCreateTask = vi.fn();
const mockCreateTaskComment = vi.fn();
const mockToggleSubtaskComplete = vi.fn();
const mockUpdateCampaign = vi.fn();
const mockUpdateGoal = vi.fn();
const mockCreateGoal = vi.fn();
const mockLogAgentAction = vi.fn().mockResolvedValue(undefined);
const mockInvalidateSnap = vi.fn();

vi.mock('../services/taskService', () => ({
  taskService: {
    updateTask: (...args: unknown[]) => mockUpdateTask(...args),
    createTask: (...args: unknown[]) => mockCreateTask(...args),
    createTaskComment: (...args: unknown[]) => mockCreateTaskComment(...args),
    getTaskById: vi.fn().mockResolvedValue({ id: 'task-1', description: '' }),
  },
}));

vi.mock('../services/subtaskService', () => ({
  subtaskService: {
    toggleSubtaskComplete: (...args: unknown[]) => mockToggleSubtaskComplete(...args),
    createSubtask: vi.fn().mockResolvedValue({ id: 'sub-new' }),
  },
}));

vi.mock('../services/campaignService', () => ({
  campaignService: {
    updateCampaign: (...args: unknown[]) => mockUpdateCampaign(...args),
    createCampaign: vi.fn().mockResolvedValue({ id: 'camp-new', name: 'New Camp' }),
  },
}));

vi.mock('../services/goalService', () => ({
  goalService: {
    updateGoal: (...args: unknown[]) => mockUpdateGoal(...args),
    createGoal: (...args: unknown[]) => mockCreateGoal(...args),
  },
}));

vi.mock('../services/sectionService', () => ({
  sectionService: {
    listSections: vi.fn().mockResolvedValue([
      { id: 'sec-1', name: 'In Progress' },
      { id: 'sec-2', name: 'In Review' },
    ]),
  },
}));

vi.mock('../services/aiAgentService', () => ({
  aiAgentService: {
    logAgentAction: (...args: unknown[]) => mockLogAgentAction(...args),
  },
}));

vi.mock('../services/aiWorkspaceContextService', () => ({
  aiWorkspaceContextService: {
    invalidate: (...args: unknown[]) => mockInvalidateSnap(...args),
  },
}));

describe('aiWorkspaceActions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUpdateTask.mockResolvedValue({ id: 'task-1', title: 'Monitoring & Evaluasi Sumatera' });
    mockCreateTaskComment.mockResolvedValue({ id: 'cmt-1' });
    mockToggleSubtaskComplete.mockResolvedValue({ id: 'sub-1', completed: true });
    mockUpdateCampaign.mockResolvedValue({ id: 'camp-1', name: 'Policy Socialization Campaign' });
    mockUpdateGoal.mockResolvedValue({ id: 'goal-1', title: 'Target Publikasi' });
  });

  it('extracts mfp-actions blocks cleanly without leaving raw JSON in displayMarkdown', () => {
    const raw = `Berikut draft perubahan status & catatan progres:

1. Pindah status ke **In Progress**

\`\`\`mfp-actions
[
  {
    "type": "update_task",
    "summary": "Ubah status Monitoring & Evaluasi Sumatera ke In Progress",
    "task_title": "Monitoring & Evaluasi Sumatera",
    "patch": { "status": "In Progress", "due_date": "2026-12-08" }
  },
  {
    "type": "add_task_comment",
    "summary": "Tambah catatan progres Kanwil Aceh",
    "task_title": "Monitoring & Evaluasi Sumatera",
    "content": "Menunggu konfirmasi jadwal dari Kanwil Aceh."
  }
]
\`\`\`
`;

    const parsed = parseAiWorkspaceActions(raw);
    expect(parsed.displayMarkdown).toContain('Berikut draft perubahan status & catatan progres:');
    expect(parsed.displayMarkdown).not.toContain('mfp-actions');
    expect(parsed.actions).toHaveLength(2);
    expect(parsed.actions[0].type).toBe('update_task');
    expect(getActionChangeChips(parsed.actions[0])).toEqual([
      'status: In Progress',
      'due_date: 2026-12-08',
    ]);
  });

  it('executes task updates, progress comments, subtask toggles, campaign updates, and goal updates with fuzzy or ID matching', async () => {
    const actions = parseAiWorkspaceActions(`
\`\`\`mfp-actions
[
  {
    "type": "update_task",
    "summary": "Ubah status task",
    "task_title": "Monitoring & Evaluasi Sumatera",
    "patch": { "status": "In Progress", "due_date": "2026-12-08" }
  },
  {
    "type": "add_task_comment",
    "summary": "Tambah komentar progres",
    "task_title": "Monitoring & Evaluasi Sumatera",
    "content": "Sudah kontak Kanwil Aceh."
  },
  {
    "type": "toggle_subtask",
    "summary": "Tandai subtask selesai",
    "task_title": "Monitoring & Evaluasi Sumatera",
    "subtask_title": "Menghubungi Kanwil Aceh",
    "completed": true
  },
  {
    "type": "update_campaign",
    "summary": "Geser due date campaign",
    "campaign_name": "Policy Socialization Campaign",
    "patch": { "due_date": "2026-12-31", "health": "On track" }
  },
  {
    "type": "update_goal",
    "summary": "Naikkan progress goal",
    "goal_id": "goal-1",
    "patch": { "current_value": 4 }
  }
]
\`\`\`
`).actions;

    const results = await executeWorkspaceActions(actions, {
      workspaceId: 'ws-1',
      userId: 'user-1',
      snapshot: {
        workspaceId: 'ws-1',
        fetchedAt: Date.now(),
        campaigns: [
          {
            id: 'camp-1',
            workspace_id: 'ws-1',
            name: 'Policy Socialization Campaign',
            status: 'Planning',
            health: 'Off track',
            progress: 10,
            owner_id: 'user-1',
          },
        ],
        allTasks: [
          {
            id: 'task-1',
            workspace_id: 'ws-1',
            project_id: 'camp-1',
            section_id: 'sec-0',
            position: 0,
            title: 'Monitoring & Evaluasi Sumatera',
            status: 'In Design',
            priority: 'High',
            creator_id: 'user-1',
            created_at: '',
            updated_at: '',
          },
        ],
        legacySubtasks: [
          {
            id: 'sub-1',
            task_id: 'task-1',
            campaign_id: 'camp-1',
            workspace_id: 'ws-1',
            title: 'Menghubungi Kanwil Aceh',
            status: 'Pending',
            completed: false,
            position: 0,
            created_at: '',
          },
        ],
        goals: [
          {
            id: 'goal-1',
            workspace_id: 'ws-1',
            title: 'Target Publikasi',
            goal_type: 'Content Output',
            target_value: 10,
            current_value: 2,
            unit: 'items',
            status: 'Behind',
            owner_id: 'user-1',
            created_at: '',
            updated_at: '',
          },
        ],
        mediaPrograms: [],
        creativeRequests: [],
        members: [],
        teams: [],
        automations: [],
        templates: [],
        boards: [],
        notifications: [],
        chatChannels: [],
        socialOverview: null,
        taskComments: [],
        mediaLinks: [],
      },
    });

    expect(results.every((r) => r.ok)).toBe(true);
    expect(mockUpdateTask).toHaveBeenCalledWith('task-1', {
      status: 'In Progress',
      due_date: '2026-12-08',
      section_id: 'sec-1',
    });
    expect(mockCreateTaskComment).toHaveBeenCalledWith({
      task_id: 'task-1',
      user_id: 'user-1',
      content: 'Sudah kontak Kanwil Aceh.',
    });
    expect(mockToggleSubtaskComplete).toHaveBeenCalledWith('sub-1', true);
    expect(mockUpdateCampaign).toHaveBeenCalledWith('camp-1', {
      due_date: '2026-12-31',
      health: 'On track',
    });
    expect(mockUpdateGoal).toHaveBeenCalledWith('goal-1', { current_value: 4 }, 'ws-1');
    expect(mockInvalidateSnap).toHaveBeenCalledWith('ws-1');
  });
});
