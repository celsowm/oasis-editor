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

function harness(
  initial: EditorState,
  zoom = 1,
  reanchor?: (
    clientX: number,
    clientY: number,
  ) => {
    position: ReturnType<typeof paragraphOffsetToPosition>;
    paragraphId: string;
    offsetX: number;
    offsetY: number;
    frame?: { left: number; top: number; width: number; height: number };
  } | null,
  settle?: (desired: { left: number; top: number }) => void,
): {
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
    getFloatingReanchorTarget: reanchor,
    settleFloatingPlacement: settle,
  });
  return { ops, state: () => current, history: () => history };
}

function boxOf(state: EditorState): EditorTextBoxData {
  return getRunTextBox(getParagraphs(state)[0]!.runs[0]!)!;
}

function boxIn(
  paragraph: ReturnType<typeof getParagraphs>[number],
): EditorTextBoxData | null {
  const run = paragraph.runs.find((candidate) => candidate.kind === "textBox");
  return run ? (getRunTextBox(run) ?? null) : null;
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
    expect(
      boxOf(h.history().undoStack[0] as EditorState).floating?.positionV
        ?.offset,
    ).toBeCloseTo(20 * EMU_PER_PX, 6);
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

  it("does not accumulate when the host state is a live proxy", () => {
    // Production passes the app's state proxy, whose identity never changes and
    // always reads the latest value. Capturing it directly made every pointer
    // move add the full delta again (a 40 px drag moved the box ~140 px in the
    // browser); the gesture must capture a cloned pre-drag state.
    const initial = buildState(floatingBox());
    const paragraph = getParagraphs(initial)[0]!;
    let current = initial;
    let history: EditorHistoryState = {
      undoStack: [],
      redoStack: [],
      lastTransactionMeta: null,
    };
    const live = new Proxy({} as EditorState, {
      get: (_target, key): unknown => Reflect.get(current, key),
      has: (_target, key): boolean => key in current,
      ownKeys: (): (string | symbol)[] => Reflect.ownKeys(current),
      getOwnPropertyDescriptor: (_target, key): PropertyDescriptor =>
        Reflect.getOwnPropertyDescriptor(current, key) ?? {
          configurable: true,
          enumerable: true,
        },
    });
    const ops = createEditorTextBoxOperations({
      get state(): EditorState {
        return live;
      },
      surfaceRef: () => undefined,
      applyState: (next): void => {
        current = next;
      },
      updateHistoryState: (updater): void => {
        history = updater(history);
      },
      focusInput: (): void => undefined,
      cloneState: (state): EditorState => ({ ...state }),
      logger: createEditorLogger("test"),
      zoomFactor: () => 1,
    });

    ops.startTextBoxBodyDrag(
      paragraph.id,
      0,
      pointerEvent("pointerdown", { x: 100, y: 100 }),
    );
    window.dispatchEvent(pointerEvent("pointermove", { x: 110, y: 100 }));
    window.dispatchEvent(pointerEvent("pointermove", { x: 120, y: 100 }));
    window.dispatchEvent(pointerEvent("pointerup", { x: 120, y: 100 }));

    const box = getRunTextBox(getParagraphs(current)[0]!.runs[0]!)!;
    expect(box.floating?.positionH?.offset).toBeCloseTo(30 * EMU_PER_PX, 6);
    expect(box.floating?.positionV?.offset).toBeCloseTo(20 * EMU_PER_PX, 6);
    expect(history.undoStack).toHaveLength(1);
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
    // Transient preview: canonical state is untouched mid-drag.
    expect(h.state()).toBe(initial);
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

  it("reanchors to the target paragraph and rebases offsets", () => {
    const source = createEditorParagraphFromRuns([
      { text: "\uFFFC", textBox: floatingBox() },
      { text: "source" },
    ]);
    const target = createEditorParagraphFromRuns([{ text: "target" }]);
    const base = createEditorStateFromDocument(
      createEditorDocument([source, target]),
    );
    const initial: EditorState = {
      ...base,
      selection: {
        anchor: paragraphOffsetToPosition(source, 0),
        focus: paragraphOffsetToPosition(source, 1),
      },
    };
    const h = harness(initial, 1, () => ({
      position: paragraphOffsetToPosition(target, 0),
      paragraphId: target.id,
      offsetX: 42,
      offsetY: 64,
    }));

    h.ops.startTextBoxBodyDrag(
      source.id,
      0,
      pointerEvent("pointerdown", { x: 100, y: 100 }),
    );
    window.dispatchEvent(pointerEvent("pointermove", { x: 230, y: 220 }));
    window.dispatchEvent(pointerEvent("pointerup", { x: 230, y: 220 }));

    const paragraphs = getParagraphs(h.state());
    expect(boxIn(paragraphs[0]!)).toBeNull();
    const moved = boxIn(paragraphs[1]!)!;
    expect(moved.floating?.positionH?.offset).toBeCloseTo(42 * EMU_PER_PX, 6);
    expect(moved.floating?.positionV?.offset).toBeCloseTo(64 * EMU_PER_PX, 6);
    expect(h.state().selection.focus.paragraphId).toBe(paragraphs[1]!.id);
    expect(h.history().undoStack).toHaveLength(1);
    const previous = h.history().undoStack[0] as EditorState;
    expect(boxIn(getParagraphs(previous)[0]!)).not.toBeNull();
  });

  it("keeps the plain translation when the target is the source paragraph", () => {
    const initial = buildState(floatingBox());
    const h = harness(initial, 1, () => ({
      position: paragraphOffsetToPosition(getParagraphs(initial)[0]!, 0),
      paragraphId: getParagraphs(initial)[0]!.id,
      offsetX: 42,
      offsetY: 64,
    }));
    const paragraph = getParagraphs(initial)[0]!;

    h.ops.startTextBoxBodyDrag(
      paragraph.id,
      0,
      pointerEvent("pointerdown", { x: 100, y: 100 }),
    );
    window.dispatchEvent(pointerEvent("pointermove", { x: 130, y: 120 }));
    window.dispatchEvent(pointerEvent("pointerup", { x: 130, y: 120 }));

    expect(boxOf(h.state()).floating?.positionH?.offset).toBeCloseTo(
      40 * EMU_PER_PX,
      6,
    );
    expect(h.history().undoStack).toHaveLength(1);
  });

  it("settles the reanchored frame after the move", () => {
    const source = createEditorParagraphFromRuns([
      { text: "\uFFFC", textBox: floatingBox() },
      { text: "source" },
    ]);
    const target = createEditorParagraphFromRuns([{ text: "target" }]);
    const base = createEditorStateFromDocument(
      createEditorDocument([source, target]),
    );
    const initial: EditorState = {
      ...base,
      selection: {
        anchor: paragraphOffsetToPosition(source, 0),
        focus: paragraphOffsetToPosition(source, 1),
      },
    };
    const settled: Array<{ left: number; top: number }> = [];
    const h = harness(
      initial,
      1,
      () => ({
        position: paragraphOffsetToPosition(target, 0),
        paragraphId: target.id,
        offsetX: 42,
        offsetY: 64,
        frame: { left: 140, top: 220, width: 180, height: 100 },
      }),
      (desired): void => {
        settled.push(desired);
      },
    );

    h.ops.startTextBoxBodyDrag(
      source.id,
      0,
      pointerEvent("pointerdown", { x: 100, y: 100 }),
    );
    window.dispatchEvent(pointerEvent("pointermove", { x: 230, y: 220 }));
    window.dispatchEvent(pointerEvent("pointerup", { x: 230, y: 220 }));

    expect(settled).toEqual([{ left: 140, top: 220 }]);
  });
});
