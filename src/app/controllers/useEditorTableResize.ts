import { createSignal } from "solid-js";
import { createPointerGesture } from "./pointerGesture.js";
import type { Accessor } from "solid-js";
import type { EditorLayoutDocument, EditorState } from "@/core/model.js";
import { buildTableCellLayout } from "@/core/tableLayout.js";
import { resolveEraserPair, selectEraserPair } from "@/core/commands/table.js";
import type { CanvasLayoutSnapshotProvider } from "@/ui/canvas/canvasLayoutSnapshotProvider.js";
import type {
  TableResizeOps,
  TableResizeState,
} from "./tableResize/tableResizeTypes.js";
import { findTableResizeHoverInfo } from "./tableResize/tableResizeHitTest.js";
import {
  resolveRowHeightsPx,
  resolveColumnWidthsPt,
  resolveMinRowHeightPx,
  resolveMinColumnWidthsPx,
} from "./tableResize/tableResizeConstraints.js";
import {
  applyRowResize,
  applyColumnResize,
} from "./tableResize/tableResizeApply.js";
import { parseSizeToPt } from "./tableResize/tableResizeUnits.js";
import {
  getGuideBounds,
  clearResizeCursorClasses,
  setHoverCursorClass,
  setActiveCursorClass,
} from "./tableResize/tableResizeDom.js";
import {
  cancelScheduledAnimationFrame,
  scheduleAnimationFrame,
} from "./animationFrame.js";
import type { InteractionCoordinator } from "./interactionCoordinator.js";

export { type TableResizeOps } from "./tableResize/tableResizeTypes.js";

const DRAG_THRESHOLD_PX = 2;

