import { type EditorState, getRunTextBox } from "@/core/model.js";
import {
  getSelectedTextBoxRotation,
  getSelectedTextBoxRun,
  moveSelectedFloatingTextBoxBy,
  reanchorSelectedFloatingTextBox,
  resizeSelectedTextBox,
  rotateSelectedTextBox,
} from "@/core/commands/textBox.js";
import { getMaxInlineImageWidth } from "@/ui/imageGeometry.js";
import { resolveTextBoxRenderHeight } from "@/ui/canvas/textBoxRenderHeight.js";
import type { ResizeHandleDirection } from "@/ui/resizeGeometry.js";
import type { ObjectFrame } from "@/core/geometry/objectTransform.js";
import type { SnapContext } from "@/core/geometry/objectSnap.js";
import type { EditorLogger } from "@/utils/logger.js";
import {
  appendEditorHistoryEntry,
  type EditorHistoryState,
} from "@/ui/editorHistory.js";
import { createResizeSession } from "./createResizeSession.js";
import { createRotateSession } from "./createRotateSession.js";
import {
  onLostPointerCapture,
  tryReleasePointerCapture,
  trySetPointerCapture,
} from "./pointerGesture.js";
import {
  acquireInteractionCursor,
  type InteractionCursorHandle,
} from "./interactionCursor.js";
import {
  defaultDragPreviewStore,
  type DragPreviewStore,
} from "@/ui/canvas/dragPreview.js";
import {
  createInteractionCoordinator,
  type InteractionCoordinator,
} from "./interactionCoordinator.js";

export interface EditorTextBoxOperationsDeps {
  state: EditorState;
  surfaceRef: () => HTMLDivElement | undefined;
  applyState: (next: EditorState) => void;
  updateHistoryState: (
    updater: (current: EditorHistoryState) => EditorHistoryState,
  ) => void;
  focusInput: () => void;
  cloneState: (source: EditorState) => EditorState;
  logger: EditorLogger;
  /** Visual zoom factor `z`; resize pointer deltas are divided by it. */
  zoomFactor?: () => number;
  /** Guide candidates for resize snapping; absent disables snapping. */
  getFloatingSnapContext?: () => SnapContext | null;
  /** Bounded settle for a reanchored floating object (OT-04); absent disables it. */
  settleFloatingPlacement?: (desired: { left: number; top: number }) => void;
  /** Cross-page drop target with rebased offsets; absent disables reanchoring. */
  getFloatingReanchorTarget?: (
    clientX: number,
    clientY: number,
  ) => {
    position: import("@/core/model.js").EditorPosition;
    paragraphId: string;
    offsetX: number;
    offsetY: number;
    /** Painted frame at the moment the target was resolved (pre-move). */
    frame?: { left: number; top: number; width: number; height: number };
  } | null;
  /**
   * Editor-scoped transient preview store (Engine 3.0). Defaults to the
   * shared module store for non-editor callers.
   */
  dragPreviewStore?: DragPreviewStore;
  /**
   * Editor-scoped interaction ownership (Engine 3.1 §4). Absent falls back
   * to a coordinator local to these operations (same-family exclusion).
   */
  interactionCoordinator?: InteractionCoordinator;
}

