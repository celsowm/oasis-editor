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

export interface FloatingReanchorTarget {
  position: EditorPosition;
  paragraphId: string;
  offsetX: number;
  offsetY: number;
  frame?: { left: number; top: number; width: number; height: number };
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

  const release = (): void => {
    pointerId = null;
    initialState = null;
    startFrame = null;
  };

  const startAnchorMarkerDrag = (event: PointerEvent): void => {
    if (deps.isReadOnly() || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    pointerId = event.pointerId;
    initialState = deps.cloneState(deps.state());
    startFrame = deps.captureFloatingFrame?.() ?? null;
    const element = event.currentTarget as HTMLElement | null;
    element?.setPointerCapture?.(event.pointerId);
  };

  const handleAnchorMarkerPointerMove = (event: PointerEvent): void => {
    if (pointerId === null || event.pointerId !== pointerId) return;
    // The marker itself does not paint a preview: the object stays where it is
    // until the drop resolves the new owner, so a cancelled gesture is a no-op.
    event.preventDefault();
  };

  const handleAnchorMarkerPointerUp = (event: PointerEvent): void => {
    if (pointerId === null || event.pointerId !== pointerId) return;
    const captured = initialState;
    const desired = startFrame;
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

  const cancelAnchorMarkerDrag = (): void => {
    release();
  };

  return {
    startAnchorMarkerDrag,
    handleAnchorMarkerPointerMove,
    handleAnchorMarkerPointerUp,
    cancelAnchorMarkerDrag,
    isDragging: (): boolean => pointerId !== null,
  };
}
