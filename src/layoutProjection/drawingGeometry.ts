import type {
  EditorDrawingRelativeSize,
  EditorPageSettings,
} from "@/core/model.js";

/** WordCraft `MAX_SHARE_LEN` (15,840 pt) expressed in layout pixels. */
export const MAX_RELATIVE_SHARE_PX = 15_840 * (4 / 3);
/** WordCraft `drawn_size` clamps an object's own size to 4,000 pt. */
export const MAX_OWN_DRAWING_SIZE_PX = 4_000 * (4 / 3);

export interface DrawingRelativeSizeContext {
  pageSettings: EditorPageSettings;
  /** Zero-based page index: page 1 is 0 (odd). */
  pageIndex?: number;
  mirrorMargins?: boolean;
}

function finiteOrZero(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

function shareBase(
  pageSettings: EditorPageSettings,
  pageIndex: number,
  mirrorMargins: boolean,
  from: EditorDrawingRelativeSize["from"],
  across: boolean,
): number {
  const margins = pageSettings.margins;
  const even = (pageIndex + 1) % 2 === 0;
  const top = Math.abs(margins.top);
  const bottom = Math.abs(margins.bottom);
  const inside = Math.abs(margins.left) + Math.abs(margins.gutter);
  const outside = Math.abs(margins.right);
  let left = inside;
  let right = outside;
  if (mirrorMargins && even) {
    left = outside;
    right = inside;
  }
  const pageWidth = finiteOrZero(pageSettings.width);
  const pageHeight = finiteOrZero(pageSettings.height);
  if (across) {
    switch (from) {
      case "page":
        return pageWidth;
      case "margin":
        return Math.max(24, pageWidth - left - right);
      case "leftMargin":
        return left;
      case "rightMargin":
        return right;
      case "insideMargin":
        return even ? left : right;
      case "outsideMargin":
        return even ? right : left;
      case "topMargin":
      case "bottomMargin":
        return pageWidth;
    }
  }
  switch (from) {
    case "page":
      return pageHeight;
    case "margin":
      return Math.max(24, pageHeight - top - bottom);
    case "topMargin":
      return top;
    case "bottomMargin":
      return bottom;
    case "insideMargin":
    case "outsideMargin":
      return even ? bottom : top;
    case "leftMargin":
    case "rightMargin":
      return pageHeight;
  }
}

export function relativeShareLength(
  size: EditorDrawingRelativeSize | undefined,
  own: number,
  across: boolean,
  context: DrawingRelativeSizeContext,
): number {
  if (!size || !(size.pct > 0)) return own;
  const base = shareBase(
    context.pageSettings,
    context.pageIndex ?? 0,
    context.mirrorMargins ?? false,
    size.from,
    across,
  );
  const length = (Math.max(0, base) * size.pct) / 100_000;
  return Math.max(0, Math.min(length, MAX_RELATIVE_SHARE_PX));
}

export function resolveDrawingDimensions(
  dimensions: {
    width: number;
    height: number;
    relativeWidth?: EditorDrawingRelativeSize;
    relativeHeight?: EditorDrawingRelativeSize;
  },
  context?: DrawingRelativeSizeContext,
): { width: number; height: number } {
  if (!context) {
    return {
      width: dimensions.width,
      height: dimensions.height,
    };
  }
  const ownWidth = Math.max(
    0,
    Math.min(finiteOrZero(dimensions.width), MAX_OWN_DRAWING_SIZE_PX),
  );
  const ownHeight = Math.max(
    0,
    Math.min(finiteOrZero(dimensions.height), MAX_OWN_DRAWING_SIZE_PX),
  );
  return {
    width: relativeShareLength(
      dimensions.relativeWidth,
      ownWidth,
      true,
      context,
    ),
    height: relativeShareLength(
      dimensions.relativeHeight,
      ownHeight,
      false,
      context,
    ),
  };
}
