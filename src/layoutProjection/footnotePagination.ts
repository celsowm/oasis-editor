import type {
  EditorBlockNode,
  EditorDocument,
  EditorLayoutBlock,
  EditorLayoutPage,
  EditorLayoutParagraph,
  EditorParagraphNode,
} from "@/core/model.js";
import {
  getBlockParagraphs,
  getDocumentSections,
  getPageBodyBottom,
  getPageBodyTop,
  getPageContentWidth,
  getParagraphText,
  getRunFootnoteReference,
} from "@/core/model.js";
import { buildSegmentTable } from "@/core/tableLayout.js";
import type { ITextMeasurer } from "@/core/engine.js";
import type { HeaderFooterBlockProjector } from "./headerFooterLayoutContext.js";
import { FOOTNOTE_MARKER_GUTTER_PX } from "./constants.js";
import {
  createParagraphSegmentLayout,
  getParagraphSegmentHeight,
} from "./paragraphPagination.js";

export const FOOTNOTE_SEPARATOR_HEIGHT = 10;
export const FOOTNOTE_BLOCK_GAP = 2;
export const FOOTNOTE_COLUMN_GAP = 18;
export const MAX_FOOTNOTE_LAYOUT_ITERATIONS = 6;
const MAX_FOOTNOTE_OVERFLOW_PAGES = 50;

function collectFootnoteReferencesFromBlock(
  block: EditorLayoutBlock,
): string[] {
  const result: string[] = [];
  const appendFromParagraph = (
    paragraph: EditorParagraphNode,
    startOffset: number,
    endOffset: number,
  ): void => {
    let runStart = 0;
    for (const run of paragraph.runs) {
      const runEnd = runStart + run.text.length;
      const footnoteReference = getRunFootnoteReference(run);
      if (footnoteReference && runEnd > startOffset && runStart < endOffset) {
        result.push(footnoteReference.footnoteId);
      }
      runStart = runEnd;
    }
  };

  if (block.sourceBlock.type === "paragraph") {
    appendFromParagraph(
      block.sourceBlock,
      block.layout?.startOffset ?? 0,
      block.layout?.endOffset ?? getParagraphText(block.sourceBlock).length,
    );
    return result;
  }

  // A paginated table appears once per physical page as a segment block whose
  // `sourceBlock` is the whole table. Scanning that source on every segment
  // would attribute every cell footnote to every page the table spans. Slice
  // the table to exactly the rows (and partial cell blocks) carried by this
  // segment before collecting references. Repeated header rows are included by
  // buildSegmentTable, so a footnote in a header is correctly present per page.
  const table = block.tableSegment
    ? buildSegmentTable(block.sourceBlock, block.tableSegment)
    : block.sourceBlock;
  for (const paragraph of getBlockParagraphs(table)) {
    appendFromParagraph(paragraph, 0, getParagraphText(paragraph).length);
  }
  return result;
}

export function collectPageFootnoteReferenceIds(
  page: EditorLayoutPage,
): string[] {
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const block of page.blocks) {
    for (const footnoteId of collectFootnoteReferencesFromBlock(block)) {
      if (seen.has(footnoteId)) continue;
      seen.add(footnoteId);
      ids.push(footnoteId);
    }
  }
  return ids;
}

function effectiveFootnoteOptions(
  document: EditorDocument,
  page: EditorLayoutPage,
): { position: "pageBottom" | "beneathText"; columns: number } {
  const section =
    page.sectionIndex !== undefined
      ? getDocumentSections(document)[page.sectionIndex]
      : undefined;
  const position =
    section?.footnoteSettings?.position ??
    document.footnotes?.settings?.position ??
    "pageBottom";
  return {
    position: position === "beneathText" ? "beneathText" : "pageBottom",
    columns: Math.max(1, Math.min(31, section?.footnoteColumns ?? 1)),
  };
}

