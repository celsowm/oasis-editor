import {
  getParagraphLength,
  isInlineObjectRun,
  resolveParagraphSpacingBefore,
  resolveParagraphSpacingAfter,
} from "@/core/model.js";
import type {
  EditorBlockNode,
  EditorLayoutBlock,
  EditorNamedStyle,
  EditorParagraphNode,
  EditorTextBoxData,
} from "@/core/model.js";
import type {
  EditorLayoutLine,
  EditorLayoutParagraph,
  EditorTextRun,
} from "@/core/model.js";
import type { ITextMeasurer } from "@/core/engine.js";
import {
  applyMeasuredLineGeometry,
  applyWidowOrphanControl,
  createParagraphSegmentLayout,
  EMPTY_PROJECTION_CONTEXT,
  estimateParagraphBlockHeight,
  getEffectiveParagraphStyle,
  getParagraphMeasuredHeight,
  getParagraphSegmentFitHeight,
  getParagraphSegmentHeight,
  getProjectedParagraphBlockHeight,
  isMeasuredLayoutCurrent,
  projectParagraphLayout,
  projectParagraphLayoutWithExclusions,
  shouldCollapseContextualSpacing,
} from "./paragraphPagination.js";
import {
  estimateTableBlockHeight,
  estimateTableRowHeight,
  getTableRowGroups,
} from "./tablePagination.js";
import type { PaginationTrack, TrackLayoutParams } from "./paginationTrack.js";
import { collectParagraphFloatingExclusions } from "./floatingObjects.js";
import { paginateSegments } from "./paginationSegmentEngine.js";
import { COLUMN_BREAK_MARKER } from "@/core/units.js";
import { MAX_OWN_DRAWING_SIZE_PX } from "./drawingGeometry.js";
import { cloneRun } from "@/core/document/clone.js";

const TEXT_BOX_AUTOFIT_SAFETY_PX = 2;
/** Subpixel slack so floating-point rounding doesn't push a just-fitting line to the next page. */
const PARAGRAPH_FIT_HEIGHT_TOLERANCE_PX = 1.5;

/**
 * Paragraph-relative offsets of every hard column break marker in the
 * paragraph's runs. Used to split a paragraph's composed lines into column
 * segments at the same boundaries Word does.
 */
function collectColumnBreakOffsets(paragraph: EditorParagraphNode): number[] {
  const offsets: number[] = [];
  let offset = 0;
  for (const run of paragraph.runs) {
    for (let index = 0; index < run.text.length; index += 1) {
      if (run.text[index] === COLUMN_BREAK_MARKER) {
        offsets.push(offset + index);
      }
    }
    offset += run.text.length;
  }
  return offsets;
}

/**
 * Indices of the composed layout lines that begin immediately after a hard
 * column break marker. A column break split the paragraph at a line boundary,
 * so the line starting right after each marker belongs to the next column.
 */
function collectColumnBreakStartLineIndexes(
  paragraph: EditorParagraphNode,
  layout: EditorLayoutParagraph,
): Set<number> {
  const startIndexes = new Set<number>();
  const offsets = collectColumnBreakOffsets(paragraph);
  if (offsets.length === 0) return startIndexes;
  for (let lineIndex = 0; lineIndex < layout.lines.length; lineIndex += 1) {
    const line = layout.lines[lineIndex]!;
    if (offsets.some((o) => line.startOffset === o + 1)) {
      startIndexes.add(lineIndex);
    }
  }
  return startIndexes;
}

function registerParagraphFloatingExclusions(options: {
  track: PaginationTrack;
  layout: ReturnType<typeof projectParagraphLayout>;
  blockTop: number;
  params: TrackLayoutParams;
  resolveTextBoxHeight: (textBox: EditorTextBoxData) => number;
}): void {
  const exclusions = collectParagraphFloatingExclusions({
    fragments: options.layout.fragments,
    preliminaryLines: options.layout.lines,
    pageSettings: options.params.pageSettings,
    contentWidth: options.params.contentWidth,
    pageIndex: options.track.pageIndex,
    mirrorMargins: options.params.projectionContext?.mirrorMargins,
    resolveTextBoxHeight: options.resolveTextBoxHeight,
  });
  if (exclusions.some((exclusion) => exclusion.y < 0)) {
    options.track.hasUpwardExclusion = true;
  }
  options.track.floatingExclusions.push(
    ...exclusions.map((exclusion) => ({
      ...exclusion,
      y: exclusion.y + options.blockTop,
    })),
  );
}

