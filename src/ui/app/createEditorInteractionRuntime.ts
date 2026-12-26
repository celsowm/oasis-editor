import { getSelectedSourceBackedSmartArt } from "@/core/commands/nativeSmartArtSourceText.js";
import {
  hitTestSmartArtNode,
  layoutNativeSmartArt,
} from "@/ooxml/word/nativeSmartArtLayout.js";
import { createNativeSmartArtResizeAdapter } from "@/app/controllers/nativeSmartArtResizeAdapter.js";
import {
  getSelectedAuthoredSmartArt,
  getSelectedEditableSmartArt,
  getSelectedSmartArtNodeId,
  selectSmartArtNode,
  stepSelectedSmartArtNode,
} from "@/core/commands/nativeSmartArtSelection.js";
import type { EditorClipboardActions } from "./createEditorClipboardActions.js";
import {
  getSelectedImageRun,
  setSelectedFloatingImageOffset,
} from "@/core/commands/image.js";
import {
  getSelectedTextBoxRun,
  setSelectedFloatingTextBoxOffset,
} from "@/core/commands/textBox.js";
import { createResizeSession } from "@/app/controllers/createResizeSession.js";
import { createNativeChartResizeAdapter } from "@/app/controllers/nativeChartResizeAdapter.js";
import { getResizableNativeChart } from "@/core/commands/nativeChartResize.js";
import { resolvePlacedInstance } from "@/layoutProjection/objectScene.js";
import type { ResizeHandleDirection } from "@/ui/resizeGeometry.js";
import { cloneEditorState } from "@/core/cloneState.js";
import type {
  EditorEditingZone,
  EditorPosition,
  EditorState,
} from "@/core/model.js";
import { paragraphOffsetToPosition } from "@/core/model.js";
import { EMU_PER_PX } from "@/core/units.js";
import type { EditorLogger } from "@/utils/logger.js";
import { createEditorTableOperations } from "@/app/controllers/useEditorTableOperations.js";
import { createEditorImageOperations } from "@/app/controllers/useEditorImageOperations.js";
import { createFloatingChartMove } from "@/app/controllers/useEditorFloatingChartMove.js";
import { createEditorTextBoxOperations } from "@/app/controllers/useEditorTextBoxOperations.js";
import { createEditorStyleController } from "@/app/controllers/useEditorStyle.js";
import { useEditorFindReplace } from "@/app/controllers/useEditorFindReplace.js";
import type { createEditorCommandsController } from "@/app/controllers/EditorCommandsController.js";
import { createCanvasSurfaceHitResolver } from "./useCanvasSurfaceHitResolver.js";
import { createEditorLayoutOptionsController } from "./createEditorLayoutOptionsController.js";
import { createEditorAnchorMarkerDrag } from "@/app/controllers/useEditorAnchorMarker.js";
import { useEditorInteractionWiring } from "./useEditorInteractionWiring.js";
import { createEditorFormatPainter } from "./createEditorFormatPainter.js";
import type { createEditorDocumentRuntime } from "./createEditorDocumentRuntime.js";
import { getSelectedObjectRun } from "@/core/commands/selectedObjectRun.js";
import type { SelectedObjectRun } from "@/core/commands/selectedObjectRun.js";
import type { CapturedPlacement } from "@/core/commands/floatingReference.js";
import {
  buildSnapContext,
  type SnapContext,
} from "@/core/geometry/objectSnap.js";
import type { AnchorDragTarget, CaretBox } from "@/ui/editorUiTypes.js";
import { createSignal, onCleanup } from "solid-js";
import type { ChartElement } from "@/ooxml/word/nativeChartElements.js";
import { resolveChartStyle } from "@/ooxml/word/nativeChartPreviewStyle.js";
import {
  updateSelectedNativeChartProperties,
  type UpdateNativeChartPropertiesOptions,
} from "@/core/commands/nativeChartData.js";
import type { ChartInspectorState } from "@/ui/overlays/ChartFormatInspector.js";
import {
  chartElementsFor,
  resolveChartElementAt,
  stepChartElement,
} from "@/ui/app/chartElementSelection.js";
import type { DragPreviewStore } from "@/ui/canvas/dragPreview.js";
import type { InteractionCoordinator } from "@/app/controllers/interactionCoordinator.js";
import type { FloatingReanchorTarget } from "@/app/controllers/useEditorAnchorMarker.js";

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
  /** Opens the data editor for a double-clicked editable authored chart. */
  openNativeChartData?: () => void;
  /**
   * Editor-scoped transient preview store (Engine 3.0), shared by the
   * layout sync, the object operations and the canvas painters of this
   * editor instance. Absent keeps the shared module store.
   */
  dragPreviewStore?: DragPreviewStore;
  /**
   * Editor-scoped interaction ownership (Engine 3.1 §4), shared by every
   * gesture controller of this editor instance so incompatible gestures
   * cannot run simultaneously. Absent keeps session-local guards only.
   */
  interactionCoordinator?: InteractionCoordinator;
}

