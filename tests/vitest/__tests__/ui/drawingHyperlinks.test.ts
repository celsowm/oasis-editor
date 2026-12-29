import { describe, expect, it, vi } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import { paragraphOffsetToPosition, type EditorState } from "@/core/model.js";
import { createEditorSurfaceEvents } from "@/app/controllers/useEditorSurfaceEvents.js";
import type { SurfaceHit } from "@/ui/canvas/CanvasHitTestService.js";
import { createEditorLogger } from "@/utils/logger.js";
import { resolveBookmarkLinkNavigation } from "@/core/document/bookmarkNavigation.js";
import { collectInlineImagesFromLines } from "@/ui/canvas/canvasInlineReaders.js";

function pointerEvent(options: {
  ctrlKey?: boolean;
  metaKey?: boolean;
  clientX?: number;
  clientY?: number;
  currentTarget?: { style: { cursor: string } };
} = {}): PointerEvent {
  return {
    button: 0,
    detail: 1,
    pointerId: 1,
    pointerType: "mouse",
    clientX: options.clientX ?? 10,
    clientY: options.clientY ?? 10,
    ctrlKey: options.ctrlKey ?? false,
    metaKey: options.metaKey ?? false,
    shiftKey: false,
    altKey: false,
    currentTarget: options.currentTarget ?? null,
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
  } as unknown as PointerEvent;
}

function imageHit(
  state: EditorState,
  hyperlink: string,
): SurfaceHit {
  const paragraph = state.document.sections![0]!.blocks[0]!;
  if (paragraph.type !== "paragraph") throw new Error("expected paragraph");
  const position = paragraphOffsetToPosition(paragraph, 0);
  return {
    zone: "main",
    paragraphId: paragraph.id,
    paragraphOffset: 0,
    position,
    source: "canvas-layout",
    resolvedFromParagraph: true,
    image: {
      paragraphId: paragraph.id,
      paragraphOffset: 0,
      startOffset: 0,
      endOffset: 1,
      left: 10,
      top: 10,
      width: 80,
      height: 40,
      pageIndex: 0,
      hyperlink,
    },
  };
}

function textBoxHit(state: EditorState, hyperlink: string): SurfaceHit {
  const base = imageHit(state, hyperlink);
  return {
    ...base,
    image: undefined,
    textBox: {
      paragraphId: base.paragraphId,
      paragraphOffset: 0,
      startOffset: 0,
      endOffset: 1,
      left: 10,
      top: 10,
      width: 80,
      height: 40,
      pageIndex: 0,
      hyperlink,
    },
  };
}

function harness(
  initial: EditorState,
  hit: SurfaceHit,
  options: { scrollToLinkedParagraph?: (paragraphId: string) => void } = {},
) {
  let current = initial;
  const openHyperlink = vi.fn();
  const applyState = vi.fn((next: EditorState): void => {
    current = next;
  });
  const surface = createEditorSurfaceEvents({
    state: () => current,
    applyState,
    tableResize: { handlePointerDown: () => false },
    imageOps: {
      stopImageDrag: vi.fn(),
      stopImageResize: vi.fn(),
      startImageDrag: vi.fn(),
    },
    clearPendingCaretTextStyle: vi.fn(),
    clearPreferredColumn: vi.fn(),
    resetTransactionGrouping: vi.fn(),
    focusInputAfterPointerSelection: vi.fn(),
    focusInputSync: vi.fn(),
    resolveSurfaceHitAtPoint: () => hit,
    getParagraphById: (doc, id) =>
      doc.sections![0]!.blocks.find(
        (block) => block.type === "paragraph" && block.id === id,
      ) as never,
    openEquationDialog: vi.fn(),
    openHyperlink,
    scrollToLinkedParagraph: options.scrollToLinkedParagraph,
    logger: createEditorLogger("test"),
  });
  return { surface, state: () => current, openHyperlink, applyState };
}

