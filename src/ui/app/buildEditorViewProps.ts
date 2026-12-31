import type { Accessor, JSX } from "solid-js";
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
} from "@/ui/editorUiTypes.js";
import type { EditorLayoutDocument } from "@/core/model.js";
import type { ProofingAnnotationSegment } from "@/ui/proofing/proofingGeometry.js";
import type {
  OasisEditorEditorFileHandlers,
  OasisEditorEditorInputHandlers,
  OasisEditorEditorLayoutProps,
  OasisEditorEditorOverlayProps,
  OasisEditorEditorRefProps,
  OasisEditorEditorSurfaceHandlers,
} from "@/ui/OasisEditorEditor.js";
import type { createEditorFocusController } from "./useEditorFocus.js";
import type { createEditorSurfaceEvents } from "@/app/controllers/useEditorSurfaceEvents.js";
import type { createEditorTableResize } from "@/app/controllers/useEditorTableResize.js";
import type { createEditorTableCornerResize } from "@/app/controllers/useEditorTableCornerResize.js";
import type { createEditorTableDrag } from "@/app/controllers/useEditorTableDrag.js";
import type { createEditorTextInput } from "@/app/controllers/useEditorTextInput.js";
import type { createEditorRevisionController } from "@/app/controllers/useEditorRevision.js";
import type { DragPreviewStore } from "@/ui/canvas/dragPreview.js";

type ImportProgress = NonNullable<
  ReturnType<NonNullable<OasisEditorEditorOverlayProps["importProgress"]>>
>;

/** Page sizing / zoom inputs that shape the layout prop bundle. */
export interface EditorViewLayoutInput {
  documentLayout: Accessor<EditorLayoutDocument>;
  remoteWebFonts?: boolean;
  pageGutter?: number;
  initialZoomMode?: "fit-width";
  zoomFitMode?: Accessor<
    import("@/core/zoom.js").EditorZoomFitMode | undefined
  >;
  viewportHeight: number | string | undefined;
  className: string | undefined;
  style: JSX.CSSProperties | undefined;
  zoomPercent: Accessor<number>;
  setZoomPercent: (
    value: number,
    options?: { preserveFitMode?: boolean },
  ) => void;
  zoomFactor: Accessor<number>;
}

/** Overlay accessors (selection, caret, boxes, progress) for the overlay bundle. */
export interface EditorViewOverlayInput {
  selectionBoxes: Accessor<SelectionBox[]>;
  proofingAnnotations?: Accessor<ProofingAnnotationSegment[]>;
  commentHighlights: Accessor<CommentHighlightBox[]>;
  revisionMarkupBoxes: Accessor<RevisionMarkupBox[]>;
  changeBarBoxes: Accessor<ChangeBarBox[]>;
  onReplyToComment?: (commentId: string) => void;
  onEditComment?: (commentId: string) => void;
  canEditComment?: (commentId: string) => boolean;
  canReplyComment?: (commentId: string) => boolean;
  selectedImageBox: Accessor<SelectedImageBox | null>;
  selectedChartBox?: OasisEditorEditorOverlayProps["selectedChartBox"];
  selectedFloatingChartBox?: OasisEditorEditorOverlayProps["selectedFloatingChartBox"];
  selectedAuthoredChartBox?: OasisEditorEditorOverlayProps["selectedAuthoredChartBox"];
  selectedChartElementBox?: OasisEditorEditorOverlayProps["selectedChartElementBox"];
  chartInspector?: OasisEditorEditorOverlayProps["chartInspector"];
  onChartPropertiesChange?: OasisEditorEditorOverlayProps["onChartPropertiesChange"];
  selectedSmartArtBox?: OasisEditorEditorOverlayProps["selectedSmartArtBox"];
  onSmartArtNodePointerDown?: OasisEditorEditorOverlayProps["onSmartArtNodePointerDown"];
  onSmartArtResizeStart?: OasisEditorEditorOverlayProps["onSmartArtResizeStart"];
  onChartResizeStart?: OasisEditorEditorOverlayProps["onChartResizeStart"];
  selectedFloatingAnchor?: Accessor<FloatingAnchorBox | null>;
  selectedTextBoxBox: Accessor<SelectedTextBoxBox | null>;
  selectedTableBox: Accessor<SelectedTableBox | null>;
  layoutOptions: LayoutOptionsOverlay;
  caretBox: Accessor<CaretBox>;
  caretOpacity?: Accessor<number>;
  paintedCaretBox?: Accessor<CaretBox>;
  inputBox: Accessor<InputBox>;
  hoveredRevision: Accessor<RevisionBox | null>;
  focused: Accessor<boolean>;
  showCaret: Accessor<boolean>;
  importProgress: Accessor<ImportProgress | null>;
  imageCropMode: Accessor<boolean>;
  /** Editor-scoped preview store (Engine 3.0); absent = shared store. */
  dragPreviewStore?: DragPreviewStore;
  /** Anchor-drag destination feedback (Engine 3.0). */
  anchorDragTarget?: Accessor<AnchorDragTarget | null>;
  /** True while an anchor drag is in flight (Engine 3.1 §17). */
  anchorDragActive?: Accessor<boolean>;
}