export type { AnchorDragTarget };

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
  const resolveSelectedFloatingSnapshot = (
    providedSnapshot?: NonNullable<
      ReturnType<typeof canvasSnapshotProvider.getCanvasLayoutSnapshot>
    >,
  ): {
    snapshot: NonNullable<
      ReturnType<typeof canvasSnapshotProvider.getCanvasLayoutSnapshot>
    >;
    selected: SelectedObjectRun;
    entry: {
      paragraphId: string;
      /** Story that owns the anchor; only "main" may be re-anchored. */
      zone: EditorEditingZone;
      pageIndex: number;
      left: number;
      top: number;
      width: number;
      height: number;
      rotation?: number;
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
    const snapshot =
      providedSnapshot ??
      (surface
        ? canvasSnapshotProvider.getCanvasLayoutSnapshot({
            surface,
            state,
            documentLayout: documentLayout(),
            zoomFactor: zoomFactor(),
          })
        : null);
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

    // Margin/column guides: main-story paragraph boxes on the page give the
    // text area extent and the distinct column starts/ends.
    const pageParagraphs = snapshot.paragraphs.filter(
      (paragraph): boolean =>
        paragraph.pageIndex === entry.pageIndex &&
        paragraph.zone === "main" &&
        !paragraph.tableCell,
    );
    const columnEdges = [
      ...new Set(
        pageParagraphs.flatMap((paragraph): number[] => [
          paragraph.left,
          paragraph.left + paragraph.width,
        ]),
      ),
    ];
    const contentLeft =
      pageParagraphs.length > 0
        ? Math.min(...pageParagraphs.map((paragraph) => paragraph.left))
        : undefined;
    const contentRight =
      pageParagraphs.length > 0
        ? Math.max(
            ...pageParagraphs.map(
              (paragraph) => paragraph.left + paragraph.width,
            ),
          )
        : undefined;

    return buildSnapContext(
      {
        left: page.left,
        top: page.top,
        width: page.width,
        height: page.height,
        bodyTop: page.bodyTop,
        bodyBottom: page.bodyBottom,
        contentLeft,
        contentRight,
        columnEdges,
      },
      {
        rect: {
          left: entry.left,
          top: entry.top,
          width: entry.width,
          height: entry.height,
        },
        rotationDeg: entry.rotation ?? 0,
      },
      others.map((other) => ({
        rect: {
          left: other.left,
          top: other.top,
          width: other.width,
          height: other.height,
        },
        rotationDeg: other.rotation ?? 0,
      })),
    );
  };

  /**
   * Resolves a cross-page drop target for a floating image drag (OT-04).
   * Builds a fresh snapshot after the drag, so the object's current painted
   * position and the target anchor share one coordinate space. The returned
   * offsets are page-space distances from the target anchor's reference
   * origins for the object's existing `positionH/V.relativeFrom`.
   */
  const captureFloatingReanchorTarget = (
    clientX: number,
    clientY: number,
    options: { allowSamePage?: boolean } = {},
  ): {
    position: EditorPosition;
    paragraphId: string;
    offsetX: number;
    offsetY: number;
    /** Painted frame at the moment the target was resolved (pre-move). */
    frame: { left: number; top: number; width: number; height: number };
    /** Destination paragraph box, surface-relative (Engine 3.0). */
    targetFrame: { left: number; top: number; width: number; height: number };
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
    const resolved = resolveSelectedFloatingSnapshot(snapshot);
    if (!resolved || !resolved.page) return null;
    const { entry, selected, page: sourcePage } = resolved;
    // Only main-story objects may cross pages. A header/footer anchor is owned
    // by the section story and repeats on every page, so its offsets are
    // measured from that story's reference origins; rebasing them onto a body
    // anchor would jump the object by the page-to-body distance.
    if (entry.zone !== "main") return null;

    // Snapshot coordinates are anchored at the surface origin; convert the
    // live client point into the same unzoomed local space.
    const zoom = zoomFactor() > 0 ? zoomFactor() : 1;
    const snapX =
      snapshot.surfaceRect.left + (clientX - snapshot.surfaceRect.left) / zoom;
    const snapY =
      snapshot.surfaceRect.top + (clientY - snapshot.surfaceRect.top) / zoom;
    const distance = (page: (typeof snapshot.pages)[number]): number => {
      const dx = Math.max(
        page.left - snapX,
        0,
        snapX - (page.left + page.width),
      );
      const dy = Math.max(
        page.top - snapY,
        0,
        snapY - (page.top + page.height),
      );
      return dx * dx + dy * dy;
    };
    const contains = (page: (typeof snapshot.pages)[number]): boolean =>
      snapX >= page.left &&
      snapX <= page.left + page.width &&
      snapY >= page.top &&
      snapY <= page.top + page.height;
    const targetPage =
      snapshot.pages.find(contains) ??
      [...snapshot.pages].sort((a, b) => distance(a) - distance(b))[0];
    if (
      !targetPage ||
      (!options.allowSamePage && targetPage.index === sourcePage.index)
    ) {
      return null;
    }

    const candidates = snapshot.paragraphs.filter(
      (paragraph): boolean =>
        paragraph.pageIndex === targetPage.index &&
        paragraph.zone === "main" &&
        !paragraph.tableCell,
    );
    if (candidates.length === 0) return null;
    const centerY = (paragraph: (typeof candidates)[number]): number =>
      paragraph.top + paragraph.height / 2;
    const target =
      candidates.find(
        (paragraph): boolean =>
          snapY >= paragraph.top && snapY <= paragraph.top + paragraph.height,
      ) ??
      candidates.reduce((best, paragraph): typeof best =>
        Math.abs(centerY(paragraph) - snapY) < Math.abs(centerY(best) - snapY)
          ? paragraph
          : best,
      );
    if (!target || target.paragraphId === entry.paragraphId) return null;

    const floating =
      selected.run.kind === "image"
        ? selected.run.image.floating
        : selected.run.kind === "textBox"
          ? selected.run.textBox.floating
          : undefined;
    const hRelativeFrom = floating?.positionH?.relativeFrom ?? "column";
    const vRelativeFrom = floating?.positionV?.relativeFrom ?? "paragraph";
    const firstLine = target.lines[0];
    const lineTop = firstLine?.top ?? target.top;
    const anchorLeft = firstLine?.slots[0]?.left ?? target.left;
    const hOrigin =
      hRelativeFrom === "page"
        ? targetPage.left
        : hRelativeFrom === "character"
          ? anchorLeft
          : target.left;
    const vOrigin =
      vRelativeFrom === "page"
        ? targetPage.top
        : vRelativeFrom === "margin"
          ? targetPage.bodyTop
          : vRelativeFrom === "line"
            ? lineTop
            : target.top;

    return {
      position: paragraphOffsetToPosition(target.paragraph, 0),
      paragraphId: target.paragraphId,
      offsetX: entry.left - hOrigin,
      offsetY: entry.top - vOrigin,
      frame: {
        left: entry.left,
        top: entry.top,
        width: entry.width,
        height: entry.height,
      },
      // Engine 3.0 destination highlight box, surface-relative like every
      // other overlay box (snapshot coords minus the surface origin).
      targetFrame: {
        left: target.left - snapshot.surfaceRect.left,
        top: lineTop - snapshot.surfaceRect.top,
        width: target.width,
        height: firstLine?.height ?? target.height,
      },
    };
  };

  /**
   * Bounded (two-pass) settle for a reanchored floating object. Moving the run
   * between paragraphs changes the anchor's text flow, which can shift the
   * target paragraph and therefore the resolved frame. Correcting the offsets
   * against the frame captured at gesture start keeps the drawing visually
   * still; if the layout is still unstable after two passes the last placement
   * stands (deterministic, bounded, never an infinite retry).
   */
  const settleFloatingPlacement = (desired: {
    left: number;
    top: number;
  }): void => {
    for (let pass = 0; pass < 2; pass += 1) {
      const resolved = resolveSelectedFloatingSnapshot();
      if (!resolved) return;
      const dx = desired.left - resolved.entry.left;
      const dy = desired.top - resolved.entry.top;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
      const run = resolved.selected.run;
      const floating =
        run.kind === "image"
          ? run.image.floating
          : run.kind === "textBox"
            ? run.textBox.floating
            : undefined;
      const offsetX = floating?.positionH?.offset;
      const offsetY = floating?.positionV?.offset;
      if (offsetX === undefined || offsetY === undefined) return;
      const nextX = offsetX / EMU_PER_PX + dx;
      const nextY = offsetY / EMU_PER_PX + dy;
      const settled =
        run.kind === "image"
          ? setSelectedFloatingImageOffset(state, nextX, nextY)
          : setSelectedFloatingTextBoxOffset(state, nextX, nextY);
      if (settled === state) return;
      applyState(settled);
    }
  };

  // Engine 3.0: destination paragraph published during an anchor drag so
  // the editor can paint it while the pointer is still down.
  const [anchorDragTarget, setAnchorDragTarget] =
    createSignal<AnchorDragTarget | null>(null);
  // Engine 3.1 (§17): distinguishes dragging-over-invalid from idle.
  const [anchorDragActive, setAnchorDragActive] = createSignal(false);

  const anchorMarkerDrag = createEditorAnchorMarkerDrag({
    state: (): EditorState => state,
    cloneState,
    applyState,
    updateHistoryState,
    onDragTargetChange: (target: FloatingReanchorTarget | null): void => {
      setAnchorDragTarget(
        target
          ? {
              paragraphId: target.paragraphId,
              frame: target.targetFrame ?? null,
            }
          : null,
      );
    },
    onDragActiveChange: (active: boolean): void => {
      setAnchorDragActive(active);
    },
    getFloatingReanchorTarget: (clientX, clientY) =>
      captureFloatingReanchorTarget(clientX, clientY, { allowSamePage: true }),
    captureFloatingFrame: (): { left: number; top: number } | null => {
      const resolved = resolveSelectedFloatingSnapshot();
      return resolved
        ? { left: resolved.entry.left, top: resolved.entry.top }
        : null;
    },
    settleFloatingPlacement,
    isReadOnly,
    focusInput,
    logger,
    interactionCoordinator: deps.interactionCoordinator,
  });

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

  const chartSnapshot = () => {
    const surface = surfaceRef();
    return surface
      ? canvasSnapshotProvider.getCanvasLayoutSnapshot({
          surface,
          state,
          documentLayout: documentLayout(),
          zoomFactor: zoomFactor(),
        })
      : null;
  };
  const selectedChartBox = () => {
    // Track the same layout/caret lifecycle as the other overlay accessors.
    caretBox();
    const selected = getResizableNativeChart(state);
    if (!selected || selected.run.kind !== "opaque" || deps.isReadOnly())
      return null;
    const snapshot = chartSnapshot();
    if (!snapshot) return null;
    const entry = resolvePlacedInstance(
      (snapshot.inlineCharts ?? []).filter(
        (o) =>
          o.paragraphId === selected.paragraph.id &&
          o.startOffset === selected.offset,
      ),
      { pageIndex: deps.caretHint()?.pageIndex },
    );
    if (!entry) return null;
    const preview = deps.dragPreviewStore?.for(
      entry.paragraphId,
      entry.startOffset,
    );
    const bounds = entry.bounds;
    const width = preview?.frame?.width ?? bounds.width;
    const height = preview?.frame?.height ?? bounds.height;
    return {
      paragraphId: entry.paragraphId,
      startOffset: entry.startOffset,
      left:
        bounds.left -
        snapshot.surfaceRect.left +
        (bounds.width - width) / 2 +
        (preview?.dx ?? 0),
      top:
        bounds.top -
        snapshot.surfaceRect.top +
        (bounds.height - height) / 2 +
        (preview?.dy ?? 0),
      width,
      height,
    };
  };
  const selectedAuthoredChartBox = (): {
    paragraphId: string;
    startOffset: number;
    left: number;
    top: number;
    width: number;
    height: number;
  } | null => {
    caretBox();
    if (deps.isReadOnly() || (state.activeZone ?? "main") !== "main")
      return null;
    const selected = getResizableNativeChart(state);
    if (!selected || selected.run.kind !== "nativeChart") return null;
    const snapshot = chartSnapshot();
    if (!snapshot) return null;
    const hint = deps.caretHint();
    const floating = Boolean(selected.run.nativeChart.floating);
    const entry = resolvePlacedInstance(
      (floating
        ? snapshot.floatingCharts
        : (snapshot.inlineCharts ?? [])
      )?.filter(
        (object) =>
          object.paragraphId === selected.paragraph.id &&
          object.startOffset === selected.offset &&
          object.endOffset === selected.offset + 1,
      ) ?? [],
      hint && hint.paragraphId === selected.paragraph.id
        ? {
            pageIndex: hint.pageIndex,
            columnIndex: hint.columnIndex,
            tableCellKey: hint.tableCellKey,
            top: hint.top,
          }
        : undefined,
    );
    if (!entry) return null;
    // Move and resize gestures preview live: the frame and handles follow
    // the pointer (centre-anchored delta, like the opaque chart box above)
    // while canonical state stays at the gesture origin until release.
    const preview = deps.dragPreviewStore?.for(
      entry.paragraphId,
      entry.startOffset,
    );
    const width = preview?.frame?.width ?? entry.bounds.width;
    const height = preview?.frame?.height ?? entry.bounds.height;
    return {
      paragraphId: entry.paragraphId,
      startOffset: entry.startOffset,
      left:
        entry.bounds.left -
        snapshot.surfaceRect.left +
        (entry.bounds.width - width) / 2 +
        (preview?.dx ?? 0),
      top:
        entry.bounds.top -
        snapshot.surfaceRect.top +
        (entry.bounds.height - height) / 2 +
        (preview?.dy ?? 0),
      width,
      height,
    };
  };
  const selectedSmartArtBox = ():
    | (NonNullable<ReturnType<typeof selectedAuthoredChartBox>> & {
        sourceBacked: boolean;
      })
    | null => {
    caretBox();
    if (deps.isReadOnly() || (state.activeZone ?? "main") !== "main")
      return null;
    const authored = getSelectedAuthoredSmartArt(state);
    const selected = authored ?? getSelectedSourceBackedSmartArt(state);
    const sourceBacked = !authored;
    const snapshot = chartSnapshot();
    if (!selected || !snapshot) return null;
    const hint = deps.caretHint();
    const entry = resolvePlacedInstance(
      (snapshot.inlineSmartArts ?? []).filter(
        (o) =>
          o.paragraphId === selected.paragraph.id &&
          o.startOffset === selected.offset &&
          o.endOffset === selected.offset + 1,
      ),
      hint && hint.paragraphId === selected.paragraph.id
        ? {
            pageIndex: hint.pageIndex,
            columnIndex: hint.columnIndex,
            tableCellKey: hint.tableCellKey,
            top: hint.top,
          }
        : undefined,
    );
    if (!entry) return null;
    const preview = sourceBacked
      ? undefined
      : deps.dragPreviewStore?.for(entry.paragraphId, entry.startOffset);
    const width = preview?.frame?.width ?? entry.bounds.width;
    const height = preview?.frame?.height ?? entry.bounds.height;
    return {
      paragraphId: entry.paragraphId,
      startOffset: entry.startOffset,
      sourceBacked: sourceBacked,
      left:
        entry.bounds.left -
        snapshot.surfaceRect.left +
        (entry.bounds.width - width) / 2 +
        (preview?.dx ?? 0),
      top:
        entry.bounds.top -
        snapshot.surfaceRect.top +
        (entry.bounds.height - height) / 2 +
        (preview?.dy ?? 0),
      width,
      height,
    };
  };
  // The resize overlay captures pointer events after object selection, so its
  // body must hit-test the same diagram scene rather than falling through to
  // chart handlers or interpreting unscaled CSS coordinates as local pixels.
  const selectSmartArtNodeAtOverlay = (
    event: PointerEvent & { currentTarget: HTMLElement },
  ): void => {
    const selected = getSelectedAuthoredSmartArt(state);
    const box = selectedSmartArtBox();
    if (selected?.run.kind !== "nativeSmartArt" || !box || deps.isReadOnly())
      return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const local = {
      x: ((event.clientX - rect.left) * box.width) / rect.width,
      y: ((event.clientY - rect.top) * box.height) / rect.height,
    };
    const scene = layoutNativeSmartArt(
      selected.run.nativeSmartArt.model,
      box.width,
      box.height,
    );
    const hit = hitTestSmartArtNode(scene, local);
    applyState(selectSmartArtNode(state, hit?.id));
    focusInput();
  };
  // OX-021 T: transient chart element selection (never serialized). The
  // first click selects the chart object; a later click on the already
  // selected chart selects the element under the pointer; Escape walks back.
  const [chartElementId, setChartElementId] = createSignal<string | null>(null);
  let chartWasSelectedAtPress = false;
  const authoredChartElements = (): {
    box: NonNullable<ReturnType<typeof selectedAuthoredChartBox>>;
    elements: ChartElement[];
  } | null => {
    const selected = getResizableNativeChart(state);
    if (!selected || selected.run.kind !== "nativeChart") return null;
    const box = selectedAuthoredChartBox();
    if (!box) return null;
    const chart = selected.run.nativeChart;
    return {
      box,
      elements: chartElementsFor(
        chart.model,
        chart.width,
        chart.height,
        state.document.design?.themeData,
      ),
    };
  };
  const selectedChartElementBox = (): {
    left: number;
    top: number;
    width: number;
    height: number;
  } | null => {
    const id = chartElementId();
    if (!id) return null;
    const resolved = authoredChartElements();
    const element = resolved?.elements.find((e) => e.id === id);
    if (!resolved || !element) return null;
    return {
      left: resolved.box.left + element.bounds.x,
      top: resolved.box.top + element.bounds.y,
      width: element.bounds.width,
      height: element.bounds.height,
    };
  };
  const chartInspector = (): ChartInspectorState | null => {
    const id = chartElementId();
    const resolved = id ? authoredChartElements() : null;
    const element = resolved?.elements.find((e) => e.id === id);
    const selected = getResizableNativeChart(state);
    if (!resolved || !element || selected?.run.kind !== "nativeChart") {
      return null;
    }
    const model = selected.run.nativeChart.model;
    const series =
      element.series === undefined
        ? undefined
        : model.series.find((s) => s.index === element.series);
    const position = series ? model.series.indexOf(series) : -1;
    const style = resolveChartStyle(state.document.design?.themeData, model);
    return {
      left: resolved.box.left + resolved.box.width + 12,
      // Clear of the floating layout-options button at the chart corner.
      top: resolved.box.top + 40,
      role: element.role,
      ...(series ? { series: series.index } : {}),
      ...(series?.name ? { seriesName: series.name } : {}),
      ...(position >= 0 ? { seriesColor: style.seriesColors[position] } : {}),
      model,
    };
  };
  const updateChartProperties = (
    options: UpdateNativeChartPropertiesOptions,
  ): void => {
    applyTransactionalState((current) =>
      updateSelectedNativeChartProperties(current, options),
    );
  };
  const capturePress = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    chartWasSelectedAtPress = Boolean(selectedAuthoredChartBox());
  };
  const captureEscape = (event: KeyboardEvent): void => {
    // Node selection is view-only. Give keyboard users the same node walk
    // without hijacking arrow keys in the toolbar's text/number inputs.
    const target = event.target instanceof HTMLElement ? event.target : null;
    const editingField =
      target?.closest("input,textarea,select,[contenteditable=true]") &&
      target?.getAttribute("data-testid") !== "editor-input";
    if (!editingField && !deps.isReadOnly()) {
      const editable = getSelectedEditableSmartArt(state);
      const selected = editable?.selected;
      const current = getSelectedSmartArtNodeId(state);
      if (editable && selected) {
        if (current && event.key === "Escape") {
          applyState(selectSmartArtNode(state, undefined));
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        const enter = !current && event.altKey && event.key === "ArrowDown";
        const step =
          current && !event.altKey && !event.ctrlKey && !event.metaKey
            ? event.key === "ArrowRight" || event.key === "ArrowDown"
              ? 1
              : event.key === "ArrowLeft" || event.key === "ArrowUp"
                ? -1
                : 0
            : 0;
        if (enter || step) {
          const next = stepSelectedSmartArtNode(state, step === -1 ? -1 : 1);
          if (next.smartArtNodeSelection) {
            applyState(next);
            event.preventDefault();
            event.stopPropagation();
            return;
          }
        }
      }
    }

    if (event.key === "Escape" && chartElementId()) {
      setChartElementId(null);
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    // Keyboard alternative to clicking: Alt+ArrowDown enters the element
    // walk from a selected chart; arrows then step through the elements.
    const current = chartElementId();
    const enter = !current && event.altKey && event.key === "ArrowDown";
    const step =
      current && !event.altKey && !event.ctrlKey && !event.metaKey
        ? event.key === "ArrowRight" || event.key === "ArrowDown"
          ? 1
          : event.key === "ArrowLeft" || event.key === "ArrowUp"
            ? -1
            : 0
        : 0;
    if (!enter && !step) return;
    const resolved = authoredChartElements();
    if (!resolved) return;
    const next = stepChartElement(resolved.elements, current, step || 1);
    if (!next) return;
    setChartElementId(next.id);
    event.preventDefault();
    event.stopPropagation();
  };
  if (typeof document !== "undefined") {
    document.addEventListener("pointerdown", capturePress, true);
    document.addEventListener("keydown", captureEscape, true);
    onCleanup((): void => {
      document.removeEventListener("pointerdown", capturePress, true);
      document.removeEventListener("keydown", captureEscape, true);
    });
  }
  const updateChartElementSelection = (event: PointerEvent): void => {
    const resolved = chartWasSelectedAtPress ? authoredChartElements() : null;
    const surface = surfaceRef();
    if (!resolved || !surface) {
      setChartElementId(null);
      return;
    }
    const rect = surface.getBoundingClientRect();
    const zoom = zoomFactor() > 0 ? zoomFactor() : 1;
    const localX = (event.clientX - rect.left) / zoom - resolved.box.left;
    const localY = (event.clientY - rect.top) / zoom - resolved.box.top;
    const hit = resolveChartElementAt(resolved.elements, localX, localY);
    setChartElementId(hit ? hit.id : null);
  };
  const selectedFloatingChartBox = () => {
    caretBox();
    if (deps.isReadOnly() || (state.activeZone ?? "main") !== "main")
      return null;
    const selected = getSelectedObjectRun(
      state,
      (run) =>
        run.kind === "opaque" &&
        run.opaque.objectKind === "chart" &&
        run.opaque.placement === "anchor",
    );
    if (!selected) return null;
    const snapshot = chartSnapshot();
    if (!snapshot) return null;
    const entry = resolvePlacedInstance(
      (snapshot.floatingCharts ?? []).filter(
        (object) =>
          object.paragraphId === selected.paragraph.id &&
          object.startOffset === selected.offset,
      ),
      { pageIndex: deps.caretHint()?.pageIndex },
    );
    if (!entry) return null;
    const preview = deps.dragPreviewStore?.for(
      entry.paragraphId,
      entry.startOffset,
    );
    return {
      left: entry.bounds.left - snapshot.surfaceRect.left + (preview?.dx ?? 0),
      top: entry.bounds.top - snapshot.surfaceRect.top + (preview?.dy ?? 0),
      width: entry.bounds.width,
      height: entry.bounds.height,
    };
  };
  const chartResize = createResizeSession(
    createNativeChartResizeAdapter((_state, paragraphId) => {
      const width =
        chartSnapshot()?.paragraphsById.get(paragraphId)?.[0]?.width;
      return Math.min(4096, width ?? 4096);
    }),
    {
      state,
      applyState,
      updateHistoryState,
      cloneState,
      focusInput,
      logger,
      zoomFactor,
      dragPreviewStore: deps.dragPreviewStore,
      interactionCoordinator: deps.interactionCoordinator,
    },
  );
  const startChartResize = (
    direction: ResizeHandleDirection,
    event: PointerEvent,
  ): void => {
    const box = selectedChartBox() ?? selectedAuthoredChartBox();
    if (!box || deps.isReadOnly()) return;
    event.preventDefault();
    event.stopPropagation();
    chartResize.start(
      box.paragraphId,
      box.startOffset,
      direction,
      event,
      cloneState(state),
      {
        center: { x: box.left + box.width / 2, y: box.top + box.height / 2 },
        width: box.width,
        height: box.height,
        rotationDeg: 0,
      },
    );
  };

  const smartArtResize = createResizeSession(
    createNativeSmartArtResizeAdapter((_state, paragraphId) =>
      Math.min(
        4096,
        chartSnapshot()?.paragraphsById.get(paragraphId)?.[0]?.width ?? 4096,
      ),
    ),
    {
      state,
      applyState,
      updateHistoryState,
      cloneState,
      focusInput,
      logger,
      zoomFactor,
      dragPreviewStore: deps.dragPreviewStore,
      interactionCoordinator: deps.interactionCoordinator,
    },
  );
  const startSmartArtResize = (
    direction: ResizeHandleDirection,
    event: PointerEvent,
  ): void => {
    const box = selectedSmartArtBox();
    if (
      !box ||
      box.sourceBacked ||
      deps.isReadOnly() ||
      !getSelectedAuthoredSmartArt(state)
    )
      return;
    event.preventDefault();
    event.stopPropagation();
    smartArtResize.start(
      box.paragraphId,
      box.startOffset,
      direction,
      event,
      cloneState(state),
      {
        center: { x: box.left + box.width / 2, y: box.top + box.height / 2 },
        width: box.width,
        height: box.height,
        rotationDeg: 0,
      },
    );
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
    getFloatingReanchorTarget: captureFloatingReanchorTarget,
    settleFloatingPlacement,
    viewportRef: (): HTMLElement | null => viewportRef() ?? null,
    dragPreviewStore: deps.dragPreviewStore,
    interactionCoordinator: deps.interactionCoordinator,
  });

  // OX-021 E4c3b: press-and-move for a selected floating native chart.
  // Commits the E4c3a source-backed anchor move through the same history
  // transaction path as the other object gestures.
  const chartMoveOps = createFloatingChartMove({
    state: (): EditorState => state,
    cloneState,
    applyState,
    updateHistoryState,
    dragPreviewStore: deps.dragPreviewStore,
    zoomFactor,
    interactionCoordinator: deps.interactionCoordinator,
    isReadOnly,
    focusInput,
    logger,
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
    getFloatingSnapContext: captureSelectedFloatingSnapContext,
    getFloatingReanchorTarget: captureFloatingReanchorTarget,
    settleFloatingPlacement,
    dragPreviewStore: deps.dragPreviewStore,
    interactionCoordinator: deps.interactionCoordinator,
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
    textBoxOps,
    chartMoveOps,
    styleController,
    formatPainter,
    getForcePlainTextPaste,
    setForcePlainTextPaste,
    clipboardActions: deps.clipboardActions,
    insertImageFromFile,
    openEquationDialog: deps.openEquationDialog,
    openNativeChartData: deps.openNativeChartData,
    proofing: deps.proofing,
    onEditorContextMenuAtPoint: deps.onEditorContextMenuAtPoint,
    interactionCoordinator: deps.interactionCoordinator,
  });

  // Engine 3.1 (§10/§18): disposal must terminate every gesture session.
  // Sessions own window listeners, DOM pointer capture, a cursor claim
  // and the coordinator lease; without this funnel a mid-gesture dispose
  // leaks all of them past the editor's lifetime (the two-editor browser
  // test disposing mid-rotate caught the stranded cursor rule). Stop is
  // teardown-only: it never writes canonical state or history.
  onCleanup((): void => {
    chartResize.stop();
    smartArtResize.stop();
    chartMoveOps.cancelFloatingChartMove();
    imageOps.stopImageDrag();
    imageOps.stopImageResize();
    imageOps.stopImageRotate();
    imageOps.stopImageCrop();
    textBoxOps?.stopTextBoxResize();
    textBoxOps?.stopTextBoxRotate();
    textBoxOps?.stopTextBoxBodyDrag();
    anchorMarkerDrag.cancelAnchorMarkerDrag();
    wiring.tableResize.stop();
    wiring.tableCornerResize.stop();
    wiring.tableDrag.stop();
    wiring.textDrag.stopDrag();
    wiring.surfaceEvents.stopDragging();
  });

  const onEditorPointerDown = (event: PointerEvent): void => {
    // Preserve the current selection on right-click so the user can copy/cut
    // from the selected text via the context menu.
    if (event.button !== 0) {
      return;
    }
    styleController.clearPendingCaretTextStyle();
    updateChartElementSelection(event);
    event.preventDefault();
    focusInput();
  };

  return {
    selectedImageRun,
    selectedTextBoxRun,
    selectedChartBox,
    selectedAuthoredChartBox,
    selectedChartElementBox,
    chartInspector,
    updateChartProperties,
    selectedFloatingChartBox,
    startChartResize,
    selectedSmartArtBox,
    startSmartArtResize,
    selectSmartArtNodeAtOverlay,
    anchorMarkerDrag,
    anchorDragTarget,
    anchorDragActive,
    layoutOptionsOverlay,
    fr,
    resolveSurfaceHitAtPoint,
    resolvePositionAtSurfacePoint,
    tableOps,
    imageOps,
    textBoxOps,
    chartMoveOps,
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