function estimateTextBoxAutoFitHeight(
  textBox: EditorTextBoxData,
  styles: Record<string, EditorNamedStyle> | undefined,
  measurer: ITextMeasurer,
  pageIndex: number | undefined,
  totalPages: number | undefined,
  defaultTabStop: number | undefined,
): number {
  if (textBox.link || !textBox.body?.autoFit) {
    return textBox.height;
  }

  const padding = {
    left: textBox.body?.paddingLeft ?? 0,
    top: textBox.body?.paddingTop ?? 0,
    right: textBox.body?.paddingRight ?? 0,
    bottom: textBox.body?.paddingBottom ?? 0,
  };

  const innerWidth = Math.max(1, textBox.width - padding.left - padding.right);

  const contentHeight = textBox.blocks.reduce((sum, block): number => {
    if (block.type === "paragraph") {
      const layout = projectParagraphLayout(
        block,
        pageIndex,
        totalPages,
        styles,
        innerWidth,
        measurer,
        defaultTabStop,
      );

      return sum + getProjectedParagraphBlockHeight(block, layout, styles);
    }

    if (block.type === "table") {
      return (
        sum +
        estimateTableBlockHeight(
          block,
          styles,
          innerWidth,
          measurer,
          defaultTabStop,
        )
      );
    }

    return sum;
  }, 0);

  return Math.min(
    MAX_OWN_DRAWING_SIZE_PX,
    Math.max(
      1,
      Math.ceil(
        contentHeight +
          padding.top +
          padding.bottom +
          TEXT_BOX_AUTOFIT_SAFETY_PX,
      ),
    ),
  );
}

/** Measure a single chain once. An oversized chain flows normally, and a
 * long table can start with its first row group and continue on later pages. */
function measureKeepChain(
  blocks: EditorBlockNode[],
  index: number,
  first: EditorParagraphNode,
  height: number,
  limit: number,
  params: TrackLayoutParams,
): number {
  const {
    styles,
    contentWidth,
    measurer,
    defaultTabStop,
    projectionContext,
    measuredHeights,
  } = params;
  let previous = first;
  for (let i = index + 1; i < blocks.length; i++) {
    const next = blocks[i]!;
    if (next.type === "table") {
      if (next.style?.pageBreakBefore || next.style?.floating) break;
      const tableHeight =
        measuredHeights?.[next.id] ??
        estimateTableBlockHeight(
          next,
          styles,
          contentWidth,
          measurer,
          defaultTabStop,
          projectionContext,
        );
      if (height + tableHeight <= limit) return height + tableHeight;
      const group = getTableRowGroups(next)[0];
      for (let row = 0; group && row < group.endRowIndexExclusive; row++) {
        height += estimateTableRowHeight(
          next.rows[row]!,
          styles,
          measurer,
          defaultTabStop,
          contentWidth,
          next,
          row,
          projectionContext,
        );
      }
      break;
    }
    const style = getEffectiveParagraphStyle(next, styles);
    if (style.pageBreakBefore) break;
    height +=
      measuredHeights?.[next.id] ??
      estimateParagraphBlockHeight(
        next,
        styles,
        contentWidth,
        measurer,
        {},
        defaultTabStop,
        projectionContext,
      );
    const after = resolveParagraphSpacingAfter(
      getEffectiveParagraphStyle(previous, styles),
    );
    const before = resolveParagraphSpacingBefore(style);
    height -= shouldCollapseContextualSpacing(previous, next, styles)
      ? after + before
      : projectionContext?.sumParagraphSpacing
        ? 0
        : Math.min(after, before);
    if (!style.keepWithNext || height > limit) break;
    previous = next;
  }
  return height;
}

