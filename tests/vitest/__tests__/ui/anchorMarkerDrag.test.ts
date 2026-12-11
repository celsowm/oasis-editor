/**
 * OT-04 drag-to-reanchor: the anchor marker moves the owning paragraph in one
 * state write with a single undo entry, and illegal gestures (no target, locked
 * anchor, read-only) never touch state or history.
 */
import { describe, expect, it, vi } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import {
  getParagraphs,
  paragraphOffsetToPosition,
  type EditorState,
} from "@/core/model.js";
import type { EditorHistoryState } from "@/ui/editorHistory.js";
import { getSelectedImageRun } from "@/core/commands/image.js";
import { getSelectedTextBoxRun } from "@/core/commands/textBox.js";
import { createEditorStateFromDocument as createState } from "@/core/editorState.js";
import { createEditorAnchorMarkerDrag } from "@/app/controllers/useEditorAnchorMarker.js";
import {
  acquireInteractionCursor,
  activeInteractionCursor,
} from "@/app/controllers/interactionCursor.js";
import { createEditorLogger } from "@/utils/logger.js";

function buildState(locked = false): {
  state: EditorState;
  target: ReturnType<typeof paragraphOffsetToPosition>;
} {
  const image = {
    src: "asset:1",
    width: 180,
    height: 90,
    floating: {
      type: "floating" as const,
      wrap: "square" as const,
      locked,
      positionH: { relativeFrom: "column" as const, offset: 10 },
      positionV: { relativeFrom: "paragraph" as const, offset: 20 },
    },
  };
  const anchor = createEditorParagraphFromRuns([
    { text: "\uFFFC", image },
    { text: "source" },
  ]);
  const target = createEditorParagraphFromRuns([{ text: "target paragraph" }]);
  const base = createEditorStateFromDocument(
    createEditorDocument([anchor, target]),
  );
  return {
    state: {
      ...base,
      selection: {
        anchor: paragraphOffsetToPosition(anchor, 0),
        focus: paragraphOffsetToPosition(anchor, 1),
      },
    },
    target: paragraphOffsetToPosition(target, 0),
  };
}

function pointer(
  type: string,
  point: { x: number; y: number } = { x: 10, y: 10 },
  pointerId = 1,
): PointerEvent {
  const event = new Event(type);
  Object.defineProperties(event, {
    button: { value: 0 },
    pointerId: { value: pointerId },
    clientX: { value: point.x },
    clientY: { value: point.y },
    currentTarget: { value: null },
  });
  return event as unknown as PointerEvent;
}

function harness(
  state: EditorState,
  targetAt: () => {
    position: ReturnType<typeof paragraphOffsetToPosition>;
    paragraphId: string;
    offsetX: number;
    offsetY: number;
  } | null,
  readOnly = false,
): {
  start: () => void;
  move: () => void;
  up: (point?: { x: number; y: number }) => void;
  dragging: () => boolean;
  state: () => EditorState;
  history: () => EditorHistoryState;
} {
  let current = state;
  let history: EditorHistoryState = {
    undoStack: [],
    redoStack: [],
    lastTransactionMeta: null,
  };
  const drag = createEditorAnchorMarkerDrag({
    state: (): EditorState => current,
    cloneState: (source): EditorState => source,
    applyState: (next): void => {
      current = next;
    },
    updateHistoryState: (updater): void => {
      history = updater(history);
    },
    getFloatingReanchorTarget: targetAt,
    isReadOnly: (): boolean => readOnly,
    focusInput: vi.fn(),
    logger: createEditorLogger("test"),
  });
  return {
    start: (): void => drag.startAnchorMarkerDrag(pointer("pointerdown")),
    move: (): void => {
      drag.handleAnchorMarkerPointerMove(pointer("pointermove"));
    },
    up: (point): void => {
      drag.handleAnchorMarkerPointerUp(pointer("pointerup", point));
    },
    dragging: (): boolean => drag.isDragging(),
    state: (): EditorState => current,
    history: (): EditorHistoryState => history,
  };
}

function windowPointer(
  type: string,
  pointerId: number,
  point: { x: number; y: number } = { x: 10, y: 10 },
): PointerEvent {
  return pointer(type, point, pointerId);
}

