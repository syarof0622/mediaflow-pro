export interface BoardSnapshot<TNode = any, TEdge = any> {
  nodes: TNode[];
  edges: TEdge[];
}

export interface BoardHistoryState<TNode = any, TEdge = any> {
  past: BoardSnapshot<TNode, TEdge>[];
  future: BoardSnapshot<TNode, TEdge>[];
}

export const DEFAULT_MAX_BOARD_HISTORY = 50;

export function createEmptyBoardHistory<TNode = any, TEdge = any>(): BoardHistoryState<TNode, TEdge> {
  return { past: [], future: [] };
}

export function cloneBoardSnapshot<TNode = any, TEdge = any>(
  nodes: TNode[],
  edges: TEdge[]
): BoardSnapshot<TNode, TEdge> {
  if (typeof structuredClone === 'function') {
    return structuredClone({ nodes, edges });
  }
  return JSON.parse(JSON.stringify({ nodes, edges }));
}

export function areBoardSnapshotsEqual<TNode = any, TEdge = any>(
  a: BoardSnapshot<TNode, TEdge>,
  b: BoardSnapshot<TNode, TEdge>
): boolean {
  return JSON.stringify(a.nodes) === JSON.stringify(b.nodes) && JSON.stringify(a.edges) === JSON.stringify(b.edges);
}

/**
 * Records a pre-change snapshot onto the undo stack and clears redo history.
 */
export function pushBoardHistory<TNode = any, TEdge = any>(
  history: BoardHistoryState<TNode, TEdge>,
  previousSnapshot: BoardSnapshot<TNode, TEdge>,
  maxHistory = DEFAULT_MAX_BOARD_HISTORY
): BoardHistoryState<TNode, TEdge> {
  const cloned = cloneBoardSnapshot(previousSnapshot.nodes, previousSnapshot.edges);
  const lastPast = history.past[history.past.length - 1];
  if (lastPast && areBoardSnapshotsEqual(lastPast, cloned)) {
    return history;
  }

  const nextPast = [...history.past, cloned];
  if (nextPast.length > maxHistory) {
    nextPast.splice(0, nextPast.length - maxHistory);
  }

  return {
    past: nextPast,
    future: [],
  };
}

/**
 * Steps backward in history, moving the current board state onto the redo stack.
 */
export function undoBoardHistory<TNode = any, TEdge = any>(
  history: BoardHistoryState<TNode, TEdge>,
  currentSnapshot: BoardSnapshot<TNode, TEdge>
): { nextHistory: BoardHistoryState<TNode, TEdge>; snapshot: BoardSnapshot<TNode, TEdge> } | null {
  if (history.past.length === 0) return null;

  const target = history.past[history.past.length - 1];
  const nextPast = history.past.slice(0, -1);
  const currentClone = cloneBoardSnapshot(currentSnapshot.nodes, currentSnapshot.edges);

  return {
    nextHistory: {
      past: nextPast,
      future: [currentClone, ...history.future],
    },
    snapshot: cloneBoardSnapshot(target.nodes, target.edges),
  };
}

/**
 * Steps forward in history, moving the current board state back onto the undo stack.
 */
export function redoBoardHistory<TNode = any, TEdge = any>(
  history: BoardHistoryState<TNode, TEdge>,
  currentSnapshot: BoardSnapshot<TNode, TEdge>
): { nextHistory: BoardHistoryState<TNode, TEdge>; snapshot: BoardSnapshot<TNode, TEdge> } | null {
  if (history.future.length === 0) return null;

  const target = history.future[0];
  const nextFuture = history.future.slice(1);
  const currentClone = cloneBoardSnapshot(currentSnapshot.nodes, currentSnapshot.edges);

  return {
    nextHistory: {
      past: [...history.past, currentClone],
      future: nextFuture,
    },
    snapshot: cloneBoardSnapshot(target.nodes, target.edges),
  };
}
