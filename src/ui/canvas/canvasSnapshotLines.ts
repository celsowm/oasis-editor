import type {
  CanvasSnapshotLine,
  CanvasSnapshotSlot,
} from "./canvasSnapshotTypes.js";
import type { EditorLayoutDisplayOffsetSpan } from "@/core/model.js";
import { displayOffsetToSource } from "@/layoutProjection/fieldDisplayOffsetMap.js";

interface SourceSlot {
  offset: number;
  left: number;
  top: number;
  height: number;
  baseline?: number;
  ascent?: number;
  descent?: number;
}

interface SourceLine {
  startOffset: number;
  endOffset: number;
  top: number;
  height: number;
  baseline?: number;
  ascent?: number;
  descent?: number;
  slots: SourceSlot[];
}

/** Same baseline ratio the canvas painter uses, so caret and glyphs agree. */
const BASELINE_RATIO = 0.8;

function typographicMetrics(
  top: number,
  height: number,
): { baseline: number; ascent: number; descent: number } {
  const ascent = height * BASELINE_RATIO;
  // height - ascent guarantees ascent + descent === height without float drift.
  const descent = height - ascent;
  return { baseline: top + ascent, ascent, descent };
}

/**
 * Projects layout lines/slots into screen-anchored snapshot geometry by adding
 * the given left/top origin offsets. Shared by the paragraph-block and
 * table-cell walkers, which build the identical shape from different origins.
 */
export function toSnapshotLines(
  lines: SourceLine[],
  leftOffset: number,
  topOffset: number,
  displayOffsetMap?: readonly EditorLayoutDisplayOffsetSpan[],
): CanvasSnapshotLine[] {
  const offset = (n: number): number =>
    displayOffsetToSource(n, displayOffsetMap);
  return lines.map((line): CanvasSnapshotLine => {
    const lineMetrics =
      line.baseline !== undefined &&
      line.ascent !== undefined &&
      line.descent !== undefined
        ? {
            baseline: topOffset + line.baseline,
            ascent: line.ascent,
            descent: line.descent,
          }
        : typographicMetrics(topOffset + line.top, line.height);
    return {
      startOffset: offset(line.startOffset),
      endOffset: offset(line.endOffset),
      top: topOffset + line.top,
      height: line.height,
      ...lineMetrics,
      slots: line.slots.map((slot): CanvasSnapshotSlot => {
        const metrics =
          slot.baseline !== undefined &&
          slot.ascent !== undefined &&
          slot.descent !== undefined
            ? {
                baseline: topOffset + slot.baseline,
                ascent: slot.ascent,
                descent: slot.descent,
              }
            : typographicMetrics(topOffset + slot.top, slot.height);
        return {
          offset: offset(slot.offset),
          left: leftOffset + slot.left,
          top: topOffset + slot.top,
          height: slot.height,
          ...metrics,
        };
      }),
    };
  });
}
