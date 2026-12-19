import {
  getParagraphs,
  paragraphOffsetToPosition,
  type EditorState,
} from "@/core/model.js";
import {
  createObjectGestureSession,
  type ObjectGestureSession,
} from "@/core/geometry/objectGesture.js";
import type { ObjectFrame } from "@/core/geometry/objectTransform.js";
import { cursorForHandle, resizeFrame } from "@/core/geometry/objectResize.js";
import {
  snapResizeDelta,
  type SnapContext,
} from "@/core/geometry/objectSnap.js";
import {
  createPointerGesture,
  onLostPointerCapture,
  tryReleasePointerCapture,
  trySetPointerCapture,
} from "./pointerGesture.js";
import {
  acquireInteractionCursor,
  type InteractionCursorHandle,
} from "./interactionCursor.js";
import type { InteractionCoordinator } from "./interactionCoordinator.js";
import {
  MIN_RESIZE_SIZE_PX,
  type ResizeHandleDirection,
} from "@/ui/resizeGeometry.js";
import {
  appendEditorHistoryEntry,
  type EditorHistoryState,
} from "@/ui/editorHistory.js";
import type { EditorLogger } from "@/utils/logger.js";
import {
  defaultDragPreviewStore,
  type DragPreviewStore,
} from "@/ui/canvas/dragPreview.js";

export interface ResizeSessionSelection {
  width: number;
  height: number;
}

/** Total size change since the gesture captured its starting frame. */
export interface ResizeSessionDelta {
  width: number;
  height: number;
}

/**
 * Object-type-specific behaviour for a resize session. Images and text boxes
 * differ only in how the selected object's size is read and how a new size is
 * committed; the pointer/lifecycle machinery is shared.
 */
export interface ResizeSessionAdapter {
  /** Read the selected object's current size, or `null` to abort the session. */
  getSelected: (state: EditorState) => ResizeSessionSelection | null;
  /**
   * Commit a new size for the dragged handle. `centerShift` is the page-space
   * center displacement the rotation-aware solver needs to keep the opposite
   * handle fixed; callers that store offsets convert it themselves. `delta` is
   * the total change since pointer-down, which is what the offset conversion
   * must use because the command re-applies an absolute size on every move.
   */
  applyResize: (
    state: EditorState,
    width: number,
    height: number,
    direction: ResizeHandleDirection,
    centerShift: { x: number; y: number } | undefined,
    delta: ResizeSessionDelta,
  ) => EditorState;
  /** Optional source-backed gate for candidate dimensions before preview. */
  canPreviewResize?: (
    state: EditorState,
    width: number,
    height: number,
  ) => boolean;
  /** Current rotation (degrees) of the selected object; `0` when absent. */
  getRotation?: (state: EditorState) => number;
  /** Maximum width (px) the object may grow to in its paragraph context. */
  getMaxWidth: (state: EditorState, paragraphId: string) => number;
  /** Short label used in diagnostic logs (e.g. "image", "text box"). */
  label: string;
}

export interface ResizeSessionDeps {
  state: EditorState;
  applyState: (next: EditorState) => void;
  updateHistoryState: (
    updater: (current: EditorHistoryState) => EditorHistoryState,
  ) => void;
  cloneState: (source: EditorState) => EditorState;
  focusInput: () => void;
  logger: EditorLogger;
  /** Visual zoom factor `z`; pointer deltas (screen px) are divided by it. */
  zoomFactor?: () => number;
  /** Guide candidates for resize snapping; absent disables snapping. */
  getSnapContext?: () => SnapContext | null;
  /**
   * Editor-scoped transient preview store (Engine 3.0). Defaults to the
   * shared module store for non-editor callers.
   */
  dragPreviewStore?: DragPreviewStore;
  /**
   * Editor-scoped interaction ownership (Engine 3.1 §4). When present, the
   * session must acquire the editor's single gesture slot before starting;
   * rejection leaves state, preview, capture and history untouched.
   */
  interactionCoordinator?: InteractionCoordinator;
}

