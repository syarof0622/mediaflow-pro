import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 45_000,
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

let legacyBridgeAttached = false;

/**
 * Bridges legacy `document.dispatchEvent(new CustomEvent(...))` mutations
 * into TanStack Query cache invalidations during incremental migration.
 */
export function attachLegacyEventQueryBridge(): void {
  if (legacyBridgeAttached || typeof document === 'undefined') return;
  legacyBridgeAttached = true;

  const invalidateTasks = () => {
    void queryClient.invalidateQueries({
      predicate: (q) =>
        Array.isArray(q.queryKey) &&
        (q.queryKey.includes('tasks') || q.queryKey.includes('task-stage-summaries')),
    });
  };

  const invalidateNotifications = () => {
    void queryClient.invalidateQueries({ queryKey: ['notifications'] });
  };

  document.addEventListener('task-created', invalidateTasks);
  document.addEventListener('task-updated', invalidateTasks);
  document.addEventListener('notifications-updated', invalidateNotifications);
}
