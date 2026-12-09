/**
 * OT-04 free floating image drag: page-space translation with the grabbed point
 * preserved, one undo entry on release, and cancellation that restores the
 * pre-drag state without touching history.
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
  type EditorState,
} from "@/core/model.js";
import { EMU_PER_PX } from "@/core/units.js";
import type { EditorHistoryState } from "@/ui/editorHistory.js";
import { createEditorLogger } from "@/utils/logger.js";
import { createEditorImageOperations } from "@/app/controllers/useEditorImageOperations.js";

function buildState(image: EditorImageRunData): EditorState {
  const paragraph = createEditorParagraphFromRuns([
    { text: "\uFFFC", image },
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

function floatingImage(): EditorImageRunData {
  return {
    src: "asset:1",
    width: 200,
    height: 100,
    rotation: 30,
    floating: {
      type: "floating",
      wrap: "square",
      positionH: { relativeFrom: "column", offset: 10 * EMU_PER_PX },
      positionV: { relativeFrom: "paragraph", offset: 20 * EMU_PER_PX },
    },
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
  }) as unknown as PointerEvent;
}

function offsets(state: EditorState): { x: number; y: number } {
  const image = getRunImage(getParagraphs(state)[0]!.runs[0]!)!;
  return {
    x: image.floating!.positionH!.offset! / EMU_PER_PX,
    y: image.floating!.positionV!.offset! / EMU_PER_PX,
  };
}

function harness(zoom = 1): {
  ops: ReturnType<typeof createEditorImageOperations>;
  state: () => EditorState;
  history: () => EditorHistoryState;
  paragraphId: string;
} {
  const initial = buildState(floatingImage());
  const paragraphId = getParagraphs(initial)[0]!.id;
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
    cloneState: (source): EditorState => source,
    logger: createEditorLogger("test"),
    zoomFactor: () => zoom,
  } as Parameters<typeof createEditorImageOperations>[0]);

  return {
    ops,
    state: () => current,
    history: () => history,
    paragraphId,
  };
}

const bounds = { left: 0, top: 0, width: 200, height: 100 };

function start(
  h: ReturnType<typeof harness>,
  point: { x: number; y: number },
): void {
  h.ops.startImageDrag(
    h.paragraphId,
    0,
    pointerEvent("pointerdown", point),
    bounds,
  );
}

describe("free floating image drag", () => {
  it("translates by the page-space delta and commits one undo entry", () => {
    const h = harness();
    start(h, { x: 100, y: 100 });
    window.dispatchEvent(pointerEvent("pointermove", { x: 130, y: 120 }));
    expect(offsets(h.state())).toEqual({ x: 40, y: 40 });

    window.dispatchEvent(pointerEvent("pointerup", { x: 130, y: 120 }));
    expect(h.history().undoStack).toHaveLength(1);
    expect(offsets(h.history().undoStack[0] as EditorState)).toEqual({
      x: 10,
      y: 20,
    });
    // Rotation is a translation invariant.
    expect(getRunImage(getParagraphs(h.state())[0]!.runs[0]!)!.rotation).toBe(
      30,
    );
    h.ops.stopImageDrag();
  });

  it("divides pointer deltas by the zoom factor", () => {
    const h = harness(2);
    start(h, { x: 100, y: 100 });
    window.dispatchEvent(pointerEvent("pointermove", { x: 200, y: 100 }));
    expect(offsets(h.state())).toEqual({ x: 60, y: 20 });
    h.ops.stopImageDrag();
  });

  it("pushes no history for a click without movement", () => {
    const h = harness();
    start(h, { x: 100, y: 100 });
    window.dispatchEvent(pointerEvent("pointerup", { x: 101, y: 101 }));
    expect(h.history().undoStack).toHaveLength(0);
    h.ops.stopImageDrag();
  });

  it("restores the pre-drag state on pointercancel and Escape", () => {
    const h = harness();
    start(h, { x: 100, y: 100 });
    window.dispatchEvent(pointerEvent("pointermove", { x: 150, y: 100 }));
    window.dispatchEvent(pointerEvent("pointercancel", { x: 150, y: 100 }));
    expect(offsets(h.state())).toEqual({ x: 10, y: 20 });
    expect(h.history().undoStack).toHaveLength(0);

    start(h, { x: 100, y: 100 });
    window.dispatchEvent(pointerEvent("pointermove", { x: 100, y: 160 }));
    window.dispatchEvent(
      Object.assign(new Event("keydown"), { key: "Escape" }) as KeyboardEvent,
    );
    expect(offsets(h.state())).toEqual({ x: 10, y: 20 });
    expect(h.history().undoStack).toHaveLength(0);
    h.ops.stopImageDrag();
  });
});
