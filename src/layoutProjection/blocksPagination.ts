import type { EditorLayoutPage } from "@/core/model.js";
import { getPageContentWidth } from "@/core/model.js";
import { assertNever } from "@/core/assertNever.js";
import { domTextMeasurer } from "@/ui/textMeasurement.js";
import { getEffectiveParagraphStyle } from "./paragraphPagination.js";
import type { ProjectBlocksLayoutContext } from "./blocksPaginationTypes.js";
import { projectColumnedBlocksLayout } from "./columnFlow.js";
import { PaginationTrack, type TrackLayoutParams } from "./paginationTrack.js";
import { paginateParagraphFrame } from "./paragraphFrames.js";
import { paginateParagraphBlock } from "./paragraphBlockPagination.js";
import { paginateTableBlock } from "./tableBlockPagination.js";
import type { FloatingExclusionRect } from "./floatingObjects.js";

export type { ProjectBlocksLayoutContext } from "./blocksPaginationTypes.js";

/**
 * Entry point used by section pagination. Dispatches to the multi-column flow
 * when the page declares `columns.count > 1`, otherwise runs the standard
 * single-column track layout.
 */
export function projectBlocksLayout(
  context: ProjectBlocksLayoutContext,
): EditorLayoutPage[] {
  const columns = context.pageSettings.columns;
  if (columns && columns.count > 1) {
    return projectColumnedBlocksLayout(
      context,
      columns.count,
      projectColumnTrackLayout,
    );
  }
  return projectColumnTrackLayout(context);
}

/**
 * Lays blocks into a vertical sequence of "tracks", each at most
 * `maxPageHeight` tall and `contentWidthOverride` (or full content) wide. In
 * single-column mode one track == one physical page; in multi-column mode each
 * track is one column and {@link projectColumnedBlocksLayout} groups them.
 *
 * This is just the driver: it owns the block loop and the page-break-before
 * check, delegating each block to {@link paginateParagraphBlock} or
 * {@link paginateTableBlock} against a shared {@link PaginationTrack} cursor.
 */
function projectColumnTrackLayout(
  context: ProjectBlocksLayoutContext,
): EditorLayoutPage[] {
  const {
    blocks,
    pageSettings,
    maxPageHeight,
    measuredHeights,
    measuredParagraphLayouts,
    styles,
    pageOffset = 0,
    totalPages,
    existingPages = [],
    measurer = domTextMeasurer,
    reservedHeightByPageIndex,
    defaultTabStop,
    contentWidthOverride,
    projectionContext,
  } = context;
  const contentWidth =
    contentWidthOverride ?? getPageContentWidth(pageSettings);

  const params: TrackLayoutParams = {
    pageSettings,
    contentWidth,
    measurer,
    styles,
    totalPages,
    defaultTabStop,
    measuredHeights,
    measuredParagraphLayouts,
    projectionContext,
  };

  const runPass = (
    exclusionSeedProvider?: (pageIndex: number) => FloatingExclusionRect[],
  ): { pages: EditorLayoutPage[]; track: PaginationTrack } => {
    const track = new PaginationTrack(
      pageOffset,
      maxPageHeight,
      reservedHeightByPageIndex,
      pageSettings,
      existingPages,
      exclusionSeedProvider,
    );
    for (let index = 0; index < blocks.length; index += 1) {
      const sourceBlock = blocks[index]!;

      if (
        track.blocks.length > 0 &&
        (sourceBlock.type === "paragraph"
          ? getEffectiveParagraphStyle(sourceBlock, styles).pageBreakBefore
          : sourceBlock.style?.pageBreakBefore)
      ) {
        track.flush();
      }

      switch (sourceBlock.type) {
        case "paragraph": {
          const frame = getEffectiveParagraphStyle(
            sourceBlock,
            styles,
          ).framePrXml;
          const consumed = frame
            ? paginateParagraphFrame(track, params, blocks, index, frame)
            : 0;
          if (consumed) index += consumed - 1;
          else
            paginateParagraphBlock(track, params, sourceBlock, blocks, index);
          break;
        }
        case "table":
          paginateTableBlock(track, params, sourceBlock, index);
          break;
        default:
          assertNever(sourceBlock, "block");
      }
    }
    return { pages: track.finalize(), track };
  };

  // Bounded two-pass layout (OT-05): a float anchored in a later paragraph can
  // paint above that paragraph (negative paragraph-relative offset), where the
  // single sequential pass has already composed the preceding text. When
  // pass 1 registers such an upward exclusion, pass 2 seeds each page with
  // pass 1's sealed exclusions so preceding paragraphs wrap around the float.
  // Exactly two passes run — never a retry loop — and pass 2's result stands
  // even if reflow shifts an anchor (deterministic fallback).
  const seeds = context.trackExclusionSeeds;
  const firstPass = runPass(
    seeds
      ? (index): FloatingExclusionRect[] => seeds.get(index) ?? []
      : undefined,
  );
  if (seeds || !firstPass.track.hasUpwardExclusion) {
    return firstPass.pages;
  }
  const sealed = firstPass.track.sealedPageExclusions;
  if (sealed.size === 0) {
    return firstPass.pages;
  }
  return runPass((pageIndex) => sealed.get(pageIndex) ?? []).pages;
}
