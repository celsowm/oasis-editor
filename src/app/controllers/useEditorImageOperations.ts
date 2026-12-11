import { MERGE_KEYS, type MergeKey } from "@/core/transactionMergeKeys.js";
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
import { createEffect, createSignal } from "solid-js";
import {
  getDocumentParagraphs,
  getParagraphs,
  paragraphOffsetToPosition,
  resolveImageSrc,
  type EditorPosition,
  type EditorParagraphNode,
  type EditorState,
} from "@/core/model.js";
import type { RunOfKind } from "@/core/model/runKind.js";
import { normalizeSelection } from "@/core/selection.js";
import {
  getSelectedImageRotation,
  moveSelectedFloatingImageBy,
  moveSelectedImageToPosition,
  reanchorSelectedFloatingImage,
  resizeSelectedImage,
  rotateSelectedImage,
} from "@/core/commands/image.js";
import { setSelection } from "@/core/commands/selection.js";
import { getMaxInlineImageWidth } from "@/ui/imageGeometry.js";
import { snapRect, type SnapContext } from "@/core/geometry/objectSnap.js";
import type { ObjectFrame } from "@/core/geometry/objectTransform.js";
import { computeAutoscrollVelocity } from "@/core/geometry/objectAutoscroll.js";
import type { ResizeHandleDirection } from "@/ui/resizeGeometry.js";
import type { EditorLogger } from "@/utils/logger.js";
import {
  appendEditorHistoryEntry,
  type EditorHistoryState,
} from "@/ui/editorHistory.js";
import { createResizeSession } from "./createResizeSession.js";
import { createRotateSession } from "./createRotateSession.js";
import { createCropSession } from "./createCropSession.js";
import {
  defaultDragPreviewStore,
  type DragPreviewStore,
} from "@/ui/canvas/dragPreview.js";
import {
  createInteractionCoordinator,
  type InteractionCoordinator,
} from "./interactionCoordinator.js";

export interface ActiveImageDrag {
  paragraphId: string;
  paragraphOffset: number;
  src: string;
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
  /** Rotation (degrees) of the dragged image, so the ghost matches it. */
  rotation?: number;
  /** Floating images translate their offsets instead of reordering text. */
  floating?: boolean;
  /** Screen-px shift applied by snapping, so the ghost matches the commit. */
  snapOffsetX?: number;
  snapOffsetY?: number;
}

