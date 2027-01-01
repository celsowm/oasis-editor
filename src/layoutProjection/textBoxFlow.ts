import {
  getDocumentParagraphs,
  type EditorBlockNode,
  type EditorDocument,
  type EditorLayoutBlock,
  type EditorTextBoxData,
} from "@/core/model.js";
import { sliceParagraphRunsFromOffset } from "./paragraphBlockPagination.js";
import { createParagraphSegmentLayout } from "./paragraphPagination.js";
import { projectBlocksLayout } from "./blocksPagination.js";
import {
  buildRowSliceFromPositions,
  normalizeCellStartPositions,
} from "./tableRowSlicing.js";
import {
  layoutStackedGlyphs,
  type StackedLayout,
  type VerticalBox,
} from "@/ui/canvas/verticalText.js";
import { resolveDrawingDimensions } from "./drawingGeometry.js";

type Chain = Map<number, EditorTextBoxData>;
type Chains = Map<number, Chain | null>;

// Layout fragments copy the box, so use the OOXML link rather than object identity.
// An ambiguous sequence must never borrow text from another story.
const indexes = new WeakMap<EditorDocument, Chains>();

function indexChains(document: EditorDocument): Chains {
  const cached = indexes.get(document);
  if (cached) return cached;
  const chains: Chains = new Map();
  const seen = new Set<EditorTextBoxData>();
  const visit = (box: EditorTextBoxData): void => {
    if (seen.has(box)) return;
    seen.add(box);
    for (const child of box.group?.children ?? []) visit(child.data);
    if (!box.link) return;
    const { id, sequence } = box.link;
    const existing = chains.get(id);
    if (existing === null) return;
    const chain = existing ?? new Map<number, EditorTextBoxData>();
    if (chain.has(sequence) || (sequence > 0 && box.blocks.length)) {
      chains.set(id, null);
      return;
    }
    chain.set(sequence, box);
    chains.set(id, chain);
  };
  for (const paragraph of getDocumentParagraphs(document)) {
    for (const run of paragraph.runs) {
      if (run.kind === "textBox") visit(run.textBox);
    }
  }
  indexes.set(document, chains);
  return chains;
}

function remainingBlocks(
  blocks: EditorBlockNode[],
  next: EditorLayoutBlock | undefined,
): EditorBlockNode[] {
  if (!next) return [];
  const remaining = blocks.slice(next.globalIndex);
  const first = remaining[0];
  if (first?.type === "paragraph") {
    const start = next.layout?.lines[0]?.startOffset ?? 0;
    if (start > 0) {
      remaining[0] = {
        ...first,
        runs: sliceParagraphRunsFromOffset(first, start),
        continuesFromPreviousSegment: true,
      };
    }
  } else if (first?.type === "table" && next.tableSegment) {
    const segment = next.tableSegment;
    const rows = first.rows.slice(segment.startRowIndex);
    const row = rows[0];
    if (
      row &&
      (segment.startRowCellBlockPositions || segment.startRowCellBlockStarts)
    ) {
      rows[0] = buildRowSliceFromPositions(
        row,
        normalizeCellStartPositions(
          row,
          segment.startRowCellBlockPositions,
          segment.startRowCellBlockStarts,
        ),
        row.cells.map((cell) => ({ blockIndex: cell.blocks.length })),
      );
    }
    remaining[0] = { ...first, rows };
  }
  return remaining;
}

function projectStackedFrame(
  document: EditorDocument,
  blocks: EditorBlockNode[],
  bounds: VerticalBox,
  linked: boolean,
): { layouts: StackedLayout[]; rest: EditorBlockNode[] } {
  const layouts: StackedLayout[] = [];
  let column = bounds.x;
  for (const [index, block] of blocks.entries()) {
    if (block.type !== "paragraph") {
      if (linked) return { layouts, rest: blocks.slice(index) };
      continue;
    }
    const layout = layoutStackedGlyphs(
      block,
      { document },
      bounds,
      column,
      false,
      linked,
    );
    layouts.push(layout);
    if (layout.nextOffset !== undefined) {
      const rest = blocks.slice(index);
      if (layout.nextOffset > 0) {
        rest[0] = {
          ...block,
          runs: sliceParagraphRunsFromOffset(block, layout.nextOffset),
          continuesFromPreviousSegment: true,
        };
      }
      return { layouts, rest };
    }
    column = layout.endColumnRight;
  }
  return { layouts, rest: [] };
}

