import type { EditorLineArrowhead } from "@/core/model.js";

export interface ArrowPoint {
  x: number;
  y: number;
}

export type ArrowPathSegment =
  | { type: "move"; x: number; y: number }
  | { type: "line"; x: number; y: number }
  | {
      type: "cubic";
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      x: number;
      y: number;
    }
  | { type: "close" };

export interface ArrowheadGeometry {
  filled: ArrowPoint[][];
  strokes: Array<[ArrowPoint, ArrowPoint]>;
}

function sizeFactor(value: "sm" | "med" | "lg" | undefined): number {
  return value === "sm" ? 0.7 : value === "lg" ? 1.4 : 1;
}

function arrowheadFor(
  tip: ArrowPoint,
  neighbor: ArrowPoint,
  arrow: EditorLineArrowhead,
  lineWidth: number,
  result: ArrowheadGeometry,
): void {
  if (arrow.type === "none") return;
  const dx = tip.x - neighbor.x;
  const dy = tip.y - neighbor.y;
  const length = Math.hypot(dx, dy);
  if (!Number.isFinite(length) || length < 1e-6) return;
  const ux = dx / length;
  const uy = dy / length;
  const px = -uy;
  const py = ux;
  const size =
    Math.max(6, Math.max(0.75, lineWidth) * 3.5) * sizeFactor(arrow.length);
  const half =
    Math.max(3, Math.max(0.75, lineWidth) * 1.75) * sizeFactor(arrow.width);
  const at = (along: number, side: number): ArrowPoint => ({
    x: tip.x - ux * along + px * side,
    y: tip.y - uy * along + py * side,
  });
  if (arrow.type === "triangle") {
    result.filled.push([tip, at(size, half), at(size, -half)]);
    return;
  }
  if (arrow.type === "stealth") {
    result.filled.push([
      tip,
      at(size, half),
      at(size * 0.65, 0),
      at(size, -half),
    ]);
    return;
  }
  if (arrow.type === "diamond") {
    result.filled.push([
      tip,
      at(size * 0.5, half),
      at(size, 0),
      at(size * 0.5, -half),
    ]);
    return;
  }
  if (arrow.type === "oval") {
    const centerAlong = size * 0.5;
    const points: ArrowPoint[] = [];
    for (let index = 0; index < 12; index += 1) {
      const angle = (Math.PI * 2 * index) / 12;
      const along = centerAlong - Math.cos(angle) * size * 0.5;
      const side = Math.sin(angle) * half;
      points.push(at(along, side));
    }
    result.filled.push(points);
    return;
  }
  result.strokes.push([tip, at(size, half)], [tip, at(size, -half)]);
}

/** Resolve start/end arrowhead polygons for an open path in the same coordinate space. */
export function resolveArrowheadGeometry(
  segments: readonly ArrowPathSegment[],
  headEnd: EditorLineArrowhead | undefined,
  tailEnd: EditorLineArrowhead | undefined,
  lineWidth: number,
): ArrowheadGeometry {
  const result: ArrowheadGeometry = { filled: [], strokes: [] };
  if (
    (!headEnd || headEnd.type === "none") &&
    (!tailEnd || tailEnd.type === "none")
  ) {
    return result;
  }
  let start: ArrowPoint | undefined;
  let startNext: ArrowPoint | undefined;
  let lastPrev: ArrowPoint | undefined;
  let last: ArrowPoint | undefined;
  for (const segment of segments) {
    if (segment.type === "close") return result;
    if (segment.type === "move") {
      if (!start) {
        start = { x: segment.x, y: segment.y };
        last = start;
      }
      continue;
    }
    if (segment.type === "line") {
      const point = { x: segment.x, y: segment.y };
      if (!startNext) startNext = point;
      lastPrev = last;
      last = point;
      continue;
    }
    if (!startNext) startNext = { x: segment.x1, y: segment.y1 };
    lastPrev = { x: segment.x2, y: segment.y2 };
    last = { x: segment.x, y: segment.y };
  }
  if (!start || !startNext || !last) return result;
  if (headEnd) arrowheadFor(start, startNext, headEnd, lineWidth, result);
  if (tailEnd) {
    arrowheadFor(last, lastPrev ?? start, tailEnd, lineWidth, result);
  }
  return result;
}
