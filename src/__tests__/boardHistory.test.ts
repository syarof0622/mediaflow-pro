import { describe, expect, it } from 'vitest';
import {
  areBoardSnapshotsEqual,
  createEmptyBoardHistory,
  pushBoardHistory,
  redoBoardHistory,
  undoBoardHistory,
} from '../lib/boardHistory';

describe('boardHistory', () => {
  it('records snapshots, undoes cleanly, and clears redo stack on new mutation', () => {
    let history = createEmptyBoardHistory();
    const s0 = { nodes: [{ id: '1', position: { x: 0, y: 0 }, data: { label: 'A' } }], edges: [] };
    const s1 = { nodes: [{ id: '1', position: { x: 120, y: 40 }, data: { label: 'A' } }], edges: [] };
    const s2 = {
      nodes: [
        { id: '1', position: { x: 120, y: 40 }, data: { label: 'A' } },
        { id: '2', position: { x: 300, y: 40 }, data: { label: 'B' } },
      ],
      edges: [{ id: 'e1', source: '1', target: '2' }],
    };

    history = pushBoardHistory(history, s0);
    history = pushBoardHistory(history, s1);
    expect(history.past).toHaveLength(2);
    expect(history.future).toHaveLength(0);

    const undo1 = undoBoardHistory(history, s2);
    expect(undo1).not.toBeNull();
    expect(areBoardSnapshotsEqual(undo1!.snapshot, s1)).toBe(true);
    expect(undo1!.nextHistory.past).toHaveLength(1);
    expect(undo1!.nextHistory.future).toHaveLength(1);

    const redo1 = redoBoardHistory(undo1!.nextHistory, undo1!.snapshot);
    expect(redo1).not.toBeNull();
    expect(areBoardSnapshotsEqual(redo1!.snapshot, s2)).toBe(true);

    // Undo twice back to s0, then push a brand-new edit -> redo stack resets
    const undo2 = undoBoardHistory(undo1!.nextHistory, undo1!.snapshot);
    expect(areBoardSnapshotsEqual(undo2!.snapshot, s0)).toBe(true);

    const afterNewEdit = pushBoardHistory(undo2!.nextHistory, s0);
    expect(afterNewEdit.future).toHaveLength(0);
  });

  it('caps history length to maxHistory and returns null when empty', () => {
    let history = createEmptyBoardHistory();
    expect(undoBoardHistory(history, { nodes: [], edges: [] })).toBeNull();
    expect(redoBoardHistory(history, { nodes: [], edges: [] })).toBeNull();

    for (let i = 0; i < 6; i += 1) {
      history = pushBoardHistory(history, { nodes: [{ id: `n-${i}` }], edges: [] }, 4);
    }

    expect(history.past).toHaveLength(4);
    expect(history.past[0].nodes[0].id).toBe('n-2');
  });

  it('deep clones snapshots so external mutations do not corrupt history', () => {
    const history = createEmptyBoardHistory();
    const mutableNodes = [{ id: '1', position: { x: 10, y: 20 }, data: { label: 'Before' } }];
    const nextHistory = pushBoardHistory(history, { nodes: mutableNodes, edges: [] });

    mutableNodes[0].position.x = 999;
    mutableNodes[0].data.label = 'Mutated';

    expect(nextHistory.past[0].nodes[0].position.x).toBe(10);
    expect(nextHistory.past[0].nodes[0].data.label).toBe('Before');
  });
});
