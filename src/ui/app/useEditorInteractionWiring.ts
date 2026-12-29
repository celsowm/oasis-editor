import type { EditorClipboardActions } from "./createEditorClipboardActions.js";
import { getParagraphById, type EditorState } from "@/core/model.js";
import type { EditorLogger } from "@/utils/logger.js";
import { createEditorClipboardController } from "@/app/controllers/useEditorClipboard.js";
import { createEditorTableResize } from "@/app/controllers/useEditorTableResize.js";
import { createEditorTableCornerResize } from "@/app/controllers/useEditorTableCornerResize.js";
import { createEditorTableDrag } from "@/app/controllers/useEditorTableDrag.js";
import { createEditorSurfaceEvents } from "@/app/controllers/useEditorSurfaceEvents.js";
import { createEditorTextInput } from "@/app/controllers/useEditorTextInput.js";
import { createEditorTextDrag } from "@/app/controllers/useEditorTextDrag.js";
import { createEditorNavigation } from "@/app/controllers/useEditorNavigation.js";
import { createEditorRevisionController } from "@/app/controllers/useEditorRevision.js";
import type { createEditorTableOperations } from "@/app/controllers/useEditorTableOperations.js";
import type { createEditorImageOperations } from "@/app/controllers/useEditorImageOperations.js";
import type { createEditorTextBoxOperations } from "@/app/controllers/useEditorTextBoxOperations.js";
import type { createFloatingChartMove } from "@/app/controllers/useEditorFloatingChartMove.js";
import type { createEditorStyleController } from "@/app/controllers/useEditorStyle.js";
import type { EditorFormatPainter } from "./createEditorFormatPainter.js";
import { createOutlineNavigator } from "@/ui/shells/outlineNavigator.js";
import type { useEditorProofing } from "@/app/controllers/useEditorProofing.js";
import type { InteractionCoordinator } from "@/app/controllers/interactionCoordinator.js";

type TableDragParams = Parameters<typeof createEditorTableDrag>[0];
type TextDragParams = Parameters<typeof createEditorTextDrag>[0];
type NavigationParams = Parameters<typeof createEditorNavigation>[0];
type ClipboardParams = Parameters<typeof createEditorClipboardController>[0];

/**
 * Shared kernel + heavy operation controllers consumed by the interaction
 * (gesture / input / clipboard / navigation) cluster. The heavy controllers
 * (`tableOps`, `imageOps`, `styleController`) and the surface resolvers are
 * cross-cutting and stay owned by the composition root; this hook only wires
 * the pointer/keyboard interaction controllers on top of them.
 */
export interface EditorInteractionWiringContext {
  clipboardActions?: EditorClipboardActions;
  state: EditorState;
  getStateSnapshot: () => EditorState;
  applyState: NavigationParams["applyState"];
  applyTransactionalState: TextDragParams["applyTransactionalState"];
  isReadOnly: TextDragParams["isReadOnly"];
  logger: EditorLogger;
  focusInput: TableDragParams["focusInput"];
  focusInputAfterPointerSelection: TextDragParams["focusInputAfterPointerSelection"];
  focusInputSync: () => void;
  clearPreferredColumn: TextDragParams["clearPreferredColumn"];
  resetTransactionGrouping: TextDragParams["resetTransactionGrouping"];
  surfaceRef: () => HTMLDivElement | undefined;
  viewportRef: () => HTMLDivElement | undefined;
  caretBox: NavigationParams["caretBox"];
  caretHint: NavigationParams["caretHint"];
  reportCaretCause: NavigationParams["reportCaretCause"];
  reportCaretVisualHint: NavigationParams["reportCaretVisualHint"];
  preferredColumnX: NavigationParams["preferredColumnX"];
  setPreferredColumnX: NavigationParams["setPreferredColumnX"];
  zoomFactor: NavigationParams["zoomFactor"];
  documentLayout: NavigationParams["documentLayout"];
  canvasSnapshotProvider: NavigationParams["canvasSnapshotProvider"];
  resolveSurfaceHitAtPoint: TextDragParams["resolveSurfaceHitAtPoint"];
  resolvePositionAtSurfacePoint: TableDragParams["resolvePositionAtSurfacePoint"];
  tableOps: ReturnType<typeof createEditorTableOperations>;
  imageOps: ReturnType<typeof createEditorImageOperations>;
  textBoxOps?: ReturnType<typeof createEditorTextBoxOperations>;
  chartMoveOps?: ReturnType<typeof createFloatingChartMove>;
  styleController: ReturnType<typeof createEditorStyleController>;
  formatPainter: EditorFormatPainter;
  getForcePlainTextPaste: () => boolean;
  setForcePlainTextPaste: (value: boolean) => void;
  insertImageFromFile: ClipboardParams["insertImageFromFile"];
  openEquationDialog: (
    initial?: import("@/core/model.js").EditorMathExpression,
    targetRunId?: string,
  ) => void;
  /** Opens the data editor for a double-clicked editable authored chart. */
  openNativeChartData?: () => void;
  /** Host hook for opening external drawing hyperlinks. */
  openHyperlink?: (href: string) => void;
  /** Optional proofing session for IME composition suppression (PF-05). */
  proofing?: ReturnType<typeof useEditorProofing>;
  /** Proofing-aware touch long-press menu entry (PF-07). */
  onEditorContextMenuAtPoint?: (clientX: number, clientY: number) => void;
  /**
   * Editor-scoped interaction ownership (Engine 3.1 §4), forwarded to the
   * table controllers, text drag and surface events of this instance.
   */
  interactionCoordinator?: InteractionCoordinator;
}

