/**
 * OT-03 gesture lifecycle wiring: resize sessions commit once, cancel without
 * touching history, and treat a click without movement as a no-op.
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
  resizeSelectedImage,
} from "@/core/commands/image.js";
import { createResizeSession } from "@/app/controllers/createResizeSession.js";
import {
  createInteractionCoordinator,
  type InteractionCoordinator,
} from "@/app/controllers/interactionCoordinator.js";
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
  pointerId = 1,
): PointerEvent {
  return Object.assign(new Event(type), {
    pointerId,
    clientX: point.x,
    clientY: point.y,
    shiftKey: false,
  }) as unknown as PointerEvent;
}

function startEvent(point: { x: number; y: number }): PointerEvent {
  return pointerEvent("pointerdown", point);
}

function currentImageSize(state: EditorState): {
  width: number;
  height: number;
} {
  const image = getRunImage(getParagraphs(state)[0]!.runs[0]!);
  if (!image) throw new Error("image run missing");
  return { width: image.width, height: image.height };
}

function harness(
  rotation = 0,
  interactionCoordinator?: InteractionCoordinator,
): {
  paragraphId: string;
  session: ReturnType<typeof createResizeSession>;
  state: () => EditorState;
  setState: (next: EditorState) => void;
  history: () => EditorHistoryState;
  applied: EditorState[];
} {
  const initial = buildImageState({
    src: "asset:1",
    width: 200,
    height: 100,
    rotation: rotation === 0 ? undefined : rotation,
  });
  const paragraphId = getParagraphs(initial)[0]!.id;
  let current = initial;
  let history: EditorHistoryState = {
    undoStack: [],
    redoStack: [],
    lastTransactionMeta: null,
  };
  const applied: EditorState[] = [];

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
        current = next;
        applied.push(next);
      },
      updateHistoryState: (updater): void => {
        history = updater(history);
      },
      cloneState: (source): EditorState => source,
      focusInput: (): void => undefined,
      logger: createEditorLogger("test"),
      interactionCoordinator,
    },
  );

  return {
    paragraphId,
    session,
    state: (): EditorState => current,
    setState: (next): void => {
      current = next;
    },
    history: (): EditorHistoryState => history,
    applied,
  };
}

describe("resize session gesture lifecycle", () => {
  it("applies live previews and commits one history entry on pointerup", () => {
    const h = harness();
    h.session.start(
      h.paragraphId,
      0,
      "se",
      startEvent({ x: 100, y: 100 }),
      h.state(),
    );
    window.dispatchEvent(pointerEvent("pointermove", { x: 150, y: 100 }));

    expect(currentImageSize(h.state())).toEqual({ width: 250, height: 100 });
    expect(h.history().undoStack).toHaveLength(0);

    window.dispatchEvent(pointerEvent("pointerup", { x: 150, y: 100 }));

    expect(h.history().undoStack).toHaveLength(1);
    expect(currentImageSize(h.state())).toEqual({ width: 250, height: 100 });
    h.session.stop();
  });

  it("restores the initial size on pointercancel without pushing undo", () => {
    const h = harness();
    h.session.start(
      h.paragraphId,
      0,
      "se",
      startEvent({ x: 100, y: 100 }),
      h.state(),
    );
    window.dispatchEvent(pointerEvent("pointermove", { x: 180, y: 140 }));
    expect(currentImageSize(h.state()).width).toBeGreaterThan(200);

    window.dispatchEvent(pointerEvent("pointercancel", { x: 180, y: 140 }));

    expect(currentImageSize(h.state())).toEqual({ width: 200, height: 100 });
    expect(h.history().undoStack).toHaveLength(0);
    h.session.stop();
  });

  it("restores the initial size on Escape without pushing undo", () => {
    const h = harness();
    h.session.start(
      h.paragraphId,
      0,
      "e",
      startEvent({ x: 100, y: 100 }),
      h.state(),
    );
    window.dispatchEvent(pointerEvent("pointermove", { x: 160, y: 100 }));
    expect(currentImageSize(h.state()).width).toBe(260);

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));

    expect(currentImageSize(h.state())).toEqual({ width: 200, height: 100 });
    expect(h.history().undoStack).toHaveLength(0);
    h.session.stop();
  });

  it("does not push history when the pointer never moves", () => {
    const h = harness();
    h.session.start(
      h.paragraphId,
      0,
      "se",
      startEvent({ x: 100, y: 100 }),
      h.state(),
    );
    window.dispatchEvent(pointerEvent("pointerup", { x: 100, y: 100 }));

    expect(h.history().undoStack).toHaveLength(0);
    expect(currentImageSize(h.state())).toEqual({ width: 200, height: 100 });
    h.session.stop();
  });

  it("projects the page-space delta into the rotated local axes", () => {
    const h = harness(90);
    h.session.start(
      h.paragraphId,
      0,
      "e",
      startEvent({ x: 100, y: 100 }),
      h.state(),
    );
    // At 90° the local +x axis points down the page: a vertical drag grows
    // the width instead of the height.
    window.dispatchEvent(pointerEvent("pointermove", { x: 100, y: 150 }));

    expect(currentImageSize(h.state())).toEqual({ width: 250, height: 100 });
    window.dispatchEvent(pointerEvent("pointerup", { x: 100, y: 150 }));
    expect(h.history().undoStack).toHaveLength(1);
    h.session.stop();
  });

  it("keeps fractional dimensions across preview updates", () => {
    const h = harness();
    h.session.start(
      h.paragraphId,
      0,
      "se",
      startEvent({ x: 100, y: 100 }),
      h.state(),
    );
    window.dispatchEvent(pointerEvent("pointermove", { x: 130.4, y: 100 }));

    expect(currentImageSize(h.state()).width).toBeCloseTo(230.4, 9);
    window.dispatchEvent(pointerEvent("pointerup", { x: 130.4, y: 100 }));
    expect(h.history().undoStack).toHaveLength(1);
    h.session.stop();
  });

  // Engine 3.1 (§3): pointercancel must respect ownership. A secondary
  // pointer (second finger, browser scroll takeover) cancelling must not
  // terminate the primary pointer's resize, and its move/up must neither
  // steer nor commit the gesture.
  it("ignores a secondary pointer's move, cancel and up", () => {
    const h = harness();
    h.session.start(
      h.paragraphId,
      0,
      "se",
      startEvent({ x: 100, y: 100 }),
      h.state(),
    );
    window.dispatchEvent(pointerEvent("pointermove", { x: 150, y: 100 }));
    expect(currentImageSize(h.state()).width).toBe(250);

    window.dispatchEvent(pointerEvent("pointermove", { x: 400, y: 400 }, 2));
    expect(currentImageSize(h.state()).width).toBe(250);
    window.dispatchEvent(
      pointerEvent("pointercancel", { x: 400, y: 400 }, 2),
    );
    window.dispatchEvent(pointerEvent("pointerup", { x: 400, y: 400 }, 2));
    expect(h.history().undoStack).toHaveLength(0);

    // The primary pointer continues and commits exactly one transformation.
    window.dispatchEvent(pointerEvent("pointermove", { x: 170, y: 110 }));
    window.dispatchEvent(pointerEvent("pointerup", { x: 170, y: 110 }));
    expect(currentImageSize(h.state())).toEqual({ width: 270, height: 110 });
    expect(h.history().undoStack).toHaveLength(1);
    h.session.stop();
  });

  // Engine 3.1 (§19): if the owning paragraph disappears mid-gesture, the
  // canonical write is skipped and no phantom history entry may be pushed
  // (preview path; the moved size was only ever in the preview store).
  it("pushes no history when the paragraph vanishes before commit", () => {
    const h = harness();
    h.session.start(
      h.paragraphId,
      0,
      "se",
      startEvent({ x: 100, y: 100 }),
      h.state(),
      {
        center: { x: 100, y: 50 },
        width: 200,
        height: 100,
        rotationDeg: 0,
      },
    );
    window.dispatchEvent(pointerEvent("pointermove", { x: 160, y: 120 }));
    h.setState(
      createEditorStateFromDocument(
        createEditorDocument([
          createEditorParagraphFromRuns([{ text: "other" }]),
        ]),
      ),
    );
    window.dispatchEvent(pointerEvent("pointerup", { x: 160, y: 120 }));
    expect(h.history().undoStack).toHaveLength(0);
    h.session.stop();
  });

  // Engine 3.1 (§4): while another controller owns the editor's single
  // interaction slot, resize must not start — no state change, no preview
  // side effects, no history — and must work again after release.
  it("refuses to start while a competing gesture owns the coordinator", () => {
    const coordinator = createInteractionCoordinator();
    const h = harness(0, coordinator);
    const competingRelease = coordinator.acquire("object-drag");
    expect(competingRelease).not.toBeNull();

    h.session.start(
      h.paragraphId,
      0,
      "se",
      startEvent({ x: 100, y: 100 }),
      h.state(),
    );
    window.dispatchEvent(pointerEvent("pointermove", { x: 180, y: 100 }));
    window.dispatchEvent(pointerEvent("pointerup", { x: 180, y: 100 }));
    expect(currentImageSize(h.state())).toEqual({ width: 200, height: 100 });
    expect(h.history().undoStack).toHaveLength(0);
    expect(coordinator.activeMode()).toBe("object-drag");

    competingRelease?.();
    h.session.start(
      h.paragraphId,
      0,
      "se",
      startEvent({ x: 100, y: 100 }),
      h.state(),
    );
    expect(coordinator.activeMode()).toBe("object-resize");
    window.dispatchEvent(pointerEvent("pointermove", { x: 150, y: 100 }));
    window.dispatchEvent(pointerEvent("pointerup", { x: 150, y: 100 }));
    expect(currentImageSize(h.state())).toEqual({ width: 250, height: 100 });
    expect(h.history().undoStack).toHaveLength(1);
    expect(coordinator.isActive()).toBe(false);
    h.session.stop();
  });
});
