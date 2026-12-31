import type {
  EditorNamedStyle,
  EditorParagraphNode,
  EditorParagraphStyle,
  EditorTextStyle,
} from "@/core/model.js";
import { resolveEffectiveTextStyleForParagraph } from "@/core/model.js";
import { PX_PER_POINT } from "./constants.js";
import { resolveRenderedLineHeightPx } from "./fontMetrics.js";

const DEFAULT_LINE_HEIGHT = 1.15;

interface ResolvedLineSpacing {
  rule: "auto" | "exact" | "atLeast";
  /** Multiplier to use for the natural (single-line) height computation. */
  multiplier: number;
  /** Absolute height in px for exact/atLeast rules (0 for auto). */
  absolutePx: number;
}

/**
 * Interprets `lineHeight`/`lineRule`. For `exact`/`atLeast`, `lineHeight` is an
 * absolute px height; otherwise it is a multiplier of single line spacing.
 */
export function resolveLineSpacing(
  paragraphStyle: EditorParagraphStyle,
): ResolvedLineSpacing {
  const rule = paragraphStyle.lineRule ?? "auto";
  if (rule === "exact" || rule === "atLeast") {
    return {
      rule,
      multiplier: DEFAULT_LINE_HEIGHT,
      absolutePx: paragraphStyle.lineHeight ?? 0,
    };
  }
  return {
    rule: "auto",
    multiplier: paragraphStyle.lineHeight ?? DEFAULT_LINE_HEIGHT,
    absolutePx: 0,
  };
}

/**
 * Applies the line rule to a naturally-computed line height: `exact` forces the
 * absolute value, `atLeast` grows the natural height to the minimum, `auto`
 * leaves it unchanged.
 */
export function applyLineRule(
  naturalHeight: number,
  spacing: ResolvedLineSpacing,
): number {
  if (spacing.rule === "exact") {
    return spacing.absolutePx;
  }
  if (spacing.rule === "atLeast") {
    return Math.max(naturalHeight, spacing.absolutePx);
  }
  return naturalHeight;
}

export function resolveParagraphLineMetrics(
  paragraph: EditorParagraphNode,
  styles: Record<string, EditorNamedStyle> | undefined,
  fallbackFontSize: number,
  paragraphStyle: EditorParagraphStyle,
): {
  lineHeight: number;
  textHeight: (style: EditorTextStyle) => number;
  drawingHeight: (heightPx: number) => number;
} {
  const spacing = resolveLineSpacing(paragraphStyle);
  const multiplier = spacing.multiplier;
  const lineGridPitch = paragraphStyle.lineGridPitch;
  const paragraphSnap = paragraphStyle.snapToGrid !== false;
  const gridFor = (style: EditorTextStyle): number =>
    paragraphSnap &&
    style.snapToGrid !== false &&
    lineGridPitch &&
    lineGridPitch > 0
      ? lineGridPitch
      : 0;

  const naturalHeight = (style: EditorTextStyle): number => {
    const fontSize = style.fontSize ?? fallbackFontSize;
    const emphasisReserve =
      style.emphasisMark && style.emphasisMark !== "none" ? fontSize * 0.35 : 0;
    return (
      resolveRenderedLineHeightPx({ ...style, fontSize }, multiplier) +
      Math.abs(style.baselineShift ?? 0) * PX_PER_POINT +
      emphasisReserve
    );
  };

  // Empty lines and inline objects use the paragraph mark's formatting.
  // For populated lines, the composer measures only the runs on that line.
  const markStyle = resolveEffectiveTextStyleForParagraph(
    paragraph.runs.at(-1)?.styles,
    paragraph.style?.styleId,
    styles,
  );
  const renderedLineHeight = naturalHeight(markStyle);
  const height = applyLineRule(renderedLineHeight, spacing);
  const markGrid = gridFor(markStyle);
  const snap = (value: number, grid: number): number =>
    grid ? Math.ceil(value / grid) * grid : value;

  // Multiple spacing adds a fraction of the font's single-line height
  // above an inline drawing. Apply it only on ungridded lines containing the drawing.
  const leading =
    spacing.rule === "auto" && multiplier > 1 && !markGrid
      ? renderedLineHeight * (1 - 1 / multiplier)
      : 0;
  const heights = new Map<EditorTextStyle, number>();
  return {
    lineHeight: snap(height, markGrid),
    textHeight: (style): number => {
      const cached = heights.get(style);
      if (cached !== undefined) return cached;
      const measured = snap(
        applyLineRule(naturalHeight(style), spacing),
        gridFor(style),
      );
      heights.set(style, measured);
      return measured;
    },
    drawingHeight: (heightPx: number): number =>
      spacing.rule === "exact"
        ? snap(height, markGrid)
        : snap(Math.max(height, heightPx + leading), markGrid),
  };
}