interface ActiveResize {
  paragraphId: string;
  paragraphOffset: number;
  handleDirection: ResizeHandleDirection;
  startClientX: number;
  startClientY: number;
  startWidth: number;
  startHeight: number;
  /** Rotation captured at pointer-down, in degrees. */
  rotationDeg: number;
  /** Page-space frame at pointer-down, when the caller supplied one. */
  startFrame: ObjectFrame | null;
  /** Guide candidates captured at pointer-down. */
  snapContext: SnapContext | null;
  initialState: EditorState;
  /** Latest solved size/center, committed once on pointerup under preview. */
  lastWidth: number;
  lastHeight: number;
  lastCenter: { x: number; y: number };
  /** Stable element holding DOM pointer capture for the whole gesture. */
  captureElement: HTMLElement | null;
  /** Unsubscribe for the `lostpointercapture` listener, when bound. */
  unsubscribeLostCapture: (() => void) | null;
  /** Owned cursor claim for the gesture; released deterministically. */
  cursor: InteractionCursorHandle | null;
  /** Set on the first terminal path so `lostpointercapture` cannot re-cancel. */
  terminated: boolean;
  /** Owning pointer id; also the capture key released on teardown. */
  pointerId: number;
  /** Coordinator lease for this gesture; released in `stop`. */
  releaseInteraction: (() => void) | null;
}

/** Local frame template: the solver only needs size/angle, not page position. */
function localFrame(
  width: number,
  height: number,
  rotationDeg: number,
): ObjectFrame {
  return { center: { x: 0, y: 0 }, width, height, rotationDeg };
}

/**
 * Drives a handle-based resize: it tracks the pointer, resolves the next size
 * via {@link resolveResizedDimensions}, re-applies the resize from the captured
 * dimensions each move (so EMU rounding never accumulates), and snapshots the
 * pre-resize state onto the undo stack on release.
 *
 * Termination goes through the shared gesture lifecycle: pointerup commits (no
 * history entry when nothing moved), while `pointercancel`, Escape and window
 * blur restore the pre-resize state without touching the undo stack.
 */
