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
import type { SnapContext } from "@/core/geometry/objectSnap.js";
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

function offsets(state: EditorState): { x: number; y: number } {
  const image = getRunImage(getParagraphs(state)[0]!.runs[0]!)!;
  return {
    x: image.floating!.positionH!.offset! / EMU_PER_PX,
    y: image.floating!.positionV!.offset! / EMU_PER_PX,
  };
}

function harness(
  zoom = 1,
  snapContext: SnapContext | null = null,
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
    getFloatingSnapContext: () => snapContext,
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

/** Effective offsets mid-drag: canonical state stays at the origin while the
 * transient preview carries the applied (snap/constraint-adjusted) delta. */
function previewOffsets(h: ReturnType<typeof harness>): {
  x: number;
  y: number;
} {
  const base = offsets(h.state());
  const preview = floatingDragPreview();
  return {
    x: base.x + (preview?.dx ?? 0),
    y: base.y + (preview?.dy ?? 0),
  };
}

describe("free floating image drag", () => {
  it("translates by the page-space delta and commits one undo entry", () => {
    const h = harness();
    start(h, { x: 100, y: 100 });
    window.dispatchEvent(pointerEvent("pointermove", { x: 130, y: 120 }));
    expect(previewOffsets(h)).toEqual({ x: 40, y: 40 });
    expect(offsets(h.state())).toEqual({ x: 10, y: 20 });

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
    expect(previewOffsets(h)).toEqual({ x: 60, y: 20 });
    h.ops.stopImageDrag();
  });

  it("snaps to a nearby guide and shows the guide line", () => {
    const context: SnapContext = {
      rect: { left: 100, top: 100, width: 200, height: 100 },
      targets: { vertical: [400, 80], horizontal: [80, 500] },
      page: { left: 0, top: 0, width: 800, height: 1000 },
    };
    const h = harness(1, context);
    start(h, { x: 100, y: 100 });
    window.dispatchEvent(pointerEvent("pointermove", { x: 396, y: 100 }));

    // Desired left edge 396 snaps +4 to the 400 guide: the applied document
    // delta is the 296 px drag plus that 4 px correction.
    expect(previewOffsets(h)).toEqual({ x: 310, y: 20 });
    expect(h.ops.draggedImageInfo()?.snapOffsetX).toBe(4);
    expect(h.ops.snapGuides()?.vertical).toEqual({
      left: 400,
      top: 0,
      height: 1000,
    });
    expect(h.ops.snapGuides()?.horizontal).toBeUndefined();

    window.dispatchEvent(pointerEvent("pointerup", { x: 396, y: 100 }));
    expect(h.ops.snapGuides()).toBeNull();
    h.ops.stopImageDrag();
  });

  it("does not snap outside the threshold", () => {
    const context: SnapContext = {
      rect: { left: 100, top: 100, width: 200, height: 100 },
      targets: { vertical: [400], horizontal: [] },
      page: { left: 0, top: 0, width: 800, height: 1000 },
    };
    const h = harness(1, context);
    start(h, { x: 100, y: 100 });
    window.dispatchEvent(pointerEvent("pointermove", { x: 390, y: 100 }));
    expect(previewOffsets(h)).toEqual({ x: 300, y: 20 });
    expect(h.ops.snapGuides()).toBeNull();
    h.ops.stopImageDrag();
  });

  it("recomputes snapping from the drag origin without accumulating", () => {
    const context: SnapContext = {
      rect: { left: 100, top: 100, width: 200, height: 100 },
      targets: { vertical: [400], horizontal: [] },
      page: { left: 0, top: 0, width: 800, height: 1000 },
    };
    const h = harness(1, context);
    start(h, { x: 100, y: 100 });
    window.dispatchEvent(pointerEvent("pointermove", { x: 396, y: 100 }));
    expect(previewOffsets(h)).toEqual({ x: 310, y: 20 });
    // Both samples are still within the 400-guide band, so their correction
    // changes but the total applied translation stays exactly 300 px.
    window.dispatchEvent(pointerEvent("pointermove", { x: 398, y: 100 }));
    window.dispatchEvent(pointerEvent("pointermove", { x: 402, y: 100 }));
    expect(previewOffsets(h)).toEqual({ x: 310, y: 20 });
    expect(h.ops.draggedImageInfo()?.snapOffsetX).toBe(-2);

    window.dispatchEvent(pointerEvent("pointermove", { x: 410, y: 100 }));
    expect(previewOffsets(h)).toEqual({ x: 320, y: 20 });
    expect(h.ops.draggedImageInfo()?.snapOffsetX).toBe(0);
    expect(h.ops.snapGuides()).toBeNull();
    h.ops.stopImageDrag();
  });

  it("lets Alt bypass snapping and resumes when Alt is released", () => {
    const context: SnapContext = {
      rect: { left: 100, top: 100, width: 200, height: 100 },
      targets: { vertical: [400], horizontal: [] },
      page: { left: 0, top: 0, width: 800, height: 1000 },
    };
    const h = harness(1, context);
    start(h, { x: 100, y: 100 });
    window.dispatchEvent(
      pointerEvent("pointermove", { x: 396, y: 100 }, { altKey: true }),
    );
    expect(previewOffsets(h)).toEqual({ x: 306, y: 20 });
    expect(h.ops.snapGuides()).toBeNull();

    window.dispatchEvent(pointerEvent("pointermove", { x: 396, y: 100 }));
    expect(previewOffsets(h)).toEqual({ x: 310, y: 20 });
    expect(h.ops.snapGuides()?.vertical?.left).toBe(400);
    h.ops.stopImageDrag();
  });

  it("locks Shift movement to the first dominant axis until release", () => {
    const h = harness();
    start(h, { x: 100, y: 100 });
    window.dispatchEvent(
      pointerEvent("pointermove", { x: 140, y: 180 }, { shiftKey: true }),
    );
    expect(previewOffsets(h)).toEqual({ x: 10, y: 100 });

    // Horizontal motion grows, but the chosen vertical constraint persists.
    window.dispatchEvent(
      pointerEvent("pointermove", { x: 200, y: 190 }, { shiftKey: true }),
    );
    expect(previewOffsets(h)).toEqual({ x: 10, y: 110 });

    window.dispatchEvent(pointerEvent("pointermove", { x: 200, y: 190 }));
    expect(previewOffsets(h)).toEqual({ x: 110, y: 110 });
    h.ops.stopImageDrag();
  });

  it("pushes no history for a click without movement", () => {
    const h = harness();
    start(h, { x: 100, y: 100 });
    window.dispatchEvent(pointerEvent("pointerup", { x: 101, y: 101 }));
    expect(h.history().undoStack).toHaveLength(0);
    h.ops.stopImageDrag();
  });

  it("does not push history when the drag returns to its origin", () => {
    const h = harness();
    start(h, { x: 100, y: 100 });
    window.dispatchEvent(pointerEvent("pointermove", { x: 150, y: 140 }));
    window.dispatchEvent(pointerEvent("pointermove", { x: 100, y: 100 }));
    window.dispatchEvent(pointerEvent("pointerup", { x: 100, y: 100 }));
    expect(offsets(h.state())).toEqual({ x: 10, y: 20 });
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