/** Owner of the editor element refs. */
export interface EditorViewRefsInput {
  focusController: ReturnType<typeof createEditorFocusController>;
}

/** File-input change handlers (import / insert image). */
export interface EditorViewFileInput {
  handleImportFile: (file: File | null) => void;
  handleInsertImage: (file: File | null) => void;
}

/** Pointer/gesture collaborators and handlers for the surface bundle. */
export interface EditorViewSurfaceInput {
  surfaceEvents: ReturnType<typeof createEditorSurfaceEvents>;
  tableResize: ReturnType<typeof createEditorTableResize>;
  tableCornerResize: ReturnType<typeof createEditorTableCornerResize>;
  tableDrag: ReturnType<typeof createEditorTableDrag>;
  revisionController: ReturnType<typeof createEditorRevisionController>;
  handleDrop: OasisEditorEditorSurfaceHandlers["onDrop"];
  onEditorPointerDown: OasisEditorEditorSurfaceHandlers["onEditorPointerDown"];
  handleImagePointerDown: OasisEditorEditorSurfaceHandlers["onImagePointerDown"];
  handleImageResizeHandlePointerDown: OasisEditorEditorSurfaceHandlers["onImageResizeHandlePointerDown"];
  handleTextBoxResizeHandlePointerDown: OasisEditorEditorSurfaceHandlers["onTextBoxResizeHandlePointerDown"];
  handleImageRotateHandlePointerDown: OasisEditorEditorSurfaceHandlers["onImageRotateHandlePointerDown"];
  handleImageCropHandlePointerDown: NonNullable<
    OasisEditorEditorSurfaceHandlers["onImageCropHandlePointerDown"]
  >;
  handleImageCropBodyPointerDown: NonNullable<
    OasisEditorEditorSurfaceHandlers["onImageCropBodyPointerDown"]
  >;
  handleTextBoxRotateHandlePointerDown: OasisEditorEditorSurfaceHandlers["onTextBoxRotateHandlePointerDown"];
  handleEditorContextMenu: (event: MouseEvent) => void;
  handleAnchorMarkerPointerDown?: OasisEditorEditorSurfaceHandlers["onAnchorMarkerPointerDown"];
  handleAnchorMarkerPointerMove?: OasisEditorEditorSurfaceHandlers["onAnchorMarkerPointerMove"];
  handleAnchorMarkerPointerUp?: OasisEditorEditorSurfaceHandlers["onAnchorMarkerPointerUp"];
  handleEditorContextMenuKeyboard?: (
    event: KeyboardEvent & { currentTarget: HTMLTextAreaElement },
  ) => void;
}

/** Text-input / clipboard / keyboard handlers for the input bundle. */
export interface EditorViewInputInput {
  textInput: ReturnType<typeof createEditorTextInput>;
  setFocused: (value: boolean) => void;
  handleCopy: OasisEditorEditorInputHandlers["onCopy"];
  handleCut: OasisEditorEditorInputHandlers["onCut"];
  handlePaste: OasisEditorEditorInputHandlers["onPaste"];
  handleKeyDown: OasisEditorEditorInputHandlers["onKeyDown"];
  handleKeyUp?: OasisEditorEditorInputHandlers["onKeyUp"];
}