describe("anchor marker drag", () => {
  it("reanchors the run and pushes exactly one undo entry", () => {
    const { state, target } = buildState();
    const targetId = target.paragraphId;
    const h = harness(state, () => ({
      position: target,
      paragraphId: targetId,
      offsetX: 42,
      offsetY: 64,
    }));

    h.start();
    h.up();

    const paragraphs = getParagraphs(h.state());
    expect(paragraphs[0]!.runs.some((run) => run.kind === "image")).toBe(false);
    expect(paragraphs[1]!.runs.some((run) => run.kind === "image")).toBe(true);
    expect(getSelectedImageRun(h.state())?.paragraph.id).toBe(targetId);
    expect(h.history().undoStack).toHaveLength(1);
    expect(h.history().undoStack[0]!.selection.anchor.paragraphId).toBe(
      paragraphs[0]!.id,
    );
  });

  it("leaves state and history alone when the drop has no legal target", () => {
    const { state } = buildState();
    const h = harness(state, () => null);
    h.start();
    h.up();
    expect(h.state()).toBe(state);
    expect(h.history().undoStack).toHaveLength(0);
  });

  it("refuses to move a locked anchor and ignores read-only editors", () => {
    const locked = buildState(true);
    const h = harness(locked.state, () => ({
      position: locked.target,
      paragraphId: locked.target.paragraphId,
      offsetX: 0,
      offsetY: 0,
    }));
    h.start();
    h.up();
    expect(h.state()).toBe(locked.state);
    expect(h.history().undoStack).toHaveLength(0);

    const readOnlyState = buildState();
    const readOnly = harness(
      readOnlyState.state,
      () => ({
        position: readOnlyState.target,
        paragraphId: readOnlyState.target.paragraphId,
        offsetX: 0,
        offsetY: 0,
      }),
      true,
    );
    readOnly.start();
    readOnly.up();
    expect(readOnly.state()).toBe(readOnlyState.state);
    expect(readOnly.history().undoStack).toHaveLength(0);
  });

  it("reanchors a floating text box the same way", () => {
    const box = {
      width: 120,
      height: 60,
      blocks: [] as never[],
      floating: {
        type: "floating" as const,
        wrap: "square" as const,
        positionH: { relativeFrom: "column" as const, offset: 10 },
        positionV: { relativeFrom: "paragraph" as const, offset: 20 },
      },
    };
    const anchor = createEditorParagraphFromRuns([
      { text: "\uFFFC", textBox: box },
      { text: "source" },
    ]);
    const target = createEditorParagraphFromRuns([{ text: "target" }]);
    const base = createState(createEditorDocument([anchor, target]));
    const state: EditorState = {
      ...base,
      selection: {
        anchor: paragraphOffsetToPosition(anchor, 0),
        focus: paragraphOffsetToPosition(anchor, 1),
      },
    };
    const position = paragraphOffsetToPosition(target, 0);
    const h = harness(state, () => ({
      position,
      paragraphId: position.paragraphId,
      offsetX: 30,
      offsetY: 40,
    }));

    h.start();
    h.up();

    expect(getSelectedTextBoxRun(h.state())?.paragraph.id).toBe(
      position.paragraphId,
    );
    expect(h.history().undoStack).toHaveLength(1);
  });

  // Engine 3.1 (§3): the anchor drag had no pointercancel path at all — a
  // browser-takeover cancellation stranded the gesture. The owning
  // pointer's cancel (and Escape) now end it cleanly; a secondary
  // pointer's cancel must not.
  it("ignores a secondary pointercancel but ends on the owner's", () => {
    const { state, target } = buildState();
    const h = harness(state, () => ({
      position: target,
      paragraphId: target.paragraphId,
      offsetX: 42,
      offsetY: 64,
    }));

    h.start();
    expect(h.dragging()).toBe(true);
    window.dispatchEvent(windowPointer("pointercancel", 2));
    expect(h.dragging()).toBe(true);

    window.dispatchEvent(windowPointer("pointercancel", 1));
    expect(h.dragging()).toBe(false);
    expect(h.state()).toBe(state);
    expect(h.history().undoStack).toHaveLength(0);

    // A late pointerup for the cancelled pointer is a no-op.
    h.up();
    expect(h.state()).toBe(state);
    expect(h.history().undoStack).toHaveLength(0);
  });

  // Engine 3.1 (§17): while no legal destination is under the pointer the
  // owned cursor escalates to not-allowed (stacked over grabbing), and
  // restores grabbing over a valid target; everything releases on drop.
  it("shows not-allowed over invalid destinations during the drag", () => {
    const { state, target } = buildState();
    let currentTarget: {
      position: ReturnType<typeof paragraphOffsetToPosition>;
      paragraphId: string;
      offsetX: number;
      offsetY: number;
    } | null = null;
    const h = harness(state, () => currentTarget);
    const baseline = acquireInteractionCursor("grabbing");
    try {
      h.start();
      expect(activeInteractionCursor()).toBe("grabbing");

      h.move();
      expect(activeInteractionCursor()).toBe("not-allowed");

      currentTarget = {
        position: target,
        paragraphId: target.paragraphId,
        offsetX: 42,
        offsetY: 64,
      };
      h.move();
      expect(activeInteractionCursor()).toBe("grabbing");

      currentTarget = null;
      h.move();
      expect(activeInteractionCursor()).toBe("not-allowed");

      h.up();
      expect(activeInteractionCursor()).toBe("grabbing");
      expect(h.dragging()).toBe(false);
      expect(h.state()).toBe(state);
      expect(h.history().undoStack).toHaveLength(0);
    } finally {
      baseline.release();
    }
    expect(activeInteractionCursor()).toBeNull();
  });

  it("cancels the anchor drag on Escape without touching state", () => {
    const { state, target } = buildState();
    const h = harness(state, () => ({
      position: target,
      paragraphId: target.paragraphId,
      offsetX: 42,
      offsetY: 64,
    }));

    h.start();
    expect(h.dragging()).toBe(true);
    window.dispatchEvent(
      Object.assign(new Event("keydown"), { key: "Escape" }),
    );
    expect(h.dragging()).toBe(false);
    expect(h.state()).toBe(state);
    expect(h.history().undoStack).toHaveLength(0);
  });
});
