import type { EditorLayoutLine } from "@/core/model.js";
import { TEXT_BASELINE_RATIO } from "@/core/layoutConstants.js";

export interface SlotVerticalMetrics {
  ascent: number;
  descent: number;
}

function buildSlots(
  startOffset: number,
  endOffset: number,
  lefts: number[],
  top: number,
  height: number,
  metricsAt?: (offset: number) => SlotVerticalMetrics | null | undefined,
): {
  paragraphId: string;
  offset: number;
  left: number;
  top: number;
  height: number;
  baseline?: number;
  ascent?: number;
  descent?: number;
}[] {
  // The painter and the PDF exporter place the baseline at this shared ratio.
  // Real font ascent/descent come from the measured face when available, so the
  // caret spans the actual em box while still touching the painted baseline.
  const baseline = top + height * TEXT_BASELINE_RATIO;
  return Array.from(
    { length: endOffset - startOffset + 1 },
    (
      _,
      slotIndex,
    ): {
      paragraphId: string;
      offset: number;
      left: number;
      top: number;
      height: number;
      baseline?: number;
      ascent?: number;
      descent?: number;
    } => {
      const offset = startOffset + slotIndex;
      const metrics = metricsAt?.(offset) ?? undefined;
      return {
        paragraphId: "",
        offset,
        left: lefts[slotIndex] ?? lefts[lefts.length - 1] ?? 0,
        top,
        height,
        ...(metrics && metrics.ascent > 0 && metrics.descent >= 0
          ? {
              baseline,
              ascent: metrics.ascent,
              descent: metrics.descent,
            }
          : {}),
      };
    },
  );
}

export function commitLine(
  lines: EditorLayoutLine[],
  paragraphId: string,
  startOffset: number,
  endOffset: number,
  slotLefts: number[],
  top: number,
  height: number,
  availableWidth?: number,
  metricsAt?: (offset: number) => SlotVerticalMetrics | null | undefined,
): void {
  const slots = buildSlots(
    startOffset,
    endOffset,
    slotLefts,
    top,
    height,
    metricsAt,
  ).map(
    (
      slot,
    ): {
      paragraphId: string;
      offset: number;
      left: number;
      top: number;
      height: number;
      baseline?: number;
      ascent?: number;
      descent?: number;
    } => ({
      ...slot,
      paragraphId,
    }),
  );
  const withMetrics = slots.find(
    (slot): boolean => slot.ascent !== undefined && slot.descent !== undefined,
  );
  lines.push({
    paragraphId,
    index: lines.length,
    startOffset,
    endOffset,
    top,
    height,
    availableWidth,
    ...(withMetrics
      ? {
          baseline: top + height * TEXT_BASELINE_RATIO,
          ascent: withMetrics.ascent!,
          descent: withMetrics.descent!,
        }
      : {}),
    slots,
    fragments: [],
  });
}

export function shiftLine(
  line: EditorLayoutLine,
  deltaX: number,
): EditorLayoutLine {
  if (Math.abs(deltaX) < 0.01) {
    return line;
  }
  return {
    ...line,
    slots: line.slots.map(
      (
        slot,
      ): {
        left: number;
        paragraphId: string;
        offset: number;
        top: number;
        height: number;
        baseline?: number;
        ascent?: number;
        descent?: number;
      } => ({
        ...slot,
        left: slot.left + deltaX,
      }),
    ),
  };
}
