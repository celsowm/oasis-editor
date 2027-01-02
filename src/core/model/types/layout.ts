/**
 * Layout-model types: structures produced by the layout engine and consumed
 * by the renderer. Strictly downstream of the document model — nothing in
 * `types/document.ts` should ever import from here.
 */
import type {
  EditorBlockNode,
  EditorTextBoxData,
  EditorOpaqueRunData,
  EditorHorizontalRuleRunData,
  EditorSignatureLineRunData,
} from "./nodes.js";
import type {
  EditorNativeChartData,
  NativeChartAnchorPlacement,
} from "./nativeChart.js";
import type { EditorNativeSmartArtData } from "./nativeSmartArt.js";
import type { NativeChartModel } from "@/ooxml/word/nativeChartModel.js";

export interface FloatingNativeChart {
  chart: NativeChartModel;
  placement: NativeChartAnchorPlacement;
  width: number;
  height: number;
  chartPath: string;
  ownerPath: string;
  ordinal: number;
}

import type { EditorMathExpression } from "./math.js";
import type { EditorPageSettings } from "./document.js";
import type {
  EditorRevision,
  EditorImageRunData,
  EditorTabStop,
} from "./primitives.js";
import type { EditorTextStyle } from "./styles.js";
import type { EditorRubyData } from "./primitives.js";

export interface EditorCaretSlot {
  paragraphId: string;
  offset: number;
  left: number;
  /** Horizontal offset of the glyph inside its grid cell, in pixels. */
  glyphOffset?: number;
  /** Mirror this glyph when it is a paired bracket at an odd bidi level. */
  mirrored?: boolean;
  /** Resolved bidi embedding level for this character slot. */
  bidiLevel?: number;
  top: number;
  height: number;
  /** Content-space typographic metrics for caret geometry (CARET-02/2.1). */
  baseline?: number;
  ascent?: number;
  descent?: number;
}

export interface EditorLayoutFragmentChar {
  char: string;
  paragraphOffset: number;
  runOffset: number;
}

export interface EditorLayoutFragment {
  paragraphId: string;
  runId: string;
  startOffset: number;
  endOffset: number;
  text: string;
  styles?: EditorTextStyle;
  image?: EditorImageRunData;
  textBox?: EditorTextBoxData;
  horizontalRule?: EditorHorizontalRuleRunData;
  signatureLine?: EditorSignatureLineRunData;
  nativeChart?: EditorNativeChartData;
  nativeSmartArt?: EditorNativeSmartArtData;
  math?: EditorMathExpression;
  ruby?: EditorRubyData;
  opaque?: EditorOpaqueRunData;
  /** Qualified, derived floating chart; never persisted in the editor model. */
  floatingChart?: FloatingNativeChart;
  revision?: EditorRevision;
  chars: EditorLayoutFragmentChar[];
}

/** Resolved tab identity; the associated caret slots define final paint bounds. */
export interface EditorResolvedTab {
  stopPositionPx: number;
  type: Exclude<EditorTabStop["type"], "bar" | "clear">;
  leader?: Exclude<NonNullable<EditorTabStop["leader"]>, "none">;
}

export interface EditorLayoutLine {
  paragraphId: string;
  index: number;
  /** Section line numbering label for this line (`w:lnNumType`), when one is shown. */
  lineNumber?: { value: number; distance: number };
  startOffset: number;
  endOffset: number;
  top: number;
  height: number;
  /** Content-space typographic metrics shared by the line's slots. */
  baseline?: number;
  ascent?: number;
  descent?: number;
  slots: EditorCaretSlot[];
  fragments: EditorLayoutFragment[];
  availableWidth?: number;
  /** Glyphs have individual positions that must survive text shaping and export. */
  positionedText?: boolean;
  /** Resolved tabs keyed by document paragraph offset, not shifted screen x. */
  resolvedTabs?: Record<number, EditorResolvedTab>;
  /** Column-relative x positions of independent vertical bar decorations. */
  barTabPositionsPx?: number[];
  /**
   * Set when the line ends mid-word due to automatic hyphenation. Renderers draw
   * a trailing hyphen glyph after the last fragment; it is not part of the text
   * model (no caret slot/offset), so caret and selection logic ignore it.
   */
  trailingHyphen?: boolean;
  /** Advance (px) reserved/drawn for the trailing hyphen; the single source of
   * truth shared by alignment and the canvas/PDF renderers. */
  trailingHyphenWidth?: number;
}

