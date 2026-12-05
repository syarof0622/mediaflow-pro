import { describe, expect, it } from 'vitest';
import { autoLayoutBoard, NodeDimensionMap } from '../lib/boardAutoLayout';
import { BrainstormingEdge, BrainstormingNode } from '../types/brainstorming';

function hasAnyOverlap(nodes: BrainstormingNode[], sizes: NodeDimensionMap): boolean {
  const boxes = nodes.map((n) => ({
    id: n.id,
    x: n.position.x,
    y: n.position.y,
    w: sizes[n.id]?.w || n.data?.width || 220,
    h: sizes[n.id]?.h || n.data?.height || (n.data?.imageUrl ? 260 : 130),
  }));

  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      const overlapX = a.x < b.x + b.w && a.x + a.w > b.x;
      const overlapY = a.y < b.y + b.h && a.y + a.h > b.y;
      if (overlapX && overlapY) return true;
    }
  }
  return false;
}

const makeNode = (
  id: string,
  x: number,
  y: number,
  extra: Partial<BrainstormingNode['data']> = {},
  type: BrainstormingNode['type'] = 'sticky'
): BrainstormingNode => ({
  id,
  type,
  position: { x, y },
  data: {
    label: id,
    color: '#ffffff',
    width: 240,
    ...extra,
  },
});

describe('autoLayoutBoard', () => {
  it('lays out hierarchical mind map with tall image nodes without any overlaps', () => {
    const nodes: BrainstormingNode[] = [
      makeNode('root', 400, 200, { kind: 'root', width: 440 }, 'root'),
      makeNode('sec-1', 120, 250, { kind: 'section', width: 280, imageUrl: 'https://example.com/poster.png' }),
      makeNode('sec-2', 300, 320, { kind: 'section', width: 280 }),
      makeNode('leaf-1a', 130, 340, { kind: 'idea', width: 240, imageUrl: 'https://example.com/leaf.png' }),
      makeNode('leaf-1b', 140, 360, { kind: 'idea', width: 240 }),
      makeNode('leaf-2a', 310, 340, { kind: 'idea', width: 240 }),
    ];
    const edges: BrainstormingEdge[] = [
      { id: 'e1', source: 'root', target: 'sec-1' },
      { id: 'e2', source: 'root', target: 'sec-2' },
      { id: 'e3', source: 'sec-1', target: 'leaf-1a' },
      { id: 'e4', source: 'sec-1', target: 'leaf-1b' },
      { id: 'e5', source: 'sec-2', target: 'leaf-2a' },
    ];
    const measured: NodeDimensionMap = {
      root: { w: 440, h: 320 },
      'sec-1': { w: 280, h: 420 },
      'sec-2': { w: 280, h: 120 },
      'leaf-1a': { w: 240, h: 340 },
      'leaf-1b': { w: 240, h: 130 },
      'leaf-2a': { w: 240, h: 140 },
    };

    const result = autoLayoutBoard(nodes, edges, measured);
    expect(hasAnyOverlap(result.nodes, measured)).toBe(false);

    const byId = Object.fromEntries(result.nodes.map((n) => [n.id, n]));
    // Children sit strictly below their parent bottom edge
    expect(byId['sec-1'].position.y).toBeGreaterThan(byId.root.position.y + measured.root.h);
    expect(byId['leaf-1a'].position.y).toBeGreaterThan(byId['sec-1'].position.y + measured['sec-1'].h);
    expect(byId['leaf-1b'].position.y).toBe(byId['leaf-1a'].position.y);
  });

  it('places isolated notes below trees cleanly with zero overlaps', () => {
    const nodes = [
      makeNode('root', 100, 100, { kind: 'root' }, 'root'),
      makeNode('child', 100, 120, { kind: 'idea' }),
      makeNode('loose-1', 110, 110, { kind: 'idea' }),
      makeNode('loose-2', 115, 115, { kind: 'idea', imageUrl: 'https://example.com/a.jpg' }),
    ];
    const edges: BrainstormingEdge[] = [{ id: 'e1', source: 'root', target: 'child' }];
    const measured: NodeDimensionMap = {
      root: { w: 240, h: 140 },
      child: { w: 240, h: 140 },
      'loose-1': { w: 240, h: 120 },
      'loose-2': { w: 240, h: 300 },
    };

    const result = autoLayoutBoard(nodes, edges, measured);
    expect(hasAnyOverlap(result.nodes, measured)).toBe(false);
    const byId = Object.fromEntries(result.nodes.map((n) => [n.id, n]));
    expect(byId['loose-1'].position.y).toBeGreaterThan(byId.child.position.y + measured.child.h);
  });

  it('handles cycles and convergent edges safely without dropping nodes', () => {
    const nodes = [
      makeNode('a', 0, 0),
      makeNode('b', 10, 10),
      makeNode('c', 20, 20),
      makeNode('d', 30, 30),
    ];
    const edges: BrainstormingEdge[] = [
      { id: 'e1', source: 'a', target: 'b' },
      { id: 'e2', source: 'b', target: 'c' },
      { id: 'e3', source: 'c', target: 'a' },
      { id: 'e4', source: 'd', target: 'b' },
    ];
    const measured: NodeDimensionMap = {
      a: { w: 220, h: 130 },
      b: { w: 220, h: 130 },
      c: { w: 220, h: 130 },
      d: { w: 220, h: 130 },
    };

    const result = autoLayoutBoard(nodes, edges, measured);
    expect(result.nodes).toHaveLength(4);
    expect(hasAnyOverlap(result.nodes, measured)).toBe(false);
  });

  it('arranges standalone sticky-note boards into a grid without overlaps', () => {
    const nodes = Array.from({ length: 6 }, (_, i) => makeNode(`n-${i}`, 50, 50));
    const measured: NodeDimensionMap = Object.fromEntries(
      nodes.map((n, i) => [n.id, { w: 240, h: i % 2 === 0 ? 120 : 240 }])
    );

    const result = autoLayoutBoard(nodes, [], measured);
    expect(hasAnyOverlap(result.nodes, measured)).toBe(false);
    expect(result.movedCount).toBeGreaterThan(0);
  });
});
