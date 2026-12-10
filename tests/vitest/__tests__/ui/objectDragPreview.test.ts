/**
 * OT-03 transient drag preview: with `useDragPreview`, pointer moves update
 * only the preview store — canonical state and history stay untouched until
 * pointerup commits exactly once. Cancel/Escape clears the preview without
 * any state write.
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
  getRunTextBox,
  paragraphOffsetToPosition,
  type EditorState,
} from "@/core/model.js";
import { EMU_PER_PX } from "@/core/units.js";
import type { EditorHistoryState } from "@/ui/editorHistory.js";
import { createEditorLogger } from "@/utils/logger.js";
import { createEditorImageOperations } from "@/app/controllers/useEditorImageOperations.js";
import { createEditorTextBoxOperations } from "@/app/controllers/useEditorTextBoxOperations.js";
import {
  getSelectedImageRotation,
  resizeSelectedImage,
  rotateSelectedImage,
} from "@/core/commands/image.js";
import { createResizeSession } from "@/app/controllers/createResizeSession.js";
import { createRotateSession } from "@/app/controllers/createRotateSession.js";
import {
  floatingDragPreview,
  setFloatingDragPreview,
} from "@/ui/canvas/dragPreview.js";

afterEach(() => {
  setFloatingDragPreview(null);
});

function pointerEvent(type: string, x: number, y: number): PointerEvent {
  return Object.assign(new Event(type), {
    pointerId: 1,
    clientX: x,
    clientY: y,
    shiftKey: false,
    altKey: false,
  }) as unknown as PointerEvent;
}

function imageState(): EditorState {
  const paragraph = createEditorParagraphFromRuns([
    {
      text: "\uFFFC",
      image: {
        src: "asset:1",
        width: 200,
        height: 100,
        floating: {
          type: "floating",
          wrap: "square",
          positionH: { relativeFrom: "column", offset: 10 * EMU_PER_PX },
          positionV: { relativeFrom: "paragraph", offset: 20 * EMU_PER_PX },
        },
      },
    },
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

function imageHarness(initial: EditorState) {
  let current = initial;
  let writes = 0;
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
      writes += 1;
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
    useDragPreview: true,
  } as Parameters<typeof createEditorImageOperations>[0]);
  return {
    ops,
    state: (): EditorState => current,
    writes: (): number => writes,
    history: (): EditorHistoryState => history,
  };
}

describe("transient drag preview (image)", () => {
  it("previews without canonical writes and commits once on pointerup", () => {
    const initial = imageState();
    const paragraph = getParagraphs(initial)[0]!;
    const h = imageHarness(initial);
    h.ops.startImageDrag(
      paragraph.id,
      0,
      pointerEvent("pointerdown", 100, 100),
      {
        left: 0,
        top: 0,
        width: 200,
        height: 100,
      },
    );
    window.dispatchEvent(pointerEvent("pointermove", 130, 120));
    window.dispatchEvent(pointerEvent("pointermove", 150, 140));

    // No canonical writes during the drag; the preview carries the total.
    expect(h.writes()).toBe(0);
    expect(h.state()).toBe(initial);
    expect(floatingDragPreview()).toEqual({
      paragraphId: paragraph.id,
      startOffset: 0,
      dx: 50,
      dy: 40,
    });
    expect(h.history().undoStack).toHaveLength(0);

    window.dispatchEvent(pointerEvent("pointerup", 150, 140));
    expect(floatingDragPreview()).toBeNull();
    expect(h.writes()).toBe(1);
    expect(h.history().undoStack).toHaveLength(1);
    const image = getRunImage(getParagraphs(h.state())[0]!.runs[0]!)!;
    expect(image.floating?.positionH?.offset).toBeCloseTo(
      (10 + 50) * EMU_PER_PX,
      6,
    );
    expect(image.floating?.positionV?.offset).toBeCloseTo(
      (20 + 40) * EMU_PER_PX,
      6,
    );
  });

  it("cancels without writes when the preview is active", () => {
    const initial = imageState();
    const paragraph = getParagraphs(initial)[0]!;
    const h = imageHarness(initial);
    h.ops.startImageDrag(
      paragraph.id,
      0,
      pointerEvent("pointerdown", 100, 100),
      {
        left: 0,
        top: 0,
        width: 200,
        height: 100,
      },
    );
    window.dispatchEvent(pointerEvent("pointermove", 160, 150));
    expect(floatingDragPreview()).not.toBeNull();

    window.dispatchEvent(
      Object.assign(new KeyboardEvent("keydown", { key: "Escape" }), {
        pointerId: 1,
      }),
    );
    expect(floatingDragPreview()).toBeNull();
    expect(h.writes()).toBe(0);
    expect(h.state()).toBe(initial);
    expect(h.history().undoStack).toHaveLength(0);
  });
});

function textBoxState(): EditorState {
  const paragraph = createEditorParagraphFromRuns([
    {
      text: "\uFFFC",
      textBox: {
        width: 150,
        height: 100,
        blocks: [],
        floating: {
          type: "floating",
          wrap: "square",
          positionH: { relativeFrom: "column", offset: 10 * EMU_PER_PX },
          positionV: { relativeFrom: "paragraph", offset: 20 * EMU_PER_PX },
        },
      },
    },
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

describe("transient drag preview (text box)", () => {
  it("previews without canonical writes and commits once on pointerup", () => {
    const initial = textBoxState();
    const paragraph = getParagraphs(initial)[0]!;
    let current = initial;
    let writes = 0;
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
        writes += 1;
        current = next;
      },
      updateHistoryState: (updater): void => {
        history = updater(history);
      },
      focusInput: vi.fn(),
      cloneState: (state): EditorState => state,
      logger: createEditorLogger("test"),
      zoomFactor: () => 1,
      useDragPreview: true,
    });

    ops.startTextBoxBodyDrag(
      paragraph.id,
      0,
      pointerEvent("pointerdown", 100, 100),
    );
    window.dispatchEvent(pointerEvent("pointermove", 140, 130));
    expect(writes).toBe(0);
    expect(current).toBe(initial);
    expect(floatingDragPreview()).toEqual({
      paragraphId: paragraph.id,
      startOffset: 0,
      dx: 40,
      dy: 30,
    });

    window.dispatchEvent(pointerEvent("pointerup", 140, 130));
    expect(floatingDragPreview()).toBeNull();
    expect(writes).toBe(1);
    expect(history.undoStack).toHaveLength(1);
    const box = getRunTextBox(getParagraphs(current)[0]!.runs[0]!)!;
    expect(box.floating?.positionH?.offset).toBeCloseTo(50 * EMU_PER_PX, 6);
    expect(box.floating?.positionV?.offset).toBeCloseTo(50 * EMU_PER_PX, 6);
  });
});

describe("transient preview (resize session)", () => {
  it("previews the frame without canonical writes and commits once", () => {
    const initial = imageState();
    const paragraph = getParagraphs(initial)[0]!;
    let current = initial;
    let writes = 0;
    let history: EditorHistoryState = {
      undoStack: [],
      redoStack: [],
      lastTransactionMeta: null,
    };
    const session = createResizeSession(
      {
        label: "image",
        getSelected: (state) => {
          const image = getRunImage(getParagraphs(state)[0]!.runs[0]!);
          return image ? { width: image.width, height: image.height } : null;
        },
        getRotation: (state): number => getSelectedImageRotation(state),
        applyResize: (
          state,
          width,
          height,
          direction,
          centerShift,
          delta,
        ): EditorState =>
          resizeSelectedImage(state, width, height, {
            handleDirection: direction,
            centerShift,
            widthDelta: delta.width,
            heightDelta: delta.height,
          }),
        getMaxWidth: (): number => 4000,
      },
      {
        get state(): EditorState {
          return current;
        },
        applyState: (next): void => {
          writes += 1;
          current = next;
        },
        updateHistoryState: (updater): void => {
          history = updater(history);
        },
        cloneState: (source): EditorState => source,
        focusInput: (): void => undefined,
        logger: createEditorLogger("test"),
        useDragPreview: true,
      },
    );

    session.start(
      paragraph.id,
      0,
      "se",
      pointerEvent("pointerdown", 300, 200),
      current,
      {
        center: { x: 200, y: 150 },
        width: 200,
        height: 100,
        rotationDeg: 0,
      },
    );
    window.dispatchEvent(pointerEvent("pointermove", 350, 200));
    expect(writes).toBe(0);
    expect(current).toBe(initial);
    // SE drag of +50px: width 250, center shifts +25, left = 225 - 125.
    expect(floatingDragPreview()?.frame).toEqual({
      left: 100,
      top: 100,
      width: 250,
      height: 100,
    });

    window.dispatchEvent(pointerEvent("pointerup", 350, 200));
    expect(floatingDragPreview()).toBeNull();
    expect(writes).toBe(1);
    expect(history.undoStack).toHaveLength(1);
    const image = getRunImage(getParagraphs(current)[0]!.runs[0]!)!;
    expect(image.width).toBe(250);
    session.stop();
  });

  it("cancels a resize preview without writes", () => {
    const initial = imageState();
    const paragraph = getParagraphs(initial)[0]!;
    let current = initial;
    let writes = 0;
    const session = createResizeSession(
      {
        label: "image",
        getSelected: (state) => {
          const image = getRunImage(getParagraphs(state)[0]!.runs[0]!);
          return image ? { width: image.width, height: image.height } : null;
        },
        applyResize: (state, width, height): EditorState =>
          resizeSelectedImage(state, width, height),
        getMaxWidth: (): number => 4000,
      },
      {
        get state(): EditorState {
          return current;
        },
        applyState: (next): void => {
          writes += 1;
          current = next;
        },
        updateHistoryState: vi.fn(),
        cloneState: (source): EditorState => source,
        focusInput: (): void => undefined,
        logger: createEditorLogger("test"),
        useDragPreview: true,
      },
    );
    session.start(
      paragraph.id,
      0,
      "se",
      pointerEvent("pointerdown", 300, 200),
      current,
      { center: { x: 200, y: 150 }, width: 200, height: 100, rotationDeg: 0 },
    );
    window.dispatchEvent(pointerEvent("pointermove", 380, 200));
    expect(floatingDragPreview()).not.toBeNull();
    window.dispatchEvent(pointerEvent("pointercancel", 380, 200));
    expect(floatingDragPreview()).toBeNull();
    expect(writes).toBe(0);
    expect(current).toBe(initial);
    session.stop();
  });
});

describe("transient preview (rotate session)", () => {
  it("previews rotation without canonical writes and commits once", () => {
    const initial = imageState();
    const paragraph = getParagraphs(initial)[0]!;
    let current = initial;
    let writes = 0;
    let history: EditorHistoryState = {
      undoStack: [],
      redoStack: [],
      lastTransactionMeta: null,
    };
    const overlay = document.createElement("div");
    overlay.className = "oasis-editor-selection-overlay";
    const handle = document.createElement("button");
    overlay.appendChild(handle);
    document.body.appendChild(overlay);
    const session = createRotateSession(
      {
        label: "image",
        getRotation: (state): number => getSelectedImageRotation(state),
        applyRotate: (state, rotation): EditorState =>
          rotateSelectedImage(state, rotation),
      },
      {
        get state(): EditorState {
          return current;
        },
        applyState: (next): void => {
          writes += 1;
          current = next;
        },
        updateHistoryState: (updater): void => {
          history = updater(history);
        },
        cloneState: (source): EditorState => source,
        focusInput: (): void => undefined,
        logger: createEditorLogger("test"),
        useDragPreview: true,
      },
    );

    const start = Object.assign(new Event("pointerdown"), {
      pointerId: 1,
      clientX: 0,
      clientY: -70,
      shiftKey: false,
    }) as unknown as PointerEvent & { currentTarget: HTMLElement };
    Object.defineProperty(start, "currentTarget", { value: handle });
    session.start(paragraph.id, 0, start, current);
    // Pointer at bearing 90deg (east of the knob pivot at origin).
    window.dispatchEvent(pointerEvent("pointermove", 70, 0));
    expect(writes).toBe(0);
    expect(current).toBe(initial);
    expect(floatingDragPreview()?.rotation).toBeCloseTo(90, 5);

    window.dispatchEvent(pointerEvent("pointerup", 70, 0));
    expect(floatingDragPreview()).toBeNull();
    expect(writes).toBe(1);
    expect(history.undoStack).toHaveLength(1);
    const image = getRunImage(getParagraphs(current)[0]!.runs[0]!)!;
    expect(image.rotation).toBeCloseTo(90, 5);
    session.stop();
    handle.remove();
  });
});
