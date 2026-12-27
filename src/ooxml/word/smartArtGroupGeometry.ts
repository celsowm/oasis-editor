import type { PresetPathSegment } from "@/layoutProjection/presetGeometry/types.js";
import {
  dotVec,
  rotateVec,
  toRadians,
} from "@/core/geometry/objectTransform.js";
import type { SmartArtBox, SmartArtPoint } from "./smartArtSceneGeometry.js";

/** The box is measured on the original axes. The basis and origin map those
 * coordinates to the final drawing, including all enclosing groups. */
export interface GroupOrientation {
  horizontal: SmartArtPoint;
  vertical: SmartArtPoint;
  origin: SmartArtPoint;
  rotation: number;
  reflected: boolean;
}

function project(basis: GroupOrientation, x: number, y: number): SmartArtPoint {
  const { horizontal, vertical, origin } = basis;
  const px = origin.x + horizontal.x * x + vertical.x * y;
  const py = origin.y + horizontal.y * x + vertical.y * y;
  if (
    !Number.isFinite(px) ||
    !Number.isFinite(py) ||
    Math.abs(px) > 100_000 ||
    Math.abs(py) > 100_000
  )
    throw Error("SmartArt coordinates outside drawing limits");
  return { x: px, y: py };
}

export function composeGroupOrientation(
  parent: GroupOrientation | undefined,
  frame: SmartArtBox,
  scaleX: number,
  scaleY: number,
  rotation: number,
  flipH: boolean,
  flipV: boolean,
): GroupOrientation | undefined {
  if (!rotation && !flipH && !flipV) return parent;
  const cx = frame.x + frame.width / 2;
  const cy = frame.y + frame.height / 2;
  const radians = toRadians(rotation);
  const xAxis = rotateVec({ x: flipH ? -1 : 1, y: 0 }, radians);
  const yAxis = rotateVec({ x: 0, y: flipV ? -1 : 1 }, radians);
  // Apply the group rotation in its parent's units before fitting the drawing.
  const aspect = scaleX / scaleY;
  const horizontal = { x: xAxis.x, y: xAxis.y / aspect };
  const vertical = { x: yAxis.x * aspect, y: yAxis.y };
  const local = {
    rotation,
    reflected: flipH !== flipV,
    horizontal,
    vertical,
    origin: {
      x: cx - horizontal.x * cx - vertical.x * cy,
      y: cy - horizontal.y * cx - vertical.y * cy,
    },
  };
  if (!parent) return local;
  const vector = (v: SmartArtPoint): SmartArtPoint => ({
    x: parent.horizontal.x * v.x + parent.vertical.x * v.y,
    y: parent.horizontal.y * v.x + parent.vertical.y * v.y,
  });
  return {
    horizontal: vector(horizontal),
    vertical: vector(vertical),
    origin: project(parent, local.origin.x, local.origin.y),
    rotation: parent.rotation + (parent.reflected ? -rotation : rotation),
    reflected: parent.reflected !== local.reflected,
  };
}

export function orientGroupPath(
  path: PresetPathSegment[],
  orientation: GroupOrientation | undefined,
): PresetPathSegment[] {
  if (!orientation) return path;
  return path.map((segment): PresetPathSegment => {
    if (segment.type === "close") return segment;
    const end = project(orientation, segment.x, segment.y);
    if (segment.type !== "cubic") return { type: segment.type, ...end };
    const a = project(orientation, segment.x1, segment.y1);
    const b = project(orientation, segment.x2, segment.y2);
    return { type: "cubic", ...end, x1: a.x, y1: a.y, x2: b.x, y2: b.y };
  });
}

export function orientGroupTextFrame(
  box: SmartArtBox,
  orientation: GroupOrientation,
): { box: SmartArtBox; rotation: number; fontScale: number } {
  const { horizontal, vertical } = orientation;
  const sx = Math.hypot(horizontal.x, horizontal.y);
  const sy = Math.hypot(vertical.x, vertical.y);
  // The shared text layout supports a rotated rectangular frame, not shear.
  if (Math.abs(dotVec(horizontal, vertical)) > 1e-9 * sx * sy)
    throw Error("Sheared SmartArt label");
  const center = project(
    orientation,
    box.x + box.width / 2,
    box.y + box.height / 2,
  );
  const width = box.width * sx;
  const height = box.height * sy;
  // Reflection moves the text frame, but glyphs keep their reading direction.
  const rotation = orientation.rotation % 360;
  if (width > 100_000 || height > 100_000)
    throw Error("SmartArt label outside drawing limits");
  return {
    box: { x: center.x - width / 2, y: center.y - height / 2, width, height },
    rotation,
    fontScale: sy,
  };
}
