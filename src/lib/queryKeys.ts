export const queryKeys = {
  workspace: (workspaceId: string) => ['workspace', workspaceId] as const,
  campaigns: (workspaceId: string) => ['workspace', workspaceId, 'campaigns'] as const,
  tasks: (workspaceId: string) => ['workspace', workspaceId, 'tasks'] as const,
  taskStageSummaries: (workspaceId: string) =>
    ['workspace', workspaceId, 'task-stage-summaries'] as const,
  profiles: () => ['profiles'] as const,
  goals: (workspaceId: string) => ['workspace', workspaceId, 'goals'] as const,
  programs: (workspaceId: string) => ['workspace', workspaceId, 'programs'] as const,
  notifications: (userId: string) => ['notifications', userId] as const,
} as const;