describe("drawing hyperlinks", () => {
  it("follows an external linked image on Ctrl/Cmd-click but selects on plain click", () => {
    const paragraph = createEditorParagraphFromRuns([
      { text: "\uFFFC" },
    ]);
    const state = createEditorStateFromDocument(
      createEditorDocument([paragraph]),
    );
    const hit = imageHit(state, "https://example.com/pic");

    const ctrl = harness(state, hit);
    ctrl.surface.handleSurfacePointerDown(pointerEvent({ ctrlKey: true }));
    expect(ctrl.openHyperlink).toHaveBeenCalledWith("https://example.com/pic");
    expect(ctrl.applyState).not.toHaveBeenCalled();

    const plain = harness(state, hit);
    plain.surface.handleSurfacePointerDown(pointerEvent());
    expect(plain.openHyperlink).not.toHaveBeenCalled();
    expect(plain.applyState).toHaveBeenCalled();
  });

  it("navigates internal #bookmark links on linked text boxes", () => {
    const source = createEditorParagraphFromRuns([{ text: "\uFFFC" }]);
    const target = createEditorParagraphFromRuns([{ text: "Target" }]);
    const document = createEditorDocument([source, target]);
    document.bookmarks = {
      order: ["bm1"],
      items: {
        bm1: {
          id: "bm1",
          name: "Target",
          start: { paragraphId: target.id, offset: 0 },
          end: { paragraphId: target.id, offset: 0 },
        },
      },
    };
    const state = createEditorStateFromDocument(document);
    const scrollToLinkedParagraph = vi.fn();
    const h = harness(state, textBoxHit(state, "#Target"), {
      scrollToLinkedParagraph,
    });

    h.surface.handleSurfacePointerDown(pointerEvent({ metaKey: true }));
    expect(h.openHyperlink).not.toHaveBeenCalled();
    expect(h.state().selection.focus.paragraphId).toBe(target.id);
    expect(scrollToLinkedParagraph).toHaveBeenCalledWith(target.id);
  });

  it("ignores unsafe external schemes", () => {
    const paragraph = createEditorParagraphFromRuns([{ text: "\uFFFC" }]);
    const state = createEditorStateFromDocument(
      createEditorDocument([paragraph]),
    );
    const h = harness(state, imageHit(state, "javascript:alert(1)"));
    h.surface.handleSurfacePointerDown(pointerEvent({ ctrlKey: true }));
    expect(h.openHyperlink).not.toHaveBeenCalled();
  });

  it("shows a pointer cursor while hovering a linked drawing", () => {
    const paragraph = createEditorParagraphFromRuns([{ text: "\uFFFC" }]);
    const state = createEditorStateFromDocument(
      createEditorDocument([paragraph]),
    );
    const target = { style: { cursor: "" } };
    const linked = harness(state, imageHit(state, "https://example.com/pic"));
    linked.surface.handleSurfacePointerMove(
      pointerEvent({ currentTarget: target }),
    );
    expect(target.style.cursor).toBe("pointer");

    const plain = harness(state, imageHit(state, ""));
    plain.surface.handleSurfacePointerMove(
      pointerEvent({ currentTarget: target }),
    );
    expect(target.style.cursor).toBe("");
  });

  it("resolves bookmark navigation only for unique valid targets", () => {
    const source = createEditorParagraphFromRuns([{ text: "Source" }]);
    const target = createEditorParagraphFromRuns([{ text: "Target" }]);
    const document = createEditorDocument([source, target]);
    document.bookmarks = {
      order: ["bm1"],
      items: {
        bm1: {
          id: "bm1",
          name: "Target",
          start: { paragraphId: target.id, offset: 3 },
          end: { paragraphId: target.id, offset: 3 },
        },
      },
    };
    const state = createEditorStateFromDocument(document);
    const next = resolveBookmarkLinkNavigation(state, "#target");
    expect(next?.selection.focus).toMatchObject({
      paragraphId: target.id,
      offset: 3,
    });
    expect(resolveBookmarkLinkNavigation(state, "#Missing")).toBeUndefined();
    expect(resolveBookmarkLinkNavigation(state, "https://example.com")).toBeUndefined();
  });

  it("keeps hyperlinks on snapshot inline images", () => {
    const images = collectInlineImagesFromLines({
      lines: [
        {
          top: 0,
          height: 20,
          slots: [{ offset: 0, left: 10, top: 0, height: 20 }],
          fragments: [
            {
              startOffset: 0,
              endOffset: 1,
              image: {
                width: 20,
                height: 10,
                hyperlink: "https://example.com/pic",
              },
            },
          ],
        },
      ],
      paragraphId: "p",
      paragraphIndex: 0,
      zone: "main",
      pageIndex: 0,
      lineTopOffset: 0,
      lineLeftOffset: 0,
    });
    expect(images[0]?.hyperlink).toBe("https://example.com/pic");
  });
});
