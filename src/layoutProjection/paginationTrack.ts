import type {
  EditorLayoutBlock,
  EditorLayoutPage,
  EditorLayoutParagraph,
  EditorNamedStyle,
  EditorPageSettings,
} from "@/core/model.js";
import type { ITextMeasurer } from "@/core/engine.js";
import type { FloatingExclusionRect } from "./floatingObjects.js";
import type { LayoutProjectionContext } from "./paragraphPagination.js";

/**
 * Resolved per-run inputs shared by the paragraph and table block handlers.
 * Extracted from projectColumnTrackLayout so each handler takes a small bag
 * instead of the full {@link ProjectBlocksLayoutContext} (S2).
 */
export interface TrackLayoutParams {
  pageSettings: EditorPageSettings;
  contentWidth: number;
  measurer: ITextMeasurer;
  styles?: Record<string, EditorNamedStyle>;
  totalPages?: number;
  defaultTabStop?: number;
  measuredHeights?: Record<string, number>;
  measuredParagraphLayouts?: Record<string, EditorLayoutParagraph>;
  projectionContext?: LayoutProjectionContext;
}

/**
 * Mutable cursor for laying blocks into a vertical sequence of "tracks" (one
 * physical page in single-column mode, one column in multi-column mode). Owns
 * the accumulating page list, the current track's blocks/height, and the
 * page-index / max-height / flush bookkeeping the block handlers share.
 *
 * Extracted from blocksPagination.ts so the paragraph and table pagination
 * loops mutate a single explicit object rather than a web of closures (S2).
 */
export class PaginationTrack {
  readonly pages: EditorLayoutPage[];
  blocks: EditorLayoutBlock[];
  height: number;
  floatingExclusions: FloatingExclusionRect[] = [];
  /**
   * Exclusions sealed per page when a track flushes, in track coordinates.
   * The bounded two-pass layout (OT-05) reads these from pass 1 to seed
   * pass 2, so floats anchored in later paragraphs can exclude text in
   * preceding paragraphs on the same page.
   */
  readonly sealedPageExclusions = new Map<number, FloatingExclusionRect[]>();
  /**
   * True when some registered exclusion extends above its anchor paragraph's
   * top (paragraph-relative y < 0). Only then can pass-2 seeding change the
   * layout, so common documents pay for a single pass.
   */
  hasUpwardExclusion = false;

  constructor(
    private readonly pageOffset: number,
    private readonly maxPageHeight: number,
    private readonly reservedHeightByPageIndex: Map<number, number> | undefined,
    private readonly pageSettings: EditorPageSettings,
    existingPages: EditorLayoutPage[],
    private readonly exclusionSeedProvider?: (
      pageIndex: number,
    ) => FloatingExclusionRect[],
  ) {
    this.pages = [...existingPages];
    const currentPage = this.pages[this.pages.length - 1];
    this.blocks = currentPage ? [...currentPage.blocks] : [];
    this.height = currentPage ? currentPage.height : 0;
    if (currentPage) {
      this.pages.pop();
    }
    this.floatingExclusions = [
      ...(this.exclusionSeedProvider?.(this.pageIndex) ?? []),
    ];
  }

  /** Index of the track currently being filled. */
  get pageIndex(): number {
    return this.pageOffset + this.pages.length;
  }

  /** Usable height of a given page, net of any reserved (e.g. footnote) space. */
  maxHeightForPage(pageIndex: number): number {
    return Math.max(
      24,
      this.maxPageHeight -
        (this.reservedHeightByPageIndex?.get(pageIndex) ?? 0),
    );
  }

  /** Usable height of the track currently being filled. */
  get currentMaxHeight(): number {
    return this.maxHeightForPage(this.pageIndex);
  }

  /** Seals the current track into a page and starts a fresh, empty track. */
  flush(): void {
    if (this.blocks.length === 0 && this.pages.length > 0) {
      return;
    }

    const pageIndex = this.pageIndex;
    this.pages.push({
      id: `page:${pageIndex + 1}`,
      index: pageIndex,
      height: this.height,
      maxHeight: this.maxHeightForPage(pageIndex),
      blocks: this.blocks,
      pageSettings: this.pageSettings,
    });
    if (this.floatingExclusions.length > 0) {
      this.sealedPageExclusions.set(pageIndex, [...this.floatingExclusions]);
    }
    this.blocks = [];
    this.height = 0;
    this.floatingExclusions = [
      ...(this.exclusionSeedProvider?.(this.pageIndex) ?? []),
    ];
  }

  /** Flushes the trailing track and guarantees at least one page exists. */
  finalize(): EditorLayoutPage[] {
    this.flush();

    if (this.pages.length === 0) {
      const pageIndex = this.pageOffset;
      this.pages.push({
        id: `page:${pageIndex + 1}`,
        index: pageIndex,
        height: 0,
        maxHeight: this.maxHeightForPage(pageIndex),
        blocks: [],
        pageSettings: this.pageSettings,
      });
    }

    return this.pages;
  }
}
