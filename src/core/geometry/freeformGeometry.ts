import type { EditorFreeformInk, EditorShapeFreeform } from "@/core/model.js";

export type FreeformSegment =
  | { type: "move"; x: number; y: number }
  | { type: "line"; x: number; y: number }
  | { type: "close" };

export interface FreeformSegmentOptions {
  /** Only closed, filled paths (for shape fills). */
  fillOnly?: boolean;
  /** Extra offset applied after scaling, in the target coordinate space. */
  offsetX?: number;
  offsetY?: number;
}

/** Converts freeform paths to line segments scaled into a shape frame. */
export function freeformPathSegments(
  freeform: EditorShapeFreeform,
  x: number,
  y: number,
  width: number,
  height: number,
  options: FreeformSegmentOptions = {},
): FreeformSegment[] {
  if (options.fillOnly && freeform.ink) return [];
  const coordinateWidth =
    freeform.width && freeform.width > 0 ? freeform.width : width;
  const coordinateHeight =
    freeform.height && freeform.height > 0 ? freeform.height : height;
  const scaleX = width / Math.max(1e-6, coordinateWidth);
  const scaleY = height / Math.max(1e-6, coordinateHeight);
  const offsetX = x + (options.offsetX ?? 0);
  const offsetY = y + (options.offsetY ?? 0);
  const segments: FreeformSegment[] = [];
  for (const path of freeform.paths) {
    if (options.fillOnly && (!path.closed || path.fill === false)) continue;
    if (path.points.length === 0) continue;
    const first = path.points[0]!;
    segments.push({
      type: "move",
      x: offsetX + first.x * scaleX,
      y: offsetY + first.y * scaleY,
    });
    for (let index = 1; index < path.points.length; index += 1) {
      const point = path.points[index]!;
      segments.push({
        type: "line",
        x: offsetX + point.x * scaleX,
        y: offsetY + point.y * scaleY,
      });
    }
    if (path.closed) segments.push({ type: "close" });
  }
  return segments;
}

const INK_TOOLS: Record<string, EditorFreeformInk["tool"]> = {
  pen: "pen",
  pencil: "pencil",
  highlighter: "highlighter",
};

export function parseInkShapeName(name: string): EditorFreeformInk | undefined {
  const words = name.trim().split(/\s+/);
  if (words[0] !== "Ink") return undefined;
  const tool = INK_TOOLS[(words[1] ?? "").toLowerCase()];
  if (!tool) return undefined;
  const id = words[2];
  if (!id || !/^\d+$/.test(id)) return undefined;
  const orderWord = words[3];
  const order = orderWord?.startsWith("#")
    ? Number.parseInt(orderWord.slice(1), 10)
    : undefined;
  return {
    tool,
    ...(order !== undefined && Number.isFinite(order) && order >= 0
      ? { order }
      : {}),
  };
}

export function inkShapeName(
  tool: EditorFreeformInk["tool"],
  id: string | number,
  order?: number,
): string {
  const label =
    tool === "pen" ? "Pen" : tool === "pencil" ? "Pencil" : "Highlighter";
  return `Ink ${label} ${id}${order !== undefined ? ` #${order}` : ""}`;
}
