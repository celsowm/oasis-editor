import type { TextBoxLinkOptions } from "@/core/commands/textBoxLinks.js";
import type { EditorEditingZone } from "@/core/model.js";
import type { DragPreviewStore } from "./canvas/dragPreview.js";

export interface InputBox {
  left: number;
  top: number;
  height: number;
}

export interface CaretBox extends InputBox {
  width?: number;
  visible: boolean;
}

export interface SelectionBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface SelectedImageBox {
  paragraphId: string;
  startOffset: number;
  endOffset: number;
  left: number;
  top: number;
  width: number;
  height: number;
  /** Shape rotation in degrees (0 when not rotated). */
  rotation: number;
}

/**
 * Marker for a selected floating object's anchor: the first line of the
 * paragraph that owns the drawing on the painted occurrence's page (OT-04).
 * `locked` mirrors `wp:anchor@locked` ("lock anchor"), which freezes the owner
 * paragraph but not the object's geometry.
 */
export interface FloatingAnchorBox {
  paragraphId: string;
  pageIndex: number;
  zone: EditorEditingZone;
  tableCellKey?: string;
  /** Surface-relative geometry of the anchor's first line. */
  left: number;
  top: number;
  height: number;
  /** Marker for a floating text box rather than an image. */
  textBox: boolean;
  /** Chart anchors are currently display-only, even when OOXML is unlocked. */
  chart?: boolean;
  locked: boolean;
}

/**
 * Destination feedback while an anchor-marker drag is in flight
 * (Engine 3.0): the paragraph under the pointer and its surface-relative
 * box, painted as the drop-target highlight. Null frame = legal target
 * resolved without paragraph geometry (marker still signals validity).
 */
export interface AnchorDragTarget {
  paragraphId: string;
  frame: { left: number; top: number; width: number; height: number } | null;
}

export interface SelectedTextBoxBox {
  paragraphId: string;
  startOffset: number;
  endOffset: number;
  left: number;
  top: number;
  width: number;
  height: number;
  /** Shape rotation in degrees (0 when not rotated). */
  rotation: number;
  /** True when the text box is a floating (anchored) drawing. */
  floating: boolean;
}

/** Bounding box of the table containing the caret (move/resize handles). */
export interface SelectedTableBox {
  tableId: string;
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface RevisionBox {
  revisionId: string;
  author: string;
  date: number;
  type: "insert" | "delete" | "merge" | "property" | "grid";
  left: number;
  top: number;
}

/** One decoration rectangle over a tracked insert/delete/formatting range. */
export interface RevisionMarkupBox {
  revisionId: string;
  type: "insert" | "delete" | "property" | "merge" | "grid";
  /**
   * `cell` paints a full table-cell outline; `section` paints the union of a
   * section's paragraphs on each page; `balloon` paints a right-margin reviewer
   * card. All three replace the text underline.
   */
  variant?: "cell" | "section" | "balloon";
  left: number;
  top: number;
  width: number;
  height: number;
  /** `balloon` payload — author/date/snippet for the card. */
  author?: string;
  date?: number;
  snippet?: string;
}

/** One highlight rectangle over a commented text range, tagged with its id. */
export interface CommentHighlightBox {
  commentId: string;
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * One vertical margin bar marking a paragraph that contains tracked changes in
 * Simple Markup. Width is fixed by CSS; `left`/`top`/`height` are overlay-local.
 */
export interface ChangeBarBox {
  paragraphId: string;
  left: number;
  top: number;
  height: number;
}

import type { Accessor } from "solid-js";
import type {
  EditorLayoutDocument,
  EditorLayoutParagraph,
  EditorState,
} from "@/core/model.js";
import type { WrapPreset } from "@/core/commands/floatingLayout.js";
import type { ResizeHandleDirection } from "./resizeGeometry.js";
import type { ObjectFrame } from "@/core/geometry/objectTransform.js";

/**
 * State and actions backing the Word-style "Layout Options" popup for the
 * selected image or text box.
 */
export interface LayoutOptionsOverlay {
  /** Which kind of object is currently selected (`null` when none qualifies). */
  target: Accessor<"image" | "textBox" | "nativeChart" | null>;
  /** Active wrap preset for the selected object (`null` when none). */
  preset: Accessor<WrapPreset | null>;
  /** True when the selected object is pinned to the page. */
  fixedPosition: Accessor<boolean>;
  setPreset: (preset: WrapPreset) => void;
  textBoxLinks: Accessor<TextBoxLinkOptions>;
  linkTextBox: (targetRunId: string) => void;
  breakTextBoxLink: () => void;
  setFixedPosition: (fixed: boolean) => void;
}

export interface EditorSurfaceProps {
  state: Accessor<EditorState>;
  documentLayout: Accessor<EditorLayoutDocument>;
  remoteWebFonts?: boolean;
  measuredBlockHeights?: Accessor<Record<string, number>>;
  measuredParagraphLayouts?: Accessor<Record<string, EditorLayoutParagraph>>;
  /**
   * Phase 4: scroll viewport accessor for page virtualization.
   * When provided, only pages within (or near) the viewport are rendered with
   * their full block content; off-screen pages are replaced with a same-sized
   * placeholder so scroll geometry is preserved. Optional — when omitted, all
   * pages render in full (legacy behaviour).
   */
  viewportRef?: () => HTMLElement | undefined;
  /**
   * Editor-scoped transient preview store (Engine 3.0): drives repaint
   * epochs and painter preview reads for this editor instance. Absent uses
   * the shared module store.
   */
  dragPreviewStore?: DragPreviewStore;
  onSurfacePointerDown: (event: PointerEvent) => void;
  onSurfaceClick?: (event: MouseEvent) => void;
  onSurfacePointerMove?: (event: PointerEvent) => void;
  onSurfaceDblClick: (event: MouseEvent) => void;
  onParagraphPointerDown: (
    paragraphId: string,
    event: PointerEvent & { currentTarget: HTMLParagraphElement },
  ) => void;
  onImagePointerDown: (
    paragraphId: string,
    paragraphOffset: number,
    event: PointerEvent & { currentTarget: HTMLElement },
  ) => void;
  onImageResizeHandlePointerDown: (
    paragraphId: string,
    paragraphOffset: number,
    direction: ResizeHandleDirection,
    event: PointerEvent & { currentTarget: HTMLElement },
    frame?: ObjectFrame,
  ) => void;
  onTextBoxResizeHandlePointerDown: (
    paragraphId: string,
    paragraphOffset: number,
    direction: ResizeHandleDirection,
    event: PointerEvent & { currentTarget: HTMLElement },
    frame?: ObjectFrame,
  ) => void;
  onTableDragHandlePointerDown: (tableId: string, event: PointerEvent) => void;
  onTableCornerResizeHandlePointerDown: (
    tableId: string,
    event: PointerEvent,
  ) => void;
  onRevisionMouseEnter: (revisionId: string, event: MouseEvent) => void;
  onRevisionMouseLeave?: (revisionId: string, event: MouseEvent) => void;
}