function projectFootnoteBlocksForPage(
  document: EditorDocument,
  footnoteReferenceIds: string[],
  page: EditorLayoutPage,
  totalPages: number | undefined,
  measuredHeights: Record<string, number> | undefined,
  measuredParagraphLayouts: Record<string, EditorLayoutParagraph> | undefined,
  measurer: ITextMeasurer,
  projectBlocks: HeaderFooterBlockProjector,
  columnWidth: number,
): EditorLayoutBlock[] {
  const contentWidth = Math.max(24, columnWidth - FOOTNOTE_MARKER_GUTTER_PX);
  const blocks: EditorLayoutBlock[] = [];
  for (const footnoteId of footnoteReferenceIds) {
    const footnote = document.footnotes?.items?.[footnoteId];
    if (!footnote) continue;
    const projected = projectBlocks(footnote.blocks, {
      pageIndex: page.index,
      totalPages,
      measuredHeights,
      measuredParagraphLayouts,
      styles: document.styles,
      contentWidth,
      measurer,
      defaultTabStop: document.settings?.defaultTabStop,
    });
    for (const block of projected) {
      blocks.push({
        ...block,
        blockId: `${footnoteId}:${block.blockId}`,
      });
    }
  }
  return blocks;
}

function projectNoteStoryBlocks(
  blocks: EditorBlockNode[] | undefined,
  prefix: string,
  page: EditorLayoutPage,
  context: FootnotePaginationContext,
  contentWidth: number,
): EditorLayoutBlock[] {
  if (!blocks?.length) return [];
  const projected = context.projectBlocks(blocks, {
    pageIndex: page.index,
    totalPages: context.totalPages,
    measuredHeights: context.measuredHeights,
    measuredParagraphLayouts: context.measuredParagraphLayouts,
    styles: context.document.styles,
    contentWidth: Math.max(24, contentWidth - FOOTNOTE_MARKER_GUTTER_PX),
    measurer: context.measurer,
    defaultTabStop: context.document.settings?.defaultTabStop,
  });
  return projected.map((block) => ({
    ...block,
    blockId: `${prefix}:${block.blockId}`,
  }));
}

function isDefaultSeparatorStory(
  blocks: EditorBlockNode[] | undefined,
  marker: "separator" | "continuationSeparator",
): boolean {
  if (!blocks?.length) return true;
  if (blocks.length !== 1) return false;
  const block = blocks[0]!;
  if (block.type !== "paragraph") return false;
  if (block.runs.length !== 1) return false;
  const run = block.runs[0]!;
  return run.kind === "text" && run.text === "" && run.noteSeparator === marker;
}

export interface FootnotePaginationContext {
  document: EditorDocument;
  totalPages?: number;
  measuredHeights?: Record<string, number>;
  measuredParagraphLayouts?: Record<string, EditorLayoutParagraph>;
  measurer: ITextMeasurer;
  projectBlocks: HeaderFooterBlockProjector;
}

export interface PageFootnotePlan {
  blocks: EditorLayoutBlock[];
  separatorBlocks: EditorLayoutBlock[];
  referenceIds: string[];
  /** Separator plus note blocks and gaps: the height reserved above the footer. */
  height: number;
  continuedFromPrevious: boolean;
  continuesOnNextPage: boolean;
  separatorTop: number;
  separatorHeight: number;
  separatorLine: boolean;
  columns: number;
}

/**
 * Space the body must keep on a page that carries notes: everything up to and
 * including the last block that holds a reference (or the first block when the
 * page only carries a continued note). Notes may use the rest of the page.
 */
function getMinimumBodyHeight(
  page: EditorLayoutPage,
  referenceIds: string[],
): number {
  let lastReferenceBlock = -1;
  if (referenceIds.length > 0) {
    page.blocks.forEach((block, index): void => {
      if (collectFootnoteReferencesFromBlock(block).length > 0) {
        lastReferenceBlock = index;
      }
    });
  }
  const keepThrough = Math.max(0, lastReferenceBlock);
  return page.blocks
    .slice(0, keepThrough + 1)
    .reduce((sum, block): number => sum + block.estimatedHeight, 0);
}

