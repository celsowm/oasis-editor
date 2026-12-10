/**
 * OT-06 edge autoscroll during free floating image drags: the viewport scrolls
 * while the pointer stays in the edge band, and the drag translation follows
 * the applied scroll (never the requested one). Covered here at the controller
 * level with a synthetic viewport and frame queue; the pure speed curve lives
 * in `objectAutoscroll.test.ts`.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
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
import { floatingDragPreview } from "@/ui/canvas/dragPreview.js";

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
    altKey: false,
  }) as unknown as PointerEvent;
}

function offsets(state: EditorState): { x: number; y: number } {
  const image = getRunImage(getParagraphs(state)[0]!.runs[0]!)!;
  return {
    x: image.floating!.positionH!.offset! / EMU_PER_PX,
    y: image.floating!.positionV!.offset! / EMU_PER_PX,
  };
}

/** Browser-like scroll box: setters clamp to the scrollable range. */
function fakeViewport(
  options: {
    scrollTop?: number;
    scrollLeft?: number;
    scrollHeight?: number;
    clientHeight?: number;
  } = {},
): HTMLElement {
  const clientHeight = options.clientHeight ?? 600;
  const scrollHeight = options.scrollHeight ?? 4000;
  const maxTop = scrollHeight - clientHeight;
  let top = options.scrollTop ?? 0;
  let left = options.scrollLeft ?? 0;
  const element = {
    clientWidth: 800,
    clientHeight,
    scrollWidth: 800,
    scrollHeight,
    getBoundingClientRect: () => ({
      left: 0,
      top: 0,
      right: 800,
      bottom: clientHeight,
      width: 800,
      height: clientHeight,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }),
  } as unknown as HTMLElement;
  Object.defineProperty(element, "scrollTop", {
    get: () => top,
    set: (value: number) => {
      top = Math.max(0, Math.min(maxTop, value));
    },
  });
  Object.defineProperty(element, "scrollLeft", {
    get: () => left,
    set: (value: number) => {
      left = Math.max(0, value);
    },
  });
  return element;
}

interface FrameQueue {
  callbacks: Array<FrameRequestCallback>;
  cancelled: number[];
}

function stubFrames(): FrameQueue {
  const queue: FrameQueue = { callbacks: [], cancelled: [] };
  let nextId = 1;
  const ids = new Map<number, FrameRequestCallback>();
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    const id = nextId++;
    ids.set(id, callback);
    queue.callbacks.push(callback);
    return id;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => {
    queue.cancelled.push(id);
    ids.delete(id);
  });
  return queue;
}

function runFrame(queue: FrameQueue): void {
  const callback = queue.callbacks.shift();
  if (!callback) throw new Error("no pending animation frame");
  callback(0);
}

function harness(
  viewport: HTMLElement | null,
  zoom = 1,
): {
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
    viewportRef: () => viewport,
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

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Effective offsets mid-drag under the transient preview (state stays put). */
function previewOffsets(state: EditorState): { x: number; y: number } {
  const base = offsets(state);
  const preview = floatingDragPreview();
  return {
    x: base.x + (preview?.dx ?? 0),
    y: base.y + (preview?.dy ?? 0),
  };
}

describe("floating image drag autoscroll", () => {
  it("scrolls toward the bottom edge and advances the object", () => {
    const frames = stubFrames();
    const viewport = fakeViewport();
    const h = harness(viewport);
    start(h, { x: 100, y: 100 });
    // 480 px of drag then settle 28 px inside the 48 px bottom band.
    window.dispatchEvent(pointerEvent("pointermove", { x: 100, y: 580 }));
    expect(previewOffsets(h.state())).toEqual({ x: 10, y: 500 });
    expect(viewport.scrollTop).toBe(0);
    expect(frames.callbacks).toHaveLength(1);

    runFrame(frames);
    // 28/48 of the 24 px maximum = 14 px, applied to the document too.
    expect(viewport.scrollTop).toBe(14);
    expect(previewOffsets(h.state())).toEqual({ x: 10, y: 514 });
    expect(frames.callbacks).toHaveLength(1);
    h.ops.stopImageDrag();
  });

  it("divides the scroll delta by the zoom factor", () => {
    const frames = stubFrames();
    const viewport = fakeViewport();
    const h = harness(viewport, 2);
    start(h, { x: 100, y: 100 });
    window.dispatchEvent(pointerEvent("pointermove", { x: 100, y: 580 }));
    expect(previewOffsets(h.state())).toEqual({ x: 10, y: 260 });

    runFrame(frames);
    expect(viewport.scrollTop).toBe(14);
    expect(previewOffsets(h.state())).toEqual({ x: 10, y: 267 });
    h.ops.stopImageDrag();
  });

  it("does not schedule autoscroll in the middle of the viewport", () => {
    const frames = stubFrames();
    const h = harness(fakeViewport());
    start(h, { x: 100, y: 100 });
    window.dispatchEvent(pointerEvent("pointermove", { x: 130, y: 140 }));
    expect(frames.callbacks).toHaveLength(0);
    h.ops.stopImageDrag();
  });

  it("stops when the scroll range is exhausted", () => {
    const frames = stubFrames();
    // Only 5 px of scroll left, so the first frame applies a clamped delta and
    // the next one observes no movement and abandons the loop.
    const viewport = fakeViewport({ scrollHeight: 605, clientHeight: 600 });
    const h = harness(viewport);
    start(h, { x: 100, y: 100 });
    window.dispatchEvent(pointerEvent("pointermove", { x: 100, y: 580 }));

    runFrame(frames);
    expect(viewport.scrollTop).toBe(5);
    expect(previewOffsets(h.state())).toEqual({ x: 10, y: 505 });
    expect(frames.callbacks).toHaveLength(1);

    runFrame(frames);
    expect(viewport.scrollTop).toBe(5);
    expect(previewOffsets(h.state())).toEqual({ x: 10, y: 505 });
    expect(frames.callbacks).toHaveLength(0);
    h.ops.stopImageDrag();
  });

  it("cancels the frame loop when the drag is cancelled", () => {
    const frames = stubFrames();
    const h = harness(fakeViewport());
    start(h, { x: 100, y: 100 });
    window.dispatchEvent(pointerEvent("pointermove", { x: 100, y: 580 }));
    expect(frames.callbacks).toHaveLength(1);

    window.dispatchEvent(pointerEvent("pointercancel", { x: 100, y: 580 }));
    expect(frames.cancelled).toHaveLength(1);
    expect(offsets(h.state())).toEqual({ x: 10, y: 20 });
    h.ops.stopImageDrag();
  });

  it("does not autoscroll inline images", () => {
    const frames = stubFrames();
    const inline = { ...floatingImage(), floating: undefined };
    const initial = buildState(inline);
    const paragraphId = getParagraphs(initial)[0]!.id;
    let current = initial;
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
      updateHistoryState: (): void => undefined,
      focusInput: (): void => undefined,
      focusInputAfterPointerSelection: (): void => undefined,
      cloneState: (source): EditorState => source,
      logger: createEditorLogger("test"),
      zoomFactor: () => 1,
      viewportRef: () => fakeViewport(),
    } as Parameters<typeof createEditorImageOperations>[0]);

    ops.startImageDrag(
      paragraphId,
      0,
      pointerEvent("pointerdown", { x: 100, y: 100 }),
      bounds,
    );
    window.dispatchEvent(pointerEvent("pointermove", { x: 100, y: 580 }));
    expect(frames.callbacks).toHaveLength(0);
    ops.stopImageDrag();
  });
});
