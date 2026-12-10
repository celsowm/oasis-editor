/**
 * OT-04 cross-page floating reanchor: dropping a floating image over another
 * page moves the run to the nearest main-story paragraph there and rebases the
 * offsets so the visual position is preserved, as one undoable commit.
 */
import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import {
  getParagraphs,
  getRunImage,
  paragraphOffsetToPosition,
  type EditorImageRunData,
  type EditorParagraphNode,
  type EditorState,
} from "@/core/model.js";
import { EMU_PER_PX } from "@/core/units.js";
import type { EditorHistoryState } from "@/ui/editorHistory.js";
import { createEditorLogger } from "@/utils/logger.js";
import { createEditorImageOperations } from "@/app/controllers/useEditorImageOperations.js";

function floatingImage(): EditorImageRunData {
  return {
    src: "asset:1",
    width: 200,
    height: 100,
    floating: {
      type: "floating",
      wrap: "square",
      positionH: { relativeFrom: "column", offset: 10 * EMU_PER_PX },
      positionV: { relativeFrom: "paragraph", offset: 20 * EMU_PER_PX },
    },
  };
}

function setup(): {
  initial: EditorState;
  source: EditorParagraphNode;
  target: EditorParagraphNode;
} {
  const source = createEditorParagraphFromRuns([
    { text: "\uFFFC", image: floatingImage() },
    { text: "source" },
  ]);
  const target = createEditorParagraphFromRuns([{ text: "target" }]);
  const base = createEditorStateFromDocument(
    createEditorDocument([source, target]),
  );
  return {
    initial: {
      ...base,
      selection: {
        anchor: paragraphOffsetToPosition(source, 0),
        focus: paragraphOffsetToPosition(source, 1),
      },
    },
    source,
    target,
  };
}

function pointerEvent(
  type: string,
  point: { x: number; y: number },
): PointerEvent {
  return Object.assign(new Event(type), {
    pointerId: 1,
    clientX: point.x,
    clientY: point.y,
    shiftKey: false,
    altKey: false,
  }) as unknown as PointerEvent;
}

function harness(
  reanchor: (target: EditorParagraphNode) => {
    position: ReturnType<typeof paragraphOffsetToPosition>;
    paragraphId: string;
    offsetX: number;
    offsetY: number;
    frame?: { left: number; top: number; width: number; height: number };
  } | null,
  settle?: (desired: { left: number; top: number }) => void,
): {
  ops: ReturnType<typeof createEditorImageOperations>;
  state: () => EditorState;
  history: () => EditorHistoryState;
  source: EditorParagraphNode;
  target: EditorParagraphNode;
} {
  const { initial, source, target } = setup();
  let current = initial;
  let history: EditorHistoryState = {
    undoStack: [],
    redoStack: [],
    lastTransactionMeta: null,
  };
  const ops = createEditorImageOperations({
    get state(): EditorState {
      return current;
    },
    surfaceRef: () => undefined,
    resolvePositionAtSurfacePoint: () => null,
    applyState: (next): void => {
      current = next;
    },
    applyTransactionalState: (producer): void => {
      current = producer(current);
    },
    updateHistoryState: (updater): void => {
      history = updater(history);
    },
    focusInput: (): void => undefined,
    focusInputAfterPointerSelection: (): void => undefined,
    cloneState: (state): EditorState => state,
    logger: createEditorLogger("test"),
    zoomFactor: () => 1,
    getFloatingReanchorTarget: () => reanchor(target),
    settleFloatingPlacement: settle,
  } as Parameters<typeof createEditorImageOperations>[0]);
  return { ops, state: () => current, history: () => history, source, target };
}

function imageIn(paragraph: EditorParagraphNode): EditorImageRunData | null {
  const run = paragraph.runs.find((candidate) => candidate.kind === "image");
  return run ? (getRunImage(run) ?? null) : null;
}

const bounds = { left: 0, top: 0, width: 200, height: 100 };

function startDrag(h: ReturnType<typeof harness>): void {
  h.ops.startImageDrag(
    h.source.id,
    0,
    pointerEvent("pointerdown", { x: 100, y: 100 }),
    bounds,
  );
  window.dispatchEvent(pointerEvent("pointermove", { x: 230, y: 220 }));
}

describe("cross-page floating drag", () => {
  it("reanchors to the target paragraph and rebases offsets", () => {
    const h = harness((target) => ({
      position: paragraphOffsetToPosition(target, 0),
      paragraphId: target.id,
      offsetX: 42,
      offsetY: 64,
    }));
    startDrag(h);
    window.dispatchEvent(pointerEvent("pointerup", { x: 230, y: 220 }));

    const paragraphs = getParagraphs(h.state());
    expect(imageIn(paragraphs[0]!)).toBeNull();
    const moved = imageIn(paragraphs[1]!)!;
    expect(moved.floating?.positionH?.offset).toBeCloseTo(42 * EMU_PER_PX, 6);
    expect(moved.floating?.positionV?.offset).toBeCloseTo(64 * EMU_PER_PX, 6);
    expect(h.state().selection.focus.paragraphId).toBe(paragraphs[1]!.id);
    expect(h.history().undoStack).toHaveLength(1);
    const previous = h.history().undoStack[0] as EditorState;
    expect(imageIn(getParagraphs(previous)[0]!)).not.toBeNull();
  });

  it("keeps the plain translation and one undo entry with no target", () => {
    const h = harness(() => null);
    startDrag(h);
    window.dispatchEvent(pointerEvent("pointerup", { x: 230, y: 220 }));

    expect(imageIn(getParagraphs(h.state())[0]!)).not.toBeNull();
    expect(h.history().undoStack).toHaveLength(1);
  });

  it("ignores a target on the anchor's own paragraph", () => {
    const h = harness((target) => ({
      position: paragraphOffsetToPosition(target, 0),
      // Same owner as the dragged run: ordinary translation, no move.
      paragraphId: h.source.id,
      offsetX: 42,
      offsetY: 64,
    }));
    startDrag(h);
    window.dispatchEvent(pointerEvent("pointerup", { x: 230, y: 220 }));

    const image = imageIn(getParagraphs(h.state())[0]!)!;
    expect(image.floating?.positionH?.offset).toBeCloseTo(140 * EMU_PER_PX, 6);
    expect(h.history().undoStack).toHaveLength(1);
  });

  it("does not reanchor a cancelled drag", () => {
    const h = harness((target) => ({
      position: paragraphOffsetToPosition(target, 0),
      paragraphId: target.id,
      offsetX: 42,
      offsetY: 64,
    }));
    startDrag(h);
    window.dispatchEvent(pointerEvent("pointercancel", { x: 230, y: 220 }));

    expect(imageIn(getParagraphs(h.state())[0]!)).not.toBeNull();
    expect(h.history().undoStack).toHaveLength(0);
  });

  it("settles the reanchored frame after the move", () => {
    const settled: Array<{ left: number; top: number }> = [];
    const h = harness(
      (target) => ({
        position: paragraphOffsetToPosition(target, 0),
        paragraphId: target.id,
        offsetX: 42,
        offsetY: 64,
        frame: { left: 140, top: 220, width: 200, height: 100 },
      }),
      (desired): void => {
        settled.push(desired);
      },
    );
    startDrag(h);
    window.dispatchEvent(pointerEvent("pointerup", { x: 230, y: 220 }));

    expect(settled).toEqual([{ left: 140, top: 220 }]);
  });
});
