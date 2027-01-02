import type {
  EditorDocument,
  EditorLayoutLine,
  EditorSignatureLineRunData,
} from "@/core/model.js";
import { resolveImageSrc } from "@/core/model.js";

export interface SignatureLineRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface SignatureLinePlaceholderGeometry {
  border: SignatureLineRect;
  baseline: { x1: number; y1: number; x2: number; y2: number };
  markA: { x1: number; y1: number; x2: number; y2: number };
  markB: { x1: number; y1: number; x2: number; y2: number };
}

/** Resolve the inline box of a signature line occupying a line slot. */
export function resolveInlineSignatureLineRect(options: {
  line: EditorLayoutLine;
  slotLeft: number;
  originX: number;
  originY: number;
  width: number;
  height: number;
}): SignatureLineRect {
  const width = Math.max(1, options.width);
  const height = Math.max(1, options.height);
  return {
    left: options.originX + options.slotLeft,
    top: options.originY + options.line.top + options.line.height - height,
    width,
    height,
  };
}

/** Resolve the preview image source for a signature line, if one exists. */
export function resolveSignatureLinePreviewSource(
  document: Pick<EditorDocument, "assets"> | undefined,
  data: EditorSignatureLineRunData,
): string | undefined {
  if (data.preview?.src) {
    const resolved = resolveImageSrc(document, data.preview.src);
    if (resolved) return resolved;
  }
  return data.preview?.linkedSrc || undefined;
}

/**
 * Deterministic geometry for the placeholder painted when a signature line has
 * no paintable preview (for example EMF/WMF previews, which the browser canvas
 * and PDF rasterizer cannot decode).
 */
export function resolveSignatureLinePlaceholderGeometry(
  rect: SignatureLineRect,
): SignatureLinePlaceholderGeometry {
  const width = Math.max(1, rect.width);
  const height = Math.max(1, rect.height);
  const baselineY = rect.top + height * 0.72;
  const lineX1 = rect.left + width * 0.08;
  const lineX2 = rect.left + width * 0.92;
  const markSize = Math.min(height * 0.28, width * 0.12, 16);
  const markLeft = lineX1;
  const markTop = baselineY - markSize;
  const markBottom = baselineY;
  return {
    border: {
      left: rect.left + 0.5,
      top: rect.top + 0.5,
      width: Math.max(0, width - 1),
      height: Math.max(0, height - 1),
    },
    baseline: { x1: lineX1, y1: baselineY, x2: lineX2, y2: baselineY },
    markA: {
      x1: markLeft,
      y1: markTop,
      x2: markLeft + markSize,
      y2: markBottom,
    },
    markB: {
      x1: markLeft + markSize,
      y1: markTop,
      x2: markLeft,
      y2: markBottom,
    },
  };
}