function splitNoteBlockAtHeight(
  block: EditorLayoutBlock,
  availableHeight: number,
  styles: EditorDocument["styles"],
  forceFirstLine: boolean,
): { head: EditorLayoutBlock; tail: EditorLayoutBlock } | undefined {
  if (
    block.blockType !== "paragraph" ||
    block.sourceBlock.type !== "paragraph" ||
    !block.layout ||
    block.layout.lines.length < 2
  ) {
    return undefined;
  }
  const paragraph = block.sourceBlock;
  const lines = block.layout.lines;
  const headHeightFor = (count: number): number =>
    getParagraphSegmentHeight(
      paragraph,
      lines.slice(0, count),
      true,
      false,
      styles,
    );
  let count = 0;
  while (
    count < lines.length - 1 &&
    headHeightFor(count + 1) <= availableHeight
  ) {
    count += 1;
  }
  if (count === 0) {
    if (!forceFirstLine) return undefined;
    count = 1;
  }
  return {
    head: {
      ...block,
      layout: createParagraphSegmentLayout(block.layout, 0, count),
      estimatedHeight: headHeightFor(count),
    },
    tail: {
      ...block,
      blockId: `${block.blockId}:cont`,
      layout: createParagraphSegmentLayout(block.layout, count, lines.length),
      estimatedHeight: getParagraphSegmentHeight(
        paragraph,
        lines.slice(count),
        false,
        true,
        styles,
      ),
    },
  };
}

function fillFootnoteColumns(
  inputQueue: EditorLayoutBlock[],
  columns: number,
  availablePerColumn: number,
  styles: EditorDocument["styles"],
): {
  shown: EditorLayoutBlock[];
  carry: EditorLayoutBlock[];
  usedHeight: number;
} {
  const queue = [...inputQueue];
  const shown: EditorLayoutBlock[] = [];
  let column = 0;
  let usedInColumn = 0;
  let maxUsed = 0;
  let index = 0;
  while (index < queue.length && column < columns) {
    const block = queue[index]!;
    const gap = usedInColumn > 0 ? FOOTNOTE_BLOCK_GAP : 0;
    if (usedInColumn + gap + block.estimatedHeight <= availablePerColumn) {
      shown.push({
        ...block,
        ...(columns > 1 ? { columnIndex: column } : {}),
      });
      usedInColumn += gap + block.estimatedHeight;
      maxUsed = Math.max(maxUsed, usedInColumn);
      index += 1;
      continue;
    }
    const split = splitNoteBlockAtHeight(
      block,
      availablePerColumn - usedInColumn - gap,
      styles,
      usedInColumn === 0,
    );
    if (split) {
      shown.push({
        ...split.head,
        ...(columns > 1 ? { columnIndex: column } : {}),
      });
      usedInColumn += gap + split.head.estimatedHeight;
      maxUsed = Math.max(maxUsed, usedInColumn);
      if (columns > 1 && column < columns - 1) {
        queue[index] = split.tail;
        column += 1;
        usedInColumn = 0;
        continue;
      }
      return {
        shown,
        carry: [split.tail, ...queue.slice(index + 1)],
        usedHeight: maxUsed,
      };
    }
    if (usedInColumn === 0) {
      // Progress guarantee: never leave a column with notes but none shown.
      shown.push({
        ...block,
        ...(columns > 1 ? { columnIndex: column } : {}),
      });
      usedInColumn += block.estimatedHeight;
      maxUsed = Math.max(maxUsed, usedInColumn);
      return {
        shown,
        carry: queue.slice(index + 1),
        usedHeight: maxUsed,
      };
    }
    column += 1;
    usedInColumn = 0;
  }
  return {
    shown,
    carry: queue.slice(index),
    usedHeight: maxUsed,
  };
}

/**
 * Lays footnotes out page by page. A note that does not fit continues on the
 * next page at a line boundary (its first line stays with the reference); the
 * continuation comes first on that page. Returns the per-page plans and any
 * notes still left after the last page (the caller appends pages for them).
 */
