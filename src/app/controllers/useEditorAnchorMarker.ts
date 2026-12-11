/**
 * Drag-to-reanchor affordance for a floating object's anchor marker (OT-04).
 *
 * Dragging the marker changes the paragraph that owns the drawing while
 * keeping the painted frame where it is: the drop target paragraph is resolved
 * under the pointer and the offsets are rebased from that anchor's reference
 * origins. This is deliberately separate from dragging the object body — that
 * gesture moves geometry and only reanchors when the drop crosses pages.
 *
 * Locked anchors (`wp:anchor@locked`) and non-main stories are rejected by the
 * core commands, so a gesture that is not legal leaves the state (and the
 * history) untouched.
 */
import type { EditorPosition, EditorState } from "@/core/model.js";
import { getSelectedImageRun } from "@/core/commands/image.js";
import { reanchorSelectedFloatingImage } from "@/core/commands/image.js";
import { reanchorSelectedFloatingTextBox } from "@/core/commands/textBox.js";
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

export interface FloatingReanchorTarget {
  position: EditorPosition;
  paragraphId: string;
  offsetX: number;
  offsetY: number;
  frame?: { left: number; top: number; width: number; height: number };
  /**
   * Destination paragraph box in surface-relative coordinates (Engine 3.0),
   * for painting the drop-target highlight during an anchor drag.
   */
  targetFrame?: { left: number; top: number; width: number; height: number };
}

export interface AnchorMarkerDragDeps {
  state: () => EditorState;
  cloneState: (state: EditorState) => EditorState;
  applyState: (next: EditorState) => void;
  updateHistoryState: (
    updater: (current: EditorHistoryState) => EditorHistoryState,
  ) => void;
  /** Resolves the anchor target under the pointer; null when not legal. */
  getFloatingReanchorTarget: (
    clientX: number,
    clientY: number,
  ) => FloatingReanchorTarget | null;
  /** Painted frame at gesture start, in snapshot space. */
  captureFloatingFrame?: () => { left: number; top: number } | null;
  /**
   * Bounded settle pass: the run moved between paragraphs, so the anchor's
   * reflow can shift the target paragraph. Corrects the offsets against the
   * captured frame (at most two passes) before the gesture ends.
   */
  settleFloatingPlacement?: (desired: { left: number; top: number }) => void;
  /**
   * Engine 3.0 destination feedback: invoked with the paragraph under the
   * pointer while dragging (null when no legal target is under it), and
   * with null when the gesture ends. Lets the editor paint the destination
   * paragraph instead of resolving the drop blind on pointerup.
   */
  onDragTargetChange?: (target: FloatingReanchorTarget | null) => void;
  /**
   * Engine 3.1 (§17): drag lifecycle edge so the view can distinguish
   * "dragging over an invalid destination" from "not dragging" (the
   * target signal alone is null in both states).
   */
  onDragActiveChange?: (active: boolean) => void;
  /**
   * Editor-scoped interaction ownership (Engine 3.1 §4). When present the
   * drag must acquire the single gesture slot; rejection is a no-op.
   */
  interactionCoordinator?: InteractionCoordinator;
  isReadOnly: () => boolean;
  focusInput: () => void;
  logger: EditorLogger;
}

