import type {
  EditorNamedStyle,
  EditorParagraphNode,
  EditorParagraphStyle,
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
  drawingHeight: (heightPx: number) => number;
} {
  const spacing = resolveLineSpacing(paragraphStyle);
  const multiplier = spacing.multiplier;
  const lineGridPitch = paragraphStyle.lineGridPitch;
  const snapToGrid = paragraphStyle.snapToGrid !== false;

  const paragraphTextStyle = resolveEffectiveTextStyleForParagraph(
    undefined,
    paragraph.style?.styleId,
    styles,
  );
  const maxRunHeight = paragraph.runs.reduce((largest, run): number => {
    const runTextStyle = resolveEffectiveTextStyleForParagraph(
      run.styles,
      paragraph.style?.styleId,
      styles,
    );
    const fontSize =
      runTextStyle.fontSize ?? paragraphTextStyle.fontSize ?? fallbackFontSize;
    const baselineShiftPx =
      Math.abs(runTextStyle.baselineShift ?? 0) * PX_PER_POINT;
    const runLineHeight = resolveRenderedLineHeightPx(
      { ...runTextStyle, fontSize },
      multiplier,
    );
    return Math.max(largest, runLineHeight + baselineShiftPx);
  }, 0);

  const renderedLineHeight = Math.max(
    resolveRenderedLineHeightPx(
      {
        ...paragraphTextStyle,
        fontSize: paragraphTextStyle.fontSize ?? fallbackFontSize,
      },
      multiplier,
    ),
    maxRunHeight,
  );

  const height = applyLineRule(renderedLineHeight, spacing);
  const grid =
    snapToGrid && lineGridPitch && lineGridPitch > 0 ? lineGridPitch : 0;
  const snap = (value: number): number =>
    grid ? Math.ceil(value / grid) * grid : value;

  // Multiple spacing adds a fraction of the font's single-line height
  // above an inline drawing. Apply it only to the line containing the drawing.
  const leading =
    spacing.rule === "auto" && multiplier > 1 && !grid
      ? renderedLineHeight * (1 - 1 / multiplier)
      : 0;
  return {
    lineHeight: snap(height),
    drawingHeight: (heightPx: number): number =>
      spacing.rule === "exact"
        ? snap(height)
        : snap(Math.max(height, heightPx + leading)),
  };
}
