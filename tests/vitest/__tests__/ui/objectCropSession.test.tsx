/**
 * Engine 3.0 crop lifecycle: pointercancel/Escape restore the pre-crop
 * state without history (previously a cancelled crop committed), a no-op
 * press-release creates no undo entry, and a real crop creates exactly one.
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
import { createCropSession } from "@/app/controllers/createCropSession.js";
import type { EditorHistoryState } from "@/ui/editorHistory.js";
import { createEditorLogger } from "@/utils/logger.js";

function buildImageState(image: EditorImageRunData): EditorState {
  const paragraph = createEditorParagraphFromRuns([
    { text: "\uFFFC", image },
    { text: "after" },
  ]);
  const base = createEditorStateFromDocument(
    createEditorDocument([paragraph]),
  );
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

function currentImage(state: EditorState): EditorImageRunData {
  const image = getRunImage(getParagraphs(state)[0]!.runs[0]!);
  if (!image) throw new Error("image run missing");
  return image;
}

function harness(): {
  paragraphId: string;
  session: ReturnType<typeof createCropSession>;
  state: () => EditorState;
  history: () => EditorHistoryState;
} {
  const initial = buildImageState({ src: "asset:1", width: 200, height: 100 });
  const paragraphId = getParagraphs(initial)[0]!.id;
  let current = initial;
  let history: EditorHistoryState = {
    undoStack: [],
    redoStack: [],
    lastTransactionMeta: null,
  };
  const session = createCropSession({
    get state(): EditorState {
      return current;
    },
    applyState: (next): void => {
      current = next;
    },
    updateHistoryState: (updater): void => {
      history = updater(history);
    },
    cloneState: (source): EditorState => structuredCloneSafe(source),
    focusInput: (): void => undefined,
    logger: createEditorLogger("test"),
  });
  return {
    paragraphId,
    session,
    state: (): EditorState => current,
    history: (): EditorHistoryState => history,
  };
}

// The cancel path restores a clone; structuredClone is unavailable for the
// editor state graph in jsdom, so fall back to a JSON round-trip copy.
function structuredCloneSafe(source: EditorState): EditorState {
  return JSON.parse(JSON.stringify(source)) as EditorState;
}

describe("crop session gesture lifecycle", () => {
  it("commits exactly one history entry for a crop that changed", () => {
    const h = harness();
    h.session.start(
      h.paragraphId,
      0,
      "se",
      pointerEvent("pointerdown", { x: 200, y: 100 }),
      h.state(),
    );
    window.dispatchEvent(pointerEvent("pointermove", { x: 150, y: 75 }));
    expect(currentImage(h.state()).width).toBe(150);
    expect(h.history().undoStack).toHaveLength(0);

    window.dispatchEvent(pointerEvent("pointerup", { x: 150, y: 75 }));
    expect(h.history().undoStack).toHaveLength(1);
    expect(currentImage(h.state()).width).toBe(150);
    h.session.stop();
  });

  it("creates no history entry for a press released without moving", () => {
    const h = harness();
    h.session.start(
      h.paragraphId,
      0,
      "se",
      pointerEvent("pointerdown", { x: 200, y: 100 }),
      h.state(),
    );
    window.dispatchEvent(pointerEvent("pointerup", { x: 200, y: 100 }));
    expect(h.history().undoStack).toHaveLength(0);
    expect(currentImage(h.state()).width).toBe(200);
    h.session.stop();
  });

  it("restores the pre-crop state on pointercancel without history", () => {
    const h = harness();
    h.session.start(
      h.paragraphId,
      0,
      "se",
      pointerEvent("pointerdown", { x: 200, y: 100 }),
      h.state(),
    );
    window.dispatchEvent(pointerEvent("pointermove", { x: 150, y: 75 }));
    expect(currentImage(h.state()).width).toBe(150);

    window.dispatchEvent(pointerEvent("pointercancel", { x: 150, y: 75 }));
    expect(currentImage(h.state()).width).toBe(200);
    expect(currentImage(h.state()).crop?.right ?? 0).toBe(0);
    expect(h.history().undoStack).toHaveLength(0);
    h.session.stop();
  });

  it("restores the pre-crop state on Escape without history", () => {
    const h = harness();
    h.session.start(
      h.paragraphId,
      0,
      "se",
      pointerEvent("pointerdown", { x: 200, y: 100 }),
      h.state(),
    );
    window.dispatchEvent(pointerEvent("pointermove", { x: 150, y: 75 }));
    expect(currentImage(h.state()).width).toBe(150);

    window.dispatchEvent(
      Object.assign(new Event("keydown"), { key: "Escape" }),
    );
    expect(currentImage(h.state()).width).toBe(200);
    expect(h.history().undoStack).toHaveLength(0);
    h.session.stop();
  });

  // Engine 3.1 (§3): crop already filtered cancellation by owner; pin the
  // invariant so a refactor cannot regress it — a secondary pointer's
  // cancel must not restore/abort the primary pointer's crop.
  it("ignores a secondary pointer's cancel and commits the primary crop once", () => {
    const h = harness();
    h.session.start(
      h.paragraphId,
      0,
      "se",
      pointerEvent("pointerdown", { x: 200, y: 100 }),
      h.state(),
    );
    window.dispatchEvent(pointerEvent("pointermove", { x: 150, y: 75 }));
    expect(currentImage(h.state()).width).toBe(150);

    window.dispatchEvent(pointerEvent("pointercancel", { x: 300, y: 200 }, 2));
    window.dispatchEvent(pointerEvent("pointermove", { x: 320, y: 220 }, 2));
    window.dispatchEvent(pointerEvent("pointerup", { x: 320, y: 220 }, 2));
    expect(currentImage(h.state()).width).toBe(150);
    expect(h.history().undoStack).toHaveLength(0);

    window.dispatchEvent(pointerEvent("pointermove", { x: 140, y: 70 }));
    window.dispatchEvent(pointerEvent("pointerup", { x: 140, y: 70 }));
    expect(currentImage(h.state()).width).toBe(140);
    expect(h.history().undoStack).toHaveLength(1);
    h.session.stop();
  });
});
