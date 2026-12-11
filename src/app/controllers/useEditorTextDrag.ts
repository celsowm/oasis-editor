import { MERGE_KEYS, type MergeKey } from "@/core/transactionMergeKeys.js";
import { createPointerGesture } from "./pointerGesture.js";
import {
  acquireInteractionCursor,
  type InteractionCursorHandle,
} from "./interactionCursor.js";
import type { InteractionCoordinator } from "./interactionCoordinator.js";
import { createSignal } from "solid-js";
import { setSelection } from "@/core/commands/selection.js";
import {
  moveOrCopySelectionToPosition,
  relocateSelectedOpaqueObject,
} from "@/core/commands/text.js";
import type { EditorPosition, EditorState } from "@/core/model.js";
import {
  getActiveZone,
  getParagraphs,
  positionToParagraphOffset,
} from "@/core/model.js";
import { normalizeSelection } from "@/core/selection.js";
import type { SurfaceHit } from "@/ui/canvas/CanvasHitTestService.js";

const WORD_LIKE_DRAG_CURSOR =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32'%3E%3Cg fill='none' stroke-linejoin='round' stroke-linecap='round'%3E%3Cpath d='M6 3.5 6 22.5 10.7 17.9 14.1 26.6 17.2 25.4 13.8 16.9 20.4 16.9Z' fill='white' stroke='white' stroke-width='4'/%3E%3Cpath d='M6 3.5 6 22.5 10.7 17.9 14.1 26.6 17.2 25.4 13.8 16.9 20.4 16.9Z' fill='white' stroke='black' stroke-width='1.4'/%3E%3Cpath d='M7.5 7.1 7.5 19.1 10.9 15.8 14.7 24.4' stroke='white' stroke-width='1.15' opacity='.95'/%3E%3Crect x='22' y='23' width='8.5' height='6.5' rx='.5' fill='white' stroke='white' stroke-width='3'/%3E%3Crect x='22' y='23' width='8.5' height='6.5' rx='.5' stroke='black' stroke-width='1.25' stroke-dasharray='2 2'/%3E%3C/g%3E%3C/svg%3E\") 6 4, auto";

export interface EditorTextDragDeps {
  state: () => EditorState;
  isReadOnly: () => boolean;
  resolveSurfaceHitAtPoint: (
    clientX: number,
    clientY: number,
    context?: { forDrag?: boolean },
  ) => SurfaceHit | null;
  applyTransactionalState: (
    producer: (current: EditorState) => EditorState,
    options?: { mergeKey?: MergeKey },
  ) => void;
  /** Commits a state without recording undo history (view-only changes). */
  applyState: (state: EditorState) => void;
  applyTableAwareParagraphEdit: (
    state: EditorState,
    edit: (state: EditorState) => EditorState,
  ) => EditorState;
  clearPreferredColumn: () => void;
  resetTransactionGrouping: () => void;
  focusInputAfterPointerSelection: () => void;
  logger?: {
    debug: (msg: string, payload?: unknown) => void;
    info: (msg: string, payload?: unknown) => void;
    warn?: (msg: string, payload?: unknown) => void;
  };
  /**
   * Editor-scoped interaction ownership (Engine 3.1 §4); when present the
   * drag must acquire the single gesture slot before arming.
   */
  interactionCoordinator?: InteractionCoordinator;
}

function isPositionInsideSelection(
  state: EditorState,
  position: EditorPosition,
): boolean {
  const normalized = normalizeSelection(state);
  if (normalized.isCollapsed) {
    return false;
  }
  const paragraphs = getParagraphs(state);
  const targetIndex = paragraphs.findIndex(
    (paragraph): boolean => paragraph.id === position.paragraphId,
  );
  if (
    targetIndex < normalized.startIndex ||
    targetIndex > normalized.endIndex
  ) {
    return false;
  }
  const targetParagraph = paragraphs[targetIndex];
  if (!targetParagraph) {
    return false;
  }
  const targetOffset = positionToParagraphOffset(targetParagraph, position);
  if (
    targetIndex === normalized.startIndex &&
    targetOffset < normalized.startParagraphOffset
  ) {
    return false;
  }
  if (
    targetIndex === normalized.endIndex &&
    targetOffset > normalized.endParagraphOffset
  ) {
    return false;
  }
  return true;
}

