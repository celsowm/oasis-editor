import type { Accessor, JSX } from "solid-js";
import type {
  EditorLayoutDocument,
  EditorLayoutParagraph,
  EditorState,
} from "@/core/model.js";
import type { ImportProgressState } from "@/app/controllers/useEditorDocumentIO.js";
import type { ProofingAnnotationSegment } from "./proofing/proofingGeometry.js";
import type { ToolbarHost } from "./components/Toolbar/state/createToolbarApi.js";
import type {
  AnchorDragTarget,
  CaretBox,
  ChangeBarBox,
  FloatingAnchorBox,
  CommentHighlightBox,
  InputBox,
  LayoutOptionsOverlay,
  RevisionMarkupBox,
  RevisionBox,
  SelectedImageBox,
  SelectedTextBoxBox,
  SelectedTableBox,
  SelectionBox,
} from "./editorUiTypes.js";
import type { ResizeHandleDirection } from "./resizeGeometry.js";
import type { ObjectFrame } from "@/core/geometry/objectTransform.js";
import type { DragPreviewStore } from "./canvas/dragPreview.js";

type ImportProgress = ImportProgressState;

export interface OasisEditorEditorLayoutProps {
  documentLayout: Accessor<EditorLayoutDocument>;
  remoteWebFonts?: boolean;
  measuredBlockHeights?: Accessor<Record<string, number>>;
  measuredParagraphLayouts?: Accessor<Record<string, EditorLayoutParagraph>>;
  pageGutter?: number;
  initialZoomMode?: "fit-width";
  zoomFitMode?: Accessor<
    import("@/core/zoom.js").EditorZoomFitMode | undefined
  >;
  viewportHeight?: number | string;
  class?: string;
  style?: JSX.CSSProperties;
  readOnly?: boolean;
  showHorizontalRuler?: boolean;
  // Lifted zoom state (owned by OasisEditorApp). When absent the editor falls
  // back to a local signal so it still works when rendered standalone.
  zoomPercent?: Accessor<number>;
  setZoomPercent?: (
    value: number,
    options?: { preserveFitMode?: boolean },
  ) => void;
  zoomFactor?: Accessor<number>;
}

export interface OasisEditorEditorOverlayProps {
  selectionBoxes: Accessor<SelectionBox[]>;
  /** PF-05 proofing annotation segments; absent when proofing is disabled. */
  proofingAnnotations?: Accessor<ProofingAnnotationSegment[]>;
  commentHighlights: Accessor<CommentHighlightBox[]>;
  revisionMarkupBoxes: Accessor<RevisionMarkupBox[]>;
  changeBarBoxes: Accessor<ChangeBarBox[]>;
  onReplyToComment?: (commentId: string) => void;
  onEditComment?: (commentId: string) => void;
  canEditComment?: (commentId: string) => boolean;
  canReplyComment?: (commentId: string) => boolean;
  selectedImageBox: Accessor<SelectedImageBox | null>;
  selectedChartBox?: Accessor<
    import("./overlays/ResizeHandlesOverlay.js").ResizeHandlesOverlayBox | null
  >;
  selectedFloatingChartBox?: Accessor<
    import("./overlays/ResizeHandlesOverlay.js").ResizeHandlesOverlayBox | null
  >;
  selectedAuthoredChartBox?: Accessor<
    import("./overlays/ResizeHandlesOverlay.js").ResizeHandlesOverlayBox | null
  >;
  /** Transient inner-element highlight for a selected authored chart (OX-021 T). */
  selectedChartElementBox?: Accessor<
    import("./overlays/ResizeHandlesOverlay.js").ResizeHandlesOverlayBox | null
  >;
  chartInspector?: Accessor<
    import("./overlays/ChartFormatInspector.js").ChartInspectorState | null
  >;
  onChartPropertiesChange?: (
    options: import("@/core/commands/nativeChartData.js").UpdateNativeChartPropertiesOptions,
  ) => void;
  selectedSmartArtBox?: Accessor<
    | (import("./overlays/ResizeHandlesOverlay.js").ResizeHandlesOverlayBox & {
        sourceBacked?: boolean;
      })
    | null
  >;
  onSmartArtNodePointerDown?: (
    event: PointerEvent & { currentTarget: HTMLElement },
  ) => void;
  onSmartArtResizeStart?: (
    direction: ResizeHandleDirection,
    event: PointerEvent,
  ) => void;
  onChartResizeStart?: (
    direction: ResizeHandleDirection,
    event: PointerEvent,
  ) => void;
  /** Anchor marker for a selected floating object (OT-04). */
  selectedFloatingAnchor?: Accessor<FloatingAnchorBox | null>;
  selectedTextBoxBox: Accessor<SelectedTextBoxBox | null>;
  selectedTableBox: Accessor<SelectedTableBox | null>;
  caretBox: Accessor<CaretBox>;
  caretOpacity?: Accessor<number>;
  paintedCaretBox?: Accessor<CaretBox>;
  inputBox: Accessor<InputBox>;
  hoveredRevision: Accessor<RevisionBox | null>;
  focused: Accessor<boolean>;
  showCaret: Accessor<boolean>;
  importProgress?: Accessor<ImportProgress | null>;
  /** Whether interactive image crop mode is active (shows crop handles). */
  imageCropMode?: Accessor<boolean>;
  toolbarHost?: () => ToolbarHost;
  persistenceStatus?: () => string;
  layoutOptions?: LayoutOptionsOverlay;
  /**
   * Editor-scoped transient preview store (Engine 3.0); the canvas surface
   * reads its epoch and painters read its previews. Absent uses the shared
   * module store (standalone/embedder compositions).
   */
  dragPreviewStore?: DragPreviewStore;
  /** Anchor-drag destination feedback (Engine 3.0); null outside the drag. */
  anchorDragTarget?: Accessor<AnchorDragTarget | null>;
  /** True while an anchor drag is in flight (Engine 3.1 §17). */
  anchorDragActive?: Accessor<boolean>;
}

