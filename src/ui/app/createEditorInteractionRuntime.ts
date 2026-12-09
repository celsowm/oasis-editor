import type { EditorClipboardActions } from "./createEditorClipboardActions.js";
import { getSelectedImageRun } from "@/core/commands/image.js";
import { getSelectedTextBoxRun } from "@/core/commands/textBox.js";
import { cloneEditorState } from "@/core/cloneState.js";
import type { EditorPosition, EditorState } from "@/core/model.js";
import type { EditorLogger } from "@/utils/logger.js";
import { createEditorTableOperations } from "@/app/controllers/useEditorTableOperations.js";
import { createEditorImageOperations } from "@/app/controllers/useEditorImageOperations.js";
import { createEditorTextBoxOperations } from "@/app/controllers/useEditorTextBoxOperations.js";
import { createEditorStyleController } from "@/app/controllers/useEditorStyle.js";
import { useEditorFindReplace } from "@/app/controllers/useEditorFindReplace.js";
import type { createEditorCommandsController } from "@/app/controllers/EditorCommandsController.js";
import { createCanvasSurfaceHitResolver } from "./useCanvasSurfaceHitResolver.js";
import { createEditorLayoutOptionsController } from "./createEditorLayoutOptionsController.js";
import { useEditorInteractionWiring } from "./useEditorInteractionWiring.js";
import { createEditorFormatPainter } from "./createEditorFormatPainter.js";
import type { createEditorDocumentRuntime } from "./createEditorDocumentRuntime.js";
import type { SelectedObjectRun } from "@/core/commands/selectedObjectRun.js";
import type { CapturedPlacement } from "@/core/commands/floatingReference.js";
import type { SnapContext } from "@/core/geometry/objectSnap.js";
import type { CaretBox } from "@/ui/editorUiTypes.js";

type DocRuntime = ReturnType<typeof createEditorDocumentRuntime>;
type CommandsController = ReturnType<typeof createEditorCommandsController>;

export interface EditorInteractionRuntimeDeps {
  clipboardActions?: EditorClipboardActions;
  state: EditorState;
  getStateSnapshot: () => EditorState;
  logger: EditorLogger;
  isReadOnly: () => boolean;
  applyState: (next: EditorState) => void;
  cloneState: (state: EditorState) => EditorState;
  focusInput: () => void;
  focusInputAfterPointerSelection: () => void;
  /** Synchronous focus, required for touch to raise the on-screen keyboard. */
  focusInputSync: () => void;
  surfaceRef: () => HTMLDivElement | undefined;
  viewportRef: () => HTMLDivElement | undefined;
  zoomFactor: () => number;
  insertImageFromFile: DocRuntime["docIO"]["insertImageFromFile"];
  getForcePlainTextPaste: () => boolean;
  setForcePlainTextPaste: (value: boolean) => void;
  /** Back-edge to the command runtime (phase C); read lazily at command time. */
  getCommandsController: () => CommandsController;
  applyTransactionalState: DocRuntime["applyTransactionalState"];
  clearPreferredColumn: DocRuntime["clearPreferredColumn"];
  resetTransactionGrouping: DocRuntime["resetTransactionGrouping"];
  updateHistoryState: DocRuntime["updateHistoryState"];
  caretBox: DocRuntime["caretBox"];
  caretHint: DocRuntime["caretHint"];
  reportCaretCause: DocRuntime["reportCaretCause"];
  reportCaretVisualHint: DocRuntime["reportCaretVisualHint"];
  preferredColumnX: DocRuntime["preferredColumnX"];
  setPreferredColumnX: DocRuntime["setPreferredColumnX"];
  measuredBlockHeights: DocRuntime["measuredBlockHeights"];
  measuredParagraphLayouts: DocRuntime["measuredParagraphLayouts"];
  documentLayout: DocRuntime["documentLayout"];
  canvasSnapshotProvider: DocRuntime["canvasSnapshotProvider"];
  /** Optional proofing session (IME composition suppression, PF-05). */
  proofing?: DocRuntime["proofing"];
  /** Proofing-aware touch long-press menu entry (PF-07). */
  onEditorContextMenuAtPoint?: (clientX: number, clientY: number) => void;
  openEquationDialog: (
    initial?: import("@/core/model.js").EditorMathExpression,
    targetRunId?: string,
  ) => void;
}