/**
 * Inputs needed to assemble the editor's view-prop bundles, grouped by the
 * capability they feed. These are already built controllers, accessors and
 * handlers owned by the composition root; this module performs only the
 * (logic-free) shaping into the prop objects consumed by `OasisEditorEditor`
 * and the composed shells (I1).
 */
export interface EditorViewPropsContext {
  layout: EditorViewLayoutInput;
  overlays: EditorViewOverlayInput;
  refs: EditorViewRefsInput;
  surface: EditorViewSurfaceInput;
  input: EditorViewInputInput;
  files: EditorViewFileInput;
}

export interface EditorViewProps {
  layout: OasisEditorEditorLayoutProps;
  overlays: OasisEditorEditorOverlayProps;
  refs: OasisEditorEditorRefProps;
  surfaceHandlers: OasisEditorEditorSurfaceHandlers;
  inputHandlers: OasisEditorEditorInputHandlers;
  fileHandlers: OasisEditorEditorFileHandlers;
}

export function buildEditorViewProps(
  ctx: EditorViewPropsContext,
): EditorViewProps {
  const {
    layout: layoutInput,
    overlays: overlayInput,
    refs: refsInput,
    surface,
    input,
    files,
  } = ctx;

  const layout: OasisEditorEditorLayoutProps = {
    documentLayout: layoutInput.documentLayout,
    remoteWebFonts: layoutInput.remoteWebFonts,
    get pageGutter() {
      return layoutInput.pageGutter;
    },
    get initialZoomMode() {
      return layoutInput.initialZoomMode;
    },
    zoomFitMode: layoutInput.zoomFitMode,
    viewportHeight: layoutInput.viewportHeight,
    class: layoutInput.className,
    style: layoutInput.style,
    zoomPercent: layoutInput.zoomPercent,
    setZoomPercent: layoutInput.setZoomPercent,
    zoomFactor: layoutInput.zoomFactor,
  };

  const overlays: OasisEditorEditorOverlayProps = {
    selectionBoxes: overlayInput.selectionBoxes,
    proofingAnnotations: overlayInput.proofingAnnotations,
    commentHighlights: overlayInput.commentHighlights,
    revisionMarkupBoxes: overlayInput.revisionMarkupBoxes,
    changeBarBoxes: overlayInput.changeBarBoxes,
    onReplyToComment: overlayInput.onReplyToComment,
    onEditComment: overlayInput.onEditComment,
    canEditComment: overlayInput.canEditComment,
    canReplyComment: overlayInput.canReplyComment,
    selectedImageBox: overlayInput.selectedImageBox,
    selectedChartBox: overlayInput.selectedChartBox,
    selectedFloatingChartBox: overlayInput.selectedFloatingChartBox,
    selectedAuthoredChartBox: overlayInput.selectedAuthoredChartBox,
    selectedChartElementBox: overlayInput.selectedChartElementBox,
    chartInspector: overlayInput.chartInspector,
    onChartPropertiesChange: overlayInput.onChartPropertiesChange,
    onChartResizeStart: overlayInput.onChartResizeStart,
    selectedSmartArtBox: overlayInput.selectedSmartArtBox,
    onSmartArtResizeStart: overlayInput.onSmartArtResizeStart,
    onSmartArtNodePointerDown: overlayInput.onSmartArtNodePointerDown,
    selectedFloatingAnchor: overlayInput.selectedFloatingAnchor,
    selectedTextBoxBox: overlayInput.selectedTextBoxBox,
    selectedTableBox: overlayInput.selectedTableBox,
    layoutOptions: overlayInput.layoutOptions,
    caretBox: overlayInput.caretBox,
    caretOpacity: overlayInput.caretOpacity,
    paintedCaretBox: overlayInput.paintedCaretBox,
    inputBox: overlayInput.inputBox,
    hoveredRevision: overlayInput.hoveredRevision,
    focused: overlayInput.focused,
    showCaret: overlayInput.showCaret,
    importProgress: overlayInput.importProgress,
    imageCropMode: overlayInput.imageCropMode,
    dragPreviewStore: overlayInput.dragPreviewStore,
    anchorDragTarget: overlayInput.anchorDragTarget,
    anchorDragActive: overlayInput.anchorDragActive,
  };

  const refs: OasisEditorEditorRefProps = {
    onViewportRef: (element): void => {
      refsInput.focusController.viewportRef = element;
    },
    onSurfaceRef: (element): void => {
      refsInput.focusController.surfaceRef = element;
    },
    onTextareaRef: (element): void => {
      refsInput.focusController.textareaRef = element;
    },
    onImportInputRef: (element): void => {
      refsInput.focusController.importInputRef = element;
    },
    onImageInputRef: (element): void => {
      refsInput.focusController.imageInputRef = element;
    },
  };

  const fileHandlers: OasisEditorEditorFileHandlers = {
    onImportInputChange: (e): void =>
      files.handleImportFile(e.currentTarget.files?.[0] ?? null),
    onImageInputChange: (e): void =>
      files.handleInsertImage(e.currentTarget.files?.[0] ?? null),
  };

  const surfaceHandlers: OasisEditorEditorSurfaceHandlers = {
    onDragOver: (event): void => event.preventDefault(),
    onDrop: surface.handleDrop,
    onEditorPointerDown: surface.onEditorPointerDown,
    onSurfacePointerDown: surface.surfaceEvents.handleSurfacePointerDown,
    onSurfaceClick: surface.surfaceEvents.handleSurfaceClick,
    onSurfacePointerMove: (event): void => {
      surface.tableResize.handlePointerMove(event);
      surface.surfaceEvents.handleSurfacePointerMove(event);
    },
    onSurfaceDblClick: surface.surfaceEvents.handleSurfaceDblClick,
    onParagraphPointerDown: surface.surfaceEvents.handleParagraphPointerDown,
    onImagePointerDown: surface.handleImagePointerDown,
    onImageResizeHandlePointerDown: surface.handleImageResizeHandlePointerDown,
    onTextBoxResizeHandlePointerDown:
      surface.handleTextBoxResizeHandlePointerDown,
    onImageRotateHandlePointerDown: surface.handleImageRotateHandlePointerDown,
    onImageCropHandlePointerDown: surface.handleImageCropHandlePointerDown,
    onImageCropBodyPointerDown: surface.handleImageCropBodyPointerDown,
    onTextBoxRotateHandlePointerDown:
      surface.handleTextBoxRotateHandlePointerDown,
    onAnchorMarkerPointerDown: surface.handleAnchorMarkerPointerDown,
    onAnchorMarkerPointerMove: surface.handleAnchorMarkerPointerMove,
    onAnchorMarkerPointerUp: surface.handleAnchorMarkerPointerUp,
    onTableDragHandlePointerDown: surface.tableDrag.handlePointerDown,
    onTableCornerResizeHandlePointerDown:
      surface.tableCornerResize.handlePointerDown,
    onRevisionMouseEnter: surface.revisionController.handleRevisionMouseEnter,
    onRevisionMouseLeave: surface.revisionController.handleRevisionMouseLeave,
    onEditorContextMenu: (event): void =>
      surface.handleEditorContextMenu(event),
  };

  const inputHandlers: OasisEditorEditorInputHandlers = {
    onInputBlur: (): void => input.setFocused(false),
    onInputFocus: (): void => input.setFocused(true),
    onCompositionEnd: input.textInput.handleCompositionEnd,
    onCompositionStart: input.textInput.handleCompositionStart,
    onCompositionUpdate: input.textInput.handleCompositionUpdate,
    onCopy: input.handleCopy,
    onCut: input.handleCut,
    onInput: input.textInput.handleTextInput,
    onKeyDown: (event): void => {
      if (
        event.key === "ContextMenu" ||
        (event.key === "F10" && event.shiftKey)
      ) {
        if (surface.handleEditorContextMenuKeyboard) {
          surface.handleEditorContextMenuKeyboard(event);
          return;
        }
      }
      input.handleKeyDown(event);
    },
    onKeyUp: input.handleKeyUp,
    onPaste: input.handlePaste,
  };

  return {
    layout,
    overlays,
    refs,
    surfaceHandlers,
    inputHandlers,
    fileHandlers,
  };
}
