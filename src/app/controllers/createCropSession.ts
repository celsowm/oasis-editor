import {
  getParagraphs,
  getRunImage,
  paragraphOffsetToPosition,
  type EditorState,
} from "@/core/model.js";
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
import { cursorForHandle } from "@/core/geometry/objectResize.js";
import {
  getSelectedImageRun,
  setSelectedImageCrop,
} from "@/core/commands/image.js";
import {
  resolveCroppedImage,
  resolveMovedImageCrop,
  type CropSessionGeometry,
} from "@/ui/cropGeometry.js";
import type { ResizeHandleDirection } from "@/ui/resizeGeometry.js";
import type { EditorImageCrop } from "@/core/model.js";
import {
  appendEditorHistoryEntry,
  type EditorHistoryState,
} from "@/ui/editorHistory.js";
import type { EditorLogger } from "@/utils/logger.js";

export interface CropSessionDeps {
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
  /**
   * Editor-scoped interaction ownership (Engine 3.1 §4); see
   * createResizeSession. Rejection leaves everything untouched.
   */
  interactionCoordinator?: InteractionCoordinator;
}

interface ActiveCrop extends CropSessionGeometry {
  paragraphId: string;
  paragraphOffset: number;
  startClientX: number;
  startClientY: number;
  initialState: EditorState;
  mode: "handle" | "move";
  /** Latest solved crop, compared against the start geometry on release. */
  lastCrop: EditorImageCrop;
  lastWidth: number;
  lastHeight: number;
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

function sameCrop(a: EditorImageCrop, b: EditorImageCrop): boolean {
  return (
    (a.left ?? 0) === (b.left ?? 0) &&
    (a.top ?? 0) === (b.top ?? 0) &&
    (a.right ?? 0) === (b.right ?? 0) &&
    (a.bottom ?? 0) === (b.bottom ?? 0)
  );
}

/**
 * Drives a handle-based image crop, mirroring {@link createResizeSession}: it
 * tracks the pointer, resolves the next crop + displayed size via
 * {@link resolveCroppedImage} from the captured start geometry each move (so
 * rounding never accumulates), and snapshots the pre-crop state onto the undo
 * stack on release.
 */
export function createCropSession(deps: CropSessionDeps): {
  start: (
    paragraphId: string,
    paragraphOffset: number,
    handleDirection: ResizeHandleDirection,
    event: PointerEvent,
    initialState: EditorState,
  ) => void;
  startMove: (
    paragraphId: string,
    paragraphOffset: number,
    event: PointerEvent,
    initialState: EditorState,
  ) => void;
  stop: () => void;
} {
  let active: ActiveCrop | null = null;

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

  const gesture = createPointerGesture();

  const handleMouseMove = (event: PointerEvent): void => {
    if (!gesture.owns(event)) return;
    const crop = active;
    if (!crop) {
      return;
    }
    const z = deps.zoomFactor?.() ?? 1;
    const deltaX = (event.clientX - crop.startClientX) / z;
    const deltaY = (event.clientY - crop.startClientY) / z;
    const result =
      crop.mode === "move"
        ? resolveMovedImageCrop(crop, deltaX, deltaY)
        : resolveCroppedImage(crop, deltaX, deltaY);

    const selection = selectionForObject(
      deps.state,
      crop.paragraphId,
      crop.paragraphOffset,
    );
    if (!selection) {
      deps.logger.warn("image crop:missing paragraph", crop);
      return;
    }

    crop.lastCrop = result.crop;
    crop.lastWidth = result.width;
    crop.lastHeight = result.height;
    deps.applyState(
      setSelectedImageCrop(withSelection(deps.state, selection), {
        crop: result.crop,
        width: result.width,
        height: result.height,
      }),
    );
  };

  const handleMouseUp = (event: PointerEvent): void => {
    if (!gesture.owns(event)) return;
    const crop = active;
    if (crop) {
      crop.terminated = true;
      // Engine 3.0: exactly one history entry per *changed* crop; a press
      // released without moving (or moved back to the start) is a no-op.
      const changed =
        !sameCrop(crop.lastCrop, crop.startCrop) ||
        crop.lastWidth !== crop.startWidth ||
        crop.lastHeight !== crop.startHeight;
      if (changed) {
        deps.updateHistoryState((current) => ({
          ...current,
          undoStack: appendEditorHistoryEntry(
            current.undoStack,
            deps.cloneState(crop.initialState),
          ),
          redoStack: [],
        }));
      }
    }
    stop();
    deps.focusInput();
  };

  // Engine 3.0: cancellation (pointercancel, Escape, blur, lost capture)
  // restores the pre-crop state and never touches history — the previous
  // behaviour committed a half-finished crop with an undo entry.
  const cancel = (): void => {
    const crop = active;
    if (crop) {
      crop.terminated = true;
      deps.applyState(deps.cloneState(crop.initialState));
    }
    stop();
    deps.focusInput();
  };

  const handlePointerCancel = (event: PointerEvent): void => {
    if (!gesture.owns(event)) return;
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
    const crop = active;
    if (!crop || crop.terminated || !gesture.owns(event)) return;
    cancel();
  };

  const stop = (): void => {
    const crop = active;
    if (crop) {
      crop.terminated = true;
      crop.unsubscribeLostCapture?.();
      crop.unsubscribeLostCapture = null;
      crop.cursor?.release();
      crop.cursor = null;
      crop.releaseInteraction?.();
      crop.releaseInteraction = null;
      if (crop.captureElement) {
        tryReleasePointerCapture(crop.captureElement, crop.pointerId);
      }
    }
    active = null;
    gesture.release();
    window.removeEventListener("pointermove", handleMouseMove);
    window.removeEventListener("pointerup", handleMouseUp);
    window.removeEventListener("pointercancel", handlePointerCancel);
    window.removeEventListener("keydown", handleKeyDown);
    window.removeEventListener("blur", handleBlur);
  };

  const begin = (
    paragraphId: string,
    paragraphOffset: number,
    handleDirection: ResizeHandleDirection,
    event: PointerEvent,
    initialState: EditorState,
    mode: "handle" | "move",
  ): void => {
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
    const selected = getSelectedImageRun(
      withSelection(initialState, selection),
    );
    const image = selected && getRunImage(selected.run);
    if (!image) {
      return;
    }
    // Engine 3.1 §4: single-slot acquisition before any mutation (see
    // createResizeSession).
    let releaseInteraction: (() => void) | null = null;
    if (deps.interactionCoordinator) {
      releaseInteraction = deps.interactionCoordinator.acquire("object-crop");
      if (!releaseInteraction) {
        return;
      }
    }
    const startCrop: EditorImageCrop = { ...(image.crop ?? {}) };
    active = {
      paragraphId,
      paragraphOffset,
      handleDirection,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startWidth: image.width,
      startHeight: image.height,
      startCrop,
      initialState: deps.cloneState(initialState),
      mode,
      lastCrop: { ...startCrop },
      lastWidth: image.width,
      lastHeight: image.height,
      captureElement: null,
      unsubscribeLostCapture: null,
      cursor: null,
      terminated: false,
      pointerId: event.pointerId ?? -1,
      releaseInteraction,
    };
    gesture.claim(event);
    // Engine 3.0: capture + cursor ownership (see createResizeSession).
    // Crop moves keep the compass cursor of the grabbed handle; a body
    // crop-move drags the picture, so it owns `grabbing`.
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
      mode === "move"
        ? "grabbing"
        : cursorForHandle(
            {
              center: { x: 0, y: 0 },
              width: image.width,
              height: image.height,
              rotationDeg: image.rotation ?? 0,
            },
            handleDirection,
          ),
    );
    window.addEventListener("pointermove", handleMouseMove);
    window.addEventListener("pointerup", handleMouseUp);
    window.addEventListener("pointercancel", handlePointerCancel);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("blur", handleBlur);
  };

  const start = (
    paragraphId: string,
    paragraphOffset: number,
    handleDirection: ResizeHandleDirection,
    event: PointerEvent,
    initialState: EditorState,
  ): void =>
    begin(
      paragraphId,
      paragraphOffset,
      handleDirection,
      event,
      initialState,
      "handle",
    );

  const startMove = (
    paragraphId: string,
    paragraphOffset: number,
    event: PointerEvent,
    initialState: EditorState,
  ): void =>
    begin(paragraphId, paragraphOffset, "se", event, initialState, "move");

  return { start, startMove, stop };
}
