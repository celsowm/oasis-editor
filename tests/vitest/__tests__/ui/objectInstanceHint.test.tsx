/**
 * OT-02 repeated instances: a pointer hit on a painted occurrence records that
 * page as the selection hint, so the overlay targets the clicked instance
 * instead of falling back to the first page.
 */
import { describe, expect, it, vi } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import {
  getDocumentParagraphs,
  getParagraphs,
  paragraphOffsetToPosition,
  type EditorState,
} from "@/core/model.js";
import { createEditorSurfaceEvents } from "@/app/controllers/useEditorSurfaceEvents.js";
import type { SurfaceHit } from "@/ui/canvas/CanvasHitTestService.js";
import { createEditorLogger } from "@/utils/logger.js";

type RunInput = Parameters<typeof createEditorParagraphFromRuns>[0][number];

function buildState(run: RunInput): EditorState {
  const paragraph = createEditorParagraphFromRuns([run, { text: "after" }]);
  const base = createEditorStateFromDocument(createEditorDocument([paragraph]));
  return {
    ...base,
    selection: {
      anchor: paragraphOffsetToPosition(paragraph, 0),
      focus: paragraphOffsetToPosition(paragraph, 0),
    },
  };
}

function pointerDown(clientX: number, clientY: number): PointerEvent {
  return Object.assign(new Event("pointerdown"), {
    button: 0,
    detail: 1,
    pointerId: 1,
    pointerType: "mouse",
    clientX,
    clientY,
    shiftKey: false,
    altKey: false,
  }) as unknown as PointerEvent;
}

function harness(
  initial: EditorState,
  hit: SurfaceHit,
): {
  surface: ReturnType<typeof createEditorSurfaceEvents>;
  state: () => EditorState;
  hint: () => unknown;
  startImageDrag: ReturnType<typeof vi.fn>;
  startTextBoxBodyDrag: ReturnType<typeof vi.fn>;
} {
  let current = initial;
  const hints: unknown[] = [];
  const startImageDrag = vi.fn();
  const startTextBoxBodyDrag = vi.fn();
  const surface = createEditorSurfaceEvents({
    state: () => current,
    applyState: (next): void => {
      current = next;
    },
    tableResize: { handlePointerDown: () => false },
    imageOps: { stopImageDrag: vi.fn(), stopImageResize: vi.fn(), startImageDrag },
    textBoxOps: { startTextBoxBodyDrag },
    clearPendingCaretTextStyle: vi.fn(),
    clearPreferredColumn: vi.fn(),
    resetTransactionGrouping: vi.fn(),
    focusInputAfterPointerSelection: vi.fn(),
    focusInputSync: vi.fn(),
    resolveSurfaceHitAtPoint: () => hit,
    getParagraphById: (doc, id) =>
      getDocumentParagraphs(doc).find((paragraph) => paragraph.id === id),
    reportCaretVisualHint: (hint): void => {
      hints.push(hint);
    },
    openEquationDialog: vi.fn(),
    logger: createEditorLogger("test"),
  });
  return {
    surface,
    state: () => current,
    hint: () => hints[hints.length - 1],
    startImageDrag,
    startTextBoxBodyDrag,
  };
}

function hitFor(
  state: EditorState,
  object: { startOffset: number; endOffset: number; top: number; pageIndex: number },
  kind: "image" | "textBox",
): SurfaceHit {
  const paragraph = getParagraphs(state)[0]!;
  const bounds = {
    paragraphId: paragraph.id,
    paragraphOffset: 0,
    startOffset: object.startOffset,
    endOffset: object.endOffset,
    left: 10,
    top: object.top,
    width: 30,
    height: 40,
    pageIndex: object.pageIndex,
  };
  const base = {
    zone: "main" as const,
    paragraphId: paragraph.id,
    paragraphOffset: 0,
    position: paragraphOffsetToPosition(paragraph, 0),
    source: "canvas-layout" as const,
    resolvedFromParagraph: true,
  };
  return { ...base, [kind]: bounds } as SurfaceHit;
}

describe("repeated object instance hints", () => {
  it("records the clicked page for an image occurrence", () => {
    const state = buildState({
      text: "\uFFFC",
      image: { src: "data:image/png;base64,AA==", width: 20, height: 20 },
    });
    const hit = hitFor(
      state,
      { startOffset: 0, endOffset: 1, top: 284, pageIndex: 3 },
      "image",
    );
    const h = harness(state, hit);

    h.surface.handleSurfacePointerDown(pointerDown(10, 10));

    expect(h.hint()).toEqual({
      paragraphId: getParagraphs(state)[0]!.id,
      offset: 0,
      top: 284,
      pageIndex: 3,
    });
    expect(h.startImageDrag).toHaveBeenCalledWith(
      getParagraphs(state)[0]!.id,
      0,
      expect.anything(),
      { left: 10, top: 284, width: 30, height: 40 },
    );
    const anchor = h.state().selection.anchor;
    expect(anchor.offset).toBe(0);
    expect(h.state().selection.focus.offset).toBe(1);
  });

  it("records the clicked page for a text box occurrence", () => {
    const state = buildState({
      text: "\uFFFC",
      textBox: {
        width: 100,
        height: 50,
        blocks: [],
        floating: {
          type: "floating",
          wrap: "square",
          positionH: { relativeFrom: "column", offset: 0 },
          positionV: { relativeFrom: "paragraph", offset: 0 },
        },
      },
    });
    const hit = hitFor(
      state,
      { startOffset: 0, endOffset: 1, top: 580, pageIndex: 2 },
      "textBox",
    );
    const h = harness(state, hit);

    h.surface.handleSurfacePointerDown(pointerDown(10, 10));

    expect(h.hint()).toEqual({
      paragraphId: getParagraphs(state)[0]!.id,
      offset: 0,
      top: 580,
      pageIndex: 2,
    });
    expect(h.startTextBoxBodyDrag).toHaveBeenCalledWith(
      getParagraphs(state)[0]!.id,
      0,
      expect.anything(),
    );
  });
});
