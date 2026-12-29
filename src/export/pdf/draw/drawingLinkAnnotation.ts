import type { OasisPdfWriter } from "@/export/pdf/OasisPdfWriter.js";

export interface DrawingLinkRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

function rotatedBounds(
  rect: DrawingLinkRect,
  rotationDeg: number | undefined,
): DrawingLinkRect {
  if (
    rotationDeg === undefined ||
    !Number.isFinite(rotationDeg) ||
    rotationDeg % 360 === 0
  ) {
    return rect;
  }
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  const radians = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const [dx, dy] of [
    [-rect.width / 2, -rect.height / 2],
    [rect.width / 2, -rect.height / 2],
    [rect.width / 2, rect.height / 2],
    [-rect.width / 2, rect.height / 2],
  ] as const) {
    const x = cx + dx * cos - dy * sin;
    const y = cy + dx * sin + dy * cos;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return {
    x: minX,
    y: minY,
    width: Math.max(0, maxX - minX),
    height: Math.max(0, maxY - minY),
  };
}

/**
 * Adds a clickable PDF link annotation over a drawing's displayed bounds.
 * Coordinates are in the writer's top-left point space. Internal `#anchor`
 * targets become named-destination jumps; other targets become URI actions.
 */
export function addDrawingLinkAnnotation(
  writer: OasisPdfWriter,
  pageIndex: number,
  hyperlink: string | undefined,
  rect: DrawingLinkRect,
  rotationDeg?: number,
): void {
  const href = hyperlink?.trim();
  if (!href || href === "#" || rect.width <= 0 || rect.height <= 0) return;
  const bounds = rotatedBounds(rect, rotationDeg);
  if (bounds.width <= 0 || bounds.height <= 0) return;
  const isInternal = href.startsWith("#");
  writer.addLinkAnnotation(pageIndex, {
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    ...(isInternal ? { destName: href.slice(1) } : { uri: href }),
  });
}