export interface EditorInteractionWiring {
  tableResize: ReturnType<typeof createEditorTableResize>;
  tableCornerResize: ReturnType<typeof createEditorTableCornerResize>;
  tableDrag: ReturnType<typeof createEditorTableDrag>;
  revisionController: ReturnType<typeof createEditorRevisionController>;
  textDrag: ReturnType<typeof createEditorTextDrag>;
  surfaceEvents: ReturnType<typeof createEditorSurfaceEvents>;
  textInput: ReturnType<typeof createEditorTextInput>;
  navigation: ReturnType<typeof createEditorNavigation>;
  handleCopy: ReturnType<typeof createEditorClipboardController>["handleCopy"];
  handleCut: ReturnType<typeof createEditorClipboardController>["handleCut"];
  handlePaste: ReturnType<
    typeof createEditorClipboardController
  >["handlePaste"];
  handleDrop: ReturnType<typeof createEditorClipboardController>["handleDrop"];
}

export function useEditorInteractionWiring(
  ctx: EditorInteractionWiringContext,
): EditorInteractionWiring {
  const state = (): EditorState => ctx.state;

  const tableResize = createEditorTableResize({
    state,
    applyTransactionalState: ctx.applyTransactionalState,
    surfaceRef: ctx.surfaceRef,
    viewportRef: ctx.viewportRef,
    zoomFactor: ctx.zoomFactor,
    documentLayout: ctx.documentLayout,
    canvasSnapshotProvider: ctx.canvasSnapshotProvider,
    eraser: {
      active: ctx.tableOps.eraserActive,
      merge: ctx.tableOps.mergeSelectedTable,
    },
    interactionCoordinator: ctx.interactionCoordinator,
  });

  const tableCornerResize = createEditorTableCornerResize({
    state,
    applyTransactionalState: ctx.applyTransactionalState,
    surfaceRef: ctx.surfaceRef,
    zoomFactor: ctx.zoomFactor,
    documentLayout: ctx.documentLayout,
    canvasSnapshotProvider: ctx.canvasSnapshotProvider,
    interactionCoordinator: ctx.interactionCoordinator,
  });

  const tableDrag = createEditorTableDrag({
    state,
    applyTransactionalState: ctx.applyTransactionalState,
    resolvePositionAtSurfacePoint: ctx.resolvePositionAtSurfacePoint,
    focusInput: ctx.focusInput,
    interactionCoordinator: ctx.interactionCoordinator,
  });

  const revisionController = createEditorRevisionController({
    state,
    surfaceRef: (): HTMLDivElement | null => ctx.surfaceRef() ?? null,
    zoomFactor: ctx.zoomFactor,
  });

  const textDrag = createEditorTextDrag({
    state,
    isReadOnly: ctx.isReadOnly,
    resolveSurfaceHitAtPoint: ctx.resolveSurfaceHitAtPoint,
    applyTransactionalState: ctx.applyTransactionalState,
    applyState: ctx.applyState,
    applyTableAwareParagraphEdit: ctx.tableOps.applyTableAwareParagraphEdit,
    clearPreferredColumn: ctx.clearPreferredColumn,
    resetTransactionGrouping: ctx.resetTransactionGrouping,
    focusInputAfterPointerSelection: ctx.focusInputAfterPointerSelection,
    logger: ctx.logger,
    interactionCoordinator: ctx.interactionCoordinator,
  });

  const surfaceEvents = createEditorSurfaceEvents({
    state,
    applyState: ctx.applyState,
    tableResize,
    imageOps: ctx.imageOps,
    textBoxOps: ctx.textBoxOps,
    chartMoveOps: ctx.chartMoveOps,
    clearPendingCaretTextStyle: ctx.styleController.clearPendingCaretTextStyle,
    onSelectionFinalized: (): void => {
      ctx.formatPainter.applyToSelection("pointer");
    },
    reportCaretVisualHint: ctx.reportCaretVisualHint,
    clearPreferredColumn: ctx.clearPreferredColumn,
    resetTransactionGrouping: ctx.resetTransactionGrouping,
    focusInputAfterPointerSelection: ctx.focusInputAfterPointerSelection,
    focusInputSync: ctx.focusInputSync,
    scrollToLinkedParagraph: createOutlineNavigator({
      state,
      documentLayout: ctx.documentLayout,
      surfaceRef: ctx.surfaceRef,
      viewportRef: ctx.viewportRef,
      zoomFactor: ctx.zoomFactor,
      snapshotProvider: ctx.canvasSnapshotProvider,
    }),
    resolveSurfaceHitAtPoint: ctx.resolveSurfaceHitAtPoint,
    getParagraphById,
    textDrag: {
      tryStartTextDrag: textDrag.tryStartTextDrag,
    },
    logger: ctx.logger,
    openEquationDialog: ctx.openEquationDialog,
    openNativeChartData: ctx.openNativeChartData,
    openHyperlink: ctx.openHyperlink,
    onEditorContextMenuAtPoint: ctx.onEditorContextMenuAtPoint,
    interactionCoordinator: ctx.interactionCoordinator,
  });

  const textInput = createEditorTextInput({
    onTextEntry: surfaceEvents.resetClickStreak,
    state,
    isReadOnly: ctx.isReadOnly,
    logger: ctx.logger,
    clearPreferredColumn: ctx.clearPreferredColumn,
    pendingCaretTextStyle: ctx.styleController.pendingCaretTextStyle,
    applyTransactionalState: ctx.applyTransactionalState,
    applyTableAwareParagraphEdit: ctx.tableOps.applyTableAwareParagraphEdit,
    focusInput: ctx.focusInput,
    proofing: ctx.proofing,
  });

  const navigation = createEditorNavigation({
    state,
    applyState: ctx.applyState,
    applyTransactionalState: ctx.applyTransactionalState,
    surfaceRef: (): HTMLDivElement | null => ctx.surfaceRef() ?? null,
    viewportRef: (): HTMLDivElement | null => ctx.viewportRef() ?? null,
    caretBox: ctx.caretBox,
    caretHint: ctx.caretHint,
    reportCaretCause: ctx.reportCaretCause,
    reportCaretVisualHint: ctx.reportCaretVisualHint,
    preferredColumnX: ctx.preferredColumnX,
    setPreferredColumnX: ctx.setPreferredColumnX,
    clearPreferredColumn: ctx.clearPreferredColumn,
    resetTransactionGrouping: ctx.resetTransactionGrouping,
    focusInput: ctx.focusInput,
    zoomFactor: ctx.zoomFactor,
    documentLayout: ctx.documentLayout,
    canvasSnapshotProvider: ctx.canvasSnapshotProvider,
  });

  const { handleCopy, handleCut, handlePaste, handleDrop } =
    createEditorClipboardController({
      state,
      stateSnapshot: ctx.getStateSnapshot,
      onNativeClipboardIssue: ctx.clipboardActions?.reportNativeIssue,
      isReadOnly: ctx.isReadOnly,
      forcePlainTextPaste: ctx.getForcePlainTextPaste,
      consumePasteMode: ctx.clipboardActions?.consumePasteMode,
      onNativeClipboardSuccess: ctx.clipboardActions?.dismiss,
      onNativeClipboardStart: ctx.clipboardActions?.dismiss,
      clipboardRequestGeneration: ctx.clipboardActions?.requestGeneration,
      setForcePlainTextPaste: ctx.setForcePlainTextPaste,
      clearPreferredColumn: ctx.clearPreferredColumn,
      resetTransactionGrouping: ctx.resetTransactionGrouping,
      applyTransactionalState: ctx.applyTransactionalState,
      applyTableAwareParagraphEdit: ctx.tableOps.applyTableAwareParagraphEdit,
      focusInput: ctx.focusInput,
      insertImageFromFile: ctx.insertImageFromFile,
      resolvePositionAtSurfacePoint: ctx.resolvePositionAtSurfacePoint,
    });

  return {
    tableResize,
    tableCornerResize,
    tableDrag,
    revisionController,
    textDrag,
    surfaceEvents,
    textInput,
    navigation,
    handleCopy,
    handleCut,
    handlePaste,
    handleDrop,
  };
}
