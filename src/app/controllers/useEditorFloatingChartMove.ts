/**
 * Floating native chart movement gesture (OX-021 E4c3b).
 *
 * The E4c3a command stages a source-backed anchor move: only the explicit
 * `wp:positionH/wp:positionV/wp:posOffset` text nodes change, the run XML and
 * the chart/workbook parts stay immutable, and the export layer re-derives
 * the plan from the original package. This gesture is the missing
 * interaction half of that transaction.
 *
 * Pressing a qualified floating chart starts the gesture (the press has
 * already selected its replacement character). Moves record only the total
 * page-space delta in the editor-scoped preview store, so the painted chart,
 * the selection outline and the hit test follow the pointer while canonical
 * state — and therefore history — is untouched. Pointerup commits exactly
 * once through `moveSelectedNativeChart` and records one history entry.
 * Escape, pointercancel and a lost capture cancel without touching the
 * document: the object never moved, so a cancel is a no-op by construction.
 *
 * Deliberately out of scope: cross-page reanchoring (that changes the owner
 * paragraph, not the geometry), snapping against other objects, autoscroll
 * and rotation. Same-owner geometry movement is the E4c3a contract.
 */
import type { EditorState } from "@/core/model.js";
import { getDocumentParagraphs } from "@/core/model.js";
import { moveSelectedNativeChart } from "@/core/commands/nativeChartAnchor.js";
import {
  moveSelectedAuthoredFloatingNativeChart,
  resolveAuthoredFloatingChartMoveTarget,
} from "@/core/commands/nativeChartPlacement.js";
import type { NativeChartAnchorPlacement } from "@/core/model.js";
import { readNativeChartAnchor } from "@/ooxml/word/nativeChartAnchor.js";
import type { EditorLogger } from "@/utils/logger.js";
import {
  appendEditorHistoryEntry,
  type EditorHistoryState,
} from "@/ui/editorHistory.js";
import {
  onLostPointerCapture,
  tryReleasePointerCapture,
  trySetPointerCapture,
} from "./pointerGesture.js";
import {
  acquireInteractionCursor,
  type InteractionCursorHandle,
} from "./interactionCursor.js";
import type { InteractionCoordinator } from "./interactionCoordinator.js";
import type { DragPreviewStore } from "@/ui/canvas/dragPreview.js";

/** Minimum pointer travel (screen px) before a press becomes a drag. */
const DRAG_THRESHOLD_PX = 4;

export interface FloatingChartMoveDeps {
  state: () => EditorState;
  cloneState: (state: EditorState) => EditorState;
  applyState: (next: EditorState) => void;
  updateHistoryState: (
    updater: (current: EditorHistoryState) => EditorHistoryState,
  ) => void;
  /** Editor-scoped transient preview store (Engine 3.0). */
  dragPreviewStore?: DragPreviewStore;
  /** Visual zoom factor `z`; pointer deltas are divided by it. */
  zoomFactor?: () => number;
  /** Editor-scoped interaction ownership (Engine 3.1 §4). */
  interactionCoordinator?: InteractionCoordinator;
  isReadOnly: () => boolean;
  focusInput: () => void;
  logger: EditorLogger;
}