/** Slice paragraph runs from an offset while preserving original run ids. */
export function sliceParagraphRunsFromOffset(
  paragraph: EditorParagraphNode,
  startOffset: number,
): EditorTextRun[] {
  const runs: EditorTextRun[] = [];
  let consumed = 0;
  for (const run of paragraph.runs) {
    const length = run.text.length;
    if (consumed + length <= startOffset) {
      consumed += length;
      continue;
    }
    const piece = cloneRun(run);
    if (consumed < startOffset && !isInlineObjectRun(run)) {
      piece.text = run.text.slice(startOffset - consumed);
    }
    runs.push(piece);
    consumed += length;
  }
  return runs;
}

function shiftLayoutFragmentOffsets(
  fragment: EditorLayoutParagraph["fragments"][number],
  offset: number,
): EditorLayoutParagraph["fragments"][number] {
  return {
    ...fragment,
    startOffset: fragment.startOffset + offset,
    endOffset: fragment.endOffset + offset,
    chars: fragment.chars.map((char) => ({
      ...char,
      paragraphOffset: char.paragraphOffset + offset,
    })),
  };
}

/** Map a sliced continuation layout back onto source paragraph offsets. */
function shiftParagraphLayoutOffsets(
  layout: EditorLayoutParagraph,
  offset: number,
  paragraphId: string,
): EditorLayoutParagraph {
  const shiftLine = (line: EditorLayoutLine): EditorLayoutLine => ({
    ...line,
    paragraphId,
    startOffset: line.startOffset + offset,
    endOffset: line.endOffset + offset,
    slots: line.slots.map((slot) => ({
      ...slot,
      paragraphId,
      offset: slot.offset + offset,
    })),
    fragments: line.fragments.map((fragment) =>
      shiftLayoutFragmentOffsets(fragment, offset),
    ),
  });
  return {
    ...layout,
    paragraphId,
    startOffset: (layout.startOffset ?? 0) + offset,
    endOffset: (layout.endOffset ?? layout.text.length) + offset,
    fragments: layout.fragments.map((fragment) =>
      shiftLayoutFragmentOffsets(fragment, offset),
    ),
    lines: layout.lines.map(shiftLine),
  };
}

/**
 * Lays a single paragraph block into the track, splitting it across page
 * breaks as needed (keep-lines-together, keep-with-next, widow/orphan control
 * and contextual-spacing collapse). Extracted from projectColumnTrackLayout.
 */