/** One display-only field replacement. Visual offsets belong to the page
 * layout; source offsets belong to the editable DOCX model. Never save this
 * mapping in the document or use it to rewrite field caches. */
export interface EditorLayoutDisplayOffsetSpan {
  displayStart: number;
  displayEnd: number;
  sourceStart: number;
  sourceEnd: number;
}
export interface EditorLayoutParagraph {
  /** Maps per-page visual header/footer positions onto immutable source
   * coordinates; absent means the layout uses source coordinates directly. */
  displayOffsetMap?: EditorLayoutDisplayOffsetSpan[];
  paragraphId: string;
  text: string;
  fragments: EditorLayoutFragment[];
  lines: EditorLayoutLine[];
  startOffset?: number;
  endOffset?: number;
  contentWidth?: number;
}

export interface EditorLayoutBlock {
  blockId: string;
  blockType: EditorBlockNode["type"];
  paragraphId?: string;
  globalIndex: number;
  estimatedHeight: number;
  /** Actual paragraph gap after contextual spacing and page breaks. */
  appliedSpacingBefore?: number;
  /** Positioned paragraph geometry in pixels relative to the column origin. */
  paragraphFrame?: {
    x: number;
    y: number;
    width: number;
    height: number;
    clip: boolean;
  };
  /** Measured visual height for a zero-flow-height floating table. */
  floatingTableHeight?: number;
  /** Runtime collision displacement for `w:tblOverlap="never"`. */
  floatingTableOffsetY?: number;
  layout?: EditorLayoutParagraph;
  tableSegment?: {
    startRowIndex: number;
    endRowIndex: number;
    repeatedHeaderRowCount: number;
    startRowCellBlockStarts?: number[];
    endRowCellBlockEnds?: number[];
    startRowCellBlockPositions?: TableCellBlockPosition[];
    endRowCellBlockPositions?: TableCellBlockPosition[];
  };
  sourceBlockId?: string;
  sourceBlock: EditorBlockNode;
  /**
   * For newspaper multi-column sections: which text column (0-based) this block
   * was flowed into on its physical page. Undefined for single-column pages.
   */
  columnIndex?: number;
}

export interface TableCellBlockPosition {
  blockIndex: number;
  offset?: number;
}

export interface EditorLayoutPage {
  id: string;
  index: number;
  /** Source section used for page-level design decorations. */
  sectionIndex?: number;
  height: number;
  maxHeight: number;
  blocks: EditorLayoutBlock[];
  pageSettings: EditorPageSettings;
  /** Logical page axes for a rotated main story. Headers and footers use pageSettings. */
  bodyFlow?: {
    mode: "rotate-cw" | "rotate-ccw";
    pageSettings: EditorPageSettings;
    top: number;
  };
  headerBlocks?: EditorLayoutBlock[];
  footerBlocks?: EditorLayoutBlock[];
  footnoteBlocks?: EditorLayoutBlock[];
  /** Custom separator/continuation-separator story blocks for this page. */
  footnoteSeparatorBlocks?: EditorLayoutBlock[];
  footnoteReferenceIds?: string[];
  /** The first footnote block continues a note begun on the previous page. */
  footnoteContinuedFromPrevious?: boolean;
  /** The last footnote block continues on the next page. */
  footnoteContinuesOnNextPage?: boolean;
  bodyTop?: number;
  bodyBottom?: number;
  headerTop?: number;
  footerTop?: number;
  footnoteTop?: number;
  footnoteSeparatorTop?: number;
  /** False when a custom separator story replaced the default short rule. */
  footnoteSeparatorLine?: boolean;
  /** Number of independent footnote columns on this page (`w15:footnoteColumns`). */
  footnoteColumns?: number;
}

export interface EditorLayoutDocument {
  pages: EditorLayoutPage[];
}