/**
 * Phase B of the editor runtime: selection queries, the hit resolver, find &
 * replace, the table/image/text-box operations, the style controller and the
 * interaction-wiring cluster (gesture / input / clipboard / navigation). Runs
 * synchronously after the document runtime, preserving the original creation
 * order. The only forward cross-phase edge — style controller -> commands — is
 * read lazily via getCommandsController. Extracted from `OasisEditorApp` (S1).
 */
export function createEditorInteractionRuntime(
  deps: EditorInteractionRuntimeDeps,
): ReturnType<typeof createEditorInteractionRuntimeImpl> {
  return createEditorInteractionRuntimeImpl(deps);
}

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
function createEditorInteractionRuntimeImpl(
  deps: EditorInteractionRuntimeDeps,
) {
  const {
    state,
    logger,
    isReadOnly,
    applyState,
    cloneState,
    focusInput,
    focusInputAfterPointerSelection,
    focusInputSync,
    surfaceRef,
    viewportRef,
    zoomFactor,
    insertImageFromFile,
    getForcePlainTextPaste,
    setForcePlainTextPaste,
    getCommandsController,
    applyTransactionalState,
    clearPreferredColumn,
    resetTransactionGrouping,
    updateHistoryState,
    caretBox,
    preferredColumnX,
    setPreferredColumnX,
    documentLayout,
    canvasSnapshotProvider,
  } = deps;

  const selectedImageRun = (): SelectedObjectRun | null =>
    getSelectedImageRun(state);
  const selectedTextBoxRun = (): SelectedObjectRun | null =>
    getSelectedTextBoxRun(state);

  /**
   * Resolves the painted occurrence of the selected floating object in the
   * canvas snapshot. Shared by the anchor capture and the snap context, which
   * need the same page-instance disambiguation.
   */
  const resolveSelectedFloatingSnapshot = (): {
    snapshot: NonNullable<
      ReturnType<typeof canvasSnapshotProvider.getCanvasLayoutSnapshot>
    >;
    selected: SelectedObjectRun;
    entry: {
      paragraphId: string;
      pageIndex: number;
      left: number;
      top: number;
      width: number;
      height: number;
    };
    page:
      | {
          index: number;
          left: number;
          top: number;
          width: number;
          height: number;
          bodyTop: number;
          bodyBottom: number;
        }
      | undefined;
    paragraphId: string;
  } | null => {
    const surface = surfaceRef();
    if (!surface) return null;
    const snapshot = canvasSnapshotProvider.getCanvasLayoutSnapshot({
      surface,
      state,
      documentLayout: documentLayout(),
      zoomFactor: zoomFactor(),
    });
    if (!snapshot) return null;

    const imageRun = selectedImageRun();
    const textBoxRun = imageRun ? null : selectedTextBoxRun();
    const selected = imageRun ?? textBoxRun;
    if (!selected) return null;

    const entries = imageRun
      ? snapshot.floatingImages
      : snapshot.floatingTextBoxes;
    const paragraphId = selected.paragraph.id;
    const candidates = entries.filter(
      (entry): boolean =>
        entry.paragraphId === paragraphId &&
        entry.startOffset === selected.offset,
    );
    if (candidates.length === 0) return null;

    const pageHint = deps.caretHint()?.pageIndex;
    const entry =
      candidates.find(
        (candidate): boolean =>
          pageHint !== undefined && candidate.pageIndex === pageHint,
      ) ?? candidates[0]!;
    const page = snapshot.pages.find(
      (candidate): boolean => candidate.index === entry.pageIndex,
    );
    return {
      snapshot,
      selected,
      entry: { ...entry, paragraphId },
      page,
      paragraphId,
    };
  };

  /**
   * Captures the selected floating object's resolved top together with the
   * origins of its reference areas (page/paragraph/line). Snapshot coordinates
   * share one origin, so differences are page-space distances and stay
   * invariant under zoom.
   */
  const captureSelectedPlacement = (): CapturedPlacement | null => {
    const resolved = resolveSelectedFloatingSnapshot();
    if (!resolved) return null;
    const { snapshot, selected, entry, page, paragraphId } = resolved;

    const paragraphs = snapshot.paragraphsById.get(paragraphId) ?? [];
    const anchor =
      paragraphs.find(
        (candidate): boolean =>
          candidate.pageIndex === entry.pageIndex &&
          candidate.startOffset <= selected.offset &&
          selected.offset <= candidate.endOffset,
      ) ??
      paragraphs.find(
        (candidate): boolean => candidate.pageIndex === entry.pageIndex,
      ) ??
      paragraphs[0];
    const line = anchor?.lines.find(
      (candidate): boolean =>
        candidate.startOffset <= selected.offset &&
        selected.offset <= candidate.endOffset,
    );
    return {
      top: entry.top,
      paragraphTop: anchor?.top,
      pageTop: page?.top,
      lineTop: line?.top,
    };
  };

  /**
   * Snapshot geometry for drag-time snapping: the moving rect, page edges and
   * the other floating objects painted on the same page. Candidate lines use
   * each object's unrotated snapshot box, matching the painted occurrence.
   */
  const captureSelectedFloatingSnapContext = (): SnapContext | null => {
    const resolved = resolveSelectedFloatingSnapshot();
    if (!resolved) return null;
    const { snapshot, selected, entry, page } = resolved;
    if (!page) return null;

    const others = [
      ...snapshot.floatingImages,
      ...snapshot.floatingTextBoxes,
    ].filter(
      (candidate): boolean =>
        candidate.pageIndex === entry.pageIndex &&
        !(
          candidate.paragraphId === entry.paragraphId &&
          candidate.startOffset === selected.offset
        ),
    );

    const vertical = [
      page.left,
      page.left + page.width / 2,
      page.left + page.width,
      ...others.flatMap((other): number[] => [
        other.left,
        other.left + other.width / 2,
        other.left + other.width,
      ]),
    ];
    const horizontal = [
      page.top,
      page.bodyTop,
      page.top + page.height / 2,
      page.bodyBottom,
      page.top + page.height,
      ...others.flatMap((other): number[] => [
        other.top,
        other.top + other.height / 2,
        other.top + other.height,
      ]),
    ];

    return {
      rect: {
        left: entry.left,
        top: entry.top,
        width: entry.width,
        height: entry.height,
      },
      targets: { vertical, horizontal },
      page: {
        left: page.left,
        top: page.top,
        width: page.width,
        height: page.height,
      },
    };
  };

  const layoutOptionsOverlay = createEditorLayoutOptionsController({
    state: (): EditorState => state,
    resetTransactionGrouping,
    applyTransactionalState,
    focusInput,
    captureSelectedPlacement,
  });

  const canvasHitResolver = createCanvasSurfaceHitResolver({
    state: (): EditorState => state,
    surfaceRef: (): HTMLDivElement | null => surfaceRef() ?? null,
    viewportRef: (): HTMLDivElement | null => viewportRef() ?? null,
    documentLayout,
    canvasSnapshotProvider,
    zoomFactor,
  });
  const resolveSurfaceHitAtPoint = canvasHitResolver.resolveSurfaceHitAtPoint;

  const fr = useEditorFindReplace({
    state,
    applyState,
    applyTransactionalState,
    focusInput,
  });

  const tableOps = createEditorTableOperations({
    applyTransactionalState,
    applySelectionToStatePreservingStructure: (current, nextSelection) => ({
      ...current,
      document: cloneEditorState(current).document,
      selection: nextSelection,
    }),
    focusInput,
    logger,
  });

  const formatPainter = createEditorFormatPainter({
    state: (): EditorState => state,
    isReadOnly,
    applyTransactionalState,
    applyTableAwareParagraphEdit: tableOps.applyTableAwareParagraphEdit,
    clearPreferredColumn,
    resetTransactionGrouping,
    focusInput,
  });

  const resolvePositionAtSurfacePoint = (
    clientX: number,
    clientY: number,
  ): EditorPosition | null => {
    return resolveSurfaceHitAtPoint(clientX, clientY)?.position ?? null;
  };

  const imageOps = createEditorImageOperations({
    state,
    surfaceRef,
    resolvePositionAtSurfacePoint,
    applyState,
    applyTransactionalState,
    updateHistoryState,
    focusInput,
    focusInputAfterPointerSelection,
    cloneState,
    logger,
    zoomFactor,
    getFloatingSnapContext: captureSelectedFloatingSnapContext,
  });

  const textBoxOps = createEditorTextBoxOperations({
    state,
    surfaceRef,
    applyState,
    updateHistoryState,
    focusInput,
    cloneState,
    logger,
    zoomFactor,
  });

  const styleController = createEditorStyleController({
    state: (): EditorState => state,
    commandsController: getCommandsController,
    clearPreferredColumn,
    resetTransactionGrouping,
    focusInput,
    logger,
  });

  const wiring = useEditorInteractionWiring({
    state,
    getStateSnapshot: deps.getStateSnapshot,
    applyState,
    applyTransactionalState,
    isReadOnly,
    logger,
    focusInput,
    focusInputAfterPointerSelection,
    focusInputSync,
    clearPreferredColumn,
    resetTransactionGrouping,
    surfaceRef,
    viewportRef,
    caretBox: (): CaretBox => caretBox(),
    caretHint: deps.caretHint,
    reportCaretCause: deps.reportCaretCause,
    reportCaretVisualHint: deps.reportCaretVisualHint,
    preferredColumnX: (): number | null => preferredColumnX(),
    setPreferredColumnX,
    zoomFactor,
    documentLayout,
    canvasSnapshotProvider,
    resolveSurfaceHitAtPoint,
    resolvePositionAtSurfacePoint,
    tableOps,
    imageOps,
    styleController,
    formatPainter,
    getForcePlainTextPaste,
    setForcePlainTextPaste,
    clipboardActions: deps.clipboardActions,
    insertImageFromFile,
    openEquationDialog: deps.openEquationDialog,
    proofing: deps.proofing,
    onEditorContextMenuAtPoint: deps.onEditorContextMenuAtPoint,
  });

  const onEditorPointerDown = (event: PointerEvent): void => {
    // Preserve the current selection on right-click so the user can copy/cut
    // from the selected text via the context menu.
    if (event.button !== 0) {
      return;
    }
    styleController.clearPendingCaretTextStyle();
    event.preventDefault();
    focusInput();
  };

  return {
    selectedImageRun,
    selectedTextBoxRun,
    layoutOptionsOverlay,
    fr,
    resolveSurfaceHitAtPoint,
    resolvePositionAtSurfacePoint,
    tableOps,
    imageOps,
    textBoxOps,
    styleController,
    formatPainter,
    onEditorPointerDown,
    tableResize: wiring.tableResize,
    tableCornerResize: wiring.tableCornerResize,
    tableDrag: wiring.tableDrag,
    revisionController: wiring.revisionController,
    textDrag: wiring.textDrag,
    surfaceEventsWithTextDrag: wiring.surfaceEvents,
    textInput: wiring.textInput,
    navigation: wiring.navigation,
    handleCopy: wiring.handleCopy,
    handleCut: wiring.handleCut,
    handlePaste: wiring.handlePaste,
    handleDrop: wiring.handleDrop,
  };
}
