import type {
  EditorDocument,
  EditorLayoutBlock,
  EditorLayoutPage,
  EditorLayoutParagraph,
  EditorParagraphNode,
} from "@/core/model.js";
import {
  getBlockParagraphs,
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

function projectFootnoteBlocksForPage(
  document: EditorDocument,
  footnoteReferenceIds: string[],
  page: EditorLayoutPage,
  totalPages: number | undefined,
  measuredHeights: Record<string, number> | undefined,
  measuredParagraphLayouts: Record<string, EditorLayoutParagraph> | undefined,
  measurer: ITextMeasurer,
  projectBlocks: HeaderFooterBlockProjector,
): EditorLayoutBlock[] {
  const contentWidth = Math.max(
    24,
    getPageContentWidth(page.pageSettings) - FOOTNOTE_MARKER_GUTTER_PX,
  );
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
  referenceIds: string[];
  /** Separator plus note blocks and gaps: the height reserved above the footer. */
  height: number;
  continuedFromPrevious: boolean;
  continuesOnNextPage: boolean;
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
    const own = projectFootnoteBlocksForPage(
      context.document,
      referenceIds,
      page,
      context.totalPages,
      context.measuredHeights,
      context.measuredParagraphLayouts,
      context.measurer,
      context.projectBlocks,
    );
    const queue = [...carry, ...own];
    const continuedFromPrevious = carry.length > 0;
    carry = [];
    if (queue.length === 0) continue;

    const bodyTop = page.bodyTop ?? getPageBodyTop(page.pageSettings);
    const bodyHeight = Math.max(
      0,
      getPageBodyBottom(page.pageSettings) - bodyTop,
    );
    const available = Math.max(
      0,
      bodyHeight -
        getMinimumBodyHeight(page, referenceIds) -
        FOOTNOTE_SEPARATOR_HEIGHT,
    );

    const shown: EditorLayoutBlock[] = [];
    let used = 0;
    for (let index = 0; index < queue.length; index += 1) {
      const block = queue[index]!;
      const gap = shown.length > 0 ? FOOTNOTE_BLOCK_GAP : 0;
      if (used + gap + block.estimatedHeight <= available) {
        shown.push(block);
        used += gap + block.estimatedHeight;
        continue;
      }
      const split = splitNoteBlockAtHeight(
        block,
        available - used - gap,
        context.document.styles,
        shown.length === 0,
      );
      if (split) {
        shown.push(split.head);
        used += gap + split.head.estimatedHeight;
        carry = [split.tail, ...queue.slice(index + 1)];
      } else if (shown.length === 0) {
        // Progress guarantee: never leave a page with notes but none shown.
        shown.push(block);
        used += block.estimatedHeight;
        carry = queue.slice(index + 1);
      } else {
        carry = queue.slice(index);
      }
      break;
    }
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
      blocks: shown,
      referenceIds: ownerIds,
      height: FOOTNOTE_SEPARATOR_HEIGHT + used,
      continuedFromPrevious,
      continuesOnNextPage: carry.length > 0,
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
      };
    }
    const bodyBottom = page.bodyBottom ?? getPageBodyBottom(page.pageSettings);
    const footnoteSeparatorTop = Math.max(
      page.bodyTop ?? getPageBodyTop(page.pageSettings),
      bodyBottom,
    );
    const footnoteTop = footnoteSeparatorTop + FOOTNOTE_SEPARATOR_HEIGHT;
    return {
      ...page,
      footnoteBlocks: plan.blocks,
      footnoteReferenceIds: plan.referenceIds,
      footnoteContinuedFromPrevious: plan.continuedFromPrevious || undefined,
      footnoteContinuesOnNextPage: plan.continuesOnNextPage || undefined,
      footnoteSeparatorTop,
      footnoteTop,
      bodyBottom,
    };
  });
}
