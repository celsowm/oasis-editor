/**
 * OT-04 floating text-box body drag: dragging the body translates the anchor
 * offsets as one undoable gesture; cancel restores without history.
 */
import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import {
  getParagraphs,
  getRunTextBox,
  paragraphOffsetToPosition,
  type EditorState,
  type EditorTextBoxData,
} from "@/core/model.js";
import { EMU_PER_PX } from "@/core/units.js";
import type { EditorHistoryState } from "@/ui/editorHistory.js";
import { createEditorLogger } from "@/utils/logger.js";
import { createEditorTextBoxOperations } from "@/app/controllers/useEditorTextBoxOperations.js";

function floatingBox(): EditorTextBoxData {
  return {
    width: 150,
    height: 100,
    blocks: [],
    floating: {
      type: "floating",
      wrap: "square",
      positionH: { relativeFrom: "column", offset: 10 * EMU_PER_PX },
      positionV: { relativeFrom: "paragraph", offset: 20 * EMU_PER_PX },
    },
  };
}

function buildState(textBox: EditorTextBoxData): EditorState {
  const paragraph = createEditorParagraphFromRuns([
    { text: "\uFFFC", textBox },
    { text: "after" },
  ]);
  const base = createEditorStateFromDocument(createEditorDocument([paragraph]));
  return {
    ...base,
    selection: {
      anchor: paragraphOffsetToPosition(paragraph, 0),
      focus: paragraphOffsetToPosition(paragraph, 1),
    },
  };
}

function pointerEvent(
  type: string,
  point: { x: number; y: number },
  pointerId = 1,
): PointerEvent {
  return Object.assign(new Event(type), {
    pointerId,
    clientX: point.x,
    clientY: point.y,
    shiftKey: false,
    altKey: false,
  }) as unknown as PointerEvent;
}

function harness(initial: EditorState, zoom = 1): {
  ops: ReturnType<typeof createEditorTextBoxOperations>;
  state: () => EditorState;
  history: () => EditorHistoryState;
} {
  let current = initial;
  let history: EditorHistoryState = {
    undoStack: [],
    redoStack: [],
    lastTransactionMeta: null,
  };
  const ops = createEditorTextBoxOperations({
    get state(): EditorState {
      return current;
    },
    surfaceRef: () => undefined,
    applyState: (next): void => {
      current = next;
    },
    updateHistoryState: (updater): void => {
      history = updater(history);
    },
    focusInput: (): void => undefined,
    cloneState: (state): EditorState => state,
    logger: createEditorLogger("test"),
    zoomFactor: () => zoom,
  });
  return { ops, state: () => current, history: () => history };
}

function boxOf(state: EditorState): EditorTextBoxData {
  return getRunTextBox(getParagraphs(state)[0]!.runs[0]!)!;
}

