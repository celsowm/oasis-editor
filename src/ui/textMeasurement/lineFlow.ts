import type { EditorNamedStyle, EditorParagraphNode } from "@/core/model.js";
import type { FloatingExclusionRect } from "@/core/engine.js";
import {
  intersectsVertically,
  polygonCoveredIntervals,
  subtractInterval,
} from "@/core/geometry/scanlineCarving.js";
import { getAvailableWidth, getLineStartInset } from "./indentation.js";

export interface LineSegment {
  left: number;
  width: number;
}

export interface LineFlowBox {
  /** Widest writable segment (kept for callers that ignore multi-interval). */
  left: number;
  width: number;
  forcedTop?: number;
  /** All writable segments on this line, ordered left→right. For non-through
   * wrapping this collapses to the single widest segment. */
  segments: LineSegment[];
}

export function resolveLineFlowBox(options: {
  paragraph: EditorParagraphNode;
  styles?: Record<string, EditorNamedStyle>;
  contentWidth: number;
  isFirstLine: boolean;
  lineTop: number;
  lineHeight: number;
  exclusions?: FloatingExclusionRect[];
}): LineFlowBox {
  const {
    paragraph,
    styles,
    contentWidth,
    isFirstLine,
    lineTop,
    lineHeight,
    exclusions = [],
  } = options;

  const baseLeft = getLineStartInset(paragraph, styles, isFirstLine);
  const baseWidth = getAvailableWidth(
    paragraph,
    styles,
    contentWidth,
    isFirstLine,
  );

  const lineBottom = lineTop + lineHeight;

  let segments = [
    {
      left: baseLeft,
      right: baseLeft + baseWidth,
    },
  ];

  let hasThrough = false;

  const restrictByWrapSide = (
    x: number,
    width: number,
    wrapText: FloatingExclusionRect["wrapText"],
  ): void => {
    if (!wrapText || wrapText === "bothSides") return;
    const objLeft = x;
    const objRight = x + width;
    segments = segments.filter((segment): boolean => {
      if (wrapText === "left") {
        // Text only on the left of the object.
        return segment.right <= objLeft + 1;
      }
      if (wrapText === "right") {
        // Text only on the right of the object.
        return segment.left >= objRight - 1;
      }
      // "largest": keep whichever side is wider (handled by the single
      // widest-segment collapse below), so both candidate sides remain.
      return true;
    });
  };

  for (const exclusion of exclusions) {
    const exclusionBottom = exclusion.y + exclusion.height;

    if (
      !intersectsVertically(lineTop, lineBottom, exclusion.y, exclusionBottom)
    ) {
      continue;
    }

    if (exclusion.wrap === "topAndBottom") {
      return {
        left: baseLeft,
        width: baseWidth,
        forcedTop: exclusionBottom,
        segments: [{ left: baseLeft, width: baseWidth }],
      };
    }

    if (exclusion.polygon) {
      if (exclusion.wrap === "through") {
        hasThrough = true;
      }
      for (const interval of polygonCoveredIntervals(
        exclusion.polygon,
        lineTop,
        lineBottom,
      )) {
        segments = subtractInterval(segments, interval.left, interval.right);
      }
      restrictByWrapSide(exclusion.x, exclusion.width, exclusion.wrapText);
    } else {
      segments = subtractInterval(
        segments,
        exclusion.x,
        exclusion.x + exclusion.width,
      );
      restrictByWrapSide(exclusion.x, exclusion.width, exclusion.wrapText);
    }
  }

  if (segments.length === 0) {
    const fallbackWidth = Math.max(1, baseWidth);
    return {
      left: baseLeft,
      width: fallbackWidth,
      segments: [{ left: baseLeft, width: fallbackWidth }],
    };
  }

  const ordered = segments
    .slice()
    .sort((a, b): number => a.left - b.left)
    .map((segment): { left: number; width: number } => ({
      left: segment.left,
      width: Math.max(1, segment.right - segment.left),
    }));

  const widest = ordered.reduce(
    (best, current): { left: number; width: number } =>
      current.width > best.width ? current : best,
  );

  return {
    left: widest.left,
    width: widest.width,
    // Only "through" wrapping flows text across multiple gaps; every other mode
    // keeps text on the single widest side.
    segments: hasThrough ? ordered : [widest],
  };
}
