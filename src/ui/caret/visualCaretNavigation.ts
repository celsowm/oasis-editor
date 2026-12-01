/**
 * Visual-line navigation over the caret index (CARET-04).
 *
 * Up/Down first move between visual lines of the same paragraph/cell, then
 * traverse to the neighbouring line in visual order (pages and columns
 * included). The desired X is retained across consecutive vertical moves and
 * reset by the caller on horizontal movement, pointer placement or edits.
 */
import type {
  VisualCaretIndex,
  VisualCaretLine,
  VisualCaretSlot,
} from "./visualCaretIndex.js";

export interface VisualVerticalResult {
  slot: VisualCaretSlot;
  goalX: number;
}

function linesInVisualOrder(index: VisualCaretIndex): VisualCaretLine[] {
  return index.orderedLineKeys.flatMap((key): VisualCaretLine[] => {
    const line = index.lineByKey.get(key);
    return line ? [line] : [];
  });
}

function slotAtGoalX(line: VisualCaretLine, goalX: number): VisualCaretSlot {
  let best = line.slots[0]!;
  let bestDistance = Math.abs(best.x - goalX);
  for (const slot of line.slots) {
    const distance = Math.abs(slot.x - goalX);
    // Strict comparison keeps the first (logically earlier) slot on ties.
    if (distance < bestDistance) {
      best = slot;
      bestDistance = distance;
    }
  }
  return best;
}

/** Try the same paragraph/cell first, then the next line in visual order. */
export function moveVisualVertical(
  index: VisualCaretIndex,
  current: VisualCaretSlot,
  direction: -1 | 1,
  goalX: number = current.x,
): VisualVerticalResult | undefined {
  const all = linesInVisualOrder(index);
  const position = all.findIndex((line) => line.key === current.lineKey);
  if (position < 0) return undefined;

  const sameParagraph = all.filter(
    (line) =>
      line.paragraphId === current.paragraphId &&
      line.zone === current.zone &&
      line.pageIndex === current.pageIndex,
  );
  const inSame = sameParagraph.findIndex(
    (line) => line.key === current.lineKey,
  );
  const target =
    inSame >= 0 && sameParagraph[inSame + direction]
      ? sameParagraph[inSame + direction]!
      : all[position + direction];
  if (!target) return undefined;
  const slot = slotAtGoalX(target, goalX);
  // Return the goal itself, not the short line's actual x. Keeping it lets the
  // next vertical move return to the original column (Wordcraft goal_x).
  return { slot, goalX };
}

/** Home/End use visual line boundaries, not paragraph boundaries. */
export function visualLineBoundary(
  index: VisualCaretIndex,
  line: VisualCaretLine,
  end: boolean,
): VisualCaretSlot | undefined {
  const ordered = [...line.slots].sort((a, b): number => a.x - b.x);
  return end ? ordered[ordered.length - 1] : ordered[0];
}

/** Wrap-aware line bounds: a wrap's trailing whitespace stays on its line. */
export function visualLineBounds(line: VisualCaretLine): {
  start: number;
  end: number;
  last: boolean;
} {
  return { start: line.startOffset, end: line.endOffset, last: false };
}