export function createEditorTextBoxOperations(
  deps: EditorTextBoxOperationsDeps,
): ReturnType<typeof createEditorTextBoxOperationsImpl> {
  return createEditorTextBoxOperationsImpl(deps);
}

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
function createEditorTextBoxOperationsImpl(deps: EditorTextBoxOperationsDeps) {
  const previewStore: DragPreviewStore =
    deps.dragPreviewStore ?? defaultDragPreviewStore();
  const interactionCoordinator: InteractionCoordinator =
    deps.interactionCoordinator ?? createInteractionCoordinator();

  const getSelectedTextBoxSize = (
    current: EditorState,
  ): { width: number; height: number } | null => {
    const selected = getSelectedTextBoxRun(current);
    const textBox = selected && getRunTextBox(selected.run);
    if (!textBox) {
      return null;
    }
    return {
      width: textBox.width,
      // Start the drag from the height actually painted on screen. For an
      // auto-fit box that is its content height, not the stored height, so the
      // box doesn't jump on the first pointer move.
      height: resolveTextBoxRenderHeight(textBox, current, 0),
    };
  };

  const resizeSession = createResizeSession(
    {
      label: "text box",
      getSelected: getSelectedTextBoxSize,
      getRotation: (current): number => getSelectedTextBoxRotation(current),
      applyResize: (
        current,
        width,
        height,
        direction,
        centerShift,
        delta,
      ): EditorState =>
        resizeSelectedTextBox(current, width, height, {
          handleDirection: direction,
          centerShift,
          widthDelta: delta.width,
          heightDelta: delta.height,
        }),
      // Cap growth at the page/cell content width, but never below the box's
      // current width so an already-wide floating box isn't clamped smaller on
      // the first pointer move.
      getMaxWidth: (current, paragraphId): number => {
        const contentMax = getMaxInlineImageWidth(
          deps.surfaceRef(),
          current.document,
          paragraphId,
          current.activeSectionIndex ?? 0,
        );
        const selected = getSelectedTextBoxSize(current);
        return selected ? Math.max(contentMax, selected.width) : contentMax;
      },
    },
    {
      state: deps.state,
      applyState: deps.applyState,
      updateHistoryState: deps.updateHistoryState,
      cloneState: deps.cloneState,
      focusInput: deps.focusInput,
      logger: deps.logger,
      zoomFactor: deps.zoomFactor,
      getSnapContext: deps.getFloatingSnapContext,
      dragPreviewStore: previewStore,
      interactionCoordinator,
    },
  );

  const rotateSession = createRotateSession(
    {
      label: "text box",
      getRotation: (current): number => getSelectedTextBoxRotation(current),
      applyRotate: (current, rotation): EditorState =>
        rotateSelectedTextBox(current, rotation),
    },
    {
      state: deps.state,
      applyState: deps.applyState,
      updateHistoryState: deps.updateHistoryState,
      cloneState: deps.cloneState,
      focusInput: deps.focusInput,
      logger: deps.logger,
      dragPreviewStore: previewStore,
      interactionCoordinator,
    },
  );

  const handleTextBoxResizeHandlePointerDown = (
    paragraphId: string,
    paragraphOffset: number,
    direction: ResizeHandleDirection,
    event: PointerEvent & { currentTarget: HTMLElement },
    frame?: ObjectFrame,
  ): void => {
    event.preventDefault();
    event.stopPropagation();
    resizeSession.start(
      paragraphId,
      paragraphOffset,
      direction,
      event,
      deps.state,
      frame,
    );
  };

  const handleTextBoxRotateHandlePointerDown = (
    paragraphId: string,
    paragraphOffset: number,
    event: PointerEvent & { currentTarget: HTMLElement },
  ): void => {
    event.preventDefault();
    event.stopPropagation();
    rotateSession.start(paragraphId, paragraphOffset, event, deps.state);
  };

  // --- Floating text box body drag (OT-04) -------------------------------
  // Dragging the body of a floating text box translates its anchor offsets,
  // mirroring the image body drag. Only floating boxes start a drag; inline
  // boxes keep the click-to-select behaviour. Each move re-applies the total
  // delta from the captured pre-drag state, so EMU rounding never accumulates.
  let bodyDrag: TextBoxBodyDrag | null = null;
  /** Coordinator lease held by the active body drag; released on finish. */
  let releaseBodyDragInteraction: (() => void) | null = null;

  const removeBodyDragListeners = (): void => {
    window.removeEventListener("pointermove", handleBodyDragMove);
    window.removeEventListener("pointerup", handleBodyDragUp);
    window.removeEventListener("pointercancel", handleBodyDragPointerCancel);
    window.removeEventListener("keydown", handleBodyDragKeyDown);
    window.removeEventListener("blur", handleBodyDragCancel);
  };

  const finishBodyDrag = (): void => {
    const drag = bodyDrag;
    bodyDrag = null;
    releaseBodyDragInteraction?.();
    releaseBodyDragInteraction = null;
    drag?.unsubscribeLostCapture?.();
    drag?.cursor?.release();
    if (drag?.captureElement) {
      tryReleasePointerCapture(drag.captureElement, drag.pointerId);
    }
    removeBodyDragListeners();
  };

  const cancelBodyDrag = (): void => {
    finishBodyDrag();
    // Canonical state was never written during the preview; just clear it.
    previewStore.set(null);
  };

  function handleBodyDragMove(event: PointerEvent): void {
    const drag = bodyDrag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    const z = deps.zoomFactor?.() ?? 1;
    const totalDx = (event.clientX - drag.startClientX) / z;
    const totalDy = (event.clientY - drag.startClientY) / z;
    drag.totalDx = totalDx;
    drag.totalDy = totalDy;
    if (totalDx !== 0 || totalDy !== 0) {
      drag.moved = true;
    }
    previewStore.set({
      paragraphId: drag.paragraphId,
      startOffset: drag.paragraphOffset,
      dx: totalDx,
      dy: totalDy,
    });
  }

  function handleBodyDragUp(event: PointerEvent): void {
    const drag = bodyDrag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    finishBodyDrag();
    if (!drag.moved) return;

    // Cross-page drops move the run to the target owner paragraph and rebase
    // the offsets in one state write before the history entry captures the
    // pre-drag state.
    let reanchored = false;
    const target = deps.getFloatingReanchorTarget?.(
      event.clientX,
      event.clientY,
    );
    const sourceParagraphId = drag.initialState.selection.anchor.paragraphId;
    let pendingReanchor: {
      next: EditorState;
      frame?: { left: number; top: number };
    } | null = null;
    if (target && target.paragraphId !== sourceParagraphId) {
      const next = reanchorSelectedFloatingTextBox(
        deps.state,
        target.position,
        target.offsetX,
        target.offsetY,
      );
      if (next !== deps.state) {
        pendingReanchor = { next, frame: target.frame };
        reanchored = true;
        deps.logger.info(
          `text box drag:reanchor ${sourceParagraphId} -> ${target.paragraphId}`,
        );
      }
    }
    // Engine 3.0 commit order (see useEditorImageOperations): the
    // reanchor above was computed against the pre-drag state, which is
    // still current until the applyState calls below run; the preview is
    // cleared only after the committing write has landed.
    if (pendingReanchor) {
      deps.applyState(pendingReanchor.next);
      if (pendingReanchor.frame) {
        deps.settleFloatingPlacement?.({
          left: pendingReanchor.frame.left,
          top: pendingReanchor.frame.top,
        });
      }
    } else if (drag.moved) {
      deps.applyState(
        moveSelectedFloatingTextBoxBy(
          drag.initialState,
          drag.totalDx,
          drag.totalDy,
        ),
      );
    }

    if (reanchored || drag.moved) {
      deps.updateHistoryState((current) => ({
        ...current,
        undoStack: appendEditorHistoryEntry(
          current.undoStack,
          deps.cloneState(drag.initialState),
        ),
        redoStack: [],
      }));
      deps.logger.info(`text box drag:done ${sourceParagraphId}`);
    }
    previewStore.set(null);
  }

  function handleBodyDragCancel(): void {
    cancelBodyDrag();
  }

  // Engine 3.1: pointer cancellation must respect ownership (blur stays
  // unfiltered above) — a secondary pointer's pointercancel cannot kill the
  // owning pointer's text-box drag mid-flight.
  function handleBodyDragPointerCancel(event: PointerEvent): void {
    const drag = bodyDrag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    cancelBodyDrag();
  }

  function handleBodyDragKeyDown(event: KeyboardEvent): void {
    if (event.key !== "Escape") return;
    event.preventDefault();
    cancelBodyDrag();
    deps.focusInput();
  }

  const startTextBoxBodyDrag = (
    paragraphId: string,
    paragraphOffset: number,
    event: PointerEvent,
  ): void => {
    const selected = getSelectedTextBoxRun(deps.state);
    const textBox = selected && getRunTextBox(selected.run);
    if (!selected || !textBox?.floating) return;
    if (
      selected.paragraph.id !== paragraphId ||
      selected.offset !== paragraphOffset
    ) {
      return;
    }
    if (bodyDrag || (typeof event.button === "number" && event.button !== 0))
      return;
    // Engine 3.1 §4: claim the editor's single gesture slot before arming
    // any drag state; rejection leaves the active gesture untouched.
    const releaseInteraction = interactionCoordinator.acquire("object-drag");
    if (!releaseInteraction) {
      return;
    }
    releaseBodyDragInteraction = releaseInteraction;
    // Engine 3.0: capture on the press target and claim `grabbing` so the
    // gesture stays owned outside the box (see createResizeSession).
    const captureElement =
      (event as PointerEvent & { currentTarget?: HTMLElement | null })
        .currentTarget ?? null;
    bodyDrag = {
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      initialState: deps.cloneState(deps.state),
      moved: false,
      paragraphId,
      paragraphOffset,
      totalDx: 0,
      totalDy: 0,
      captureElement,
      unsubscribeLostCapture: null,
      cursor: acquireInteractionCursor("grabbing"),
    };
    if (captureElement) {
      trySetPointerCapture(captureElement, event.pointerId);
      bodyDrag.unsubscribeLostCapture = onLostPointerCapture(
        captureElement,
        (lostEvent): void => {
          if (!bodyDrag || lostEvent.pointerId !== bodyDrag.pointerId) return;
          cancelBodyDrag();
        },
      );
    }
    window.addEventListener("pointermove", handleBodyDragMove);
    window.addEventListener("pointerup", handleBodyDragUp);
    window.addEventListener("pointercancel", handleBodyDragPointerCancel);
    window.addEventListener("keydown", handleBodyDragKeyDown);
    window.addEventListener("blur", handleBodyDragCancel);
    deps.logger.info(`text box drag:start ${paragraphId}@${paragraphOffset}`);
  };

  const stopTextBoxBodyDrag = (): void => {
    if (!bodyDrag) return;
    // External stop (unmount) discards the gesture without touching history.
    finishBodyDrag();
    previewStore.set(null);
  };

  return {
    handleTextBoxResizeHandlePointerDown,
    handleTextBoxRotateHandlePointerDown,
    startTextBoxBodyDrag,
    stopTextBoxResize: resizeSession.stop,
    stopTextBoxRotate: rotateSession.stop,
    stopTextBoxBodyDrag,
  };
}

interface TextBoxBodyDrag {
  pointerId: number;
  startClientX: number;
  startClientY: number;
  initialState: EditorState;
  moved: boolean;
  paragraphId: string;
  paragraphOffset: number;
  totalDx: number;
  totalDy: number;
  /** Stable element holding DOM pointer capture for the whole gesture. */
  captureElement: HTMLElement | null;
  /** Unsubscribe for the `lostpointercapture` listener, when bound. */
  unsubscribeLostCapture: (() => void) | null;
  /** Owned cursor claim for the gesture; released deterministically. */
  cursor: InteractionCursorHandle;
}