export function createEditorTableResize(deps: {
  state: () => EditorState;
  applyTransactionalState: (
    producer: (current: EditorState) => EditorState,
  ) => void;
  surfaceRef: () => HTMLElement | undefined;
  viewportRef: () => HTMLElement | undefined;
  documentLayout: Accessor<EditorLayoutDocument>;
  canvasSnapshotProvider: CanvasLayoutSnapshotProvider;
  /** Visual zoom factor `z`; resize pointer deltas are divided by it. */
  zoomFactor?: () => number;
  /** Eraser mode: when active a border click merges instead of resizing. */
  eraser?: {
    active: () => boolean;
    merge: (state: EditorState) => EditorState;
  };
  /**
   * Editor-scoped interaction ownership (Engine 3.1 §4); when present the
   * resize must acquire the single gesture slot before arming.
   */
  interactionCoordinator?: InteractionCoordinator;
}): TableResizeOps {
  const [resizing, setResizing] = createSignal<TableResizeState | null>(null);
  let hoverFrameHandle: number | null = null;
  let hoverPendingPoint: { clientX: number; clientY: number } | null = null;
  let resizeFrameHandle: number | null = null;
  let resizePendingPoint: { clientX: number; clientY: number } | null = null;
  const cursorOwner = {};

  const processHoverFrame = (): void => {
    hoverFrameHandle = null;
    const point = hoverPendingPoint;
    hoverPendingPoint = null;
    if (!point || resizing()) return;

    const surface = deps.surfaceRef();
    if (!surface) {
      clearResizeCursorClasses();
      return;
    }

    const info = findTableResizeHoverInfo(
      point,
      surface,
      deps.state(),
      deps.documentLayout(),
      deps.canvasSnapshotProvider,
      deps.zoomFactor?.(),
    );
    if (!info) {
      clearResizeCursorClasses();
      return;
    }

    setHoverCursorClass(
      info.side === "left" || info.side === "right",
      cursorOwner,
    );
  };

  const gesture = createPointerGesture();
  /** Coordinator lease for the active resize; released in `stop`. */
  let releaseInteraction: (() => void) | null = null;

  const handlePointerMove = (event: PointerEvent): void => {
    if (!gesture.owns(event)) return;
    if (resizing()) return;
    hoverPendingPoint = { clientX: event.clientX, clientY: event.clientY };
    if (hoverFrameHandle === null) {
      hoverFrameHandle = scheduleAnimationFrame(processHoverFrame);
    }
  };

  const handlePointerDown = (event: PointerEvent): boolean => {
    hoverPendingPoint = null;
    if (hoverFrameHandle !== null) {
      cancelScheduledAnimationFrame(hoverFrameHandle);
      hoverFrameHandle = null;
    }
    clearResizeCursorClasses();

    const surface = deps.surfaceRef();
    if (!surface) return false;

    const info = findTableResizeHoverInfo(
      event,
      surface,
      deps.state(),
      deps.documentLayout(),
      deps.canvasSnapshotProvider,
      deps.zoomFactor?.(),
    );
    if (!info) return false;

    if (deps.eraser?.active()) {
      const pair = resolveEraserPair(
        info.tableNode,
        { rowIndex: info.rowIndex, cellIndex: info.cellIndex },
        info.side,
      );
      if (pair) {
        deps.applyTransactionalState((current): EditorState => {
          const selected = selectEraserPair(current, info.tableNode, pair);
          return selected === current ? current : deps.eraser!.merge(selected);
        });
      }
      event.preventDefault();
      event.stopPropagation();
      return true;
    }

    const state = deps.state();
    const tableLayout = buildTableCellLayout(info.tableNode);
    const isCol = info.side === "left" || info.side === "right";

    if (isCol) {
      const isLeftTableEdge =
        info.side === "left" && info.layoutEntry.visualColumnIndex === 0;
      const visualColumnIndex = isLeftTableEdge
        ? 0
        : info.side === "left"
          ? info.layoutEntry.visualColumnIndex - 1
          : info.layoutEntry.visualColumnIndex + info.layoutEntry.colSpan - 1;

      if (visualColumnIndex < 0) return false;

      const initialPos =
        info.side === "left" ? info.rect.left : info.rect.right;
      const { widthsPt, maxColumnIndex } = resolveColumnWidthsPt(
        info.tableNode,
        tableLayout,
        info.tableGeometry,
      );
      const minColumnWidthsPx = resolveMinColumnWidthsPx(
        state,
        info.tableNode,
        tableLayout,
        info.tableGeometry,
      );

      // Engine 3.1 §4: acquire before arming; rejection mutates nothing.
      if (deps.interactionCoordinator) {
        releaseInteraction =
          deps.interactionCoordinator.acquire("table-resize");
        if (!releaseInteraction) {
          return false;
        }
      }

      setResizing({
        type: "column",
        tableId: info.tableId,
        index: visualColumnIndex,
        initialPos,
        currentPos: initialPos,
        columnWidthsPt: widthsPt,
        maxColumnIndex,
        minColumnWidthsPx,
        resizeFromLeftEdge: isLeftTableEdge,
        initialTableIndentLeftPt:
          parseSizeToPt(info.tableNode.style?.indentLeft) ?? 0,
        guideBounds: getGuideBounds(deps.viewportRef),
      });

      setActiveCursorClass(true, cursorOwner);
      gesture.claim(event);
      window.addEventListener("pointermove", handleWindowMouseMove);
      window.addEventListener("pointerup", handleWindowMouseUp);
      window.addEventListener("pointercancel", handleWindowMouseUp);
      event.preventDefault();
      event.stopPropagation();
      return true;
    }

    const rowHeightsPx = resolveRowHeightsPx(
      info.tableNode,
      tableLayout,
      info.tableGeometry,
    );
    const targetRowIndex =
      info.side === "top"
        ? info.layoutEntry.visualRowIndex - 1
        : info.layoutEntry.visualRowIndex + info.layoutEntry.rowSpan - 1;

    if (targetRowIndex < 0 || targetRowIndex >= rowHeightsPx.length) {
      return false;
    }

    const initialPos = info.side === "top" ? info.rect.top : info.rect.bottom;
    const minRowHeightPx = resolveMinRowHeightPx(
      info.tableNode,
      tableLayout,
      info.tableGeometry,
      targetRowIndex,
    );

    if (deps.interactionCoordinator) {
      releaseInteraction = deps.interactionCoordinator.acquire("table-resize");
      if (!releaseInteraction) {
        return false;
      }
    }

    setResizing({
      type: "row",
      tableId: info.tableId,
      index: targetRowIndex,
      initialPos,
      currentPos: initialPos,
      initialRowHeightPx: rowHeightsPx[targetRowIndex],
      minRowHeightPx,
      guideBounds: getGuideBounds(deps.viewportRef),
    });

    setActiveCursorClass(false, cursorOwner);
    gesture.claim(event);
    window.addEventListener("pointermove", handleWindowMouseMove);
    window.addEventListener("pointerup", handleWindowMouseUp);
    window.addEventListener("pointercancel", handleWindowMouseUp);
    event.preventDefault();
    event.stopPropagation();
    return true;
  };

  const handleWindowMouseMove = (event: PointerEvent): void => {
    if (!gesture.owns(event)) return;
    if (!resizing()) return;
    resizePendingPoint = { clientX: event.clientX, clientY: event.clientY };
    if (resizeFrameHandle === null) {
      resizeFrameHandle = scheduleAnimationFrame(processResizeFrame);
    }
  };

  const processResizeFrame = (): void => {
    resizeFrameHandle = null;
    const point = resizePendingPoint;
    resizePendingPoint = null;
    const currentResizing = resizing();
    if (!point || !currentResizing) return;
    setResizing({
      ...currentResizing,
      currentPos:
        currentResizing.type === "column" ? point.clientX : point.clientY,
      guideBounds: getGuideBounds(deps.viewportRef),
    });
  };

  const stop = (): void => {
    hoverPendingPoint = null;
    resizePendingPoint = null;
    if (hoverFrameHandle !== null) {
      cancelScheduledAnimationFrame(hoverFrameHandle);
      hoverFrameHandle = null;
    }
    if (resizeFrameHandle !== null) {
      cancelScheduledAnimationFrame(resizeFrameHandle);
      resizeFrameHandle = null;
    }
    setResizing(null);
    clearResizeCursorClasses(cursorOwner);
    releaseInteraction?.();
    releaseInteraction = null;
    gesture.release();
    window.removeEventListener("pointermove", handleWindowMouseMove);
    window.removeEventListener("pointerup", handleWindowMouseUp);
    window.removeEventListener("pointercancel", handleWindowMouseUp);
  };

  const handleWindowMouseUp = (event: PointerEvent): void => {
    if (!gesture.owns(event)) return;
    const currentResizing = resizing();
    if (!currentResizing) return;

    const z = deps.zoomFactor?.() ?? 1;
    const delta =
      ((currentResizing.type === "column" ? event.clientX : event.clientY) -
        currentResizing.initialPos) /
      z;

    if (Math.abs(delta) >= DRAG_THRESHOLD_PX) {
      deps.applyTransactionalState((current): EditorState => {
        if (currentResizing.type === "row") {
          return applyRowResize(current, currentResizing, delta);
        }
        return applyColumnResize(current, currentResizing, delta);
      });
    }

    stop();
  };

  return {
    resizing,
    handlePointerMove,
    handlePointerDown,
    stop,
  };
}
