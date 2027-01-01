import type {
  EditorDocument,
  EditorParagraphNode,
  EditorPermissionRange,
  EditorPermissionRanges,
  EditorState,
} from "@/core/model.js";
import { getParagraphLength, getParagraphs } from "@/core/model.js";
import { normalizeSelection } from "@/core/selection.js";
import { transformTextRangeRegistryAcrossParagraphEdit } from "./rangeAnchors.js";

interface Interval {
  start: number;
  end: number;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/**
 * WordCraft-compatible exception matching: `everyone` groups need no identity;
 * a named editor matches the current author case-insensitively.
 */
export function isPermissionRangeEditableBy(
  range: EditorPermissionRange,
  author?: string,
): boolean {
  if (range.editorGroup?.trim().toLowerCase() === "everyone") {
    return true;
  }
  const editor = range.editor?.trim();
  const current = author?.trim();
  return Boolean(
    editor && current && editor.toLowerCase() === current.toLowerCase(),
  );
}

export function editablePermissionRanges(
  document: EditorDocument,
  author?: string,
): EditorPermissionRange[] {
  const registry = document.permissionRanges;
  if (!registry || registry.order.length === 0) return [];
  const ranges: EditorPermissionRange[] = [];
  for (const id of registry.order) {
    const range = registry.items[id];
    if (range && isPermissionRangeEditableBy(range, author)) {
      ranges.push(range);
    }
  }
  return ranges;
}

function buildParagraphBases(paragraphs: EditorParagraphNode[]): {
  bases: number[];
  totalLength: number;
} {
  const bases: number[] = [];
  let cursor = 0;
  for (const paragraph of paragraphs) {
    bases.push(cursor);
    cursor += getParagraphLength(paragraph) + 1;
  }
  return {
    bases,
    totalLength: Math.max(0, cursor - (paragraphs.length > 0 ? 1 : 0)),
  };
}

function buildEditableIntervals(
  paragraphs: EditorParagraphNode[],
  ranges: readonly EditorPermissionRange[],
): Interval[] {
  if (paragraphs.length === 0 || ranges.length === 0) return [];
  const { bases, totalLength } = buildParagraphBases(paragraphs);
  const indexById = new Map<string, number>();
  paragraphs.forEach((paragraph, index): void => {
    if (!indexById.has(paragraph.id)) indexById.set(paragraph.id, index);
  });

  const intervals: Interval[] = [];
  for (const range of ranges) {
    if (!range.start) continue;
    const startIndex = indexById.get(range.start.paragraphId);
    if (startIndex === undefined) continue;
    const startParagraph = paragraphs[startIndex]!;
    const start =
      bases[startIndex]! +
      clamp(range.start.offset, 0, getParagraphLength(startParagraph));
    let end = totalLength;
    if (range.end) {
      const endIndex = indexById.get(range.end.paragraphId);
      if (endIndex !== undefined) {
        const endParagraph = paragraphs[endIndex]!;
        end =
          bases[endIndex]! +
          clamp(range.end.offset, 0, getParagraphLength(endParagraph));
      }
    }
    if (end < start) {
      intervals.push({ start: end, end: start });
    } else {
      intervals.push({ start, end });
    }
  }

  intervals.sort((a, b): number => a.start - b.start || a.end - b.end);
  const merged: Interval[] = [];
  for (const interval of intervals) {
    const last = merged[merged.length - 1];
    if (last && interval.start <= last.end) {
      if (interval.end > last.end) last.end = interval.end;
    } else {
      merged.push({ ...interval });
    }
  }
  return merged;
}

/**
 * Whether the current selection lies wholly inside editable permission ranges
 * for the current author. Collapsed carets at either boundary count as inside,
 * matching WordCraft's typing-position behavior; edits there are still checked
 * against protected content afterwards.
 */
export function isSelectionEditableInPermissionRanges(
  state: EditorState,
): boolean {
  const ranges = editablePermissionRanges(state.document, state.author);
  if (ranges.length === 0) return false;
  const paragraphs = getParagraphs(state);
  if (paragraphs.length === 0) return false;
  const anchorIndex = paragraphs.findIndex(
    (paragraph) => paragraph.id === state.selection.anchor.paragraphId,
  );
  const focusIndex = paragraphs.findIndex(
    (paragraph) => paragraph.id === state.selection.focus.paragraphId,
  );
  if (anchorIndex < 0 || focusIndex < 0) return false;

  const intervals = buildEditableIntervals(paragraphs, ranges);
  if (intervals.length === 0) return false;

  const normalized = normalizeSelection(state, paragraphs);
  const { bases } = buildParagraphBases(paragraphs);
  if (normalized.isCollapsed) {
    const position =
      bases[normalized.startIndex]! + normalized.startParagraphOffset;
    return intervals.some(
      (interval): boolean =>
        position >= interval.start && position <= interval.end,
    );
  }

  const selectionStart =
    bases[normalized.startIndex]! + normalized.startParagraphOffset;
  const selectionEnd =
    bases[normalized.endIndex]! + normalized.endParagraphOffset;
  if (selectionEnd <= selectionStart) {
    return intervals.some(
      (interval): boolean =>
        selectionStart >= interval.start && selectionStart <= interval.end,
    );
  }
  let coveredTo = selectionStart;
  for (const interval of intervals) {
    if (interval.end < coveredTo) continue;
    if (interval.start > coveredTo) return false;
    if (interval.end > coveredTo) coveredTo = interval.end;
    if (coveredTo >= selectionEnd) return true;
  }
  return false;
}

/** Keep permission-range anchors aligned across paragraph text edits. */
export function transformPermissionRangesAcrossParagraphEdit(
  permissionRanges: EditorPermissionRanges | undefined,
  oldParagraphs: EditorParagraphNode[],
  newParagraphs: EditorParagraphNode[],
): EditorPermissionRanges | undefined {
  if (!permissionRanges || permissionRanges.order.length === 0) {
    return permissionRanges;
  }
  return transformTextRangeRegistryAcrossParagraphEdit(
    permissionRanges,
    oldParagraphs,
    newParagraphs,
    { expandEndAtInsertion: true },
  );
}