function innerBounds(
  box: EditorTextBoxData,
  width: number,
  height: number,
): VerticalBox {
  const body = box.body;
  return {
    x: 0,
    y: 0,
    width: Math.max(
      1,
      width - (body?.paddingLeft ?? 0) - (body?.paddingRight ?? 0),
    ),
    height: Math.max(
      1,
      height - (body?.paddingTop ?? 0) - (body?.paddingBottom ?? 0),
    ),
  };
}

function projectFrame(
  document: EditorDocument,
  box: EditorTextBoxData,
  blocks: EditorBlockNode[],
  width: number,
  height: number,
  pageIndex: number,
): { visible: EditorLayoutBlock[]; next: EditorLayoutBlock | undefined } {
  const body = box.body;
  const { width: innerWidth, height: innerHeight } = innerBounds(
    box,
    width,
    height,
  );
  const rotated = body?.vert === "vert" || body?.vert === "vert270";
  const flowHeight = rotated ? innerWidth : innerHeight;
  const pages = projectBlocksLayout({
    blocks,
    pageSettings: {
      width: rotated ? innerHeight : innerWidth,
      height: flowHeight,
      orientation: "portrait",
      margins: {
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        header: 0,
        footer: 0,
        gutter: 0,
      },
    },
    maxPageHeight: flowHeight,
    styles: document.styles,
    pageOffset: pageIndex,
  });
  const visible = pages[0]?.blocks ?? [];
  let next = pages[1]?.blocks[0];
  // The page paginator guarantees progress even in a tiny frame. A linked
  // frame can instead pass an unfit line on to the next box.
  if (box.link) {
    let top = 0;
    for (const [index, block] of visible.entries()) {
      const layout = block.layout;
      if (layout) {
        const overflow = layout.lines.findIndex(
          (line) => top + line.top + line.height > flowHeight + 0.5,
        );
        if (overflow >= 0) {
          next = {
            ...block,
            layout: createParagraphSegmentLayout(
              layout,
              overflow,
              layout.lines.length,
            ),
          };
          visible.length = index;
          if (overflow > 0) {
            visible.push({
              ...block,
              layout: createParagraphSegmentLayout(layout, 0, overflow),
              estimatedHeight: layout.lines[overflow]!.top,
            });
          }
          break;
        }
      }
      top += block.estimatedHeight;
    }
  }
  return { visible, next };
}

/** Recompose the unpainted tail at each new width. Source runs stay in the head. */
function resolveFrameBlocks(
  document: EditorDocument,
  box: EditorTextBoxData,
  pageIndex: number,
): EditorBlockNode[] {
  const link = box.link;
  if (!link || link.sequence === 0 || box.blocks.length) {
    return box.blocks;
  }
  const chain = indexChains(document).get(link.id);
  if (!chain?.has(link.sequence)) return [];
  let remaining = chain.get(0)?.blocks ?? [];
  for (
    let sequence = 0;
    sequence < link.sequence && remaining.length;
    sequence++
  ) {
    const previous = chain.get(sequence);
    if (!previous) return [];
    if (previous.hidden) continue;
    const pageSettings =
      document.sections?.[0]?.pageSettings ?? document.pageSettings;
    const size = resolveDrawingDimensions(
      previous,
      pageSettings
        ? {
            pageSettings,
            pageIndex,
            mirrorMargins: document.settings?.mirrorMargins,
          }
        : undefined,
    );
    if (previous.body?.vert === "wordArtVert") {
      remaining = projectStackedFrame(
        document,
        remaining,
        innerBounds(previous, size.width, size.height),
        true,
      ).rest;
      continue;
    }
    const pages = projectFrame(
      document,
      previous,
      remaining,
      size.width,
      size.height,
      pageIndex,
    );
    remaining = remainingBlocks(remaining, pages.next);
  }
  return remaining;
}

export function projectTextBoxContent(
  document: EditorDocument,
  box: EditorTextBoxData,
  width: number,
  height: number,
  pageIndex: number,
): EditorLayoutBlock[] {
  const blocks = resolveFrameBlocks(document, box, pageIndex);
  return projectFrame(document, box, blocks, width, height, pageIndex).visible;
}

export function projectStackedTextBox(
  document: EditorDocument,
  box: EditorTextBoxData,
  bounds: VerticalBox,
  pageIndex: number,
): StackedLayout[] {
  const blocks = resolveFrameBlocks(document, box, pageIndex);
  return projectStackedFrame(document, blocks, bounds, !!box.link).layouts;
}
