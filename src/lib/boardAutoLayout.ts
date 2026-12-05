import { BrainstormingEdge, BrainstormingNode } from '../types/brainstorming';

export interface NodeBoxSize {
  w: number;
  h: number;
}

export type NodeDimensionMap = Record<string, NodeBoxSize>;

export interface AutoLayoutResult {
  nodes: BrainstormingNode[];
  movedCount: number;
}

const H_GAP = 36;
const V_GAP = 56;
const GRID_GAP_X = 36;
const GRID_GAP_Y = 36;
const COMPONENT_GAP_X = 96;
const SECTION_GAP_Y = 84;
const ORIGIN_X = 120;
const ORIGIN_Y = 100;

function getEffectiveSize(node: BrainstormingNode, measuredSizes: NodeDimensionMap): NodeBoxSize {
  const measured = measuredSizes[node.id];
  const fallbackW = node.data?.width || 220;
  const fallbackH = node.data?.height || (node.data?.imageUrl ? 260 : 130);
  return {
    w: Math.max(140, Math.round(measured?.w || fallbackW)),
    h: Math.max(80, Math.round(measured?.h || fallbackH)),
  };
}

function compareByPosition(a: BrainstormingNode, b: BrainstormingNode): number {
  const dx = (a.position?.x || 0) - (b.position?.x || 0);
  if (Math.abs(dx) > 8) return dx;
  return (a.position?.y || 0) - (b.position?.y || 0);
}

function pickComponentRoot(
  componentIds: string[],
  nodeMap: Map<string, BrainstormingNode>,
  incoming: Map<string, string[]>,
  outgoing: Map<string, string[]>
): string {
  return [...componentIds].sort((aId, bId) => {
    const a = nodeMap.get(aId)!;
    const b = nodeMap.get(bId)!;

    const aIsRootKind = a.data?.kind === 'root' || a.type === 'root' ? 0 : 1;
    const bIsRootKind = b.data?.kind === 'root' || b.type === 'root' ? 0 : 1;
    if (aIsRootKind !== bIsRootKind) return aIsRootKind - bIsRootKind;

    const aIn = incoming.get(aId)?.length || 0;
    const bIn = incoming.get(bId)?.length || 0;
    const aZeroIn = aIn === 0 ? 0 : 1;
    const bZeroIn = bIn === 0 ? 0 : 1;
    if (aZeroIn !== bZeroIn) return aZeroIn - bZeroIn;

    const aOut = outgoing.get(aId)?.length || 0;
    const bOut = outgoing.get(bId)?.length || 0;
    if (aOut !== bOut) return bOut - aOut;

    const dy = (a.position?.y || 0) - (b.position?.y || 0);
    if (dy !== 0) return dy;
    return (a.position?.x || 0) - (b.position?.x || 0);
  })[0];
}

function buildSpanningTree(
  rootId: string,
  componentIds: string[],
  nodeMap: Map<string, BrainstormingNode>,
  outgoing: Map<string, string[]>,
  undirected: Map<string, string[]>
): Map<string, string[]> {
  const children = new Map<string, string[]>();
  const visited = new Set<string>([rootId]);
  const queue: string[] = [rootId];

  const sortIds = (ids: string[]) =>
    [...ids].sort((a, b) => compareByPosition(nodeMap.get(a)!, nodeMap.get(b)!));

  const drainDirectedBfs = () => {
    while (queue.length > 0) {
      const current = queue.shift()!;
      const outs = sortIds(outgoing.get(current) || []);
      for (const nextId of outs) {
        if (!visited.has(nextId)) {
          visited.add(nextId);
          const list = children.get(current) || [];
          list.push(nextId);
          children.set(current, list);
          queue.push(nextId);
        }
      }
    }
  };

  drainDirectedBfs();

  // Attach any remaining unvisited nodes in multi-root DAGs or reversed-edge pairs
  while (visited.size < componentIds.length) {
    let attached = false;
    for (const candidateId of sortIds(componentIds)) {
      if (visited.has(candidateId)) continue;
      const neighbors = sortIds(undirected.get(candidateId) || []);
      const visitedParent = neighbors.find((n) => visited.has(n));
      if (visitedParent) {
        visited.add(candidateId);
        const list = children.get(visitedParent) || [];
        list.push(candidateId);
        children.set(visitedParent, list);
        queue.push(candidateId);
        drainDirectedBfs();
        attached = true;
        break;
      }
    }
    if (!attached) break;
  }

  return children;
}