export function createFloatingChartMove(deps: FloatingChartMoveDeps): {
  startFloatingChartMove: (
    paragraphId: string,
    startOffset: number,
    event: PointerEvent & { currentTarget: HTMLElement },
  ) => void;
  cancelFloatingChartMove: () => void;
  isMoving: () => boolean;
} {
  let pointerId: number | null = null;
  let captureElement: HTMLElement | null = null;
  let unsubscribeLostCapture: (() => void) | null = null;
  let releaseInteraction: (() => void) | null = null;
  let cursor: InteractionCursorHandle | null = null;
  let detachWindowListeners: () => void = (): void => undefined;
  /** Gesture bookkeeping; null while no move is armed. */
  let move: {
    initialState: EditorState;
    paragraphId: string;
    startOffset: number;
    /** Source-backed anchor origin at gesture start (page px). */
    origin: NativeChartAnchorPlacement | null;
    /** Authored floating chart offsets at gesture start (CSS px). */
    authoredOrigin: { x: number; y: number } | null;
    kind: "source" | "authored";
    startClientX: number;
    startClientY: number;
    moved: boolean;
  } | null = null;

  const release = (): void => {
    detachWindowListeners();
    detachWindowListeners = (): void => undefined;
    releaseInteraction?.();
    releaseInteraction = null;
    unsubscribeLostCapture?.();
    unsubscribeLostCapture = null;
    cursor?.release();
    cursor = null;
    pointerId = null;
    captureElement = null;
    move = null;
  };

  const cancelFloatingChartMove = (): void => {
    // Canonical state was never written: clearing the preview restores the
    // snapshot originals recorded by the layout sync.
    deps.dragPreviewStore?.set(null);
    if (captureElement && pointerId !== null) {
      tryReleasePointerCapture(captureElement, pointerId);
    }
    release();
  };

  const handleWindowPointerCancel = (event: PointerEvent): void => {
    if (pointerId === null || event.pointerId !== pointerId) return;
    cancelFloatingChartMove();
  };

  const handleWindowKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== "Escape" || pointerId === null) return;
    event.preventDefault();
    cancelFloatingChartMove();
  };

  // A window blur with the button still down strands the gesture: no
  // pointerup will arrive for the captured pointer on this window.
  const handleWindowBlur = (): void => {
    if (pointerId === null) return;
    cancelFloatingChartMove();
  };

  const handleWindowPointerMove = (event: PointerEvent): void => {
    if (pointerId === null || event.pointerId !== pointerId) return;
    const gesture = move;
    if (!gesture) return;
    event.preventDefault();
    const zoom =
      deps.zoomFactor && deps.zoomFactor() > 0 ? deps.zoomFactor() : 1;
    const dx = (event.clientX - gesture.startClientX) / zoom;
    const dy = (event.clientY - gesture.startClientY) / zoom;
    if (!gesture.moved && Math.abs(dx) + Math.abs(dy) < DRAG_THRESHOLD_PX)
      return;
    gesture.moved = true;
    deps.dragPreviewStore?.set({
      paragraphId: gesture.paragraphId,
      startOffset: gesture.startOffset,
      dx,
      dy,
    });
  };

  const handleWindowPointerUp = (event: PointerEvent): void => {
    if (pointerId === null || event.pointerId !== pointerId) return;
    const gesture = move;
    if (captureElement) {
      tryReleasePointerCapture(captureElement, event.pointerId);
    }
    release();
    if (!gesture || !gesture.moved) {
      deps.dragPreviewStore?.set(null);
      deps.focusInput();
      return;
    }
    // Commit order mirrors the floating image drag: clear the preview before
    // the one committing write, so the rebuilt snapshot never double-applies.
    const zoom =
      deps.zoomFactor && deps.zoomFactor() > 0 ? deps.zoomFactor() : 1;
    const dx = (event.clientX - gesture.startClientX) / zoom;
    const dy = (event.clientY - gesture.startClientY) / zoom;
    deps.dragPreviewStore?.set(null);
    const nextX =
      gesture.kind === "source"
        ? gesture.origin!.x + dx
        : gesture.authoredOrigin!.x + dx;
    const nextY =
      gesture.kind === "source"
        ? gesture.origin!.y + dy
        : gesture.authoredOrigin!.y + dy;
    const next =
      gesture.kind === "source"
        ? moveSelectedNativeChart(gesture.initialState, nextX, nextY)
        : moveSelectedAuthoredFloatingNativeChart(
            gesture.initialState,
            nextX,
            nextY,
          );
    if (next === gesture.initialState) {
      deps.logger.info(
        `chart move:reject ${gesture.paragraphId}@${gesture.startOffset}`,
      );
      deps.focusInput();
      return;
    }
    deps.applyState(next);
    deps.updateHistoryState((history) => ({
      ...history,
      undoStack: appendEditorHistoryEntry(
        history.undoStack,
        deps.cloneState(gesture.initialState),
      ),
      redoStack: [],
    }));
    deps.logger.info(
      `chart move:done ${gesture.paragraphId}@${gesture.startOffset} -> (${Math.round(nextX)}, ${Math.round(nextY)})`,
    );
    deps.focusInput();
  };

  const startFloatingChartMove = (
    paragraphId: string,
    startOffset: number,
    event: PointerEvent & { currentTarget: HTMLElement },
  ): void => {
    if (deps.isReadOnly() || event.button !== 0 || pointerId !== null) return;
    // Engine 3.1 §4: claim the single gesture slot; a competing gesture
    // (object drag/resize in flight) rejects this start invisibly.
    if (deps.interactionCoordinator) {
      releaseInteraction = deps.interactionCoordinator.acquire("object-drag");
      if (!releaseInteraction) return;
    }
    const current = deps.state();
    const target = resolveMoveTarget(current, paragraphId, startOffset);
    if (!target) {
      releaseInteraction?.();
      releaseInteraction = null;
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    pointerId = event.pointerId;
    captureElement = event.currentTarget;
    move = {
      initialState: deps.cloneState(current),
      paragraphId,
      startOffset,
      origin: target.kind === "source" ? target.origin : null,
      authoredOrigin: target.kind === "authored" ? target.origin : null,
      kind: target.kind,
      startClientX: event.clientX,
      startClientY: event.clientY,
      moved: false,
    };
    if (captureElement) {
      trySetPointerCapture(captureElement, event.pointerId);
      unsubscribeLostCapture = onLostPointerCapture(
        captureElement,
        (lostEvent): void => {
          if (pointerId === null || lostEvent.pointerId !== pointerId) return;
          cancelFloatingChartMove();
        },
      );
    }
    cursor = acquireInteractionCursor("grabbing");
    window.addEventListener("pointercancel", handleWindowPointerCancel);
    window.addEventListener("keydown", handleWindowKeyDown);
    window.addEventListener("blur", handleWindowBlur);
    window.addEventListener("pointermove", handleWindowPointerMove);
    window.addEventListener("pointerup", handleWindowPointerUp);
    detachWindowListeners = (): void => {
      window.removeEventListener("pointercancel", handleWindowPointerCancel);
      window.removeEventListener("keydown", handleWindowKeyDown);
      window.removeEventListener("blur", handleWindowBlur);
      window.removeEventListener("pointermove", handleWindowPointerMove);
      window.removeEventListener("pointerup", handleWindowPointerUp);
    };
  };

  return {
    startFloatingChartMove,
    cancelFloatingChartMove,
    isMoving: (): boolean => pointerId !== null,
  };
}

/**
 * Resolve the anchored chart run directly from its paragraph, so the gesture
 * never depends on the press having already committed a selection.
 */
function resolveMoveTarget(
  state: EditorState,
  paragraphId: string,
  startOffset: number,
):
  | { kind: "source"; origin: NativeChartAnchorPlacement }
  | { kind: "authored"; origin: { x: number; y: number } }
  | null {
  const paragraph = getDocumentParagraphs(state.document).find(
    (p) => p.id === paragraphId,
  );
  if (!paragraph) return null;
  let offset = 0;
  for (const run of paragraph.runs) {
    if (run.text.length === 1 && offset === startOffset) {
      if (
        run.kind === "opaque" &&
        run.opaque.objectKind === "chart" &&
        run.opaque.placement === "anchor"
      ) {
        const origin = readNativeChartAnchor(run.opaque);
        return origin ? { kind: "source", origin } : null;
      }
      if (run.kind === "nativeChart" && run.nativeChart.floating) {
        const target = resolveAuthoredFloatingChartMoveTarget(
          state,
          paragraphId,
          startOffset,
        );
        return target ? { kind: "authored", origin: target.origin } : null;
      }
    }
    offset += run.text.length;
  }
  return null;
}