export function planFootnotes(
  pages: EditorLayoutPage[],
  context: FootnotePaginationContext,
): { plans: Map<number, PageFootnotePlan>; overflow: EditorLayoutBlock[] } {
  const plans = new Map<number, PageFootnotePlan>();
  let carry: EditorLayoutBlock[] = [];
  for (const page of pages) {
    const referenceIds = collectPageFootnoteReferenceIds(page);
    const options = effectiveFootnoteOptions(context.document, page);
    const columns = options.columns;
    const pageContentWidth = getPageContentWidth(page.pageSettings);
    const columnWidth =
      columns > 1
        ? Math.max(
            24,
            (pageContentWidth - FOOTNOTE_COLUMN_GAP * (columns - 1)) / columns,
          )
        : pageContentWidth;
    const own = projectFootnoteBlocksForPage(
      context.document,
      referenceIds,
      page,
      context.totalPages,
      context.measuredHeights,
      context.measuredParagraphLayouts,
      context.measurer,
      context.projectBlocks,
      columnWidth,
    );
    const queue = [...carry, ...own];
    const continuedFromPrevious = carry.length > 0;
    carry = [];
    if (queue.length === 0) continue;

    const bodyTop = page.bodyTop ?? getPageBodyTop(page.pageSettings);
    const bodyBottom = page.bodyBottom ?? getPageBodyBottom(page.pageSettings);
    const bodyHeight = Math.max(
      0,
      getPageBodyBottom(page.pageSettings) - bodyTop,
    );
    const notes = context.document.footnotes;
    const customSeparator = !continuedFromPrevious
      ? !isDefaultSeparatorStory(notes?.separator, "separator")
      : !isDefaultSeparatorStory(
          notes?.continuationSeparator,
          "continuationSeparator",
        );
    const separatorStory = !continuedFromPrevious
      ? notes?.separator
      : notes?.continuationSeparator;
    const separatorBlocks = customSeparator
      ? projectNoteStoryBlocks(
          separatorStory,
          continuedFromPrevious ? "continuationSeparator" : "separator",
          page,
          context,
          pageContentWidth,
        )
      : [];
    const separatorHeight = customSeparator
      ? Math.max(
          2,
          separatorBlocks.reduce(
            (sum, block) => sum + block.estimatedHeight,
            0,
          ) + 2,
        )
      : FOOTNOTE_SEPARATOR_HEIGHT;
    const separatorLine = !customSeparator;

    let separatorTop: number;
    let available: number;
    if (options.position === "beneathText") {
      const contentBottom =
        bodyTop +
        page.blocks.reduce((sum, block) => sum + block.estimatedHeight, 0);
      separatorTop = Math.max(bodyTop, Math.min(bodyBottom, contentBottom));
      const footerLimit =
        page.footerTop ?? getPageBodyBottom(page.pageSettings);
      available = Math.max(0, footerLimit - separatorTop - separatorHeight);
    } else {
      separatorTop = Math.max(bodyTop, bodyBottom);
      available = Math.max(
        0,
        bodyHeight - getMinimumBodyHeight(page, referenceIds) - separatorHeight,
      );
    }

    const noticeStory = notes?.continuationNotice;
    const noticeBlocks = noticeStory?.length
      ? projectNoteStoryBlocks(
          noticeStory,
          "notice",
          page,
          context,
          columnWidth,
        )
      : [];
    const noticeHeight =
      noticeBlocks.reduce((sum, block) => sum + block.estimatedHeight, 0) +
      (noticeBlocks.length > 0 ? FOOTNOTE_BLOCK_GAP * noticeBlocks.length : 0);

    let filled = fillFootnoteColumns(
      queue,
      columns,
      available,
      context.document.styles,
    );
    let noticeShown: EditorLayoutBlock[] = [];
    if (filled.carry.length > 0 && noticeBlocks.length > 0) {
      const withNotice = fillFootnoteColumns(
        queue,
        columns,
        Math.max(0, available - noticeHeight),
        context.document.styles,
      );
      if (withNotice.carry.length > 0) {
        filled = withNotice;
        noticeShown = noticeBlocks.map((block) => ({
          ...block,
          ...(columns > 1 ? { columnIndex: columns - 1 } : {}),
        }));
      }
    }
    const shown = [...filled.shown, ...noticeShown];
    carry = filled.carry;
    const usedHeight = Math.max(
      filled.usedHeight,
      noticeShown.length > 0 ? filled.usedHeight + noticeHeight : 0,
    );
    const blocks = shown;
    // Owners of continued blocks must be resolvable too (painting, caret).
    const noteIds = Object.keys(context.document.footnotes?.items ?? {});
    const ownerIds = [...referenceIds];
    for (const block of shown) {
      const owner = noteIds.find((id): boolean =>
        block.blockId.startsWith(`${id}:`),
      );
      if (owner && !ownerIds.includes(owner)) ownerIds.push(owner);
    }
    plans.set(page.index, {
      blocks,
      separatorBlocks,
      referenceIds: ownerIds,
      height: separatorHeight + usedHeight,
      continuedFromPrevious,
      continuesOnNextPage: carry.length > 0,
      separatorTop,
      separatorHeight,
      separatorLine,
      columns,
    });
  }
  return { plans, overflow: carry };
}