/**
 * Computes a clean, overlap-free hierarchical layout for connected trees/mind-maps
 * and a balanced grid for isolated sticky notes using measured node sizes.
 */
export function autoLayoutBoard(
  nodes: BrainstormingNode[],
  edges: BrainstormingEdge[],
  measuredSizes: NodeDimensionMap = {}
): AutoLayoutResult {
  if (!Array.isArray(nodes) || nodes.length === 0) {
    return { nodes: nodes || [], movedCount: 0 };
  }

  const nodeMap = new Map<string, BrainstormingNode>();
  const sizeMap = new Map<string, NodeBoxSize>();
  for (const node of nodes) {
    nodeMap.set(node.id, node);
    sizeMap.set(node.id, getEffectiveSize(node, measuredSizes));
  }

  const incoming = new Map<string, string[]>();
  const outgoing = new Map<string, string[]>();
  const undirected = new Map<string, string[]>();
  const seenEdges = new Set<string>();

  for (const edge of edges || []) {
    if (!edge || edge.source === edge.target) continue;
    if (!nodeMap.has(edge.source) || !nodeMap.has(edge.target)) continue;
    const key = `${edge.source}->${edge.target}`;
    if (seenEdges.has(key)) continue;
    seenEdges.add(key);

    outgoing.set(edge.source, [...(outgoing.get(edge.source) || []), edge.target]);
    incoming.set(edge.target, [...(incoming.get(edge.target) || []), edge.source]);
    undirected.set(edge.source, [...(undirected.get(edge.source) || []), edge.target]);
    undirected.set(edge.target, [...(undirected.get(edge.target) || []), edge.source]);
  }

  const visitedComp = new Set<string>();
  const treeComponents: string[][] = [];
  const isolatedNodes: BrainstormingNode[] = [];

  for (const node of nodes) {
    if (visitedComp.has(node.id)) continue;
    const comp: string[] = [];
    const queue = [node.id];
    visitedComp.add(node.id);

    while (queue.length > 0) {
      const curr = queue.shift()!;
      comp.push(curr);
      for (const nb of undirected.get(curr) || []) {
        if (!visitedComp.has(nb)) {
          visitedComp.add(nb);
          queue.push(nb);
        }
      }
    }

    if (comp.length === 1) {
      isolatedNodes.push(nodeMap.get(comp[0])!);
    } else {
      treeComponents.push(comp);
    }
  }

  // Sort larger mind-map trees first, then left-to-right
  treeComponents.sort((a, b) => {
    if (b.length !== a.length) return b.length - a.length;
    const aMinX = Math.min(...a.map((id) => nodeMap.get(id)!.position?.x || 0));
    const bMinX = Math.min(...b.map((id) => nodeMap.get(id)!.position?.x || 0));
    return aMinX - bMinX;
  });

  const nextPositions = new Map<string, { x: number; y: number }>();
  let cursorTreeX = ORIGIN_X;
  let maxTreeBottomY = ORIGIN_Y;

  for (const comp of treeComponents) {
    const rootId = pickComponentRoot(comp, nodeMap, incoming, outgoing);
    const childrenMap = buildSpanningTree(rootId, comp, nodeMap, outgoing, undirected);
    const subtreeWidths = new Map<string, number>();

    const computeSubtreeWidth = (nodeId: string): number => {
      const nodeW = sizeMap.get(nodeId)!.w;
      const kids = childrenMap.get(nodeId) || [];
      if (kids.length === 0) {
        subtreeWidths.set(nodeId, nodeW);
        return nodeW;
      }
      const kidsWidth =
        kids.reduce((acc, childId) => acc + computeSubtreeWidth(childId), 0) +
        (kids.length - 1) * H_GAP;
      const total = Math.max(nodeW, kidsWidth);
      subtreeWidths.set(nodeId, total);
      return total;
    };

    const placeSubtree = (nodeId: string, sliceX: number, yTop: number) => {
      const box = sizeMap.get(nodeId)!;
      const totalSliceW = subtreeWidths.get(nodeId) || box.w;
      const nodeX = Math.round(sliceX + (totalSliceW - box.w) / 2);
      const nodeY = Math.round(yTop);
      nextPositions.set(nodeId, { x: nodeX, y: nodeY });
      maxTreeBottomY = Math.max(maxTreeBottomY, nodeY + box.h);

      const kids = childrenMap.get(nodeId) || [];
      if (kids.length === 0) return;

      const kidsTotalW =
        kids.reduce((acc, c) => acc + (subtreeWidths.get(c) || sizeMap.get(c)!.w), 0) +
        (kids.length - 1) * H_GAP;
      let childCursorX = sliceX + (totalSliceW - kidsTotalW) / 2;
      const childY = yTop + box.h + V_GAP;

      for (const childId of kids) {
        const childSliceW = subtreeWidths.get(childId) || sizeMap.get(childId)!.w;
        placeSubtree(childId, childCursorX, childY);
        childCursorX += childSliceW + H_GAP;
      }
    };

    const treeW = computeSubtreeWidth(rootId);
    placeSubtree(rootId, cursorTreeX, ORIGIN_Y);
    cursorTreeX += treeW + COMPONENT_GAP_X;
  }

  // Place isolated / unlinked sticky notes in a clean, height-aware grid
  if (isolatedNodes.length > 0) {
    const sortedIsolated = [...isolatedNodes].sort((a, b) => {
      const dy = (a.position?.y || 0) - (b.position?.y || 0);
      if (Math.abs(dy) > 20) return dy;
      return (a.position?.x || 0) - (b.position?.x || 0);
    });

    const startY = treeComponents.length > 0 ? maxTreeBottomY + SECTION_GAP_Y : ORIGIN_Y;
    const totalTreeSpanW = treeComponents.length > 0 ? cursorTreeX - COMPONENT_GAP_X - ORIGIN_X : 0;
    const maxRowWidth =
      treeComponents.length > 0
        ? Math.max(880, totalTreeSpanW)
        : Math.max(880, Math.ceil(Math.sqrt(sortedIsolated.length)) * 280);

    let rowCursorX = ORIGIN_X;
    let rowCursorY = startY;
    let rowMaxH = 0;

    for (const iso of sortedIsolated) {
      const box = sizeMap.get(iso.id)!;
      if (rowCursorX > ORIGIN_X && rowCursorX + box.w > ORIGIN_X + maxRowWidth) {
        rowCursorX = ORIGIN_X;
        rowCursorY += rowMaxH + GRID_GAP_Y;
        rowMaxH = 0;
      }

      nextPositions.set(iso.id, {
        x: Math.round(rowCursorX),
        y: Math.round(rowCursorY),
      });

      rowCursorX += box.w + GRID_GAP_X;
      rowMaxH = Math.max(rowMaxH, box.h);
    }
  }

  let movedCount = 0;
  const layoutedNodes = nodes.map((node) => {
    const nextPos = nextPositions.get(node.id);
    if (!nextPos) return node;
    const prevX = Math.round(node.position?.x || 0);
    const prevY = Math.round(node.position?.y || 0);
    if (prevX !== nextPos.x || prevY !== nextPos.y) {
      movedCount += 1;
    }
    return {
      ...node,
      position: nextPos,
    };
  });

  return {
    nodes: layoutedNodes,
    movedCount,
  };
}