export function createEditorAnchorMarkerDrag(deps: AnchorMarkerDragDeps): {
  startAnchorMarkerDrag: (event: PointerEvent) => void;
  handleAnchorMarkerPointerMove: (event: PointerEvent) => void;
  handleAnchorMarkerPointerUp: (event: PointerEvent) => void;
  cancelAnchorMarkerDrag: () => void;
  isDragging: () => boolean;
} {
  let pointerId: number | null = null;
  let initialState: EditorState | null = null;
  let startFrame: { left: number; top: number } | null = null;
  let captureElement: HTMLElement | null = null;
  let unsubscribeLostCapture: (() => void) | null = null;
  let cursor: InteractionCursorHandle | null = null;
  /** Last notified destination paragraph, to avoid signal churn per move. */
  let notifiedTargetParagraphId: string | null = null;
  /** Coordinator lease for the active drag; released in `release`. */
  let releaseInteraction: (() => void) | null = null;
  /**
   * §17 invalid-destination cursor claim: stacked above the drag's
   * `grabbing` claim while no legal target is under the pointer, released
   * as soon as a valid target appears (innermost claim wins).
   */
  let invalidCursor: InteractionCursorHandle | null = null;

  const notifyTarget = (target: FloatingReanchorTarget | null): void => {
    // §17: validity transitions drive the not-allowed cursor claim even
    // when the paragraph id does not change (invalid → invalid moves).
    if (target === null) {
      invalidCursor ??= acquireInteractionCursor("not-allowed");
    } else if (invalidCursor) {
      invalidCursor.release();
      invalidCursor = null;
    }
    const paragraphId = target?.paragraphId ?? null;
    if (paragraphId === notifiedTargetParagraphId) return;
    notifiedTargetParagraphId = paragraphId;
    deps.onDragTargetChange?.(target);
  };

  /** Detaches the per-gesture window listeners registered at drag start. */
  let detachWindowListeners: () => void = (): void => undefined;

  const release = (): void => {
    detachWindowListeners();
    detachWindowListeners = (): void => undefined;
    releaseInteraction?.();
    releaseInteraction = null;
    invalidCursor?.release();
    invalidCursor = null;
    deps.onDragActiveChange?.(false);
    pointerId = null;
    initialState = null;
    startFrame = null;
    unsubscribeLostCapture?.();
    unsubscribeLostCapture = null;
    cursor?.release();
    cursor = null;
    notifiedTargetParagraphId = null;
    deps.onDragTargetChange?.(null);
  };

  const cancelAnchorMarkerDrag = (): void => {
    if (captureElement && pointerId !== null) {
      tryReleasePointerCapture(captureElement, pointerId);
    }
    captureElement = null;
    release();
  };

  // Engine 3.1: the anchor drag previously had no pointercancel path — a
  // browser-takeover cancellation stranded the gesture (cursor claim and
  // destination highlight stuck, later starts rejected). Cancellation now
  // respects pointer ownership like every other gesture controller, and
  // Escape cancels the same way (the object never moves during this
  // gesture, so cancelling is always a document no-op).
  const handleWindowPointerCancel = (event: PointerEvent): void => {
    if (pointerId === null || event.pointerId !== pointerId) return;
    cancelAnchorMarkerDrag();
  };

  const handleWindowKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== "Escape" || pointerId === null) return;
    event.preventDefault();
    cancelAnchorMarkerDrag();
  };

  const startAnchorMarkerDrag = (event: PointerEvent): void => {
    if (deps.isReadOnly() || event.button !== 0 || pointerId !== null) return;
    event.preventDefault();
    event.stopPropagation();
    // Engine 3.1 §4: claim the single gesture slot; a competing gesture
    // (object drag/resize in flight) rejects this start invisibly.
    if (deps.interactionCoordinator) {
      releaseInteraction =
        deps.interactionCoordinator.acquire("object-reanchor");
      if (!releaseInteraction) {
        return;
      }
    }
    pointerId = event.pointerId;
    initialState = deps.cloneState(deps.state());
    startFrame = deps.captureFloatingFrame?.() ?? null;
    captureElement = event.currentTarget as HTMLElement | null;
    // Engine 3.0: explicit capture lifecycle — capture here, release on
    // every terminal path, and treat a revoked capture as cancellation
    // (the object never moves during this gesture, so cancel is a no-op
    // for document state by construction).
    if (captureElement) {
      trySetPointerCapture(captureElement, event.pointerId);
      unsubscribeLostCapture = onLostPointerCapture(
        captureElement,
        (lostEvent): void => {
          if (pointerId === null || lostEvent.pointerId !== pointerId) return;
          cancelAnchorMarkerDrag();
        },
      );
    }
    cursor = acquireInteractionCursor("grabbing");
    deps.onDragActiveChange?.(true);
    window.addEventListener("pointercancel", handleWindowPointerCancel);
    window.addEventListener("keydown", handleWindowKeyDown);
    detachWindowListeners = (): void => {
      window.removeEventListener("pointercancel", handleWindowPointerCancel);
      window.removeEventListener("keydown", handleWindowKeyDown);
    };
  };

  const handleAnchorMarkerPointerMove = (event: PointerEvent): void => {
    if (pointerId === null || event.pointerId !== pointerId) return;
    event.preventDefault();
    // Engine 3.0 destination feedback: resolve the paragraph under the
    // pointer on every move and publish changes so the editor can paint
    // the destination. The object itself still stays put until the drop.
    notifyTarget(deps.getFloatingReanchorTarget(event.clientX, event.clientY));
  };

  const handleAnchorMarkerPointerUp = (event: PointerEvent): void => {
    if (pointerId === null || event.pointerId !== pointerId) return;
    const captured = initialState;
    const desired = startFrame;
    if (captureElement) {
      tryReleasePointerCapture(captureElement, event.pointerId);
    }
    captureElement = null;
    release();
    const target = deps.getFloatingReanchorTarget(event.clientX, event.clientY);
    if (!target) {
      deps.focusInput();
      return;
    }
    const current = deps.state();
    const selectedImage = getSelectedImageRun(current);
    const next = selectedImage
      ? reanchorSelectedFloatingImage(
          current,
          target.position,
          target.offsetX,
          target.offsetY,
        )
      : reanchorSelectedFloatingTextBox(
          current,
          target.position,
          target.offsetX,
          target.offsetY,
        );
    if (next === current || !captured) {
      deps.focusInput();
      return;
    }
    deps.applyState(next);
    if (desired) deps.settleFloatingPlacement?.(desired);
    deps.updateHistoryState((history) => ({
      ...history,
      undoStack: appendEditorHistoryEntry(history.undoStack, captured),
      redoStack: [],
    }));
    deps.logger.info(
      `anchor marker:reanchor -> ${target.paragraphId}:${target.position.runId}[${target.position.offset}]`,
    );
    deps.focusInput();
  };

  return {
    startAnchorMarkerDrag,
    handleAnchorMarkerPointerMove,
    handleAnchorMarkerPointerUp,
    cancelAnchorMarkerDrag,
    isDragging: (): boolean => pointerId !== null,
  };
}