export interface ImagePointerBounds {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Free-placement drag bookkeeping for a floating image (OT-04). */
interface FloatingImageDrag {
  initialState: EditorState;
  startClientX: number;
  startClientY: number;
  /** Total translation already applied to the document, in page px. */
  appliedX: number;
  appliedY: number;
  /** Viewport scroll already folded into the drag, in page px (OT-06). */
  scrollX: number;
  scrollY: number;
  /** Last pointer sample, replayed while autoscroll runs without a move. */
  lastClientX: number;
  lastClientY: number;
  lastShiftKey: boolean;
  lastAltKey: boolean;
  /** Shift axis chosen after the drag threshold; cleared when Shift releases. */
  constraint: "x" | "y" | null;
  context: SnapContext | null;
  moved: boolean;
}

export interface SnapGuides {
  vertical?: { left: number; top: number; height: number };
  horizontal?: { top: number; left: number; width: number };
}

interface PendingImagePointer {
  paragraphId: string;
  paragraphOffset: number;
  startClientX: number;
  startClientY: number;
  src: string;
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
  rotation?: number;
  floating?: boolean;
}

export interface EditorImageOperationsDeps {
  state: EditorState;
  surfaceRef: () => HTMLDivElement | undefined;
  resolvePositionAtSurfacePoint: (
    clientX: number,
    clientY: number,
  ) => EditorPosition | null;
  applyState: (next: EditorState) => void;
  applyTransactionalState: (
    producer: (current: EditorState) => EditorState,
    options?: { mergeKey?: MergeKey },
  ) => void;
  updateHistoryState: (
    updater: (current: EditorHistoryState) => EditorHistoryState,
  ) => void;
  focusInput: () => void;
  focusInputAfterPointerSelection: () => void;
  cloneState: (source: EditorState) => EditorState;
  logger: EditorLogger;
  /** Visual zoom factor `z`; resize pointer deltas are divided by it. */
  zoomFactor?: () => number;
  /** Snapshot geometry for drag-time snapping; absent disables snapping. */
  getFloatingSnapContext?: () => SnapContext | null;
  /** Bounded settle for a reanchored floating object (OT-04); absent disables it. */
  settleFloatingPlacement?: (desired: { left: number; top: number }) => void;
  /** Cross-page drop target with rebased offsets; absent disables reanchoring. */
  getFloatingReanchorTarget?: (
    clientX: number,
    clientY: number,
  ) => {
    position: EditorPosition;
    paragraphId: string;
    offsetX: number;
    offsetY: number;
    /** Painted frame at the moment the target was resolved (pre-move). */
    frame?: { left: number; top: number; width: number; height: number };
  } | null;
  /** Scroll viewport for edge autoscroll during floating drags. */
  viewportRef?: () => HTMLElement | null;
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

export function createEditorImageOperations(
  deps: EditorImageOperationsDeps,
): ReturnType<typeof createEditorImageOperationsImpl> {
  return createEditorImageOperationsImpl(deps);
}

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
function createEditorImageOperationsImpl(deps: EditorImageOperationsDeps) {
  const [dragging, setDragging] = createSignal(false);
  const [cropMode, setCropMode] = createSignal(false);
  const [draggedImageInfo, setDraggedImageInfo] =
    createSignal<ActiveImageDrag | null>(null);

  // Crop mode only makes sense while an image is selected; leave it as soon as
  // the selection moves off the image (click away, delete, caret move).
  createEffect((): void => {
    if (cropMode() && !getSelectedImageInfo(deps.state)) {
      setCropMode(false);
    }
  });

  const toggleCropMode = (): void => {
    if (!getSelectedImageInfo(deps.state)) {
      setCropMode(false);
      return;
    }
    setCropMode((value): boolean => !value);
  };
  const [snapGuides, setSnapGuides] = createSignal<SnapGuides | null>(null);
  const [mousePos, setMousePos] = createSignal({ x: 0, y: 0 });
  const [dropTargetPos, setDropTargetPos] = createSignal<EditorPosition | null>(
    null,
  );

  const previewStore: DragPreviewStore =
    deps.dragPreviewStore ?? defaultDragPreviewStore();
  const interactionCoordinator: InteractionCoordinator =
    deps.interactionCoordinator ?? createInteractionCoordinator();

  let activeImageDrag: ActiveImageDrag | null = null;
  let pendingImagePointer: PendingImagePointer | null = null;
  let floatingImageDrag: FloatingImageDrag | null = null;
  let imageDragCursor: InteractionCursorHandle | null = null;
  /** Stable element holding DOM pointer capture for the active drag. */
  let dragCaptureElement: HTMLElement | null = null;
  let unsubscribeLostCapture: (() => void) | null = null;
  /** Owning pointer id of the active drag; also the capture key. */
  let dragPointerId = -1;
  /** Coordinator lease held by the active body drag; released on clear. */
  let releaseDragInteraction: (() => void) | null = null;

  const getSelectedImageInfo = (
    current: EditorState,
  ): {
    paragraph: EditorParagraphNode;
    run: RunOfKind<"image">;
    startOffset: number;
    width: number;
    height: number;
    src: string;
    rotation: number;
  } | null => {
    const normalized = normalizeSelection(current);
    if (
      normalized.isCollapsed ||
      normalized.startIndex !== normalized.endIndex ||
      normalized.endParagraphOffset - normalized.startParagraphOffset !== 1
    ) {
      return null;
    }

    const paragraph = getParagraphs(current)[normalized.startIndex];
    if (!paragraph) {
      return null;
    }

    let offset = 0;
    for (const run of paragraph.runs) {
      const startOffset = offset;
      offset += run.text.length;
      if (
        run.kind === "image" &&
        run.text.length === 1 &&
        startOffset === normalized.startParagraphOffset
      ) {
        return {
          paragraph,
          run,
          startOffset,
          width: run.image.width,
          height: run.image.height,
          // Resolve any "asset:<id>" reference to the actual URL so the
          // drag-ghost <img> rendered into the DOM works directly.
          src: resolveImageSrc(current.document, run.image.src),
          rotation: run.image.rotation ?? 0,
        };
      }
    }

    return null;
  };

  const resolvePositionAtSurfacePoint = (
    clientX: number,
    clientY: number,
  ): EditorPosition | null => {
    return deps.resolvePositionAtSurfacePoint(clientX, clientY);
  };

  // Engine 3.0: cursor ownership goes through the shared interaction
  // cursor manager (one refcounted style node) instead of a private
  // per-controller style element plus body-cursor writes.
  const showImageDragCursor = (): void => {
    imageDragCursor ??= acquireInteractionCursor("grabbing");
  };

  const hideImageDragCursor = (): void => {
    imageDragCursor?.release();
    imageDragCursor = null;
  };

  const gesture = createPointerGesture();

  let floatingAutoscrollFrame: number | null = null;

  const stopFloatingAutoscroll = (): void => {
    if (floatingAutoscrollFrame === null) return;
    if (typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(floatingAutoscrollFrame);
    }
    floatingAutoscrollFrame = null;
  };

  const clearImagePointerTracking = (): void => {
    releaseDragInteraction?.();
    releaseDragInteraction = null;
    previewStore.set(null);
    unsubscribeLostCapture?.();
    unsubscribeLostCapture = null;
    if (dragCaptureElement) {
      tryReleasePointerCapture(dragCaptureElement, dragPointerId);
      dragCaptureElement = null;
    }
    dragPointerId = -1;
    stopFloatingAutoscroll();
    hideImageDragCursor();
    pendingImagePointer = null;
    activeImageDrag = null;
    floatingImageDrag = null;
    setSnapGuides(null);
    setDragging(false);
    setDraggedImageInfo(null);
    setDropTargetPos(null);
    gesture.release();
    window.removeEventListener("pointermove", handleImageDragMouseMove);
    window.removeEventListener("pointerup", handleImageDragMouseUp);
    window.removeEventListener("pointercancel", handleImageDragCancel);
    window.removeEventListener("keydown", handleImageDragKeyDown);
    window.removeEventListener("blur", handleImageDragBlur);
  };

  const stopImageDrag = (): void => {
    clearImagePointerTracking();
  };

  const imageResizeSession = createResizeSession(
    {
      label: "image",
      getSelected: (current) => getSelectedImageInfo(current),
      getRotation: (current): number => getSelectedImageRotation(current),
      applyResize: (
        current,
        width,
        height,
        direction,
        centerShift,
        delta,
      ): EditorState =>
        resizeSelectedImage(current, width, height, {
          handleDirection: direction,
          centerShift,
          widthDelta: delta.width,
          heightDelta: delta.height,
        }),
      getMaxWidth: (current, paragraphId): number =>
        getMaxInlineImageWidth(
          deps.surfaceRef(),
          current.document,
          paragraphId,
          current.activeSectionIndex ?? 0,
        ),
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

  const imageRotateSession = createRotateSession(
    {
      label: "image",
      getRotation: (current): number => getSelectedImageRotation(current),
      applyRotate: (current, rotation): EditorState =>
        rotateSelectedImage(current, rotation),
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

  const imageCropSession = createCropSession({
    state: deps.state,
    applyState: deps.applyState,
    updateHistoryState: deps.updateHistoryState,
    cloneState: deps.cloneState,
    focusInput: deps.focusInput,
    logger: deps.logger,
    zoomFactor: deps.zoomFactor,
    interactionCoordinator,
  });

  const applyFloatingDragTranslation = (
    floating: FloatingImageDrag,
    dragState: ActiveImageDrag,
    clientX: number,
    clientY: number,
    modifiers: { shiftKey: boolean; altKey: boolean },
  ): void => {
    // Translate in page space; the grabbed local point rides along with the
    // frame, so rotation needs no extra correction. Autoscroll folds viewport
    // scroll into the origin, so a stationary cursor keeps moving through the
    // document. Every target is derived from the drag origin, so snapping and
    // axis constraints never compound.
    const zoom = deps.zoomFactor?.() ?? 1;
    const originX = (clientX - floating.startClientX) / zoom + floating.scrollX;
    const originY = (clientY - floating.startClientY) / zoom + floating.scrollY;
    if (modifiers.shiftKey) {
      floating.constraint ??=
        Math.abs(originX) >= Math.abs(originY) ? "x" : "y";
    } else {
      floating.constraint = null;
    }
    const rawX = floating.constraint === "y" ? 0 : originX;
    const rawY = floating.constraint === "x" ? 0 : originY;

    // Alt temporarily bypasses snapping without losing the raw drag origin.
    const context = modifiers.altKey ? null : floating.context;
    const snap = context
      ? snapRect(
          {
            left: context.rect.left + rawX,
            top: context.rect.top + rawY,
            width: context.rect.width,
            height: context.rect.height,
          },
          context.targets,
          6 / zoom,
        )
      : { deltaX: 0, deltaY: 0 };
    const appliedX = rawX + snap.deltaX;
    const appliedY = rawY + snap.deltaY;
    floating.appliedX = appliedX;
    floating.appliedY = appliedY;

    // OT-03 transient preview: moves record only the total applied delta in
    // the preview store; canonical state commits once on pointerup.
    if (appliedX !== 0 || appliedY !== 0) {
      floating.moved = true;
    }
    previewStore.set({
      paragraphId: dragState.paragraphId,
      startOffset: dragState.paragraphOffset,
      dx: appliedX,
      dy: appliedY,
    });
    setSnapGuides(
      !context || (snap.guideX === undefined && snap.guideY === undefined)
        ? null
        : {
            ...(snap.guideX === undefined
              ? {}
              : {
                  vertical: {
                    left: snap.guideX,
                    top: context.page.top,
                    height: context.page.height,
                  },
                }),
            ...(snap.guideY === undefined
              ? {}
              : {
                  horizontal: {
                    top: snap.guideY,
                    left: context.page.left,
                    width: context.page.width,
                  },
                }),
          },
    );
    setDraggedImageInfo({
      ...dragState,
      snapOffsetX: snap.deltaX * zoom,
      snapOffsetY: snap.deltaY * zoom,
    });
  };

  const autoscrollFloatingDrag = (): void => {
    floatingAutoscrollFrame = null;
    const floating = floatingImageDrag;
    const dragState = activeImageDrag;
    const viewport = deps.viewportRef?.() ?? null;
    if (!floating || !dragState || !viewport) return;

    const rect = viewport.getBoundingClientRect();
    const velocity = computeAutoscrollVelocity(
      { x: floating.lastClientX, y: floating.lastClientY },
      {
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
      },
    );
    if (velocity.x === 0 && velocity.y === 0) return;

    const beforeLeft = viewport.scrollLeft;
    const beforeTop = viewport.scrollTop;
    viewport.scrollLeft = beforeLeft + velocity.x;
    viewport.scrollTop = beforeTop + velocity.y;
    const scrolledX = viewport.scrollLeft - beforeLeft;
    const scrolledY = viewport.scrollTop - beforeTop;
    // Clamped at the end of the scroll range: stop until the next pointer move
    // (which either leaves the band or re-arms the loop).
    if (scrolledX === 0 && scrolledY === 0) return;

    const zoom = deps.zoomFactor?.() ?? 1;
    floating.scrollX += scrolledX / zoom;
    floating.scrollY += scrolledY / zoom;
    applyFloatingDragTranslation(
      floating,
      dragState,
      floating.lastClientX,
      floating.lastClientY,
      { shiftKey: floating.lastShiftKey, altKey: floating.lastAltKey },
    );
    floatingAutoscrollFrame = requestAnimationFrame(autoscrollFloatingDrag);
  };

  const requestFloatingAutoscroll = (): void => {
    if (floatingAutoscrollFrame !== null) return;
    const floating = floatingImageDrag;
    if (!floating || !activeImageDrag || !deps.viewportRef) return;
    if (typeof requestAnimationFrame !== "function") return;
    const viewport = deps.viewportRef();
    if (!viewport) return;
    const rect = viewport.getBoundingClientRect();
    const velocity = computeAutoscrollVelocity(
      { x: floating.lastClientX, y: floating.lastClientY },
      {
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
      },
    );
    if (velocity.x === 0 && velocity.y === 0) return;
    floatingAutoscrollFrame = requestAnimationFrame(autoscrollFloatingDrag);
  };

  const handleImageDragMouseMove = (event: PointerEvent): void => {
    if (!gesture.owns(event)) return;
    let dragState = activeImageDrag;
    if (!dragState) {
      const pendingState = pendingImagePointer;
      if (!pendingState) {
        return;
      }

      const deltaX = Math.abs(event.clientX - pendingState.startClientX);
      const deltaY = Math.abs(event.clientY - pendingState.startClientY);
      if (deltaX + deltaY < 4) {
        return;
      }

      dragState = {
        paragraphId: pendingState.paragraphId,
        paragraphOffset: pendingState.paragraphOffset,
        src: pendingState.src,
        width: pendingState.width,
        height: pendingState.height,
        offsetX: pendingState.offsetX,
        offsetY: pendingState.offsetY,
        rotation: pendingState.rotation,
        floating: floatingImageDrag !== null,
      };
      activeImageDrag = dragState;
      pendingImagePointer = null;
      setDragging(true);
      showImageDragCursor();
      deps.logger.info(
        `image drag:start ${dragState.paragraphId}@${dragState.paragraphOffset} client=(${event.clientX},${event.clientY})`,
      );
    }

    setMousePos({ x: event.clientX, y: event.clientY });
    setDraggedImageInfo({ ...dragState });

    const floating = floatingImageDrag;
    if (floating) {
      floating.lastClientX = event.clientX;
      floating.lastClientY = event.clientY;
      floating.lastShiftKey = event.shiftKey;
      floating.lastAltKey = event.altKey;
      applyFloatingDragTranslation(
        floating,
        dragState,
        event.clientX,
        event.clientY,
        { shiftKey: event.shiftKey, altKey: event.altKey },
      );
      requestFloatingAutoscroll();
      return;
    }

    setDropTargetPos(
      resolvePositionAtSurfacePoint(event.clientX, event.clientY),
    );
  };

  const handleImageDragMouseUp = (event: PointerEvent): void => {
    if (!gesture.owns(event)) return;
    const pendingState = pendingImagePointer;
    const dragState = activeImageDrag;
    if (!dragState && !pendingState) {
      deps.focusInput();
      return;
    }

    const floating = floatingImageDrag;
    if (floating) {
      // Cross-page drops move the run to the target owner paragraph and rebase
      // the offsets in one state write, before the history entry captures the
      // pre-drag state. Under the transient preview (OT-03) deps.state is
      // still the pre-drag state here; the preview is cleared before the one
      // committing write so the patched snapshot never double-applies.
      let reanchored = false;
      let pendingReanchor: {
        next: EditorState;
        frame?: { left: number; top: number };
      } | null = null;
      if (floating.moved && dragState) {
        const target = deps.getFloatingReanchorTarget?.(
          event.clientX,
          event.clientY,
        );
        if (target && target.paragraphId !== dragState.paragraphId) {
          const next = reanchorSelectedFloatingImage(
            deps.state,
            target.position,
            target.offsetX,
            target.offsetY,
          );
          if (next !== deps.state) {
            pendingReanchor = { next, frame: target.frame };
            reanchored = true;
            deps.logger.info(
              `image drag:reanchor ${dragState.paragraphId} -> ${target.paragraphId}`,
            );
          }
        }
      }
      // Engine 3.0 commit order: the canonical write lands BEFORE the
      // preview clears, so the rebuilt snapshot (keyed on the new layout)
      // already carries committed geometry when the patch restores entries.
      // The reanchor above was computed against the pre-drag state, which
      // is still current until applyState runs.
      if (pendingReanchor) {
        deps.applyState(pendingReanchor.next);
        if (pendingReanchor.frame) {
          deps.settleFloatingPlacement?.({
            left: pendingReanchor.frame.left,
            top: pendingReanchor.frame.top,
          });
        }
      } else if (
        floating.moved &&
        (floating.appliedX !== 0 || floating.appliedY !== 0)
      ) {
        deps.applyState(
          moveSelectedFloatingImageBy(
            deps.cloneState(floating.initialState),
            floating.appliedX,
            floating.appliedY,
          ),
        );
      }
      if (
        reanchored ||
        (floating.moved && (floating.appliedX !== 0 || floating.appliedY !== 0))
      ) {
        deps.updateHistoryState((current) => ({
          ...current,
          undoStack: appendEditorHistoryEntry(
            current.undoStack,
            deps.cloneState(floating.initialState),
          ),
          redoStack: [],
        }));
        deps.logger.info(
          `image drag:done floating ${dragState?.paragraphId ?? ""}`,
        );
      }
      previewStore.set(null);
    } else if (dragState) {
      const position = resolvePositionAtSurfacePoint(
        event.clientX,
        event.clientY,
      );
      if (position) {
        deps.logger.info(
          `image drag:done ${dragState.paragraphId} -> ${position.paragraphId}:${position.runId}[${position.offset}]`,
        );
        deps.applyTransactionalState(
          (current): EditorState =>
            moveSelectedImageToPosition(current, position),
          { mergeKey: MERGE_KEYS.moveImage },
        );
      } else {
        deps.logger.warn(
          `image drag:cancel ${dragState.paragraphId} no target at (${event.clientX},${event.clientY})`,
        );
      }
    }

    clearImagePointerTracking();
    deps.focusInput();
  };

  const cancelFloatingImageDrag = (): boolean => {
    const floating = floatingImageDrag;
    if (!floating) return false;
    // Canonical state was never written during the preview; just clear it.
    previewStore.set(null);
    clearImagePointerTracking();
    deps.focusInput();
    return true;
  };

  const cancelImageDrag = (): void => {
    if (!cancelFloatingImageDrag()) {
      clearImagePointerTracking();
      deps.focusInput();
    }
  };

  const handleImageDragCancel = (event: PointerEvent): void => {
    if (!gesture.owns(event)) return;
    cancelImageDrag();
  };

  const handleImageDragKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== "Escape") return;
    if (!floatingImageDrag && !pendingImagePointer && !activeImageDrag) {
      return;
    }
    event.preventDefault();
    cancelImageDrag();
  };

  const handleImageDragBlur = (): void => {
    cancelFloatingImageDrag();
  };

  const startImageDrag = (
    paragraphId: string,
    paragraphOffset: number,
    event: PointerEvent,
    pointerBounds?: ImagePointerBounds,
  ): void => {
    const currentTarget = event.currentTarget as HTMLElement | null;
    const rect = pointerBounds
      ? {
          left: pointerBounds.left,
          top: pointerBounds.top,
          width: pointerBounds.width,
          height: pointerBounds.height,
        }
      : currentTarget?.getBoundingClientRect();
    if (!rect) {
      return;
    }
    // Engine 3.1 §4: claim the editor's single gesture slot before any
    // drag state is armed. Rejection leaves the active gesture (preview,
    // capture, cursor, selection) completely untouched.
    const release = interactionCoordinator.acquire("object-drag");
    if (!release) {
      return;
    }
    releaseDragInteraction = release;

    const selectedImage = getSelectedImageInfo(deps.state);
    floatingImageDrag = selectedImage?.run.image.floating
      ? {
          initialState: deps.cloneState(deps.state),
          startClientX: event.clientX,
          startClientY: event.clientY,
          appliedX: 0,
          appliedY: 0,
          scrollX: 0,
          scrollY: 0,
          lastClientX: event.clientX,
          lastClientY: event.clientY,
          lastShiftKey: event.shiftKey,
          lastAltKey: event.altKey,
          constraint: null,
          context: deps.getFloatingSnapContext?.() ?? null,
          moved: false,
        }
      : null;

    pendingImagePointer = {
      paragraphId,
      paragraphOffset,
      startClientX: event.clientX,
      startClientY: event.clientY,
      src: selectedImage?.src ?? "",
      width: selectedImage?.width ?? rect.width,
      height: selectedImage?.height ?? rect.height,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
      rotation: selectedImage?.rotation,
      floating: floatingImageDrag !== null,
    };
    activeImageDrag = null;
    setMousePos({ x: event.clientX, y: event.clientY });
    setDragging(false);
    setDraggedImageInfo(null);
    setDropTargetPos(null);
    gesture.claim(event);
    // Engine 3.0: capture on the press target (the page/overlay element the
    // handler is bound to, which outlives the gesture) so moves outside the
    // object keep streaming to this drag, and a revoked capture cancels
    // deterministically instead of stranding the ghost.
    dragPointerId = event.pointerId;
    dragCaptureElement = currentTarget;
    if (currentTarget) {
      trySetPointerCapture(currentTarget, event.pointerId);
      unsubscribeLostCapture = onLostPointerCapture(
        currentTarget,
        (lostEvent): void => {
          if (!gesture.owns(lostEvent)) return;
          cancelImageDrag();
        },
      );
    }
    window.addEventListener("pointermove", handleImageDragMouseMove);
    window.addEventListener("pointerup", handleImageDragMouseUp);
    window.addEventListener("pointercancel", handleImageDragCancel);
    window.addEventListener("keydown", handleImageDragKeyDown);
    window.addEventListener("blur", handleImageDragBlur);
  };

  const handleImagePointerDown = (
    paragraphId: string,
    paragraphOffset: number,
    event: PointerEvent & { currentTarget: HTMLElement },
  ): void => {
    event.preventDefault();
    event.stopPropagation();
    // Engine 3.1 §4: a press arriving while another gesture owns the
    // editor must not even change the selection on its way to rejection.
    if (interactionCoordinator.isActive()) {
      return;
    }

    const paragraph = getDocumentParagraphs(deps.state.document).find(
      (p): boolean => p.id === paragraphId,
    );
    if (paragraph) {
      deps.applyState(
        setSelection(deps.state, {
          anchor: paragraphOffsetToPosition(paragraph, paragraphOffset),
          focus: paragraphOffsetToPosition(paragraph, paragraphOffset + 1),
        }),
      );
    }

    startImageDrag(paragraphId, paragraphOffset, event);
    deps.focusInputAfterPointerSelection();
  };

  const handleImageResizeHandlePointerDown = (
    paragraphId: string,
    paragraphOffset: number,
    direction: ResizeHandleDirection,
    event: PointerEvent & { currentTarget: HTMLElement },
    frame?: ObjectFrame,
  ): void => {
    event.preventDefault();
    event.stopPropagation();
    imageResizeSession.start(
      paragraphId,
      paragraphOffset,
      direction,
      event,
      deps.state,
      frame,
    );
  };

  const handleImageRotateHandlePointerDown = (
    paragraphId: string,
    paragraphOffset: number,
    event: PointerEvent & { currentTarget: HTMLElement },
  ): void => {
    event.preventDefault();
    event.stopPropagation();
    imageRotateSession.start(paragraphId, paragraphOffset, event, deps.state);
  };

  const handleImageCropHandlePointerDown = (
    paragraphId: string,
    paragraphOffset: number,
    direction: ResizeHandleDirection,
    event: PointerEvent & { currentTarget: HTMLElement },
  ): void => {
    event.preventDefault();
    event.stopPropagation();
    imageCropSession.start(
      paragraphId,
      paragraphOffset,
      direction,
      event,
      deps.state,
    );
  };

  const handleImageCropBodyPointerDown = (
    paragraphId: string,
    paragraphOffset: number,
    event: PointerEvent & { currentTarget: HTMLElement },
  ): void => {
    event.preventDefault();
    event.stopPropagation();
    imageCropSession.startMove(paragraphId, paragraphOffset, event, deps.state);
  };

  return {
    dragging,
    cropMode,
    setCropMode,
    toggleCropMode,
    draggedImageInfo,
    snapGuides,
    mousePos,
    dropTargetPos,
    getSelectedImageInfo,
    startImageDrag,
    stopImageDrag,
    stopImageResize: imageResizeSession.stop,
    stopImageRotate: imageRotateSession.stop,
    stopImageCrop: imageCropSession.stop,
    handleImagePointerDown,
    handleImageResizeHandlePointerDown,
    handleImageRotateHandlePointerDown,
    handleImageCropHandlePointerDown,
    handleImageCropBodyPointerDown,
  };
}
