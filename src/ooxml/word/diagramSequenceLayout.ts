import type { DiagramGraph, DiagramPoint } from "./diagramGraph.js";
import type { HierarchyLayoutNode } from "./diagramHierarchyLayout.js";

export type SequenceLayoutKind = "horizontal" | "vertical" | "cycle";

export interface SequenceLayoutOptions {
  readonly nodeWidth: number;
  readonly nodeHeight: number;
  readonly gap: number;
}

interface Position {
  readonly x: number;
  readonly y: number;
}

export interface SequencePreviewConnector {
  readonly sourceId: string;
  readonly destinationId: string;
  readonly path: readonly Position[];
}

/** Preview connectors are generated geometry, not source DrawingML edges. */
export interface SequenceLayout {
  readonly kind: SequenceLayoutKind;
  readonly width: number;
  readonly height: number;
  readonly nodes: readonly HierarchyLayoutNode[];
  readonly connectors: readonly SequencePreviewConnector[];
}

const DEFAULT_OPTIONS: SequenceLayoutOptions = {
  nodeWidth: 144,
  nodeHeight: 64,
  gap: 40,
};
const MAX_NODES = 999;
const MAX_DIMENSION = 1_000_000;

/**
 * Qualify only a flat ordered list of semantic nodes under one document root.
 * The caller explicitly chooses the preview kind: the graph alone does not
 * identify a SmartArt layout definition. Do not reinterpret arbitrary graphs.
 */
function orderedPoints(graph: DiagramGraph): DiagramPoint[] | undefined {
  if (graph.points.length < 2 || graph.points.length > MAX_NODES + 1) {
    return undefined;
  }
  const points = new Map<string, DiagramPoint>();
  let rootId: string | undefined;
  for (const point of graph.points) {
    if (!point.id || points.has(point.id)) return undefined;
    if (point.type === "doc") {
      if (rootId !== undefined || point.text !== "") return undefined;
      rootId = point.id;
    } else if (point.type !== "node") {
      return undefined;
    }
    points.set(point.id, point);
  }
  if (rootId === undefined || graph.connections.length !== points.size - 1) {
    return undefined;
  }
  const edges = [...graph.connections];
  const destinations = new Set<string>();
  const ids = new Set<string>();
  const orders = new Set<number>();
  let explicitOrders = 0;
  for (const edge of edges) {
    if (
      !edge.id ||
      ids.has(edge.id) ||
      edge.type !== "parOf" ||
      edge.sourceId !== rootId ||
      edge.destinationId === rootId ||
      !points.has(edge.destinationId) ||
      destinations.has(edge.destinationId)
    ) {
      return undefined;
    }
    ids.add(edge.id);
    destinations.add(edge.destinationId);
    if (edge.sourceOrder !== undefined) {
      const order = edge.sourceOrder;
      if (
        !Number.isInteger(order) ||
        order < 0 ||
        order > 0xffffffff ||
        orders.has(order)
      ) {
        return undefined;
      }
      explicitOrders++;
      orders.add(order);
    }
  }
  if (explicitOrders !== 0 && explicitOrders !== edges.length) {
    return undefined;
  }
  if (explicitOrders > 0) {
    edges.sort((a, b) => a.sourceOrder! - b.sourceOrder!);
  }
  return edges.map((edge) => points.get(edge.destinationId)!);
}

function center(node: HierarchyLayoutNode): Position {
  return { x: node.x + node.width / 2, y: node.y + node.height / 2 };
}

/** Intersect a ray from a node center toward another center with its box. */
function boundary(node: HierarchyLayoutNode, toward: Position): Position {
  const from = center(node);
  const dx = toward.x - from.x;
  const dy = toward.y - from.y;
  const scale =
    1 /
    Math.max(Math.abs(dx) / (node.width / 2), Math.abs(dy) / (node.height / 2));
  return { x: from.x + dx * scale, y: from.y + dy * scale };
}

/**
 * Generate fixed-size boxes and boundary-to-boundary connector paths. The
 * circular radius uses the box diagonal plus gap as a conservative minimum
 * chord length, so adjacent and non-adjacent boxes cannot overlap.
 */
export function layoutDiagramSequence(
  graph: DiagramGraph,
  kind: SequenceLayoutKind,
  options: SequenceLayoutOptions = DEFAULT_OPTIONS,
): SequenceLayout | undefined {
  if (kind !== "horizontal" && kind !== "vertical" && kind !== "cycle") {
    return undefined;
  }
  const { nodeWidth, nodeHeight, gap } = options;
  if (
    ![nodeWidth, nodeHeight, gap].every(
      (value) => Number.isFinite(value) && value > 0 && value <= 4096,
    )
  ) {
    return undefined;
  }
  const points = orderedPoints(graph);
  if (!points || (kind === "cycle" && points.length < 3)) return undefined;

  const count = points.length;
  const radius =
    kind === "cycle"
      ? (Math.hypot(nodeWidth, nodeHeight) + gap) /
        (2 * Math.sin(Math.PI / count))
      : 0;
  const width =
    kind === "horizontal"
      ? count * nodeWidth + (count - 1) * gap
      : kind === "vertical"
        ? nodeWidth
        : 2 * radius + nodeWidth;
  const height =
    kind === "vertical"
      ? count * nodeHeight + (count - 1) * gap
      : kind === "horizontal"
        ? nodeHeight
        : 2 * radius + nodeHeight;
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width > MAX_DIMENSION ||
    height > MAX_DIMENSION
  ) {
    return undefined;
  }

  const nodes = points.map((point, i): HierarchyLayoutNode => {
    const angle = (2 * Math.PI * i) / count - Math.PI / 2;
    return {
      id: point.id,
      text: point.text,
      x:
        kind === "horizontal"
          ? i * (nodeWidth + gap)
          : kind === "vertical"
            ? 0
            : Math.max(0, radius * (1 + Math.cos(angle))),
      y:
        kind === "vertical"
          ? i * (nodeHeight + gap)
          : kind === "horizontal"
            ? 0
            : Math.max(0, radius * (1 + Math.sin(angle))),
      width: nodeWidth,
      height: nodeHeight,
    };
  });
  const connectors: SequencePreviewConnector[] = [];
  const edgeCount = kind === "cycle" ? count : count - 1;
  for (let i = 0; i < edgeCount; i++) {
    const source = nodes[i]!;
    const target = nodes[(i + 1) % count]!;
    connectors.push({
      sourceId: source.id,
      destinationId: target.id,
      path: [
        boundary(source, center(target)),
        boundary(target, center(source)),
      ],
    });
  }
  return { kind, width, height, nodes, connectors };
}
