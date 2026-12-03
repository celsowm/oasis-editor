/**
 * Visual-line navigation over the caret index (CARET-04 + CARET-2.1).
 *
 * Up/Down first move between visual lines of the same paragraph/cell, then
 * traverse to the neighbouring line in visual order. Different table cells and
 * editing stories are never joined by the generic vertical path: the caller's
 * structural/table fallback owns those transitions. The desired X is retained
 * across consecutive vertical moves and reset by the caller on horizontal
 * movement, pointer placement or edits.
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

/**
 * The visual line a slot belongs to. Snapshot keys embed the fragment ordinal,
 * so a freshly built snapshot can renumber fragments; the line's paragraph,
 * page, story, column and cell occurrence identify it across rebuilds.
 */
export function visualLineForSlot(
  index: VisualCaretIndex,
  slot: VisualCaretSlot,
): VisualCaretLine | undefined {
  return (
    index.lineByKey.get(slot.lineKey) ??
    index.lines.find(
      (line): boolean =>
        line.paragraphId === slot.paragraphId &&
        line.pageIndex === slot.pageIndex &&
        line.zone === slot.zone &&
        line.columnIndex === slot.columnIndex &&
        line.tableCellKey === slot.tableCellKey &&
        slot.offset >= line.startOffset &&
        slot.offset <= line.endOffset,
    )
  );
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

/** True when both lines belong to the same editable structural container. */
export function sameVisualContainer(
  a: VisualCaretLine,
  b: VisualCaretLine,
): boolean {
  if (a.zone !== b.zone) return false;
  return a.tableCellKey === b.tableCellKey;
}

/** Try the same paragraph/cell first, then the next line in visual order. */
export function moveVisualVertical(
  index: VisualCaretIndex,
  current: VisualCaretSlot,
  direction: -1 | 1,
  goalX: number = current.x,
): VisualVerticalResult | undefined {
  const all = linesInVisualOrder(index);
  const currentLine = visualLineForSlot(index, current);
  const position = currentLine
    ? all.findIndex((line) => line.key === currentLine.key)
    : -1;
  if (!currentLine || position < 0) return undefined;

  const sameParagraph = all.filter(
    (line) => line.fragmentKey === currentLine.fragmentKey,
  );
  const inSame = sameParagraph.findIndex(
    (line) => line.key === currentLine.key,
  );
  const target =
    inSame >= 0 && sameParagraph[inSame + direction]
      ? sameParagraph[inSame + direction]!
      : all[position + direction];
  if (!target) return undefined;
  // Cross-zone/cell movement is structural, not "one visual line down".
  if (!sameVisualContainer(currentLine, target)) return undefined;
  const slot = slotAtGoalX(target, goalX);
  // Return the goal itself, not the short line's actual x. Keeping it lets the
  // next vertical move return to the original column (WordCraft goal_x).
  return { slot, goalX };
}

/**
 * Move by approximately one viewport of visual lines. Only lines in the current
 * story and (when available) the current column/cell compete, so a page move
 * cannot jump sideways into a parallel column or table cell.
 */
export function moveVisualPage(
  index: VisualCaretIndex,
  current: VisualCaretSlot,
  direction: -1 | 1,
  goalX: number,
  pageHeight: number,
): VisualVerticalResult | undefined {
  if (!Number.isFinite(pageHeight) || pageHeight <= 0) return undefined;
  const currentLine = visualLineForSlot(index, current);
  if (!currentLine) return undefined;
  const targetY = current.top + direction * pageHeight;

  const sameStory = linesInVisualOrder(index).filter(
    (line) =>
      line.zone === current.zone &&
      line.key !== current.lineKey &&
      // Keep the current column/cell when it has content at the target height;
      // if it does not, the ordered column-major fallback may cross deliberately.
      (current.tableCellKey !== undefined
        ? line.tableCellKey === current.tableCellKey
        : line.tableCellKey === undefined),
  );
  const preferredColumn =
    current.columnIndex === undefined
      ? sameStory
      : sameStory.filter(
          (line) =>
            line.columnIndex === current.columnIndex ||
            line.columnIndex === undefined,
        );
  const sameColumnCandidate = nearestLine(preferredColumn, targetY, direction);
  const candidate =
    sameColumnCandidate ?? nearestLine(sameStory, targetY, direction);
  if (!candidate) return undefined;
  const slot = slotAtGoalX(candidate, goalX);
  return { slot, goalX };
}

function nearestLine(
  lines: VisualCaretLine[],
  targetY: number,
  direction: -1 | 1,
): VisualCaretLine | undefined {
  const directional = lines.filter((line): boolean =>
    direction > 0 ? line.top > targetY : line.top < targetY,
  );
  // Never fall back to a line behind the caret: at a story/column boundary the
  // caller should try the next column or let native scrolling handle the page.
  if (directional.length === 0) return undefined;
  let best: VisualCaretLine | undefined;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const line of directional) {
    const distance = Math.abs(line.top - targetY);
    if (distance < bestDistance) {
      best = line;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * Home/End use visual line boundaries, not paragraph boundaries. The line's
 * slots are already scoped to that visual fragment; ordering by logical offset
 * keeps RTL start/end correct (the visual left edge is the line end in RTL).
 */
export function visualLineBoundary(
  _index: VisualCaretIndex,
  line: VisualCaretLine,
  end: boolean,
): VisualCaretSlot | undefined {
  if (line.slots.length === 0) return undefined;
  let boundaryOffset = line.startOffset;
  for (const slot of line.slots) {
    if (end ? slot.offset > boundaryOffset : slot.offset < boundaryOffset) {
      boundaryOffset = slot.offset;
    }
  }
  const candidates = line.slots.filter(
    (slot): boolean => slot.offset === boundaryOffset,
  );
  if (candidates.length === 0) return undefined;
  if (candidates.length === 1) return candidates[0];
  return [...candidates].sort((a, b): number =>
    line.direction === "rtl" ? b.x - a.x : a.x - b.x,
  )[0];
}
