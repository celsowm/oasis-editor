import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
  createEditorTable,
  createEditorTableCell,
  createEditorTableRow,
} from "@/core/editorState.js";
import type {
  EditorImageRunData,
  EditorTextBoxData,
} from "@/core/model.js";
import { EMU_PER_PX } from "@/core/units.js";
import { projectDocumentLayout } from "@/layoutProjection/index.js";
import { buildCanvasLayoutSnapshot } from "@/ui/canvas/CanvasLayoutSnapshot.js";
import { resolveCanvasSurfaceHitAtPoint } from "@/ui/canvas/CanvasHitTestService.js";

function createRect(
  left: number,
  top: number,
  width: number,
  height: number,
): DOMRect {
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON: () => ({}),
  } as DOMRect;
}

function surfaceWithPage() {
  const surface = document.createElement("div");
  const page = document.createElement("div");
  page.dataset.renderer = "canvas";
  page.dataset.pageIndex = "0";
  surface.appendChild(page);
  surface.getBoundingClientRect = () => createRect(0, 0, 940, 1200);
  page.getBoundingClientRect = () => createRect(100, 200, 816, 1056);
  return surface;
}

function floatingLayout(relativeHeight: number) {
  return {
    type: "floating" as const,
    wrap: "square" as const,
    relativeHeight,
    positionH: { relativeFrom: "column", offset: 0 },
    positionV: { relativeFrom: "paragraph", offset: 0 },
  };
}

function overlappingState(imageHeight: number, textBoxHeight: number) {
  const image: EditorImageRunData = {
    src: "asset:1",
    width: 120,
    height: 80,
    floating: floatingLayout(imageHeight),
  };
  const textBox: EditorTextBoxData = {
    width: 120,
    height: 80,
    blocks: [],
    floating: floatingLayout(textBoxHeight),
  };
  const paragraph = createEditorParagraphFromRuns([
    { text: "\uFFFC", image },
    { text: "\uFFFC", textBox },
    { text: "overlap" },
  ]);
  const document = createEditorDocument([paragraph]);
  const state = createEditorStateFromDocument(document);
  return { state, document };
}

describe("floating stacking snapshot and hit testing", () => {
  it("assigns stackOrder from relativeHeight and hits the higher object", () => {
    const { state, document } = overlappingState(30, 10);
    const projected = projectDocumentLayout(document);
    const snapshot = buildCanvasLayoutSnapshot({
      surface: surfaceWithPage(),
      state,
      documentLayout: projected,
    })!;
    expect(snapshot.floatingTextBoxes[0]!.stackOrder).toBeLessThan(
      snapshot.floatingImages[0]!.stackOrder!,
    );
    const image = snapshot.floatingImages[0]!;
    const hit = resolveCanvasSurfaceHitAtPoint({
      snapshot,
      state,
      clientX: image.left + image.width / 2,
      clientY: image.top + image.height / 2,
    });
    expect(hit?.image).toBeDefined();
    expect(hit?.textBox).toBeUndefined();
  });

  it("hits the text box when its relativeHeight is higher", () => {
    const { state, document } = overlappingState(10, 30);
    const projected = projectDocumentLayout(document);
    const snapshot = buildCanvasLayoutSnapshot({
      surface: surfaceWithPage(),
      state,
      documentLayout: projected,
    })!;
    const box = snapshot.floatingTextBoxes[0]!;
    const hit = resolveCanvasSurfaceHitAtPoint({
      snapshot,
      state,
      clientX: box.left + box.width / 2,
      clientY: box.top + box.height / 2,
    });
    expect(hit?.textBox).toBeDefined();
    expect(hit?.image).toBeUndefined();
  });

  it("confines a wrapping cell float to the cell unless layoutInCell is off", () => {
    const build = (layoutInCell: boolean) => {
      const image: EditorImageRunData = {
        src: "asset:1",
        width: 40,
        height: 20,
        floating: {
          type: "floating",
          wrap: "square",
          layoutInCell,
          positionH: {
            relativeFrom: "column",
            offset: -95 * EMU_PER_PX,
          },
          positionV: { relativeFrom: "paragraph", offset: 0 },
        },
      };
      const cell = createEditorTableCell([
        createEditorParagraphFromRuns([
          { text: "\uFFFC", image },
          { text: "cell" },
        ]),
      ]);
      const table = createEditorTable([createEditorTableRow([cell])], [200]);
      const document = createEditorDocument([table]);
      const state = createEditorStateFromDocument(document);
      const projected = projectDocumentLayout(document);
      const snapshot = buildCanvasLayoutSnapshot({
        surface: surfaceWithPage(),
        state,
        documentLayout: projected,
      })!;
      const paragraph = snapshot.paragraphs.find(
        (candidate) => candidate.tableCell !== undefined,
      )!;
      return {
        left: snapshot.floatingImages[0]!.left,
        cellLeft: paragraph.tableCell!.left,
      };
    };
    const confined = build(true);
    expect(confined.left).toBeGreaterThanOrEqual(confined.cellLeft);
    const outside = build(false);
    expect(outside.left).toBeLessThan(outside.cellLeft);
  });
});