export function createResizeSession(
  adapter: ResizeSessionAdapter,
  deps: ResizeSessionDeps,
): {
  start: (
    paragraphId: string,
    paragraphOffset: number,
    handleDirection: ResizeHandleDirection,
    event: PointerEvent,
    initialState: EditorState,
    startFrame?: ObjectFrame,
  ) => void;
  stop: () => void;
} {
  let active: ActiveResize | null = null;

  const selectionForObject = (
    state: EditorState,
    paragraphId: string,
    paragraphOffset: number,
  ): EditorState["selection"] | null => {
    const paragraph = getParagraphs(state).find(
      (p): boolean => p.id === paragraphId,
    );
    if (!paragraph) {
      return null;
    }
    return {
      anchor: paragraphOffsetToPosition(paragraph, paragraphOffset),
      focus: paragraphOffsetToPosition(paragraph, paragraphOffset + 1),
    };
  };

  const withSelection = (
    state: EditorState,
    selection: EditorState["selection"],
  ): EditorState => ({
    ...state,
    selection: {
      anchor: { ...selection.anchor },
      focus: { ...selection.focus },
    },
  });

  const pointer = createPointerGesture();
  const lifecycle: ObjectGestureSession = createObjectGestureSession();
  const previewStore: DragPreviewStore =
    deps.dragPreviewStore ?? defaultDragPreviewStore();

  const handlePointerMove = (event: PointerEvent): void => {
    if (!pointer.owns(event)) return;
    const resize = active;
    if (!resize) {
      return;
    }

    const z = deps.zoomFactor?.() ?? 1;
    let deltaPage = {
      x: (event.clientX - resize.startClientX) / z,
      y: (event.clientY - resize.startClientY) / z,
    };
    // Resize snapping: align the moving handle to page/margin/column/object
    // guides. Alt bypasses; Shift preserve-aspect resizes skip it so the two
    // modifiers never fight. Rotated frames are ignored by the helper.
    if (
      !event.altKey &&
      !event.shiftKey &&
      resize.startFrame &&
      resize.snapContext
    ) {
      const snapped = snapResizeDelta(
        resize.startFrame,
        resize.handleDirection,
        deltaPage,
        resize.snapContext.targets,
        6 / z,
      );
      deltaPage = { x: snapped.x, y: snapped.y };
    }
    const maxWidth = adapter.getMaxWidth(deps.state, resize.paragraphId);
    // Rotation-aware solve: the page-space delta is projected into the
    // object's local axes and the center shifts so the opposite handle stays
    // fixed even when the frame is rotated.
    const nextFrame = resizeFrame(
      localFrame(resize.startWidth, resize.startHeight, resize.rotationDeg),
      {
        handle: resize.handleDirection,
        deltaPage,
        preserveAspectRatio: event.shiftKey,
        minWidth: MIN_RESIZE_SIZE_PX,
        minHeight: MIN_RESIZE_SIZE_PX,
        maxWidth,
      },
    );
    const { width, height } = nextFrame;

    const selection = selectionForObject(
      deps.state,
      resize.paragraphId,
      resize.paragraphOffset,
    );
    if (!selection) {
      deps.logger.warn(`${adapter.label} resize:missing paragraph`, {
        paragraphId: resize.paragraphId,
        paragraphOffset: resize.paragraphOffset,
      });
      return;
    }

    if (
      adapter.canPreviewResize &&
      !adapter.canPreviewResize(
        withSelection(deps.state, selection),
        width,
        height,
      )
    ) {
      return;
    }
    resize.lastWidth = width;
    resize.lastHeight = height;
    resize.lastCenter = nextFrame.center;
    if (resize.startFrame) {
      const centerX = resize.startFrame.center.x + nextFrame.center.x;
      const centerY = resize.startFrame.center.y + nextFrame.center.y;
      // dx/dy carry the page-space center shift: space-invariant, so the
      // inline painters (which work in canvas coordinates) can place the
      // previewed frame from their slot rect + this delta + the new size.
      previewStore.set({
        paragraphId: resize.paragraphId,
        startOffset: resize.paragraphOffset,
        dx: centerX - resize.startFrame.center.x,
        dy: centerY - resize.startFrame.center.y,
        frame: {
          left: centerX - width / 2,
          top: centerY - height / 2,
          width,
          height,
        },
      });
    } else {
      deps.applyState(
        adapter.applyResize(
          withSelection(deps.state, selection),
          width,
          height,
          resize.handleDirection,
          nextFrame.center,
          {
            width: width - resize.startWidth,
            height: height - resize.startHeight,
          },
        ),
      );
    }
    lifecycle.update({
      ...nextFrame,
      rotationDeg: 0,
    });
  };

  const pushHistory = (initialState: EditorState): void => {
    deps.updateHistoryState((current) => ({
      ...current,
      undoStack: appendEditorHistoryEntry(
        current.undoStack,
        deps.cloneState(initialState),
      ),
      redoStack: [],
    }));
  };

  const handlePointerUp = (event: PointerEvent): void => {
    if (!pointer.owns(event)) return;
    const resize = active;
    if (resize) {
      resize.terminated = true;
      const { committed } = lifecycle.commit();
      // Engine 3.1 transaction integrity: history may be pushed only when a
      // canonical write actually landed. The preview path applies exactly
      // once here; if the owning paragraph vanished mid-gesture the write
      // is skipped and the gesture must not claim a commit. The non-preview
      // path already applied every move to canonical state, so a committed
      // lifecycle there implies the write happened.
      let applied = false;
      if (resize.startFrame) {
        // Engine 3.0 commit order: apply the canonical write BEFORE clearing
        // the preview, so the patched snapshot is rebuilt from committed
        // geometry and the overlay never flashes back to the pre-gesture
        // frame (or vanishes) between the two steps.
        if (committed) {
          const selection = selectionForObject(
            deps.state,
            resize.paragraphId,
            resize.paragraphOffset,
          );
          if (selection) {
            const selectedState = withSelection(deps.state, selection);
            const next = adapter.applyResize(
              selectedState,
              resize.lastWidth,
              resize.lastHeight,
              resize.handleDirection,
              resize.lastCenter,
              {
                width: resize.lastWidth - resize.startWidth,
                height: resize.lastHeight - resize.startHeight,
              },
            );
            if (next !== selectedState) {
              deps.applyState(next);
              applied = true;
            }
          } else {
            deps.logger.warn(`${adapter.label} resize:commit-skipped`, {
              paragraphId: resize.paragraphId,
              paragraphOffset: resize.paragraphOffset,
            });
          }
        }
        previewStore.set(null);
      } else {
        applied = committed;
      }
      if (applied && committed) {
        pushHistory(resize.initialState);
      }
    }

    stop();
    deps.focusInput();
  };

  const cancel = (): void => {
    const resize = active;
    if (resize) {
      resize.terminated = true;
      lifecycle.cancel();
      if (resize.startFrame) {
        previewStore.set(null);
      } else {
        deps.applyState(deps.cloneState(resize.initialState));
      }
    }
    stop();
    deps.focusInput();
  };

  // Engine 3.1: cancellation must respect pointer ownership — a secondary
  // pointer's pointercancel (e.g. the browser claiming a second touch for
  // scrolling) cannot terminate the owning pointer's resize. Mirrors the
  // crop session, which already filtered this way.
  const handlePointerCancel = (event: PointerEvent): void => {
    if (!pointer.owns(event)) return;
    cancel();
  };

  const handleKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    cancel();
  };

  const handleBlur = (): void => {
    if (!active) return;
    cancel();
  };

  const handleLostPointerCapture = (event: PointerEvent): void => {
    const resize = active;
    if (!resize || resize.terminated || !pointer.owns(event)) return;
    cancel();
  };

  const stop = (): void => {
    const resize = active;
    if (resize) {
      resize.terminated = true;
      resize.unsubscribeLostCapture?.();
      resize.unsubscribeLostCapture = null;
      resize.cursor?.release();
      resize.cursor = null;
      resize.releaseInteraction?.();
      resize.releaseInteraction = null;
      if (resize.captureElement) {
        tryReleasePointerCapture(resize.captureElement, resize.pointerId);
      }
      if (resize.startFrame) {
        previewStore.set(null);
      }
    }
    active = null;
    pointer.release();
    lifecycle.reset();
    window.removeEventListener("pointermove", handlePointerMove);
    window.removeEventListener("pointerup", handlePointerUp);
    window.removeEventListener("pointercancel", handlePointerCancel);
    window.removeEventListener("keydown", handleKeyDown);
    window.removeEventListener("blur", handleBlur);
  };

  const start = (
    paragraphId: string,
    paragraphOffset: number,
    handleDirection: ResizeHandleDirection,
    event: PointerEvent,
    initialState: EditorState,
    startFrame?: ObjectFrame,
  ): void => {
    // One transformation owns the pointer at a time; a second finger (or a
    // right/middle button) must never hijack or restart the gesture.
    if (active || (typeof event.button === "number" && event.button !== 0)) {
      return;
    }
    const selection = selectionForObject(
      initialState,
      paragraphId,
      paragraphOffset,
    );
    if (!selection) {
      return;
    }
    const selected = adapter.getSelected(
      withSelection(initialState, selection),
    );
    if (!selected) {
      return;
    }
    // Engine 3.1 §4: acquire the editor's single interaction slot before
    // any mutation; a competing gesture (another controller, second
    // finger) rejects this start with no side effects.
    let releaseInteraction: (() => void) | null = null;
    if (deps.interactionCoordinator) {
      releaseInteraction = deps.interactionCoordinator.acquire("object-resize");
      if (!releaseInteraction) {
        return;
      }
    }

    const rotationDeg =
      adapter.getRotation?.(withSelection(initialState, selection)) ?? 0;
    active = {
      paragraphId,
      paragraphOffset,
      handleDirection,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startWidth: selected.width,
      startHeight: selected.height,
      rotationDeg: Number.isFinite(rotationDeg) ? rotationDeg : 0,
      lastWidth: 0,
      lastHeight: 0,
      lastCenter: { x: 0, y: 0 },
      startFrame: startFrame ?? null,
      snapContext: deps.getSnapContext?.() ?? null,
      initialState: deps.cloneState(initialState),
      captureElement: null,
      unsubscribeLostCapture: null,
      cursor: null,
      terminated: false,
      pointerId: event.pointerId ?? -1,
      releaseInteraction,
    };
    lifecycle.begin(
      "resize",
      localFrame(selected.width, selected.height, active.rotationDeg),
    );
    pointer.claim(event);
    // Engine 3.0: capture on the handle button (a stable node for the whole
    // gesture) and claim the cursor, so movement and appearance stay owned
    // by this gesture even far outside the handle, object or editor surface.
    const captureElement =
      (event as PointerEvent & { currentTarget?: HTMLElement | null })
        .currentTarget ?? null;
    active.captureElement = captureElement;
    if (captureElement) {
      trySetPointerCapture(captureElement, event.pointerId);
      active.unsubscribeLostCapture = onLostPointerCapture(
        captureElement,
        handleLostPointerCapture,
      );
    }
    active.cursor = acquireInteractionCursor(
      cursorForHandle(
        localFrame(selected.width, selected.height, active.rotationDeg),
        handleDirection,
      ),
    );
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerCancel);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("blur", handleBlur);
  };

  return { start, stop };
}
