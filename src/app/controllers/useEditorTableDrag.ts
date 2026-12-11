import { createSignal } from "solid-js";
import { createPointerGesture } from "./pointerGesture.js";
import type {
  EditorBlockNode,
  EditorDocument,
  EditorState,
  EditorTableNode,
} from "@/core/model.js";
import { moveBlockToPosition } from "@/core/commands/block.js";
import { setActiveTableStyleValue } from "@/core/commands/table.js";
import { PT_PER_PX } from "@/core/units.js";
import {
  getBlockParagraphs,
  getDocumentSections,
  type EditorPosition,
} from "@/core/model.js";
import {
  cancelScheduledAnimationFrame,
  scheduleAnimationFrame,
} from "./animationFrame.js";
import {
  acquireInteractionCursor,
  type InteractionCursorHandle,
} from "./interactionCursor.js";
import type { InteractionCoordinator } from "./interactionCoordinator.js";

interface LocatedTable {
  table: EditorTableNode;
  nested: boolean;
  movableTopLevelStory: boolean;
}

function findTableInBlocks(
  blocks: readonly EditorBlockNode[] | undefined,
  tableId: string,
  nested: boolean,
  movableTopLevelStory: boolean,
): LocatedTable | null {
  if (!blocks) return null;
  for (const block of blocks) {
    if (block.type !== "table") continue;
    if (block.id === tableId) {
      return { table: block, nested, movableTopLevelStory };
    }
    for (const row of block.rows) {
      for (const cell of row.cells) {
        const found = findTableInBlocks(cell.blocks, tableId, true, false);
        if (found) return found;
      }
    }
  }
  return null;
}

function findTableInDocument(
  document: EditorDocument,
  tableId: string,
): LocatedTable | null {
  for (const section of getDocumentSections(document)) {
    for (const blocks of [section.blocks, section.header, section.footer]) {
      const found = findTableInBlocks(blocks, tableId, false, true);
      if (found) return found;
    }
    for (const blocks of [
      section.firstPageHeader,
      section.evenPageHeader,
      section.firstPageFooter,
      section.evenPageFooter,
    ]) {
      const found = findTableInBlocks(blocks, tableId, false, false);
      if (found) return found;
    }
  }
  for (const note of Object.values(document.footnotes?.items ?? {})) {
    const found = findTableInBlocks(note.blocks, tableId, false, false);
    if (found) return found;
  }
  for (const note of Object.values(document.endnotes?.items ?? {})) {
    const found = findTableInBlocks(note.blocks, tableId, false, false);
    if (found) return found;
  }
  return null;
}

function paragraphIsInsideTable(
  document: EditorDocument,
  paragraphId: string,
  tableId: string,
): boolean {
  const located = findTableInDocument(document, tableId);
  return Boolean(
    located?.table &&
    getBlockParagraphs(located.table).some(
      (paragraph): boolean => paragraph.id === paragraphId,
    ),
  );
}

export interface TableDragOps {
  dragging: () => boolean;
  startClientY: () => number;
  handlePointerDown: (tableId: string, event: PointerEvent) => void;
  dropTargetPos: () => EditorPosition | null;
  stop: () => void;
}

