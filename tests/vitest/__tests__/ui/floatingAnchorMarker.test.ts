/**
 * OT-04 anchor marker: a selected floating object draws its anchor marker on
 * the first line of the paragraph that owns it, on the occurrence's page, and
 * reports `wp:anchor@locked` so the frozen owner paragraph is visible.
 */
import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import {
  getParagraphs,
  paragraphOffsetToPosition,
  type EditorImageRunData,
  type EditorState,
  type EditorTextBoxData,
} from "@/core/model.js";
import { computeCanvasSelectionGeometry } from "@/ui/canvas/CanvasSelectionGeometry.js";
import type { CanvasLayoutSnapshot } from "@/ui/canvas/CanvasLayoutSnapshot.js";

function floatingImage(locked = false): EditorImageRunData {
  return {
    src: "asset:1",
    width: 180,
    height: 90,
    floating: {
      type: "floating",
      wrap: "square",
      locked,
      positionH: { relativeFrom: "page", offset: 0 },
      positionV: { relativeFrom: "page", offset: 0 },
    },
  };
}

function floatingBox(locked = false): EditorTextBoxData {
  return {
    width: 120,
    height: 60,
    blocks: [],
    floating: {
      type: "floating",
      wrap: "square",
      locked,
      positionH: { relativeFrom: "page", offset: 0 },
      positionV: { relativeFrom: "page", offset: 0 },
    },
  };
}

function build(
  run: {
    text: string;
    image?: EditorImageRunData;
    textBox?: EditorTextBoxData;
  },
  pageIndex = 1,
  floating = true,
): { state: EditorState; snapshot: CanvasLayoutSnapshot } {
  const anchor = createEditorParagraphFromRuns([run, { text: "body text" }]);
  const state = createEditorStateFromDocument(createEditorDocument([anchor]));
  const paragraph = getParagraphs(state)[0]!;
  const segment = {
    paragraph,
    paragraphId: paragraph.id,
    paragraphIndex: 0,
    zone: "main" as const,
    pageIndex,
    startOffset: 0,
    endOffset: 9,
    textLength: 9,
    left: 300,
    top: pageIndex * 1000 + 200,
    width: 400,
    height: 24,
    lines: [
      {
        startOffset: 0,
        endOffset: 9,
        top: pageIndex * 1000 + 200,
        height: 24,
        slots: [
          { offset: 0, left: 300, top: pageIndex * 1000 + 200, height: 24 },
        ],
      },
    ],
  };
  const entry = {
    paragraphId: paragraph.id,
    paragraphIndex: 0,
    zone: "main" as const,
    pageIndex,
    startOffset: 0,
    endOffset: 1,
    left: 640,
    top: pageIndex * 1000 + 500,
    width: 180,
    height: 90,
  };
  const snapshot = {
    surfaceRect: { left: 10, top: 20, width: 1200, height: 800 } as DOMRect,
    pages: [
      {
        index: pageIndex,
        left: 10,
        top: pageIndex * 1000,
        width: 820,
        height: 1060,
        bodyTop: pageIndex * 1000 + 96,
        bodyBottom: pageIndex * 1000 + 1000,
      },
    ],
    paragraphs: [segment],
    paragraphsById: new Map([[paragraph.id, [segment]]]),
    floatingImages: run.image && floating ? [entry] : [],
    floatingTextBoxes: run.textBox && floating ? [entry] : [],
    inlineImages: run.image && !floating ? [entry] : [],
    inlineTextBoxes: run.textBox && !floating ? [entry] : [],
    floatingTables: [],
    unsupportedRegions: [],
  } as unknown as CanvasLayoutSnapshot;
  return {
    state: {
      ...state,
      selection: {
        anchor: paragraphOffsetToPosition(paragraph, 0),
        focus: paragraphOffsetToPosition(paragraph, 1),
      },
    },
    snapshot,
  };
}

describe("floating anchor marker", () => {
  it("points at the anchor line on the painted occurrence's page", () => {
    const { state, snapshot } = build({
      text: "\uFFFC",
      image: floatingImage(),
    });
    const hint = {
      paragraphId: getParagraphs(state)[0]!.id,
      offset: 0,
      top: 1200,
      pageIndex: 1,
    };

    const geometry = computeCanvasSelectionGeometry(snapshot, state, hint);

    expect(geometry.floatingAnchor).toEqual({
      paragraphId: getParagraphs(state)[0]!.id,
      pageIndex: 1,
      zone: "main",
      tableCellKey: undefined,
      left: 290, // 300 - surfaceRect.left
      top: 1180, // 1200 - surfaceRect.top
      height: 24,
      textBox: false,
      locked: false,
    });
  });

  it("reports a locked anchor for images and text boxes", () => {
    const image = build({ text: "\uFFFC", image: floatingImage(true) });
    expect(
      computeCanvasSelectionGeometry(image.snapshot, image.state).floatingAnchor
        ?.locked,
    ).toBe(true);

    const textBox = build({ text: "\uFFFC", textBox: floatingBox(true) });
    const anchor = computeCanvasSelectionGeometry(
      textBox.snapshot,
      textBox.state,
    ).floatingAnchor;
    expect(anchor?.locked).toBe(true);
    expect(anchor?.textBox).toBe(true);
  });

  it("stays null for inline objects and plain text selections", () => {
    const inline = build(
      {
        text: "\uFFFC",
        image: { src: "asset:1", width: 100, height: 50 },
      },
      1,
      false,
    );
    expect(
      computeCanvasSelectionGeometry(inline.snapshot, inline.state)
        .floatingAnchor,
    ).toBeNull();

    const text = build({ text: "plain" });
    const state = text.state;
    const collapsed: EditorState = {
      ...state,
      selection: {
        anchor: state.selection.anchor,
        focus: state.selection.anchor,
      },
    };
    expect(
      computeCanvasSelectionGeometry(text.snapshot, collapsed).floatingAnchor,
    ).toBeNull();
  });
});