describe("floating text box body drag", () => {
  it("translates the offsets and records one undo entry", () => {
    const initial = buildState(floatingBox());
    const h = harness(initial);
    const paragraph = getParagraphs(initial)[0]!;

    h.ops.startTextBoxBodyDrag(
      paragraph.id,
      0,
      pointerEvent("pointerdown", { x: 100, y: 100 }),
    );
    window.dispatchEvent(pointerEvent("pointermove", { x: 130, y: 120 }));
    window.dispatchEvent(pointerEvent("pointerup", { x: 130, y: 120 }));

    const floating = boxOf(h.state()).floating!;
    expect(floating.positionH?.offset).toBeCloseTo(40 * EMU_PER_PX, 6);
    expect(floating.positionV?.offset).toBeCloseTo(40 * EMU_PER_PX, 6);
    expect(h.history().undoStack).toHaveLength(1);
    expect(boxOf(h.history().undoStack[0] as EditorState).floating?.positionV?.offset)
      .toBeCloseTo(20 * EMU_PER_PX, 6);
  });

  it("divides pointer deltas by the zoom factor", () => {
    const initial = buildState(floatingBox());
    const h = harness(initial, 2);
    const paragraph = getParagraphs(initial)[0]!;

    h.ops.startTextBoxBodyDrag(
      paragraph.id,
      0,
      pointerEvent("pointerdown", { x: 100, y: 100 }),
    );
    window.dispatchEvent(pointerEvent("pointermove", { x: 140, y: 120 }));
    window.dispatchEvent(pointerEvent("pointerup", { x: 140, y: 120 }));

    const floating = boxOf(h.state()).floating!;
    expect(floating.positionH?.offset).toBeCloseTo(30 * EMU_PER_PX, 6);
    expect(floating.positionV?.offset).toBeCloseTo(30 * EMU_PER_PX, 6);
  });

  it("does not accumulate across moves", () => {
    const initial = buildState(floatingBox());
    const h = harness(initial);
    const paragraph = getParagraphs(initial)[0]!;

    h.ops.startTextBoxBodyDrag(
      paragraph.id,
      0,
      pointerEvent("pointerdown", { x: 100, y: 100 }),
    );
    window.dispatchEvent(pointerEvent("pointermove", { x: 110, y: 100 }));
    window.dispatchEvent(pointerEvent("pointermove", { x: 120, y: 100 }));
    window.dispatchEvent(pointerEvent("pointerup", { x: 120, y: 100 }));

    expect(boxOf(h.state()).floating?.positionH?.offset).toBeCloseTo(
      30 * EMU_PER_PX,
      6,
    );
  });

  it("records no history for a click without movement", () => {
    const initial = buildState(floatingBox());
    const h = harness(initial);
    const paragraph = getParagraphs(initial)[0]!;

    h.ops.startTextBoxBodyDrag(
      paragraph.id,
      0,
      pointerEvent("pointerdown", { x: 100, y: 100 }),
    );
    window.dispatchEvent(pointerEvent("pointerup", { x: 100, y: 100 }));

    expect(h.state()).toBe(initial);
    expect(h.history().undoStack).toHaveLength(0);
  });

  it("restores the pre-drag state on pointercancel", () => {
    const initial = buildState(floatingBox());
    const h = harness(initial);
    const paragraph = getParagraphs(initial)[0]!;

    h.ops.startTextBoxBodyDrag(
      paragraph.id,
      0,
      pointerEvent("pointerdown", { x: 100, y: 100 }),
    );
    window.dispatchEvent(pointerEvent("pointermove", { x: 160, y: 160 }));
    expect(h.state()).not.toBe(initial);
    window.dispatchEvent(pointerEvent("pointercancel", { x: 160, y: 160 }));

    expect(h.state()).toBe(initial);
    expect(h.history().undoStack).toHaveLength(0);
  });

  it("restores the pre-drag state on Escape", () => {
    const initial = buildState(floatingBox());
    const h = harness(initial);
    const paragraph = getParagraphs(initial)[0]!;

    h.ops.startTextBoxBodyDrag(
      paragraph.id,
      0,
      pointerEvent("pointerdown", { x: 100, y: 100 }),
    );
    window.dispatchEvent(pointerEvent("pointermove", { x: 160, y: 160 }));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));

    expect(h.state()).toBe(initial);
    expect(h.history().undoStack).toHaveLength(0);
  });

  it("does not start for an inline box", () => {
    const initial = buildState({ width: 150, height: 100, blocks: [] });
    const h = harness(initial);
    const paragraph = getParagraphs(initial)[0]!;

    h.ops.startTextBoxBodyDrag(
      paragraph.id,
      0,
      pointerEvent("pointerdown", { x: 100, y: 100 }),
    );
    window.dispatchEvent(pointerEvent("pointermove", { x: 160, y: 160 }));
    window.dispatchEvent(pointerEvent("pointerup", { x: 160, y: 160 }));

    expect(boxOf(h.state()).floating).toBeUndefined();
    expect(h.state()).toBe(initial);
    expect(h.history().undoStack).toHaveLength(0);
  });
});