export function createEditorTableDrag(deps: {
  state: () => EditorState;
  applyTransactionalState: (
    producer: (current: EditorState) => EditorState,
  ) => void;
  resolvePositionAtSurfacePoint: (
    clientX: number,
    clientY: number,
  ) => EditorPosition | null;
  focusInput: () => void;
  /**
   * Editor-scoped interaction ownership (Engine 3.1 §4); when present the
   * drag must acquire the single gesture slot before arming.
   */
  interactionCoordinator?: InteractionCoordinator;
}): ReturnType<typeof createEditorTableDragImpl> {
  return createEditorTableDragImpl(deps);
}

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
function createEditorTableDragImpl(deps: {
  state: () => EditorState;
  applyTransactionalState: (
    producer: (current: EditorState) => EditorState,
  ) => void;
  resolvePositionAtSurfacePoint: (
    clientX: number,
    clientY: number,
  ) => EditorPosition | null;
  focusInput: () => void;
  interactionCoordinator?: InteractionCoordinator;
}) {
  const [dragging, setDragging] = createSignal(false);
  const [draggedTableInfo, setDraggedTableInfo] = createSignal<{
    tableId: string;
    width: number;
    height: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);
  const [dropTargetPos, setDropTargetPos] = createSignal<EditorPosition | null>(
    null,
  );
  const [startClientY, setStartClientY] = createSignal(0);
  const [startClientX, setStartClientX] = createSignal(0);
  const [mousePos, setMousePos] = createSignal({ x: 0, y: 0 });
  let dragFrameHandle: number | null = null;
  let dragPendingPoint: { clientX: number; clientY: number } | null = null;
  /** Coordinator lease for the active drag; released in `stopDrag`. */
  let releaseInteraction: (() => void) | null = null;
  /** Owned cursor claim (Engine 3.1 §11: no private body-cursor writes). */
  let cursorHandle: InteractionCursorHandle | null = null;

  const positionsEqual = (
    left: EditorPosition | null,
    right: EditorPosition | null,
  ): boolean =>
    left === right ||
    (left !== null &&
      right !== null &&
      left.paragraphId === right.paragraphId &&
      left.runId === right.runId &&
      left.offset === right.offset);

  const updateDropTarget = (next: EditorPosition | null): void => {
    setDropTargetPos((current): EditorPosition | null =>
      positionsEqual(current, next) ? current : next,
    );
  };

  const gesture = createPointerGesture();

  const stopDrag = (): void => {
    dragPendingPoint = null;
    if (dragFrameHandle !== null) {
      cancelScheduledAnimationFrame(dragFrameHandle);
      dragFrameHandle = null;
    }
    setDragging(false);
    setDraggedTableInfo(null);
    setDropTargetPos(null);
    gesture.release();
    releaseInteraction?.();
    releaseInteraction = null;
    cursorHandle?.release();
    cursorHandle = null;
    window.removeEventListener("pointermove", handleMouseMove);
    window.removeEventListener("pointerup", handleMouseUp);
    window.removeEventListener("pointercancel", handleMouseUp);
  };

  const processDragFrame = (): void => {
    dragFrameHandle = null;
    const point = dragPendingPoint;
    dragPendingPoint = null;
    if (!point || !dragging()) return;
    setMousePos({ x: point.clientX, y: point.clientY });
    const pos = deps.resolvePositionAtSurfacePoint(
      point.clientX,
      point.clientY,
    );

    const tableId = draggedTableInfo()?.tableId;
    if (
      pos &&
      tableId &&
      paragraphIsInsideTable(deps.state().document, pos.paragraphId, tableId)
    ) {
      updateDropTarget(null);
      return;
    }

    updateDropTarget(pos);
  };

  const handleMouseMove = (event: PointerEvent): void => {
    if (!gesture.owns(event)) return;
    if (!dragging()) {
      const delta = Math.abs(event.clientY - startClientY());
      if (delta <= 4) return;
      setDragging(true);
      cursorHandle = acquireInteractionCursor("grabbing");
    }

    dragPendingPoint = { clientX: event.clientX, clientY: event.clientY };
    if (dragFrameHandle === null) {
      dragFrameHandle = scheduleAnimationFrame(processDragFrame);
    }
  };

  const handleMouseUp = (event: PointerEvent): void => {
    if (!gesture.owns(event)) return;
    const info = draggedTableInfo();
    if (dragging()) {
      const pos = deps.resolvePositionAtSurfacePoint(
        event.clientX,
        event.clientY,
      );
      const tableId = info?.tableId;

      if (tableId) {
        deps.applyTransactionalState((current): EditorState => {
          const located = findTableInDocument(current.document, tableId);
          const table = located?.table;
          if (table?.style?.floating) {
            const floating = table.style.floating;
            return setActiveTableStyleValue(current, tableId, "floating", {
              ...floating,
              x:
                (floating.x ?? 0) +
                (event.clientX - startClientX()) * PT_PER_PX,
              y:
                (floating.y ?? 0) +
                (event.clientY - startClientY()) * PT_PER_PX,
              xAlign: undefined,
              yAlign: undefined,
            });
          }
          if (!located || located.nested || !located.movableTopLevelStory) {
            return current;
          }
          return pos ? moveBlockToPosition(current, tableId, pos) : current;
        });
      }
    }
    stopDrag();
    deps.focusInput();
  };

  const handlePointerDown = (tableId: string, event: PointerEvent): void => {
    event.preventDefault();
    event.stopPropagation();
    // Engine 3.1 §4: acquire before arming any drag state.
    if (deps.interactionCoordinator) {
      releaseInteraction = deps.interactionCoordinator.acquire("table-drag");
      if (!releaseInteraction) {
        return;
      }
    }

    const handle = event.currentTarget as HTMLElement;
    const handleRect = handle.getBoundingClientRect();
    const tableRect = handleRect;

    setDraggedTableInfo({
      tableId,
      width: tableRect.width,
      height: tableRect.height,
      offsetX: event.clientX - handleRect.left,
      offsetY: event.clientY - handleRect.top,
    });

    setStartClientY(event.clientY);
    setStartClientX(event.clientX);
    setMousePos({ x: event.clientX, y: event.clientY });
    setDragging(false);
    setDropTargetPos(null);

    gesture.claim(event);
    window.addEventListener("pointermove", handleMouseMove);
    window.addEventListener("pointerup", handleMouseUp);
    window.addEventListener("pointercancel", handleMouseUp);
  };

  return {
    dragging,
    draggedTableInfo,
    mousePos,
    dropTargetPos,
    handlePointerDown,
    stop: stopDrag,
  };
}
