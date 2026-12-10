/**
 * OT-06 resize snapping: the dragged handle aligns to page/margin/column/object
 * guides. Alt bypasses, Shift preserve-aspect skips, rotated frames are left
 * to the raw pointer.
 */
import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import { paragraphOffsetToPosition, type EditorState } from "@/core/model.js";
import type { EditorHistoryState } from "@/ui/editorHistory.js";
import { createEditorLogger } from "@/utils/logger.js";
import { createResizeSession } from "@/app/controllers/createResizeSession.js";
import { floatingDragPreview } from "@/ui/canvas/dragPreview.js";

function state(): { state: EditorState; paragraphId: string } {
  const paragraph = createEditorParagraphFromRuns([{ text: "\uFFFC" }]);
  const base = createEditorStateFromDocument(createEditorDocument([paragraph]));
  return {
    state: {
      ...base,
      selection: {
        anchor: paragraphOffsetToPosition(paragraph, 0),
        focus: paragraphOffsetToPosition(paragraph, 0),
      },
    },
    paragraphId: paragraph.id,
  };
}

function pointerEvent(
  type: string,
  point: { x: number; y: number },
  modifiers: { shiftKey?: boolean; altKey?: boolean } = {},
): PointerEvent {
  return Object.assign(new Event(type), {
    pointerId: 1,
    clientX: point.x,
    clientY: point.y,
    shiftKey: modifiers.shiftKey ?? false,
    altKey: modifiers.altKey ?? false,
  }) as unknown as PointerEvent;
}

interface Harness {
  start: (
    paragraphOffset: number,
    direction: import("@/ui/resizeGeometry.js").ResizeHandleDirection,
    event: PointerEvent,
    initialState: EditorState,
  ) => void;
  stop: () => void;
  size: () => { width: number; height: number } | null;
  history: () => EditorHistoryState;
  initialState: EditorState;
}

function harness(rotationDeg = 0): Harness {
  const { state: initial, paragraphId } = state();
  let current = initial;
  let size: { width: number; height: number } | null = null;
  let history: EditorHistoryState = {
    undoStack: [],
    redoStack: [],
    lastTransactionMeta: null,
  };
  const session = createResizeSession(
    {
      label: "test",
      getSelected: () => ({ width: 200, height: 100 }),
      getRotation: () => rotationDeg,
      applyResize: (next, width, height): EditorState => {
        size = { width, height };
        return { ...next, activeSectionIndex: next.activeSectionIndex };
      },
      getMaxWidth: () => 2000,
    },
    {
      get state(): EditorState {
        return current;
      },
      applyState: (next): void => {
        current = next;
      },
      updateHistoryState: (updater): void => {
        history = updater(history);
      },
      cloneState: (source): EditorState => source,
      focusInput: (): void => undefined,
      logger: createEditorLogger("test"),
      zoomFactor: () => 1,
      getSnapContext: () => ({
        rect: { left: 300, top: 450, width: 200, height: 100 },
        targets: { vertical: [520], horizontal: [600] },
        page: { left: 0, top: 0, width: 800, height: 1000 },
      }),
    },
  );
  const frame = {
    center: { x: 400, y: 500 },
    width: 200,
    height: 100,
    rotationDeg,
  };
  return {
    start: (paragraphOffset, direction, event, initialState): void =>
      session.start(
        paragraphId,
        paragraphOffset,
        direction,
        event,
        initialState,
        frame,
      ),
    stop: session.stop,
    // Mid-drag the solved size lives in the transient preview frame; after
    // pointerup it is committed through the adapter into `size`.
    size: (): { width: number; height: number } | null => {
      const frame = floatingDragPreview()?.frame;
      return frame ? { width: frame.width, height: frame.height } : size;
    },
    history: () => history,
    initialState: initial,
  };
}

describe("resize snapping", () => {
  it("aligns the east handle to the nearest vertical guide", () => {
    const h = harness();
    // Right edge starts at 500; +23 lands at 523, guide at 520.
    h.start(
      0,
      "e",
      pointerEvent("pointerdown", { x: 500, y: 500 }),
      h.initialState,
    );
    window.dispatchEvent(pointerEvent("pointermove", { x: 523, y: 500 }));

    expect(h.size()).toEqual({ width: 220, height: 100 });
  });

  it("bypasses snapping while Alt is held", () => {
    const h = harness();
    h.start(
      0,
      "e",
      pointerEvent("pointerdown", { x: 500, y: 500 }),
      h.initialState,
    );
    window.dispatchEvent(
      pointerEvent("pointermove", { x: 523, y: 500 }, { altKey: true }),
    );

    expect(h.size()).toEqual({ width: 223, height: 100 });
  });

  it("skips snapping during a Shift preserve-aspect resize", () => {
    const h = harness();
    h.start(
      0,
      "se",
      pointerEvent("pointerdown", { x: 500, y: 550 }),
      h.initialState,
    );
    window.dispatchEvent(
      pointerEvent("pointermove", { x: 523, y: 600 }, { shiftKey: true }),
    );

    // The guide at 520 is ignored; the aspect solver still scales freely.
    expect(h.size()?.width).not.toBe(220);
    expect(h.size()?.height).not.toBe(100);
  });

  it("does not snap a rotated frame", () => {
    const h = harness(30);
    h.start(
      0,
      "e",
      pointerEvent("pointerdown", { x: 500, y: 500 }),
      h.initialState,
    );
    window.dispatchEvent(pointerEvent("pointermove", { x: 523, y: 500 }));

    // The rotated handle projects the page-space delta onto its local axis.
    expect(h.size()?.width).toBeCloseTo(200 + 23 * Math.cos(Math.PI / 6), 4);
  });

  it("records one undo entry on release", () => {
    const h = harness();
    h.start(
      0,
      "e",
      pointerEvent("pointerdown", { x: 500, y: 500 }),
      h.initialState,
    );
    window.dispatchEvent(pointerEvent("pointermove", { x: 523, y: 500 }));
    window.dispatchEvent(pointerEvent("pointerup", { x: 523, y: 500 }));

    expect(h.history().undoStack).toHaveLength(1);
  });
});
