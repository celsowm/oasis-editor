// Shared cached-DSP shape hit geometry. Match the Canvas non-zero fill rule
// and reverse paint order. Cubics are adaptively flattened in local CSS
// pixels, not the screen-space object bounding rectangle.
import { rotateVec, toRadians } from "@/core/geometry/objectTransform.js";
import type { PresetPathSegment } from "@/layoutProjection/presetGeometry/types.js";
import type {
  CachedSmartArtScene,
  CachedSmartArtShape,
} from "./smartArtCachedScene.js";
import type { SmartArtPoint } from "./smartArtSceneGeometry.js";

interface Subpath {
  points: SmartArtPoint[];
  closed: boolean;
}
function distanceToSegmentSquared(
  p: SmartArtPoint,
  a: SmartArtPoint,
  b: SmartArtPoint,
): number {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    len = dx * dx + dy * dy;
  const t =
    len > 0
      ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len))
      : 0;
  return (p.x - a.x - t * dx) ** 2 + (p.y - a.y - t * dy) ** 2;
}
const midpoint = (a: SmartArtPoint, b: SmartArtPoint): SmartArtPoint => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
});

function flatten(path: readonly PresetPathSegment[]): Subpath[] | undefined {
  const result: Subpath[] = [];
  let current: Subpath | undefined,
    total = 0;
  function push(point: SmartArtPoint): void {
    if (
      !current ||
      ++total > 16384 ||
      !Number.isFinite(point.x) ||
      !Number.isFinite(point.y)
    )
      throw Error("Unsupported cache hit path");
    current.points.push(point);
  }
  function cubic(
    a: SmartArtPoint,
    b: SmartArtPoint,
    c: SmartArtPoint,
    d: SmartArtPoint,
    depth: number,
  ): void {
    // Bound each curve's distance to its chord; use de Casteljau subdivision.
    // Reject pathological shapes rather than selecting a bounding-box guess.
    const tolerance = 0.2 ** 2;
    if (
      Math.max(
        distanceToSegmentSquared(b, a, d),
        distanceToSegmentSquared(c, a, d),
      ) <= tolerance
    ) {
      push(d);
      return;
    }
    if (depth >= 14) throw Error("Cache curve hit subdivision limit");
    const ab = midpoint(a, b),
      bc = midpoint(b, c),
      cd = midpoint(c, d),
      abc = midpoint(ab, bc),
      bcd = midpoint(bc, cd),
      m = midpoint(abc, bcd);
    cubic(a, ab, abc, m, depth + 1);
    cubic(m, bcd, cd, d, depth + 1);
  }
  try {
    for (const segment of path) {
      if (segment.type === "move") {
        current = { points: [], closed: false };
        result.push(current);
        push(segment);
      } else if (segment.type === "line") {
        if (!current || current.closed) return undefined;
        push(segment);
      } else if (segment.type === "cubic") {
        const from = current?.points.at(-1);
        if (!from || current?.closed) return undefined;
        cubic(
          from,
          { x: segment.x1, y: segment.y1 },
          { x: segment.x2, y: segment.y2 },
          segment,
          0,
        );
      } else {
        if (!current || current.closed) return undefined;
        current.closed = true;
      }
    }
    return result;
  } catch {
    return undefined;
  }
}
function insideFill(
  subpaths: readonly Subpath[],
  point: SmartArtPoint,
): boolean {
  let winding = 0;
  for (const path of subpaths) {
    const pts = path.points;
    if (pts.length < 3) continue;
    // Canvas closes open subpaths implicitly for filling.
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]!,
        b = pts[(i + 1) % pts.length]!;
      const cross =
        (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x);
      if (distanceToSegmentSquared(point, a, b) <= 1e-12) return true;
      if (a.y <= point.y && b.y > point.y && cross > 0) winding++;
      else if (a.y > point.y && b.y <= point.y && cross < 0) winding--;
    }
  }
  return winding !== 0;
}
function insideStroke(
  subpaths: readonly Subpath[],
  point: SmartArtPoint,
  lineWidth: number,
): boolean {
  const threshold = (lineWidth / 2) ** 2;
  return subpaths.some((path) => {
    for (let i = 1; i < path.points.length; i++)
      if (
        distanceToSegmentSquared(point, path.points[i - 1]!, path.points[i]!) <=
        threshold
      )
        return true;
    return (
      path.closed &&
      path.points.length > 1 &&
      distanceToSegmentSquared(point, path.points.at(-1)!, path.points[0]!) <=
        threshold
    );
  });
}
function insideTextFrame(
  shape: CachedSmartArtShape,
  point: SmartArtPoint,
): boolean {
  if (!shape.text?.paragraphs.some((p) => p.text)) return false;
  const b = shape.text.box;
  const offset = {
    x: point.x - b.x - b.width / 2,
    y: point.y - b.y - b.height / 2,
  };
  const local = shape.text.rotation
    ? rotateVec(offset, -toRadians(shape.text.rotation))
    : offset;
  return (
    b.width > 0 &&
    b.height > 0 &&
    Math.abs(local.x) <= b.width / 2 &&
    Math.abs(local.y) <= b.height / 2
  );
}

/** Return an eligible logical node only when the actual topmost painted shape
 * owns that node. Decorative fills and unsupported visible shapes occlude
 * lower nodes, not click through to them. Transparent padding is not a hit. */
export function hitTestCachedSmartArtNode(
  scene: CachedSmartArtScene,
  point: SmartArtPoint,
  eligible: ReadonlySet<string>,
): string | undefined {
  if (
    !Number.isFinite(point.x) ||
    !Number.isFinite(point.y) ||
    point.x < 0 ||
    point.y < 0 ||
    point.x > scene.width ||
    point.y > scene.height ||
    !eligible.size
  )
    return undefined;
  for (let i = scene.shapes.length - 1; i >= 0; i--) {
    const shape = scene.shapes[i]!;
    const paths = flatten(shape.path);
    // Conservatively stop if we cannot establish z-order at this point.
    if (!paths) return undefined;
    const interior = insideFill(paths, point);
    const filled = Boolean(shape.fill) && interior;
    const stroked =
      Boolean(shape.stroke) &&
      shape.lineWidth > 0 &&
      insideStroke(paths, point, shape.lineWidth);
    const textArea = interior && insideTextFrame(shape, point);
    if (filled || stroked || textArea)
      return shape.text && eligible.has(shape.logicalId)
        ? shape.logicalId
        : undefined;
  }
  return undefined;
}