export function buildFootnoteReservations(
  pages: EditorLayoutPage[],
  context: FootnotePaginationContext,
): Map<number, number> {
  const reservations = new Map<number, number>();
  for (const [pageIndex, plan] of planFootnotes(pages, context).plans) {
    reservations.set(pageIndex, plan.height);
  }
  return reservations;
}

export function reservationSignature(
  reservations: Map<number, number>,
): string {
  return [...reservations.entries()]
    .sort(([left], [right]): number => left - right)
    .map(([pageIndex, height]): string => `${pageIndex}:${Math.round(height)}`)
    .join("|");
}

function createOverflowPage(
  previous: EditorLayoutPage,
  ordinal: number,
): EditorLayoutPage {
  return {
    ...previous,
    id: `${previous.id}:footnote-overflow:${ordinal}`,
    index: previous.index + 1,
    blocks: [],
    footnoteBlocks: undefined,
    footnoteReferenceIds: undefined,
    footnoteContinuedFromPrevious: undefined,
    footnoteContinuesOnNextPage: undefined,
    footnoteTop: undefined,
    footnoteSeparatorTop: undefined,
    footnoteSeparatorLine: undefined,
    footnoteSeparatorBlocks: undefined,
    footnoteColumns: undefined,
  };
}

export function applyFootnotesToPages(
  pages: EditorLayoutPage[],
  context: FootnotePaginationContext,
): EditorLayoutPage[] {
  let working = pages;
  let planned = planFootnotes(working, context);
  // Notes that outlive the last body page get pages of their own.
  for (
    let guard = 0;
    planned.overflow.length > 0 && guard < MAX_FOOTNOTE_OVERFLOW_PAGES;
    guard += 1
  ) {
    working = [
      ...working,
      createOverflowPage(working[working.length - 1]!, guard + 1),
    ];
    planned = planFootnotes(working, {
      ...context,
      totalPages: working.length,
    });
  }
  return working.map((page) => {
    const plan = planned.plans.get(page.index);
    if (!plan || plan.blocks.length === 0) {
      return {
        ...page,
        footnoteBlocks: undefined,
        footnoteReferenceIds: undefined,
        footnoteContinuedFromPrevious: undefined,
        footnoteContinuesOnNextPage: undefined,
        footnoteTop: undefined,
        footnoteSeparatorTop: undefined,
        footnoteSeparatorLine: undefined,
        footnoteSeparatorBlocks: undefined,
        footnoteColumns: undefined,
      };
    }
    const bodyBottom = page.bodyBottom ?? getPageBodyBottom(page.pageSettings);
    const footnoteSeparatorTop = plan.separatorTop;
    const footnoteTop = footnoteSeparatorTop + plan.separatorHeight;
    return {
      ...page,
      footnoteBlocks: plan.blocks,
      footnoteSeparatorBlocks: plan.separatorBlocks.length
        ? plan.separatorBlocks
        : undefined,
      footnoteReferenceIds: plan.referenceIds,
      footnoteContinuedFromPrevious: plan.continuedFromPrevious || undefined,
      footnoteContinuesOnNextPage: plan.continuesOnNextPage || undefined,
      footnoteSeparatorTop,
      footnoteTop,
      footnoteSeparatorLine: plan.separatorLine,
      footnoteColumns: plan.columns > 1 ? plan.columns : undefined,
      bodyBottom,
    };
  });
}
