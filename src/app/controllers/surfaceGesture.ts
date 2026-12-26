import {
  findParagraphLocation,
  findParagraphTableLocation,
  getActiveSectionIndex,
  type EditorPosition,
} from "@/core/model.js";
import { setSelection } from "@/core/commands/selection.js";
import type { SurfaceHit } from "@/ui/canvas/CanvasHitTestService.js";
import { createPointerGesture } from "./pointerGesture.js";
import {
  scheduleAnimationFrame,
  cancelScheduledAnimationFrame,
} from "./animationFrame.js";
import type { UseEditorSurfaceEventsProps } from "./surfaceEventTypes.js";
import { resolveSurfaceSelection } from "./surfaceSelection.js";
/**
 * A finger is far less precise than a mouse, and a touch that lands on the same
 * spot still wanders by several pixels. Every "did the pointer stay put?" test
 * therefore uses a wider tolerance for touch than for mouse/pen.
 */
const TOUCH_SLOP_PX = 20;

/**
 * How long a finger must rest without moving before the gesture is read as a
 * long-press (select the word) rather than as a scroll.
 */
const LONG_PRESS_MS = 500;

/** A touch that lifts within this window, without wandering, counts as a tap. */
const TAP_MAX_DURATION_MS = 500;

export const isTouch = (event: PointerEvent): boolean =>
  event.pointerType === "touch";

/** Distance tolerance for "the pointer did not move", widened for fingers. */
export const slopFor = (event: PointerEvent, mouseSlop: number): number =>
  isTouch(event) ? TOUCH_SLOP_PX : mouseSlop;

type GestureDeps = Pick<
  UseEditorSurfaceEventsProps,
  | "state"
  | "applyState"
  | "resolveSurfaceHitAtPoint"
  | "onSelectionFinalized"
  | "focusInputAfterPointerSelection"
  | "logger"