/**
 * A press that lands inside the current selection and never becomes a drag
 * collapses the caret at the pressed offset (Word parity). This is a caret
 * move, not a document edit, so it must not enter the undo stack: `Word` does
 * not record an undo step for clicking, and a recorded no-op entry would make
 * the first Ctrl+Z after a click do nothing visible.
 *
 * Returns `state` unchanged when the position is outside the selection, which
 * is the signal that the press is a fresh caret placement (handled by the
 * surface) rather than a collapse.
 */
export function collapseSelectionAtPosition(
  state: EditorState,
  position: EditorPosition,
): EditorState {
  if (!isPositionInsideSelection(state, position)) {
    return state;
  }
  return setSelection(state, { anchor: position, focus: position });
}

/** Cross-story drops are explicit transactions, not edits of the active
 * zone's flattened paragraph stream. Unsupported transfers are no-ops. */
export function applyTextDragDrop(
  state: EditorState,
  destination: EditorPosition,
  hit: Pick<
    SurfaceHit,
    "zone" | "paragraphId" | "paragraphOffset" | "tableCellAnchorPosition"
  >,
  copy: boolean,
  edit: EditorTextDragDeps["applyTableAwareParagraphEdit"],
  onRejected?: (error: unknown) => void,
): EditorState {
  if (hit.zone === getActiveZone(state)) {
    return edit(state, (temp) =>
      moveOrCopySelectionToPosition(temp, destination, { copy }),
    );
  }
  if (
    copy ||
    hit.tableCellAnchorPosition ||
    !["main", "header", "footer"].includes(hit.zone)
  )
    return state;
  if (hit.zone !== "main" && hit.zone !== "header" && hit.zone !== "footer")
    return state;
  try {
    return relocateSelectedOpaqueObject(state, {
      zone: hit.zone,
      paragraphId: hit.paragraphId,
      offset: hit.paragraphOffset,
    });
  } catch (error) {
    onRejected?.(error);
    return state;
  }
}