export function paginateParagraphBlock(
  track: PaginationTrack,
  params: TrackLayoutParams,
  sourceBlock: EditorParagraphNode,
  blocks: EditorBlockNode[],
  index: number,
): void {
  const {
    pageSettings,
    contentWidth,
    measurer,
    styles,
    totalPages,
    defaultTabStop,
    measuredHeights: cachedMeasuredHeights,
    measuredParagraphLayouts,
  } = params;

  const pageIndex = track.pageIndex;
  const resolveTextBoxHeight = (textBox: EditorTextBoxData): number =>
    estimateTextBoxAutoFitHeight(
      textBox,
      styles,
      measurer,
      pageIndex,
      totalPages,
      defaultTabStop,
    );
  const projectedParagraphLayout = projectParagraphLayoutWithExclusions(
    sourceBlock,
    pageSettings,
    contentWidth,
    measurer,
    pageIndex,
    totalPages,
    styles,
    defaultTabStop,
    resolveTextBoxHeight,
    track.floatingExclusions.map((exclusion) => ({
      ...exclusion,
      y: exclusion.y - track.height,
    })),
    params.projectionContext ?? EMPTY_PROJECTION_CONTEXT,
  );
  const hasChartFlow =
    projectedParagraphLayout.fragments.some((f) => f.floatingChart) ||
    track.floatingExclusions.some((e) =>
      e.sourceRunId.startsWith("native-chart:"),
    );
  const measuredParagraphLayout = hasChartFlow
    ? undefined
    : measuredParagraphLayouts?.[sourceBlock.id];
  const measuredHeights = hasChartFlow ? undefined : cachedMeasuredHeights;
  let paragraphLayout =
    measuredParagraphLayout &&
    isMeasuredLayoutCurrent(projectedParagraphLayout, measuredParagraphLayout)
      ? applyMeasuredLineGeometry(
          projectedParagraphLayout,
          measuredParagraphLayout,
        )
      : projectedParagraphLayout;
  let contextualAdjustedPreviousBlock: EditorLayoutBlock | undefined;
  let contextualAdjustedAmount = 0;
  const paragraphTotalHeight =
    measuredHeights?.[sourceBlock.id] ??
    getProjectedParagraphBlockHeight(sourceBlock, paragraphLayout, styles);
  const paragraphStyle = getEffectiveParagraphStyle(sourceBlock, styles);
  const preceding = blocks[index - 1];
  const startsChain =
    preceding?.type !== "paragraph" ||
    !getEffectiveParagraphStyle(preceding, styles).keepWithNext ||
    paragraphStyle.pageBreakBefore;
  if (startsChain && paragraphStyle.keepWithNext && track.blocks.length > 0) {
    const chainHeight = measureKeepChain(
      blocks,
      index,
      sourceBlock,
      paragraphTotalHeight,
      track.currentMaxHeight,
      params,
    );
    if (
      chainHeight + track.height > track.currentMaxHeight &&
      chainHeight <= track.maxHeightForPage(track.pageIndex + 1)
    ) {
      track.flush();
    }
  }

  const previousBlock = track.blocks.at(-1);
  const previousParagraph =
    !previousBlock?.paragraphFrame &&
    previousBlock?.blockType === "paragraph" &&
    previousBlock.sourceBlock?.type === "paragraph"
      ? previousBlock.sourceBlock
      : undefined;
  let collapseWithPrevious =
    track.blocks.length > 0 &&
    shouldCollapseContextualSpacing(previousParagraph, sourceBlock, styles);
  if (collapseWithPrevious && previousBlock && previousParagraph) {
    const previousStyle = getEffectiveParagraphStyle(previousParagraph, styles);
    const collapsedSpacingAfter = resolveParagraphSpacingAfter(previousStyle);
    if (collapsedSpacingAfter > 0) {
      previousBlock.estimatedHeight = Math.max(
        0,
        previousBlock.estimatedHeight - collapsedSpacingAfter,
      );
      track.height = Math.max(0, track.height - collapsedSpacingAfter);
      contextualAdjustedPreviousBlock = previousBlock;
      contextualAdjustedAmount = collapsedSpacingAfter;
    }
  }

  function restoreBeforeFlush(): void {
    if (contextualAdjustedPreviousBlock && contextualAdjustedAmount > 0) {
      contextualAdjustedPreviousBlock.estimatedHeight +=
        contextualAdjustedAmount;
      track.height += contextualAdjustedAmount;
      contextualAdjustedPreviousBlock = undefined;
      contextualAdjustedAmount = 0;
    }
    collapseWithPrevious = false;
  }

  const spacingBefore = resolveParagraphSpacingBefore(paragraphStyle);
  const precedingSpacing = previousParagraph
    ? resolveParagraphSpacingAfter(
        getEffectiveParagraphStyle(previousParagraph, styles),
      )
    : 0;
  const appliedSpacing = (): number => {
    if (
      collapseWithPrevious ||
      (params.projectionContext?.suppressSpacingBeforeOnAutomaticBreak ===
        true &&
        index > 0 &&
        !paragraphStyle.pageBreakBefore &&
        !track.blocks.length)
    )
      return 0;
    if (!track.blocks.length) {
      if (paragraphStyle.beforeAutospacing && index === 0) return 0;
      return spacingBefore;
    }
    return params.projectionContext?.sumParagraphSpacing
      ? spacingBefore
      : Math.max(0, spacingBefore - precedingSpacing);
  };

  if (
    paragraphStyle.keepLinesTogether &&
    paragraphTotalHeight <= track.currentMaxHeight
  ) {
    if (
      track.blocks.length > 0 &&
      track.height + paragraphTotalHeight - spacingBefore + appliedSpacing() >
        track.currentMaxHeight
    ) {
      restoreBeforeFlush();
      track.flush();
    }
    const segmentId = `${sourceBlock.id}:segment:0`;
    const rawMeasuredHeight = getParagraphMeasuredHeight(
      measuredHeights,
      sourceBlock.id,
      segmentId,
      true,
      paragraphTotalHeight,
    );
    const measuredHeight = Math.max(
      0,
      rawMeasuredHeight - spacingBefore + appliedSpacing(),
    );
    track.blocks.push({
      blockId: segmentId,
      sourceBlockId: sourceBlock.id,
      blockType: sourceBlock.type,
      paragraphId: sourceBlock.id,
      globalIndex: index,
      estimatedHeight: measuredHeight,
      appliedSpacingBefore: appliedSpacing(),
      layout: paragraphLayout,
      sourceBlock,
    });
    track.height += measuredHeight;
    registerParagraphFloatingExclusions({
      track,
      layout: paragraphLayout,
      blockTop: track.height - measuredHeight + appliedSpacing(),
      params,
      resolveTextBoxHeight,
    });
    return;
  }

  let startLineIndex = 0;
  let continuationStartOffset = 0;
  let layoutTrackPages = track.pages.length;
  let columnBreakStartLineIndexes = collectColumnBreakStartLineIndexes(
    sourceBlock,
    paragraphLayout,
  );

  const recomposeContinuation = (offset: number): boolean => {
    const totalLength = getParagraphLength(sourceBlock);
    if (offset >= totalLength) return false;
    const runs = sliceParagraphRunsFromOffset(sourceBlock, offset);
    if (runs.length === 0) return false;
    const slicedParagraph: EditorParagraphNode = {
      ...sourceBlock,
      runs,
    };
    const layout = projectParagraphLayoutWithExclusions(
      slicedParagraph,
      pageSettings,
      contentWidth,
      measurer,
      pageIndex,
      totalPages,
      styles,
      defaultTabStop,
      resolveTextBoxHeight,
      track.floatingExclusions.map((exclusion) => ({
        ...exclusion,
        y: exclusion.y - track.height,
      })),
      params.projectionContext ?? EMPTY_PROJECTION_CONTEXT,
    );
    paragraphLayout = shiftParagraphLayoutOffsets(
      layout,
      offset,
      sourceBlock.id,
    );
    continuationStartOffset = offset;
    startLineIndex = 0;
    layoutTrackPages = track.pages.length;
    columnBreakStartLineIndexes = collectColumnBreakStartLineIndexes(
      sourceBlock,
      paragraphLayout,
    );
    return true;
  };

  // Build a segment block given the resolved line range and height. Closed over
  // collapseWithPrevious / measuredHeights because both can change between
  // segment iterations (collapseWithPrevious is reset on flush).
  const buildSegmentBlock = (
    originalStart: number,
    lineEndIndex: number,
    segmentHeight: number,
    segmentId: string,
  ): EditorLayoutBlock => {
    const segmentLayout = createParagraphSegmentLayout(
      paragraphLayout,
      originalStart,
      lineEndIndex,
    );
    const isParagraphStart =
      continuationStartOffset === 0 && originalStart === 0;
    const isWholeParagraphSegment =
      isParagraphStart && lineEndIndex === paragraphLayout.lines.length;
    const rawMeasuredHeight = getParagraphMeasuredHeight(
      measuredHeights,
      sourceBlock.id,
      segmentId,
      isWholeParagraphSegment,
      segmentHeight,
    );
    const measuredHeight = isParagraphStart
      ? Math.max(0, rawMeasuredHeight - spacingBefore + appliedSpacing())
      : rawMeasuredHeight;
    return {
      blockId: segmentId,
      sourceBlockId: sourceBlock.id,
      blockType: sourceBlock.type,
      paragraphId: sourceBlock.id,
      globalIndex: index,
      estimatedHeight: measuredHeight,
      appliedSpacingBefore: isParagraphStart ? appliedSpacing() : 0,
      layout: segmentLayout,
      sourceBlock,
    };
  };

  paginateSegments(track, sourceBlock.id, {
    hasMore: (): boolean => startLineIndex < paragraphLayout.lines.length,

    fit(segmentId, remaining): EditorLayoutBlock | null {
      if (
        startLineIndex > 0 &&
        track.blocks.length === 0 &&
        track.pages.length !== layoutTrackPages &&
        track.floatingExclusions.length > 0
      ) {
        const nextOffset = paragraphLayout.lines[startLineIndex]?.startOffset;
        if (nextOffset !== undefined && recomposeContinuation(nextOffset)) {
          // The continuation was recomposed against this track's exclusions.
        }
      }
      const originalStart = startLineIndex;
      let lineEndIndex = originalStart;
      let segmentHeight = 0;

      while (lineEndIndex < paragraphLayout.lines.length) {
        // A hard column break forces every line before it into the current
        // column and every line after it onto a fresh track. Stop the segment
        // at the line that starts right after the marker (unless it is the
        // very first line, which would make an empty segment).
        if (
          columnBreakStartLineIndexes.has(lineEndIndex) &&
          lineEndIndex > originalStart
        ) {
          break;
        }
        const candidateLines = paragraphLayout.lines.slice(
          originalStart,
          lineEndIndex + 1,
        );
        const isParagraphStart =
          continuationStartOffset === 0 && originalStart === 0;
        const candidateHeight = getParagraphSegmentHeight(
          sourceBlock,
          candidateLines,
          isParagraphStart,
          lineEndIndex === paragraphLayout.lines.length - 1,
          styles,
        );
        const candidateFitHeight = getParagraphSegmentFitHeight(
          sourceBlock,
          candidateHeight,
          lineEndIndex === paragraphLayout.lines.length - 1,
          styles,
        );
        const spacingReduction = isParagraphStart
          ? spacingBefore - appliedSpacing()
          : 0;
        if (
          candidateFitHeight - spacingReduction >
            remaining + PARAGRAPH_FIT_HEIGHT_TOLERANCE_PX &&
          (lineEndIndex > originalStart || track.blocks.length > 0)
        ) {
          break;
        }
        segmentHeight = candidateHeight;
        lineEndIndex += 1;
      }

      if (lineEndIndex === originalStart) return null;

      if (lineEndIndex < paragraphLayout.lines.length) {
        const widowOrphanAdjusted = applyWidowOrphanControl(
          sourceBlock,
          paragraphLayout.lines,
          originalStart,
          lineEndIndex,
          styles,
          true,
          true,
          track.blocks.length > 0,
        );
        lineEndIndex = widowOrphanAdjusted.endLineIndexExclusive;
        segmentHeight = widowOrphanAdjusted.height;
        if (lineEndIndex === originalStart) return null;
      }

      const block = buildSegmentBlock(
        originalStart,
        lineEndIndex,
        segmentHeight,
        segmentId,
      );
      startLineIndex = lineEndIndex;
      return block;
    },

    force(segmentId): EditorLayoutBlock {
      const originalStart = startLineIndex;
      const lineEndIndex = Math.min(
        paragraphLayout.lines.length,
        originalStart + 1,
      );
      const segmentHeight = getParagraphSegmentHeight(
        sourceBlock,
        paragraphLayout.lines.slice(originalStart, lineEndIndex),
        continuationStartOffset === 0 && originalStart === 0,
        lineEndIndex === paragraphLayout.lines.length,
        styles,
      );
      const block = buildSegmentBlock(
        originalStart,
        lineEndIndex,
        segmentHeight,
        segmentId,
      );
      startLineIndex = lineEndIndex;
      return block;
    },

    onBeforeFlush: restoreBeforeFlush,

    onAfterPush(block, si): void {
      if (si === 0) {
        registerParagraphFloatingExclusions({
          track,
          layout: block.layout!,
          blockTop:
            track.height -
            block.estimatedHeight +
            (block.appliedSpacingBefore ?? 0),
          params,
          resolveTextBoxHeight,
        });
      }
    },
  });
}
