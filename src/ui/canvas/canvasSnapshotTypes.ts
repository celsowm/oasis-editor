import type {
  EditorEditingZone,
  EditorLayoutDocument,
  EditorParagraphNode,
  EditorPosition,
  EditorState,
  EditorTextBoxData,
} from "@/core/model.js";
import type { PlacedObject } from "@/layoutProjection/objectScene.js";
import type { CanvasUnsupportedReason } from "./CanvasTableLayout.js";
import type { VerticalRenderMode } from "./verticalText.js";

// Shape of the canvas layout snapshot (screen-anchored geometry read from the
// painted DOM). Extracted from CanvasLayoutSnapshot.ts so the readers and the
// many external consumers share the types without pulling in the DOM-reading
// assembler (S2).

export type ResolveTextBoxRenderHeight = (textBox: EditorTextBoxData) => number;

export interface CanvasSnapshotSlot {
  offset: number;
  left: number;
  top: number;
  height: number;
  /** Width of a horizontal caret in a rotated section. */
  caretWidth?: number;
  /** Content-space typographic metrics used by caret geometry (CARET-02). */
  baseline?: number;
  ascent?: number;
  descent?: number;
}

export interface CanvasSnapshotLine {
  startOffset: number;
  endOffset: number;
  top: number;
  height: number;
  baseline?: number;
  ascent?: number;
  descent?: number;
  slots: CanvasSnapshotSlot[];
}

export interface CanvasSnapshotTableCellInfo {
  tableId: string;
  rowIndex: number;
  cellIndex: number;
  left: number;
  top: number;
  width: number;
  height: number;
  anchorPosition: EditorPosition;
  /** Structural/formatting revision on this cell (`w:tcPr`/`w:tcPrChange`). */
  revisionId?: string;
  revisionType?: "insert" | "delete" | "merge" | "property";
  revisionAuthor?: string;
}

export interface CanvasSnapshotParagraph {
  paragraph: EditorParagraphNode;
  paragraphId: string;
  paragraphIndex: number;
  zone: EditorEditingZone;
  footnoteId?: string;
  pageIndex: number;
  /** Newspaper column (0-based) when the block was flowed into one. */
  columnIndex?: number;
  startOffset: number;
  endOffset: number;
  textLength: number;
  left: number;
  top: number;
  width: number;
  height: number;
  lines: CanvasSnapshotLine[];
  tableCell?: CanvasSnapshotTableCellInfo;
  /** Set when the paragraph is painted with a vertical-text transform. */
  verticalMode?: VerticalRenderMode;
}

export interface CanvasSnapshotInlineImage {
  paragraphId: string;
  paragraphIndex: number;
  zone: EditorEditingZone;
  footnoteId?: string;
  pageIndex: number;
  startOffset: number;
  endOffset: number;
  left: number;
  top: number;
  width: number;
  height: number;
  /** Shape rotation in degrees, when rotated. */
  rotation?: number;
  /** Direct drawing hyperlink (`wp:docPr/a:hlinkClick`). */
  hyperlink?: string;
  /** Decorative flag (`adec:decorative`); ignored by assistive technology. */
  decorative?: boolean;
  /** Accessible name (alt text) when informative; undefined when decorative/hidden. */
  accessibleName?: string;
}

export interface CanvasSnapshotFloatingTextBox {
  paragraphId: string;
  paragraphIndex: number;
  zone: EditorEditingZone;
  footnoteId?: string;
  pageIndex: number;
  startOffset: number;
  endOffset: number;
  left: number;
  top: number;
  width: number;
  height: number;
  /** Shape rotation in degrees, when rotated. */
  rotation?: number;
  /** Direct drawing hyperlink (`wp:docPr/a:hlinkClick`). */
  hyperlink?: string;
  /** Decorative flag (`adec:decorative`); ignored by assistive technology. */
  decorative?: boolean;
  /** Accessible name (alt text) when informative; undefined when decorative/hidden. */
  accessibleName?: string;
  /** True when the object is painted behind the text (`behindDoc`). */
  behindDoc?: boolean;
  /** Raw `wp:anchor/@relativeHeight`, when the source supplied one. */
  relativeHeight?: number;
  /** Canonical paint-order index for this object occurrence. */
  stackOrder?: number;
}

