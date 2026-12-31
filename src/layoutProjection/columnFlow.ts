import { resolveParagraphSpacingBefore } from "@/core/model.js";
import type {
  EditorBlockNode,
  EditorLayoutBlock,
  EditorLayoutPage,
  EditorNamedStyle,
} from "@/core/model.js";
import {
  getPageContentWidth,
  getPageColumnRects,
  resolveEffectiveParagraphStyle,
} from "@/core/model.js";
import {
  buildCrossColumnChartSeeds,
  isFixedPageSquareChart,
} from "./floatingNativeCharts.js";
import {
  buildCrossColumnFloatingSeeds,
  hasCrossColumnFloatingCandidates,
} from "./crossColumnFloatingSeeds.js";
import { getParagraphBorderInsets } from "./paragraphBorders.js";
import type { FloatingExclusionRect } from "./floatingObjects.js";
import type { ProjectBlocksLayoutContext } from "./blocksPaginationTypes.js";

const MAX_COLUMN_BALANCE_ITERATIONS = 100;

/**
 * Multi-column (newspaper) flow. Lays blocks into single-column tracks, then
 * groups every `count` consecutive tracks side-by-side onto one physical page,
 * tagging each block with its `columnIndex`. The final page of the section is
 * balanced so its columns are near-equal height, matching Word.
 *
 * The single-column track layout is injected as `runTrackLayout` so this module
 * does not import back into blocksPagination (which dispatches to it) — keeping
 * the recursion acyclic (S2).
 */
export function projectColumnedBlocksLayout(
  context: ProjectBlocksLayoutContext,
  count: number,
  runTrackLayout: (context: ProjectBlocksLayoutContext) => EditorLayoutPage[],
): EditorLayoutPage[] {
  const {
    pageSettings,
    maxPageHeight,
    pageOffset = 0,
    existingPages = [],
  } = context;
  const colWidth =
    getPageColumnRects(pageSettings)[0]?.width ??
    getPageContentWidth(pageSettings);

  let projectionContext = context.projectionContext;
  const runTracks = (
    blocks: EditorBlockNode[],
    trackHeight: number,
    trackExclusionSeeds?: ReadonlyMap<number, FloatingExclusionRect[]>,
  ): EditorLayoutPage[] =>
    runTrackLayout({
      ...context,
      blocks,
      maxPageHeight: trackHeight,
      contentWidthOverride: colWidth,
      pageOffset: 0,
      existingPages: [],
      reservedHeightByPageIndex: undefined,
      projectionContext,
      trackExclusionSeeds,
    });

  // Pass 1: flow everything into full-height column tracks.
  let tracks = runTracks(context.blocks, maxPageHeight);
  const chartCandidates = context.blocks.some((block) =>
    [
      ...(projectionContext?.floatingCharts?.get(block.id)?.values() ?? []),
    ].some(isFixedPageSquareChart),
  );
  const floatCandidates = hasCrossColumnFloatingCandidates(tracks);
  if (chartCandidates || floatCandidates) {
    // Bounded first slice: one physical page, no balancing/shared section,
    // equal widths, no tables or paragraph splits. Refuse a result whose
    // anchors or text flow do not satisfy the second-pass geometry.
    const buildSeeds = (
      candidateTracks: readonly EditorLayoutPage[],
    ):
      | { seeds: Map<number, FloatingExclusionRect[]>; identities: string[] }
      | undefined => {
      const chartSeed = chartCandidates
        ? buildCrossColumnChartSeeds(candidateTracks, pageSettings)
        : { seeds: new Map<number, FloatingExclusionRect[]>(), identities: [] };
      if (chartCandidates && !chartSeed) return undefined;
      const floatSeed = floatCandidates
        ? buildCrossColumnFloatingSeeds(candidateTracks, pageSettings)
        : { seeds: new Map<number, FloatingExclusionRect[]>(), identities: [] };
      if (floatCandidates && !floatSeed) return undefined;
      const seeds = new Map<number, FloatingExclusionRect[]>();
      for (const source of [chartSeed, floatSeed]) {
        if (!source) continue;
        for (const [index, exclusions] of source.seeds) {
          const bucket = seeds.get(index) ?? [];
          bucket.push(...exclusions);
          seeds.set(index, bucket);
        }
      }
      return {
        seeds,
        identities: [
          ...(chartSeed?.identities ?? []),
          ...(floatSeed?.identities ?? []),
        ].sort(),
      };
    };
    const seed =
      context.balanceTrailingColumns === false &&
      existingPages.length === 0 &&
      pageSettings.columns?.equalWidth !== false &&
      !context.reservedHeightByPageIndex?.size &&
      context.blocks.every((block) => block.type === "paragraph")
        ? buildSeeds(tracks)
        : undefined;
    const reflowed = seed
      ? runTracks(context.blocks, maxPageHeight, seed.seeds)
      : undefined;
    const confirmed = reflowed ? buildSeeds(reflowed) : undefined;
    if (
      seed &&
      reflowed &&
      confirmed &&
      JSON.stringify(seed.identities) ===
        JSON.stringify(confirmed.identities) &&
      reflowed.every((track) => track.height <= maxPageHeight + 0.01) &&
      tracksClearChartExclusions(reflowed, seed.seeds, context.styles)
    ) {
      tracks = reflowed;
    } else {
      // Restore the original opaque layout for all unqualified fixed anchors.
      // Do not leave a zero-advance anchor with an unverified wrap.
      if (chartCandidates) {
        const filtered = new Map(
          [...(projectionContext?.floatingCharts ?? [])].map(
            ([id, runs]) =>
              [
                id,
                new Map(
                  [...runs].filter(
                    ([, chart]) => !isFixedPageSquareChart(chart),
                  ),
                ),
              ] as const,
          ),
        );
        if (projectionContext)
          projectionContext = {
            ...projectionContext,
            floatingCharts: filtered,
          };
        tracks = runTracks(context.blocks, maxPageHeight);
      }
    }
  }

  // Balance the trailing physical page. Word does this only before a continuous
  // section break (the caller clears balanceTrailingColumns otherwise), and only when it starts at a clean block
  // boundary (no paragraph split spanning the page break) so re-flowing its
  // source blocks can't duplicate a partial paragraph.
  if (
    context.balanceTrailingColumns !== false &&
    (tracks.length > 1 || (tracks.length === 1 && count > 1))
  ) {
    const trailingStart = Math.floor((tracks.length - 1) / count) * count;
    const trailingTracks = tracks.slice(trailingStart);
    const firstTrailingBlock = trailingTracks[0]?.blocks[0];
    const prevTrack = trailingStart > 0 ? tracks[trailingStart - 1] : undefined;
    const prevLastBlock = prevTrack?.blocks[prevTrack.blocks.length - 1];
    const cleanBoundary =
      firstTrailingBlock != null &&
      (prevLastBlock == null ||
        prevLastBlock.globalIndex !== firstTrailingBlock.globalIndex);

    if (cleanBoundary) {
      const startIndex = firstTrailingBlock.globalIndex;
      const sourceSubset = context.blocks.slice(startIndex);
      const sumHeight = trailingTracks.reduce(
        (sum, track): number => sum + track.height,
        0,
      );
      let target = Math.max(24, Math.ceil(sumHeight / count));
      let balanced = runTracks(sourceSubset, target);
      for (
        let iteration = 0;
        balanced.length > count &&
        target < maxPageHeight &&
        iteration < MAX_COLUMN_BALANCE_ITERATIONS;
        iteration += 1
      ) {
        target = Math.min(maxPageHeight, Math.ceil(target * 1.05) + 4);
        balanced = runTracks(sourceSubset, target);
      }
      if (balanced.length <= count) {
        tracks = [...tracks.slice(0, trailingStart), ...balanced];
      }
    }
  }

  // Group tracks into physical pages, tagging column indices.
  const pages: EditorLayoutPage[] = [...existingPages];
  const startPageIndex =
    existingPages.length > 0
      ? existingPages[existingPages.length - 1]!.index + 1
      : pageOffset;
  const physicalPageCount = Math.ceil(tracks.length / count);
  for (let p = 0; p < physicalPageCount; p += 1) {
    const pageIndex = startPageIndex + p;
    const pageTracks = tracks.slice(p * count, p * count + count);
    const blocks: EditorLayoutBlock[] = [];
    let height = 0;
    pageTracks.forEach((track, columnIndex): void => {
      for (const block of track.blocks) {
        block.columnIndex = columnIndex;
        blocks.push(block);
      }
      height = Math.max(height, track.height);
    });
    pages.push({
      id: `page:${pageIndex + 1}`,
      index: pageIndex,
      height,
      maxHeight: maxPageHeight,
      blocks,
      pageSettings,
    });
  }

  if (pages.length === 0) {
    pages.push({
      id: `page:${startPageIndex + 1}`,
      index: startPageIndex,
      height: 0,
      maxHeight: maxPageHeight,
      blocks: [],
      pageSettings,
    });
  }

  return pages;
}