export function createEditorTextDrag(
  deps: EditorTextDragDeps,
): ReturnType<typeof createEditorTextDragImpl> {
  return createEditorTextDragImpl(deps);
}

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
function createEditorTextDragImpl(deps: EditorTextDragDeps) {
  const [dragging, setDragging] = createSignal(false);
  const [dropTargetPos, setDropTargetPos] = createSignal<EditorPosition | null>(
    null,
  );
  const [copyMode, setCopyMode] = createSignal(false);
  const [pointerPos, setPointerPos] = createSignal<{
    x: number;
    y: number;
  } | null>(null);
  const [caretViewport, setCaretViewport] = createSignal<{
    left: number;
    top: number;
    height: number;
  } | null>(null);
  let pendingStart: { x: number; y: number; position: EditorPosition } | null =
    null;
  /**
   * Owned cursor claim (Engine 3.1 §11: the text drag previously installed
   * a private document-wide style element; it now uses the centralized
   * interaction cursor like every other gesture).
   */
  let cursorHandle: InteractionCursorHandle | null = null;
  /** Coordinator lease for the active drag; released in `stopDrag`. */
  let releaseInteraction: (() => void) | null = null;
  let lastDropTargetKey: string | null = null;
  let dropHit: SurfaceHit | null = null;

  const hideCursor = (): void => {
    cursorHandle?.release();
    cursorHandle = null;
  };

  const showCursor = (): void => {
    if (cursorHandle) return;
    cursorHandle = acquireInteractionCursor(WORD_LIKE_DRAG_CURSOR);
  };

  const gesture = createPointerGesture();

  const stopDrag = (): void => {
    deps.logger?.info("text-drag:stop", {
      dragging: dragging(),
      dropTarget: dropTargetPos()
        ? `${dropTargetPos()!.paragraphId}:${dropTargetPos()!.runId}[${dropTargetPos()!.offset}]`
        : null,
      copyMode: copyMode(),
    });
    pendingStart = null;
    lastDropTargetKey = null;
    dropHit = null;
    setDragging(false);
    setDropTargetPos(null);
    setCopyMode(false);
    setPointerPos(null);
    setCaretViewport(null);
    hideCursor();
    releaseInteraction?.();
    releaseInteraction = null;
    gesture.release();
    window.removeEventListener("pointermove", handleWindowMouseMove);
    window.removeEventListener("pointerup", handleWindowMouseUp);
    window.removeEventListener("pointercancel", handleWindowMouseUp);
  };

  const handleWindowMouseMove = (event: PointerEvent): void => {
    if (!gesture.owns(event)) return;
    if (!pendingStart) {
      return;
    }
    const nextCopyMode = event.ctrlKey || event.metaKey;
    setCopyMode(nextCopyMode);
    if (!dragging()) {
      const deltaX = Math.abs(event.clientX - pendingStart.x);
      const deltaY = Math.abs(event.clientY - pendingStart.y);
      if (deltaX + deltaY < 4) {
        return;
      }
      deps.logger?.info("text-drag:activate", {
        start: pendingStart,
        at: { x: event.clientX, y: event.clientY },
        deltaX,
        deltaY,
      });
      setDragging(true);
      showCursor();
    }
    setPointerPos({ x: event.clientX, y: event.clientY });
    // Keep drop-caret preview aligned with the pointer using the
    // canvas hit result.
    const hit = deps.resolveSurfaceHitAtPoint(event.clientX, event.clientY, {
      forDrag: true,
    });
    dropHit = hit?.resolvedFromParagraph ? hit : null;
    if (!hit?.resolvedFromParagraph) {
      deps.logger?.debug("text-drag:hit-miss", {
        x: event.clientX,
        y: event.clientY,
      });
      setDropTargetPos(null);
      setCaretViewport(null);
      return;
    }
    const nextTarget = hit.tableCellAnchorPosition ?? hit.position;
    const targetKey = `${nextTarget.paragraphId}:${nextTarget.runId}[${nextTarget.offset}]|${hit.zone}|src=${hit.tableCellAnchorPosition ? "cell-anchor" : "hit"}`;
    if (targetKey !== lastDropTargetKey) {
      deps.logger?.info("text-drag:target", {
        x: event.clientX,
        y: event.clientY,
        zone: hit.zone,
        resolvedFromParagraph: hit.resolvedFromParagraph,
        paragraphId: hit.paragraphId,
        paragraphOffset: hit.paragraphOffset,
        hitPosition: `${hit.position.paragraphId}:${hit.position.runId}[${hit.position.offset}]`,
        target: `${nextTarget.paragraphId}:${nextTarget.runId}[${nextTarget.offset}]`,
        source: hit.tableCellAnchorPosition
          ? "tableCellAnchorPosition"
          : "position",
      });
      lastDropTargetKey = targetKey;
    }
    setDropTargetPos(nextTarget);
    setCaretViewport(hit.caretViewport ?? null);
  };

  const handleWindowMouseUp = (event: PointerEvent): void => {
    if (!gesture.owns(event)) return;
    deps.logger?.info("text-drag:mouseup", {
      x: event.clientX,
      y: event.clientY,
      dragging: dragging(),
      copyMode: copyMode(),
      dropTarget: dropTargetPos()
        ? `${dropTargetPos()!.paragraphId}:${dropTargetPos()!.runId}[${dropTargetPos()!.offset}]`
        : null,
    });
    if (event.type === "pointercancel") {
      stopDrag();
      return;
    }
    if (dragging() && dropTargetPos() && dropHit) {
      const destination = dropTargetPos()!;
      const copy = event.ctrlKey || event.metaKey;
      const hit = dropHit;
      deps.clearPreferredColumn();
      deps.resetTransactionGrouping();
      deps.applyTransactionalState(
        (current): EditorState =>
          applyTextDragDrop(
            current,
            destination,
            hit,
            copy,
            deps.applyTableAwareParagraphEdit,
            (error) =>
              deps.logger?.warn?.("text-drag:relocation-rejected", error),
          ),
        {
          mergeKey: copy
            ? MERGE_KEYS.copyTextByDrag
            : MERGE_KEYS.moveTextByDrag,
        },
      );
      deps.logger?.info("text-drag:apply", {
        mode: copy ? "copy" : "move",
        destination: `${destination.paragraphId}:${destination.runId}[${destination.offset}]`,
      });
    } else if (pendingStart) {
      const startPosition = pendingStart.position;
      const current = deps.state();
      const collapsed = collapseSelectionAtPosition(current, startPosition);
      if (collapsed !== current) {
        deps.applyState(collapsed);
      }
      deps.logger?.info("text-drag:collapse", {
        at: `${startPosition.paragraphId}:${startPosition.runId}[${startPosition.offset}]`,
      });
    }
    stopDrag();
    deps.focusInputAfterPointerSelection();
  };

  const tryStartTextDrag = (
    event: PointerEvent,
    hit: SurfaceHit | null,
  ): boolean => {
    if (deps.isReadOnly() || !hit?.resolvedFromParagraph) {
      deps.logger?.debug("text-drag:skip-start", {
        reason: deps.isReadOnly() ? "readonly" : "no-hit",
        x: event.clientX,
        y: event.clientY,
      });
      return false;
    }
    const current = deps.state();
    if (!isPositionInsideSelection(current, hit.position)) {
      deps.logger?.debug("text-drag:skip-start", {
        reason: "outside-selection",
        x: event.clientX,
        y: event.clientY,
        hit: `${hit.position.paragraphId}:${hit.position.runId}[${hit.position.offset}]`,
      });
      return false;
    }
    deps.logger?.info("text-drag:start-pending", {
      x: event.clientX,
      y: event.clientY,
      hit: `${hit.position.paragraphId}:${hit.position.runId}[${hit.position.offset}]`,
      zone: hit.zone,
    });
    // Engine 3.1 §4: acquire before arming the pending drag; rejection
    // (another gesture owns the editor) leaves state untouched.
    if (deps.interactionCoordinator) {
      releaseInteraction = deps.interactionCoordinator.acquire("text-drag");
      if (!releaseInteraction) {
        return false;
      }
    }
    pendingStart = {
      x: event.clientX,
      y: event.clientY,
      // The clicked offset, never the cell anchor. A press that never turns
      // into a drag collapses the caret here, and snapping to the start of the
      // enclosing table cell would drop the caret at the top of the cell
      // instead of under the pointer. The cell anchor is a *drop* target — it
      // says where text lands when dragged into a cell — and is applied as
      // such in handleWindowMouseMove.
      position: hit.position,
    };
    setPointerPos({ x: event.clientX, y: event.clientY });
    setCopyMode(event.ctrlKey || event.metaKey);
    setDropTargetPos(null);
    dropHit = null;
    setCaretViewport(hit.caretViewport ?? null);
    setDragging(false);
    gesture.claim(event);
    window.addEventListener("pointermove", handleWindowMouseMove);
    window.addEventListener("pointerup", handleWindowMouseUp);
    window.addEventListener("pointercancel", handleWindowMouseUp);
    return true;
  };

  return {
    dragging,
    dropTargetPos,
    copyMode,
    pointerPos,
    caretViewport,
    tryStartTextDrag,
    stopDrag,
  };
}
