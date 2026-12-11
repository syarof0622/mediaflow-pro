import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  clearFinishedAiBuilderJob,
  getAiBuilderSnapshot,
  resumeAiBuilderJobIfNeeded,
} from '../lib/aiBuilderRunner';
import { saveJob, loadJob } from '../lib/aiJobStore';

const mockCallAiJobApi = vi.fn();

vi.mock('../lib/aiJobClient', () => ({
  callAiJobApi: (...args: unknown[]) => mockCallAiJobApi(...args),
}));

describe('aiBuilderRunner post-execute cleanup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    mockCallAiJobApi.mockResolvedValue({ supported: false, ok: false, status: 404 });
  });

  it('clears saved done job from localStorage and prevents resume from restoring Plan Preview', () => {
    const workspaceId = 'ws-test-1';
    const userId = 'user-test-1';

    saveJob({
      id: 'local-job-1',
      workspaceId,
      userId,
      prompt: 'Buat konten plan',
      detailLevel: 'detailed',
      model: 'deepseek-flash',
      runId: 'run-executed-1',
      plan: { campaign: { title: 'Test' }, tasks: [] },
      nextBatch: 1,
      status: 'done',
      tabId: 'tab-1',
      heartbeat: Date.now(),
      startedAt: Date.now(),
      logs: [{ time: Date.now(), message: 'Done' }],
      resultRun: {
        id: 'run-executed-1',
        workspace_id: workspaceId,
        user_id: userId,
        agent_type: 'campaign_builder',
        prompt: 'Buat konten plan',
        context: {},
        generated_plan: { campaign: { title: 'Test' }, tasks: [] },
        status: 'previewed',
        created_entities: {},
      },
    });

    resumeAiBuilderJobIfNeeded(workspaceId, userId, 'User', 'Workspace');
    expect(getAiBuilderSnapshot().currentRun?.id).toBe('run-executed-1');

    clearFinishedAiBuilderJob(workspaceId, userId);

    expect(loadJob(workspaceId, userId)).toBeNull();
    expect(getAiBuilderSnapshot().currentRun).toBeNull();
    expect(getAiBuilderSnapshot().activeJob).toBeNull();
    expect(getAiBuilderSnapshot().logs).toEqual([]);

    resumeAiBuilderJobIfNeeded(workspaceId, userId, 'User', 'Workspace');
    expect(getAiBuilderSnapshot().currentRun).toBeNull();
    expect(mockCallAiJobApi).toHaveBeenCalledWith({
      action: 'clear',
      workspace_id: workspaceId,
      job_type: 'builder',
    });
  });
});