/** Conservative postcondition: every nonempty text span lies outside each
 * seeded chart rectangle, and no split paragraph carries a stale track
 * exclusion. An indented/full-width or migrated layout can fail closed. */
export function tracksClearChartExclusions(
  tracks: readonly EditorLayoutPage[],
  seeds: ReadonlyMap<number, FloatingExclusionRect[]>,
  styles: Record<string, EditorNamedStyle> | undefined,
): boolean {
  for (const [index, track] of tracks.entries()) {
    let top = 0;
    for (const block of track.blocks) {
      if (block.sourceBlock.type !== "paragraph" || !block.layout) return false;
      const style = resolveEffectiveParagraphStyle(
        block.sourceBlock.style,
        styles,
      );
      const textTop =
        top +
        (block.appliedSpacingBefore ?? resolveParagraphSpacingBefore(style)) +
        getParagraphBorderInsets(style).top;
      for (const line of block.layout.lines) {
        const left = Math.min(...line.slots.map((slot) => slot.left));
        const right = Math.max(...line.slots.map((slot) => slot.left));
        if (!Number.isFinite(left) || !Number.isFinite(right)) return false;
        if (right - left < 0.01) continue;
        for (const e of seeds.get(index) ?? []) {
          const y = textTop + line.top;
          if (y >= e.y + e.height || y + line.height <= e.y) continue;
          if (
            e.wrap === "topAndBottom" ||
            (left < e.x + e.width - 0.01 && right > e.x + 0.01)
          )
            return false;
        }
      }
      top += Math.max(0, block.estimatedHeight);
    }
  }
  return true;
}
