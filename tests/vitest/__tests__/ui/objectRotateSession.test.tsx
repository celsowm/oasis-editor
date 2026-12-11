/**
 * OT-03 rotation gesture wiring: the object rotates relative to its current
 * angle, Shift snaps, Escape cancels, and history gets exactly one entry.
 */
import { describe, expect, it } from "vitest";
import {
  getParagraphs,
  getRunImage,
  paragraphOffsetToPosition,
  type EditorImageRunData,
  type EditorState,
} from "@/core/model.js";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import {
  getSelectedImageRotation,
  rotateSelectedImage,
} from "@/core/commands/image.js";
import { createRotateSession } from "@/app/controllers/createRotateSession.js";
import { floatingDragPreview } from "@/ui/canvas/dragPreview.js";
import type { EditorHistoryState } from "@/ui/editorHistory.js";
import { createEditorLogger } from "@/utils/logger.js";

function buildImageState(image: EditorImageRunData): EditorState {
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

function pointerEvent(
  type: string,
  point: { x: number; y: number },
  shiftKey = false,
  pointerId = 1,
): PointerEvent {
  return Object.assign(new Event(type), {
    pointerId,
    clientX: point.x,
    clientY: point.y,
    shiftKey,
  }) as unknown as PointerEvent;
}

function atBearing(bearingDeg: number, radius = 70): { x: number; y: number } {
  const radians = (bearingDeg * Math.PI) / 180;
  return {
    x: Math.sin(radians) * radius,
    y: -Math.cos(radians) * radius,
  };
}

function mountOverlay(): HTMLButtonElement {
  const overlay = document.createElement("div");
  overlay.className = "oasis-editor-selection-overlay";
  const handle = document.createElement("button");
  overlay.appendChild(handle);
  document.body.appendChild(overlay);
  return handle;
}

function startEvent(
  target: HTMLElement,
  point: { x: number; y: number },
): PointerEvent & { currentTarget: HTMLElement } {
  return {
    pointerId: 1,
    clientX: point.x,
    clientY: point.y,
    shiftKey: false,
    currentTarget: target,
    preventDefault: (): void => undefined,
    stopPropagation: (): void => undefined,
  } as unknown as PointerEvent & { currentTarget: HTMLElement };
}

function harness(rotation: number): {
  paragraphId: string;
  handle: HTMLButtonElement;
  session: ReturnType<typeof createRotateSession>;
  state: () => EditorState;
  setState: (next: EditorState) => void;
  history: () => EditorHistoryState;
  rotation: () => number;
} {
  const initial = buildImageState({
    src: "asset:1",
    width: 200,
    height: 100,
    rotation,
  });
  const paragraphId = getParagraphs(initial)[0]!.id;
  let current = initial;
  let history: EditorHistoryState = {
    undoStack: [],
    redoStack: [],
    lastTransactionMeta: null,
  };

  const session = createRotateSession(
    {
      label: "image",
      getRotation: (state): number => getSelectedImageRotation(state),
      applyRotate: (state, nextRotation): EditorState =>
        rotateSelectedImage(state, nextRotation),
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
    },
  );

  return {
    paragraphId,
    handle: mountOverlay(),
    session,
    state: (): EditorState => current,
    setState: (next): void => {
      current = next;
    },
    history: (): EditorHistoryState => history,
    rotation: (): number => {
      const image = getRunImage(getParagraphs(current)[0]!.runs[0]!);
      return image?.rotation ?? 0;
    },
  };
}

describe("rotate session gesture lifecycle", () => {
  it("rotates relative to the current angle and commits one history entry", () => {
    const h = harness(30);
    h.session.start(
      h.paragraphId,
      0,
      startEvent(h.handle, { x: 0, y: -50 }),
      h.state(),
    );
    // Bearing 0° → 90°, so the 30° object becomes 120° (preview mid-drag).
    window.dispatchEvent(pointerEvent("pointermove", { x: 50, y: 0 }));
    expect(floatingDragPreview()?.rotation).toBeCloseTo(120, 6);
    expect(h.rotation()).toBeCloseTo(30, 6);
    expect(h.history().undoStack).toHaveLength(0);

    window.dispatchEvent(pointerEvent("pointerup", { x: 50, y: 0 }));
    expect(h.rotation()).toBeCloseTo(120, 6);
    expect(h.history().undoStack).toHaveLength(1);
    h.session.stop();
  });

  it("cancels on Escape and restores the starting angle", () => {
    const h = harness(30);
    h.session.start(
      h.paragraphId,
      0,
      startEvent(h.handle, { x: 0, y: -50 }),
      h.state(),
    );
    window.dispatchEvent(pointerEvent("pointermove", { x: 50, y: 0 }));
    expect(floatingDragPreview()?.rotation).toBeCloseTo(120, 6);

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));

    expect(h.rotation()).toBeCloseTo(30, 6);
    expect(h.history().undoStack).toHaveLength(0);
    h.session.stop();
  });

  it("snaps to 15° while Shift is held and resumes continuous rotation", () => {
    const h = harness(30);
    h.session.start(
      h.paragraphId,
      0,
      startEvent(h.handle, atBearing(0)),
      h.state(),
    );
    // 30° base + 40° bearing change = 70°, snapped to 75°.
    window.dispatchEvent(pointerEvent("pointermove", atBearing(40), true));
    expect(floatingDragPreview()?.rotation).toBeCloseTo(75, 6);

    // +2° more without Shift: 72°, continuous.
    window.dispatchEvent(pointerEvent("pointermove", atBearing(42)));
    expect(floatingDragPreview()?.rotation).toBeCloseTo(72, 3);
    h.session.stop();
  });

  it("does not push history when the knob is pressed without moving", () => {
    const h = harness(30);
    h.session.start(
      h.paragraphId,
      0,
      startEvent(h.handle, { x: 0, y: -50 }),
      h.state(),
    );
    window.dispatchEvent(pointerEvent("pointermove", { x: 0, y: -50 }));
    expect(h.rotation()).toBeCloseTo(30, 6);

    window.dispatchEvent(pointerEvent("pointerup", { x: 0, y: -50 }));
    expect(h.rotation()).toBeCloseTo(30, 6);
    expect(h.history().undoStack).toHaveLength(0);
    h.session.stop();
  });

  // Engine 3.1 (§3): a secondary pointer's cancel/move/up must not
  // interrupt, steer, or commit the primary pointer's rotation.
  it("ignores a secondary pointer's move, cancel and up", () => {
    const h = harness(30);
    h.session.start(
      h.paragraphId,
      0,
      startEvent(h.handle, { x: 0, y: -50 }),
      h.state(),
    );
    window.dispatchEvent(pointerEvent("pointermove", { x: 50, y: 0 }));
    expect(floatingDragPreview()?.rotation).toBeCloseTo(120, 6);

    window.dispatchEvent(
      pointerEvent("pointermove", { x: -50, y: 0 }, false, 2),
    );
    window.dispatchEvent(
      pointerEvent("pointercancel", { x: -50, y: 0 }, false, 2),
    );
    window.dispatchEvent(pointerEvent("pointerup", { x: -50, y: 0 }, false, 2));
    expect(floatingDragPreview()?.rotation).toBeCloseTo(120, 6);
    expect(h.history().undoStack).toHaveLength(0);

    // Primary continues to bearing 180°: 30 + 180 = 210, one history entry.
    window.dispatchEvent(pointerEvent("pointermove", { x: 0, y: 50 }));
    window.dispatchEvent(pointerEvent("pointerup", { x: 0, y: 50 }));
    expect(h.rotation()).toBeCloseTo(210, 6);
    expect(h.history().undoStack).toHaveLength(1);
    h.session.stop();
  });

  // Engine 3.1 (§19): paragraph vanishing mid-rotation skips the canonical
  // write and must not push phantom history.
  it("pushes no history when the paragraph vanishes before commit", () => {
    const h = harness(30);
    h.session.start(
      h.paragraphId,
      0,
      startEvent(h.handle, { x: 0, y: -50 }),
      h.state(),
    );
    window.dispatchEvent(pointerEvent("pointermove", { x: 50, y: 0 }));
    h.setState(
      createEditorStateFromDocument(
        createEditorDocument([
          createEditorParagraphFromRuns([{ text: "other" }]),
        ]),
      ),
    );
    window.dispatchEvent(pointerEvent("pointerup", { x: 50, y: 0 }));
    expect(h.history().undoStack).toHaveLength(0);
    h.session.stop();
  });
});