export interface CanvasSnapshotFloatingImage {
  paragraphId: string;
  paragraphIndex: number;
  zone: EditorEditingZone;
  footnoteId?: string;
  pageIndex: number;
  startOffset: number;
  endOffset: number;
  left: number;
  top: number;
  width: number;
  height: number;
  /** Shape rotation in degrees, when rotated. */
  rotation?: number;
  /** Direct drawing hyperlink (`wp:docPr/a:hlinkClick`). */
  hyperlink?: string;
  /** Decorative flag (`adec:decorative`); ignored by assistive technology. */
  decorative?: boolean;
  /** Accessible name (alt text) when informative; undefined when decorative/hidden. */
  accessibleName?: string;
  /** True when the object is painted behind the text (`behindDoc`). */
  behindDoc?: boolean;
  /** Raw `wp:anchor/@relativeHeight`, when the source supplied one. */
  relativeHeight?: number;
  /** Canonical paint-order index for this object occurrence. */
  stackOrder?: number;
}

export interface CanvasSnapshotInlineTextBox {
  paragraphId: string;
  paragraphIndex: number;
  zone: EditorEditingZone;
  footnoteId?: string;
  pageIndex: number;
  startOffset: number;
  endOffset: number;
  left: number;
  top: number;
  width: number;
  height: number;
  /** Shape rotation in degrees, when rotated. */
  rotation?: number;
  /** Direct drawing hyperlink (`wp:docPr/a:hlinkClick`). */
  hyperlink?: string;
  /** Decorative flag (`adec:decorative`); ignored by assistive technology. */
  decorative?: boolean;
  /** Accessible name (alt text) when informative; undefined when decorative/hidden. */
  accessibleName?: string;
}

export interface CanvasSnapshotFloatingTable {
  tableId: string;
  zone: EditorEditingZone;
  footnoteId?: string;
  pageIndex: number;
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface CanvasSnapshotPage {
  index: number;
  left: number;
  top: number;
  width: number;
  height: number;
  bodyTop: number;
  bodyBottom: number;
  footerTop?: number;
  footnoteTop?: number;
  footnoteSeparatorTop?: number;
}

export interface CanvasLayoutSnapshot {
  surfaceRect: DOMRect;
  pages: CanvasSnapshotPage[];
  paragraphs: CanvasSnapshotParagraph[];
  paragraphsById: Map<string, CanvasSnapshotParagraph[]>;
  /** Qualified inline charts, in canonical object-scene coordinates. */
  inlineCharts?: PlacedObject[];
  inlineSmartArts?: PlacedObject[];
  /** Page-layer floating charts in paint order, independent of inline charts. */
  floatingCharts?: PlacedObject[];
  inlineImages: CanvasSnapshotInlineImage[];
  floatingImages: CanvasSnapshotFloatingImage[];
  inlineTextBoxes: CanvasSnapshotInlineTextBox[];
  floatingTextBoxes: CanvasSnapshotFloatingTextBox[];
  floatingTables: CanvasSnapshotFloatingTable[];
  unsupportedRegions: Array<{
    pageIndex: number;
    zone: EditorEditingZone;
    footnoteId?: string;
    left: number;
    top: number;
    width: number;
    height: number;
    reason: CanvasUnsupportedReason;
  }>;
}

export interface BuildCanvasLayoutSnapshotOptions {
  surface: HTMLElement;
  state: EditorState;
  documentLayout: EditorLayoutDocument;
  /**
   * Visual zoom factor (CSS `transform: scale(z)`) applied to the surface. The
   * snapshot is built in "screen-anchored local" space so it is invariant under
   * zoom — see the coordinate contract documented on buildCanvasLayoutSnapshot.
   * Defaults to 1 (no zoom).
   */
  zoomFactor?: number;
}
