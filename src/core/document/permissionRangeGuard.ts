import type {
  EditorBlockNode,
  EditorDocument,
  EditorParagraphNode,
  EditorPermissionRange,
  EditorState,
} from "@/core/model.js";
import {
  getBlockParagraphs,
  getDocumentSections,
  getParagraphLength,
} from "@/core/model.js";
import { editablePermissionRanges } from "./permissionRanges.js";

interface Interval {
  start: number;
  end: number;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function collectStoryBlocks(document: EditorDocument): EditorBlockNode[][] {
  const stories: EditorBlockNode[][] = [];
  const visit = (blocks: EditorBlockNode[] | undefined): void => {
    if (blocks && blocks.length > 0) stories.push(blocks);
  };
  for (const section of getDocumentSections(document)) {
    visit(section.blocks);
    visit(section.header);
    visit(section.firstPageHeader);
    visit(section.evenPageHeader);
    visit(section.footer);
    visit(section.firstPageFooter);
    visit(section.evenPageFooter);
  }
  for (const note of Object.values(document.footnotes?.items ?? {})) {
    visit(note.blocks);
  }
  visit(document.footnotes?.separator);
  visit(document.footnotes?.continuationSeparator);
  visit(document.footnotes?.continuationNotice);
  for (const note of Object.values(document.endnotes?.items ?? {})) {
    visit(note.blocks);
  }
  visit(document.endnotes?.separator);
  visit(document.endnotes?.continuationSeparator);
  visit(document.endnotes?.continuationNotice);
  return stories;
}

function buildStoryEditableIntervals(
  paragraphs: EditorParagraphNode[],
  ranges: readonly EditorPermissionRange[],
): Interval[] {
  if (paragraphs.length === 0 || ranges.length === 0) return [];
  const bases: number[] = [];
  let cursor = 0;
  for (const paragraph of paragraphs) {
    bases.push(cursor);
    cursor += getParagraphLength(paragraph) + 1;
  }
  const totalLength = Math.max(0, cursor - 1);
  const indexById = new Map<string, number>();
  paragraphs.forEach((paragraph, index): void => {
    if (!indexById.has(paragraph.id)) indexById.set(paragraph.id, index);
  });

  const intervals: Interval[] = [];
  for (const range of ranges) {
    if (!range.start) continue;
    const startIndex = indexById.get(range.start.paragraphId);
    if (startIndex === undefined) continue;
    const start =
      bases[startIndex]! +
      clamp(range.start.offset, 0, getParagraphLength(paragraphs[startIndex]!));
    let end = totalLength;
    if (range.end) {
      const endIndex = indexById.get(range.end.paragraphId);
      if (endIndex !== undefined) {
        end =
          bases[endIndex]! +
          clamp(range.end.offset, 0, getParagraphLength(paragraphs[endIndex]!));
      }
    }
    if (end < start) intervals.push({ start: end, end: start });
    else intervals.push({ start, end });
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

function isOffsetEditable(
  offset: number,
  intervals: readonly Interval[],
): boolean {
  return intervals.some(
    (interval): boolean => offset >= interval.start && offset < interval.end,
  );
}

function protectedParagraphTokens(
  paragraph: EditorParagraphNode,
  base: number,
  storyIntervals: readonly Interval[],
  tokens: string[],
): boolean {
  const length = getParagraphLength(paragraph);
  const local: Interval[] = [];
  for (const interval of storyIntervals) {
    const start = Math.max(0, interval.start - base);
    const end = Math.min(length, interval.end - base);
    if (start < end) local.push({ start, end });
  }

  let hasProtected = false;
  let offset = 0;
  for (const run of paragraph.runs) {
    const runLength = run.text.length;
    if (runLength > 0) {
      const styleKey = JSON.stringify(run.styles ?? null);
      let chunk = "";
      const flush = (): void => {
        if (!chunk) return;
        hasProtected = true;
        tokens.push(
          JSON.stringify({
            run: run.kind,
            style: styleKey,
            text: chunk,
          }),
        );
        chunk = "";
      };
      for (let index = 0; index < runLength; index += 1) {
        if (isOffsetEditable(offset + index, local)) {
          flush();
        } else {
          chunk += run.text[index];
        }
      }
      flush();
    }
    offset += runLength;
  }

  if (hasProtected) {
    const { runs: _runs, id: _id, ...props } = paragraph;
    tokens.push(JSON.stringify({ paragraph: props }));
  }
  return hasProtected;
}

function fingerprintBlocks(
  blocks: EditorBlockNode[],
  storyIntervals: readonly Interval[],
  bases: Map<string, number>,
  tokens: string[],
): boolean {
  let anyProtected = false;
  for (const block of blocks) {
    if (block.type === "paragraph") {
      const base = bases.get(block.id) ?? 0;
      if (protectedParagraphTokens(block, base, storyIntervals, tokens)) {
        anyProtected = true;
      }
      continue;
    }

    const tableTokens: string[] = [];
    let tableProtected = false;
    for (const row of block.rows) {
      const rowTokens: string[] = [];
      let rowProtected = false;
      for (const cell of row.cells) {
        const cellTokens: string[] = [];
        const cellProtected = fingerprintBlocks(
          cell.blocks,
          storyIntervals,
          bases,
          cellTokens,
        );
        if (cellProtected) {
          rowProtected = true;
          const { blocks: _blocks, id: _id, ...cellProps } = cell;
          cellTokens.unshift(JSON.stringify({ cell: cellProps }));
        }
        rowTokens.push(...cellTokens);
      }
      if (rowProtected) {
        tableProtected = true;
        const { cells: _cells, id: _id, ...rowProps } = row;
        rowTokens.unshift(JSON.stringify({ row: rowProps }));
      }
      tableTokens.push(...rowTokens);
    }
    if (tableProtected) {
      anyProtected = true;
      const { rows: _rows, id: _id, ...tableProps } = block;
      tokens.push(JSON.stringify({ table: tableProps }));
      tokens.push(...tableTokens);
    }
  }
  return anyProtected;
}

/** Snapshot everything outside the editable permission ranges, in order. */
export function protectedPermissionRangeFingerprint(
  document: EditorDocument,
  author?: string,
): string {
  const ranges = editablePermissionRanges(document, author);
  const tokens: string[] = [];
  // Document-wide state that a permitted range edit must never change.
  tokens.push(
    JSON.stringify({
      settings: document.settings,
      styles: document.styles,
      design: document.design,
      metadata: document.metadata,
      documentProperties: document.documentProperties,
      documentVariables: document.documentVariables,
      packageFlavor: document.packageFlavor,
      footnoteSettings: document.footnotes?.settings,
      endnoteSettings: document.endnotes?.settings,
    }),
  );
  for (const section of getDocumentSections(document)) {
    const {
      blocks: _blocks,
      header: _header,
      firstPageHeader: _firstPageHeader,
      evenPageHeader: _evenPageHeader,
      footer: _footer,
      firstPageFooter: _firstPageFooter,
      evenPageFooter: _evenPageFooter,
      ...sectionProps
    } = section;
    tokens.push(JSON.stringify({ section: sectionProps }));
  }
  for (const blocks of collectStoryBlocks(document)) {
    const paragraphs = blocks.flatMap(getBlockParagraphs);
    const bases = new Map<string, number>();
    let cursor = 0;
    for (const paragraph of paragraphs) {
      if (!bases.has(paragraph.id)) bases.set(paragraph.id, cursor);
      cursor += getParagraphLength(paragraph) + 1;
    }
    const intervals = buildStoryEditableIntervals(paragraphs, ranges);
    fingerprintBlocks(blocks, intervals, bases, tokens);
  }
  return JSON.stringify(tokens);
}

/**
 * Reject a proposed edit that changed anything outside the editable
 * permission ranges while read-only or comments-only protection is enforced.
 */
export function guardPermissionRangeEdit(
  previous: EditorState,
  proposed: EditorState,
): EditorState {
  if (previous === proposed) return proposed;
  const protection = previous.document.settings?.documentProtection;
  if (
    !protection?.enforcement ||
    (protection.edit !== "readOnly" && protection.edit !== "comments")
  ) {
    return proposed;
  }
  const registry = previous.document.permissionRanges;
  if (!registry || registry.order.length === 0) return proposed;
  if (previous.document === proposed.document) return proposed;

  const before = protectedPermissionRangeFingerprint(
    previous.document,
    previous.author,
  );
  const after = protectedPermissionRangeFingerprint(
    proposed.document,
    previous.author,
  );
  return before === after ? proposed : previous;
}