export interface OasisEditorEditorRefProps {
  onViewportRef?: (element: HTMLDivElement) => void;
  onSurfaceRef?: (element: HTMLDivElement) => void;
  onTextareaRef?: (element: HTMLTextAreaElement) => void;
  onImportInputRef?: (element: HTMLInputElement) => void;
  onImageInputRef?: (element: HTMLInputElement) => void;
}

export interface OasisEditorEditorSurfaceHandlers {
  onDragOver: (event: DragEvent) => void;
  onDrop: (event: DragEvent) => void;
  onEditorPointerDown: (event: PointerEvent) => void;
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
  onImageRotateHandlePointerDown: (
    paragraphId: string,
    paragraphOffset: number,
    event: PointerEvent & { currentTarget: HTMLElement },
  ) => void;
  onImageCropHandlePointerDown?: (
    paragraphId: string,
    paragraphOffset: number,
    direction: ResizeHandleDirection,
    event: PointerEvent & { currentTarget: HTMLElement },
  ) => void;
  onImageCropBodyPointerDown?: (
    paragraphId: string,
    paragraphOffset: number,
    event: PointerEvent & { currentTarget: HTMLElement },
  ) => void;
  onTextBoxRotateHandlePointerDown: (
    paragraphId: string,
    paragraphOffset: number,
    event: PointerEvent & { currentTarget: HTMLElement },
  ) => void;
  /** Drags a floating object's anchor marker to another owner paragraph. */
  onAnchorMarkerPointerDown?: (
    event: PointerEvent & {
      currentTarget: HTMLElement;
    },
  ) => void;
  onAnchorMarkerPointerMove?: (event: PointerEvent) => void;
  onAnchorMarkerPointerUp?: (event: PointerEvent) => void;
  onTableDragHandlePointerDown: (tableId: string, event: PointerEvent) => void;
  onTableCornerResizeHandlePointerDown: (
    tableId: string,
    event: PointerEvent,
  ) => void;
  onRevisionMouseEnter: (revisionId: string, event: MouseEvent) => void;
  onRevisionMouseLeave?: (revisionId: string, event: MouseEvent) => void;
  onEditorContextMenu?: (event: MouseEvent) => void;
}

export interface OasisEditorEditorInputHandlers {
  onInputBlur: () => void;
  onInputFocus: () => void;
  onCompositionEnd: (
    event: CompositionEvent & { currentTarget: HTMLTextAreaElement },
  ) => void;
  onCompositionStart: () => void;
  onCompositionUpdate: (
    event: CompositionEvent & { currentTarget: HTMLTextAreaElement },
  ) => void;
  onCopy: (
    event: ClipboardEvent & { currentTarget: HTMLTextAreaElement },
  ) => void;
  onCut: (
    event: ClipboardEvent & { currentTarget: HTMLTextAreaElement },
  ) => void;
  onInput: (event: InputEvent & { currentTarget: HTMLTextAreaElement }) => void;
  onKeyDown: (
    event: KeyboardEvent & { currentTarget: HTMLTextAreaElement },
  ) => void;
  /** Applied after keyboard selection is finalized, not while Shift is held. */
  onKeyUp?: (
    event: KeyboardEvent & { currentTarget: HTMLTextAreaElement },
  ) => void;
  onPaste: (
    event: ClipboardEvent & { currentTarget: HTMLTextAreaElement },
  ) => void;
}

export interface OasisEditorEditorFileHandlers {
  onImportInputChange: (
    event: Event & { currentTarget: HTMLInputElement },
  ) => void;
  onImageInputChange: (
    event: Event & { currentTarget: HTMLInputElement },
  ) => void;
}

export interface OasisEditorEditorProps {
  state: Accessor<EditorState>;
  layout: OasisEditorEditorLayoutProps;
  overlays: OasisEditorEditorOverlayProps;
  refs?: OasisEditorEditorRefProps;
  surfaceHandlers: OasisEditorEditorSurfaceHandlers;
  inputHandlers: OasisEditorEditorInputHandlers;
  fileHandlers: OasisEditorEditorFileHandlers;
}