>;
interface SurfaceGesture {
  startDrag(pointerId: number, anchor: EditorPosition): void;
  startTouch(
    event: PointerEvent,
    hit: SurfaceHit | null,
    clickDetail: number,
    startedAt: number,
  ): void;
  stop(): void;
}
export function createSurfaceGesture(
  deps: GestureDeps,
  onTap: (
    hit: SurfaceHit | null,
    clickDetail: number,
    event: PointerEvent,
  ) => void,
  onLongPress: (
    hit: SurfaceHit | null,
    x: number,
    y: number,
  ) => EditorPosition | null,
): SurfaceGesture {
  const pointer = createPointerGesture();
  let dragAnchor: EditorPosition | null = null;
  let dragFrameHandle: number | null = null;
  let dragPendingPoint: { clientX: number; clientY: number } | null = null;
  /**
   * A touch that has landed but is not yet committed to being a tap, a scroll
   * or a long-press. Mouse gestures never populate this: they dispatch straight
   * from pointerdown, exactly as they did before pointer events.
   */
  let pendingTouch: {
    clientX: number;
    clientY: number;
    startedAt: number;
    hit: SurfaceHit | null;
    clickDetail: number;
    longPressHandle: ReturnType<typeof setTimeout> | null;
    /** Set once the long-press fired and the word under the finger is selected. */
    longPressFired: boolean;
  } | null = null;

  const logSelection = (label: string): void => {
    const state = deps.state();
    const sel = state.selection;
    const secIdx = getActiveSectionIndex(state);
    const anchorLocInfo = findParagraphTableLocation(
      state.document,
      sel.anchor.paragraphId,
      secIdx,
    );
    const focusLocInfo = findParagraphTableLocation(
      state.document,
      sel.focus.paragraphId,
      secIdx,
    );
    const anchorLoc = anchorLocInfo
      ? `b${anchorLocInfo.blockIndex}r${anchorLocInfo.rowIndex}c${anchorLocInfo.cellIndex}`
      : "";
    const focusLoc = focusLocInfo
      ? `b${focusLocInfo.blockIndex}r${focusLocInfo.rowIndex}c${focusLocInfo.cellIndex}`
      : "";
    deps.logger.debug(
      `${label} ${sel.anchor.paragraphId}[${sel.anchor.offset}]→${sel.focus.paragraphId}[${sel.focus.offset}] [${anchorLoc}→${focusLoc}]`,
    );
  };

  const cancelPendingTouch = (): void => {
    if (pendingTouch?.longPressHandle) {
      clearTimeout(pendingTouch.longPressHandle);
    }
    pendingTouch = null;
  };

  const stopDragging = (): void => {
    dragAnchor = null;
    dragPendingPoint = null;
    pointer.release();
    cancelPendingTouch();
    if (dragFrameHandle !== null) {
      cancelScheduledAnimationFrame(dragFrameHandle);
      dragFrameHandle = null;
    }
    window.removeEventListener("pointermove", handleWindowPointerMove);
    window.removeEventListener("pointerup", handleWindowPointerUp);
    window.removeEventListener("pointercancel", handleWindowPointerCancel);
  };

  /**
   * The browser fires `pointercancel` when it takes the gesture over for its own
   * scrolling. Any selection already applied stays: a long-press that selected a
   * word keeps that word selected even if the extend-drag is cut short.
   */
  const startTrackingPointer = (pointerId: number): void => {
    pointer.claim({ pointerId });
    window.addEventListener("pointermove", handleWindowPointerMove);
    window.addEventListener("pointerup", handleWindowPointerUp);
    window.addEventListener("pointercancel", handleWindowPointerCancel);
  };

  const processDragFrame = (): void => {
    dragFrameHandle = null;
    if (!dragAnchor) return;
    const pendingPoint = dragPendingPoint;
    dragPendingPoint = null;
    if (!pendingPoint) {
      return;
    }
    const hit = deps.resolveSurfaceHitAtPoint(
      pendingPoint.clientX,
      pendingPoint.clientY,
      { forDrag: true },
    );
    if (!hit?.resolvedFromParagraph) {
      return;
    }

    const state = deps.state();
    // The editable paragraph stream is per section, so a selection cannot span
    // a section break: hold the focus where it is until the pointer returns.
    const anchorSection = findParagraphLocation(
      state.document,
      dragAnchor.paragraphId,
    )?.sectionIndex;
    const hitSection = findParagraphLocation(
      state.document,
      hit.paragraphId,
    )?.sectionIndex;
    if (anchorSection !== hitSection) {
      return;
    }
    const next = setSelection(state, {
      anchor: dragAnchor,
      focus: hit.position,
    });
    deps.applyState(
      resolveSurfaceSelection(state, hit.zone, next, hit.position),
    );
    logSelection("selection:drag");
  };

  /** Applies a coalesced move that has not had its frame yet. */
  const flushPendingDragFrame = (): void => {
    if (!dragPendingPoint) return;
    if (dragFrameHandle !== null) {
      cancelScheduledAnimationFrame(dragFrameHandle);
      dragFrameHandle = null;
    }
    processDragFrame();
  };

  const handleWindowPointerMove = (event: PointerEvent): void => {
    if (!pointer.owns(event)) {
      return;
    }

    // A finger that wanders before the long-press fires is scrolling, not
    // selecting. Drop the pending tap and let the browser have the gesture.
    if (pendingTouch && !pendingTouch.longPressFired) {
      const moved = Math.hypot(
        event.clientX - pendingTouch.clientX,
        event.clientY - pendingTouch.clientY,
      );
      if (moved > TOUCH_SLOP_PX) {
        stopDragging();
      }
      return;
    }

    if (!dragAnchor) return;
    dragPendingPoint = { clientX: event.clientX, clientY: event.clientY };
    if (dragFrameHandle === null) {
      dragFrameHandle = scheduleAnimationFrame(processDragFrame);
    }
  };

  const handleWindowPointerUp = (event: PointerEvent): void => {
    if (!pointer.owns(event)) {
      return;
    }

    // A touch that lifts before the long-press fired, without wandering, is a
    // tap: only now do we know it was not a scroll, so dispatch it here.
    if (pendingTouch && !pendingTouch.longPressFired) {
      const touch = pendingTouch;
      const moved = Math.hypot(
        event.clientX - touch.clientX,
        event.clientY - touch.clientY,
      );
      const isTap =
        moved <= TOUCH_SLOP_PX &&
        Date.now() - touch.startedAt <= TAP_MAX_DURATION_MS;
      stopDragging();
      if (isTap) {
        onTap(touch.hit, touch.clickDetail, event);
        deps.onSelectionFinalized?.();
      }
      return;
    }

    // Moves are coalesced into an animation frame, and `stopDragging` cancels
    // any frame still pending. A drag that ends in the same frame as its last
    // move would otherwise lose that move entirely, leaving the selection short
    // of where the pointer was released.
    flushPendingDragFrame();
    logSelection("selection:end");
    stopDragging();
    deps.onSelectionFinalized?.();
    deps.focusInputAfterPointerSelection();
  };

  const handleWindowPointerCancel = (event: PointerEvent): void => {
    if (!pointer.owns(event)) {
      return;
    }
    // The browser claimed the gesture (it is scrolling). Whatever selection was
    // already applied stands; we simply stop tracking.
    stopDragging();
  };

  const beginTouchLongPress = (): void => {
    const touch = pendingTouch;
    if (!touch) return;
    touch.longPressHandle = null;
    touch.longPressFired = true;
    dragAnchor = onLongPress(touch.hit, touch.clientX, touch.clientY);
  };
  return {
    startDrag(pointerId, anchor): void {
      dragAnchor = anchor;
      startTrackingPointer(pointerId);
    },
    startTouch(event, hit, clickDetail, startedAt): void {
      cancelPendingTouch();
      pendingTouch = {
        clientX: event.clientX,
        clientY: event.clientY,
        startedAt,
        hit,
        clickDetail,
        longPressHandle: setTimeout(beginTouchLongPress, LONG_PRESS_MS),
        longPressFired: false,
      };
      startTrackingPointer(event.pointerId);
    },
    stop: stopDragging,
  };
}
