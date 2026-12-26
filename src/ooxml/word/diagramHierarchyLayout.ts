import type {
  DiagramGraph,
  DiagramPoint,
  DiagramConnection,
} from "./diagramGraph.js";

/** OX-022 B2: deterministic preview layout, not the SmartArt layout interpreter. */
export interface HierarchyLayoutOptions {
  readonly nodeWidth: number;
  readonly nodeHeight: number;
  readonly columnGap: number;
  readonly rowGap: number;
}

export interface HierarchyLayoutNode {
  readonly id: string;
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface HierarchyLayoutEdge {
  readonly id: string;
  readonly sourceId: string;
  readonly destinationId: string;
  readonly path: readonly { x: number; y: number }[];
}

export interface HierarchyLayout {
  readonly width: number;
  readonly height: number;
  readonly nodes: readonly HierarchyLayoutNode[];
  readonly edges: readonly HierarchyLayoutEdge[];
}

const DEFAULT_OPTIONS: HierarchyLayoutOptions = {
  nodeWidth: 144,
  nodeHeight: 64,
  columnGap: 24,
  rowGap: 40,
};

const MAX_POINTS = 1000;
const MAX_DEPTH = 64;
const MAX_DIMENSION = 1_000_000;

function validOptions(options: HierarchyLayoutOptions): boolean {
  return [
    options.nodeWidth,
    options.nodeHeight,
    options.columnGap,
    options.rowGap,
  ].every((value) => Number.isFinite(value) && value > 0 && value <= 4096);
}

function sortChildren(edges: DiagramConnection[]): boolean {
  const explicit = edges.filter((edge) => edge.sourceOrder !== undefined);
  if (explicit.length === 0) return true;
  if (explicit.length !== edges.length) return false;
  const orders = new Set<number>();
  for (const edge of explicit) {
    const order = edge.sourceOrder!;
    if (
      !Number.isInteger(order) ||
      order < 0 ||
      order > 0xffffffff ||
      orders.has(order)
    ) {
      return false;
    }
    orders.add(order);
  }
  edges.sort((a, b) => a.sourceOrder! - b.sourceOrder!);
  return true;
}

/**
 * Qualify a narrow parent-of tree (optionally headed by one invisible doc
 * point). Reject unsupported point/edge types, cycles, multiple parents,
 * ambiguous sibling ordering and disconnected components. Never mutate graph.
 * Coordinates are abstract layout units; all boxes fit within the result.
 */
export function layoutDiagramHierarchy(
  graph: DiagramGraph,
  options: HierarchyLayoutOptions = DEFAULT_OPTIONS,
): HierarchyLayout | undefined {
  if (
    !validOptions(options) ||
    graph.points.length === 0 ||
    graph.points.length > MAX_POINTS ||
    graph.connections.length >= graph.points.length
  ) {
    return undefined;
  }
  const points = new Map<string, DiagramPoint>();
  let docId: string | undefined;
  for (const point of graph.points) {
    if (!point.id || points.has(point.id)) return undefined;
    if (point.type === "doc") {
      if (docId !== undefined || point.text !== "") return undefined;
      docId = point.id;
    } else if (point.type !== "node") {
      return undefined;
    }
    points.set(point.id, point);
  }

  const children = new Map<string, DiagramConnection[]>();
  const parents = new Set<string>();
  const edgeIds = new Set<string>();
  for (const edge of graph.connections) {
    if (
      !edge.id ||
      edgeIds.has(edge.id) ||
      edge.type !== "parOf" ||
      !points.has(edge.sourceId) ||
      !points.has(edge.destinationId) ||
      edge.sourceId === edge.destinationId ||
      edge.destinationId === docId ||
      parents.has(edge.destinationId)
    ) {
      return undefined;
    }
    edgeIds.add(edge.id);
    parents.add(edge.destinationId);
    const siblings = children.get(edge.sourceId) ?? [];
    siblings.push(edge);
    children.set(edge.sourceId, siblings);
  }
  for (const siblings of children.values()) {
    if (!sortChildren(siblings)) return undefined;
  }

  const roots = graph.points.filter((point) => !parents.has(point.id));
  if (roots.length !== 1) return undefined;
  const root = roots[0]!;
  if (docId !== undefined && root.id !== docId) return undefined;
  const visibleRoots =
    root.id === docId
      ? (children.get(root.id) ?? []).map((edge) => edge.destinationId)
      : [root.id];
  if (visibleRoots.length === 0) return undefined;

  const { nodeWidth, nodeHeight, columnGap, rowGap } = options;
  const widths = new Map<string, number>();
  const seen = new Set<string>();
  let maxDepth = 0;
  function measure(id: string, depth: number): number | undefined {
    if (depth > MAX_DEPTH || seen.has(id)) return undefined;
    seen.add(id);
    maxDepth = Math.max(maxDepth, depth);
    const outgoing = children.get(id) ?? [];
    let width = 0;
    for (const edge of outgoing) {
      const childWidth = measure(edge.destinationId, depth + 1);
      if (childWidth === undefined) return undefined;
      width += childWidth;
    }
    width += Math.max(0, outgoing.length - 1) * columnGap;
    width = Math.max(nodeWidth, width);
    if (width > MAX_DIMENSION) return undefined;
    widths.set(id, width);
    return width;
  }
  let totalWidth = (visibleRoots.length - 1) * columnGap;
  for (const id of visibleRoots) {
    const width = measure(id, 0);
    if (width === undefined) return undefined;
    totalWidth += width;
  }
  const totalHeight = (maxDepth + 1) * nodeHeight + maxDepth * rowGap;
  if (
    seen.size !== points.size - (docId === undefined ? 0 : 1) ||
    totalWidth > MAX_DIMENSION ||
    totalHeight > MAX_DIMENSION
  ) {
    return undefined;
  }

  const nodes: HierarchyLayoutNode[] = [];
  const edges: HierarchyLayoutEdge[] = [];
  const positions = new Map<string, HierarchyLayoutNode>();
  function place(id: string, left: number, depth: number): void {
    const width = widths.get(id)!;
    const node: HierarchyLayoutNode = {
      id,
      text: points.get(id)!.text,
      x: left + (width - nodeWidth) / 2,
      y: depth * (nodeHeight + rowGap),
      width: nodeWidth,
      height: nodeHeight,
    };
    nodes.push(node);
    positions.set(id, node);
    let cursor = left;
    for (const edge of children.get(id) ?? []) {
      place(edge.destinationId, cursor, depth + 1);
      cursor += widths.get(edge.destinationId)! + columnGap;
    }
  }
  let cursor = 0;
  for (const id of visibleRoots) {
    place(id, cursor, 0);
    cursor += widths.get(id)! + columnGap;
  }
  for (const source of nodes) {
    for (const edge of children.get(source.id) ?? []) {
      const target = positions.get(edge.destinationId)!;
      const sx = source.x + source.width / 2;
      const sy = source.y + source.height;
      const tx = target.x + target.width / 2;
      const ty = target.y;
      const middle = (sy + ty) / 2;
      edges.push({
        id: edge.id,
        sourceId: source.id,
        destinationId: target.id,
        path: [
          { x: sx, y: sy },
          { x: sx, y: middle },
          { x: tx, y: middle },
          { x: tx, y: ty },
        ],
      });
    }
  }
  return { width: totalWidth, height: totalHeight, nodes, edges };
}
