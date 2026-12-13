import type {
  EditorBlockNode,
  EditorLayoutPage,
  EditorLayoutParagraph,
  EditorNamedStyle,
  EditorPageSettings,
} from "@/core/model.js";
import type { ITextMeasurer } from "@/core/engine.js";
import type { FloatingExclusionRect } from "./floatingObjects.js";
import type { LayoutProjectionContext } from "./paragraphPagination.js";

export interface ProjectBlocksLayoutContext {
  blocks: EditorBlockNode[];
  pageSettings: EditorPageSettings;
  maxPageHeight: number;
  measuredHeights?: Record<string, number>;
  measuredParagraphLayouts?: Record<string, EditorLayoutParagraph>;
  styles?: Record<string, EditorNamedStyle>;
  pageOffset?: number;
  totalPages?: number;
  existingPages?: EditorLayoutPage[];
  measurer?: ITextMeasurer;
  reservedHeightByPageIndex?: Map<number, number>;
  defaultTabStop?: number;
  /**
   * Overrides the line-wrapping width (default: full page content width). Used
   * by the multi-column flow to wrap at a single column's width.
   */
  contentWidthOverride?: number;
  /**
   * Multi-column flow: balance the last page's columns. Word balances only when
   * a continuous section break follows; undefined keeps balancing (text boxes).
   */
  balanceTrailingColumns?: boolean;
  projectionContext?: LayoutProjectionContext;
  /** Internal track-local seeds from a physical-page chart projection. */
  trackExclusionSeeds?: ReadonlyMap<number, FloatingExclusionRect[]>;
}
