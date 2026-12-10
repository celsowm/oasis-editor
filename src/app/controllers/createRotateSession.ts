import {
  getParagraphs,
  paragraphOffsetToPosition,
  type EditorState,
} from "@/core/model.js";
import {
  createObjectGestureSession,
  type ObjectGestureSession,
} from "@/core/geometry/objectGesture.js";
import {
  beginRotationGesture,
  updateRotationGesture,
  type RotationGestureState,
} from "@/core/geometry/objectRotate.js";
import type { ObjectFrame } from "@/core/geometry/objectTransform.js";
import { createPointerGesture } from "./pointerGesture.js";
import {
  appendEditorHistoryEntry,
  type EditorHistoryState,
} from "@/ui/editorHistory.js";
import type { EditorLogger } from "@/utils/logger.js";
import { setFloatingDragPreview } from "@/ui/canvas/dragPreview.js";

/** Snap increment (degrees) applied while the Shift key is held. */
const ROTATION_SNAP_DEGREES = 15;

/**
 * Object-type-specific behaviour for a rotate session. Images and text boxes
 * differ only in how the current rotation is read and how a new rotation is
 * committed; the pointer/center machinery is shared.
 */
export interface RotateSessionAdapter {
  /** Commit a new rotation (degrees) for the selected object. */
  applyRotate: (state: EditorState, rotation: number) => EditorState;
  /**
   * Current rotation (degrees) of the selected object, or `null` to abort.
   * The gesture rotates *relative* to this angle instead of jumping to the
   * absolute pointer bearing.
   */
  getRotation: (state: EditorState) => number | null;
  /** Short label used in diagnostic logs (e.g. "image", "text box"). */
  label: string;
}

export interface RotateSessionDeps {
  state: EditorState;
  applyState: (next: EditorState) => void;
  updateHistoryState: (
    updater: (current: EditorHistoryState) => EditorHistoryState,
  ) => void;
  cloneState: (source: EditorState) => EditorState;
  focusInput: () => void;
  logger: EditorLogger;
  /** OT-03 transient preview: moves set rotation only in the preview store. */
  useDragPreview?: boolean;
}

interface ActiveRotate {
  paragraphId: string;
  paragraphOffset: number;
  initialState: EditorState;
  gesture: RotationGestureState;
  /** Latest preview frame, fed to the shared gesture lifecycle. */
  frame: ObjectFrame;
  /** Latest solved rotation, committed once on pointerup under preview. */
  lastRotation: number;
}

/**
 * Drives a knob-based rotation through the shared gesture lifecycle:
 *
 * - the pivot and base angle are captured on pointer-down, and subsequent
 *   moves accumulate the shortest signed bearing change
 *   ({@link beginRotationGesture}) — pressing the knob never jumps the object
 *   to the absolute pointer bearing;
 * - Shift snaps to {@link ROTATION_SNAP_DEGREES} without discarding the
 *   accumulated angle, so releasing it resumes the continuous gesture;
 * - the pre-rotation state is pushed onto the undo stack only when the gesture
 *   actually changed the angle;
 * - `pointercancel`, Escape and window blur cancel the gesture and restore the
 *   captured state instead of committing a half-finished rotation.
 */
export function createRotateSession(
  adapter: RotateSessionAdapter,
  deps: RotateSessionDeps,
): {
  start: (
    paragraphId: string,
    paragraphOffset: number,
    event: PointerEvent & { currentTarget: HTMLElement },
    initialState: EditorState,
  ) => void;
  stop: () => void;
} {
  let active: ActiveRotate | null = null;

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

  const applyRotation = (rotate: ActiveRotate, rotationDeg: number): void => {
    const selection = selectionForObject(
      deps.state,
      rotate.paragraphId,
      rotate.paragraphOffset,
    );
    if (!selection) {
      deps.logger.warn(`${adapter.label} rotate:missing paragraph`, {
        paragraphId: rotate.paragraphId,
        paragraphOffset: rotate.paragraphOffset,
      });
      return;
    }
    rotate.lastRotation = rotationDeg;
    if (deps.useDragPreview) {
      setFloatingDragPreview({
        paragraphId: rotate.paragraphId,
        startOffset: rotate.paragraphOffset,
        dx: 0,
        dy: 0,
        rotation: rotationDeg,
      });
    } else {
      deps.applyState(
        adapter.applyRotate(withSelection(deps.state, selection), rotationDeg),
      );
    }
    rotate.frame = { ...rotate.frame, rotationDeg };
    lifecycle.update(rotate.frame);
  };

  const handlePointerMove = (event: PointerEvent): void => {
    if (!pointer.owns(event)) return;
    const rotate = active;
    if (!rotate) {
      return;
    }
    const result = updateRotationGesture(
      rotate.gesture,
      { x: event.clientX, y: event.clientY },
      { snapDegrees: event.shiftKey ? ROTATION_SNAP_DEGREES : undefined },
    );
    rotate.gesture = result.state;
    applyRotation(rotate, result.rotationDeg);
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
    const rotate = active;
    if (rotate) {
      const { committed } = lifecycle.commit();
      if (deps.useDragPreview) {
        setFloatingDragPreview(null);
        if (committed) {
          const selection = selectionForObject(
            deps.state,
            rotate.paragraphId,
            rotate.paragraphOffset,
          );
          if (selection) {
            deps.applyState(
              adapter.applyRotate(
                withSelection(deps.state, selection),
                rotate.lastRotation,
              ),
            );
          }
        }
      }
      if (committed) {
        pushHistory(rotate.initialState);
      }
    }

    stop();
    deps.focusInput();
  };

  const cancel = (): void => {
    const rotate = active;
    if (rotate) {
      lifecycle.cancel();
      if (deps.useDragPreview) {
        setFloatingDragPreview(null);
      } else {
        deps.applyState(deps.cloneState(rotate.initialState));
      }
    }
    stop();
    deps.focusInput();
  };

  const handlePointerCancel = (): void => {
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

  const stop = (): void => {
    if (deps.useDragPreview) {
      setFloatingDragPreview(null);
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
    event: PointerEvent & { currentTarget: HTMLElement },
    initialState: EditorState,
  ): void => {
    const overlay = event.currentTarget.closest(
      ".oasis-editor-selection-overlay",
    );
    if (!overlay) {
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
    const initialRotation = adapter.getRotation(
      withSelection(initialState, selection),
    );
    if (initialRotation === null || !Number.isFinite(initialRotation)) {
      return;
    }

    // The bounding box of a CSS-rotated element is its axis-aligned envelope,
    // whose center still coincides with the object's true center of rotation.
    const rect = overlay.getBoundingClientRect();
    const frame: ObjectFrame = {
      center: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 },
      width: rect.width,
      height: rect.height,
      rotationDeg: initialRotation,
    };

    active = {
      paragraphId,
      paragraphOffset,
      initialState: deps.cloneState(initialState),
      lastRotation: initialRotation,
      gesture: beginRotationGesture(frame, {
        x: event.clientX,
        y: event.clientY,
      }),
      frame,
    };
    lifecycle.begin("rotate", frame);
    pointer.claim(event);
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerCancel);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("blur", handleBlur);
  };

  return { start, stop };
}
