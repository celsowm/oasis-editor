import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import {
  getSectionTextDirection,
  setSectionTextDirection,
} from "@/core/commands/pageSetup.js";
import { projectDocumentLayout } from "@/layoutProjection/index.js";
import { pageBodyLayout } from "@/layoutProjection/sectionBodyFlow.js";

describe("section text direction", () => {
  it.each([
    ["tbRl", "rotate-cw", 40, 30],
    ["btLr", "rotate-ccw", 60, 25],
    ["tbRlV", "rotate-cw", 40, 30],
    ["tbLrV", "rotate-ccw", 60, 25],
  ] as const)(
    "paginates %s on the rotated body axes",
    (direction, mode, left, top) => {
      const document = createEditorDocument([createEditorParagraph("A")], {
        width: 300,
        height: 500,
        margins: {
          left: 20,
          right: 30,
          top: 40,
          bottom: 60,
          gutter: 5,
          header: 5,
          footer: 5,
        },
      });
      document.sections![0]!.header = [createEditorParagraph("Header")];
      const state = setSectionTextDirection(
        createEditorStateFromDocument(document),
        direction,
      );
      const page = projectDocumentLayout(state.document).pages[0]!;
      expect(page.pageSettings).toMatchObject({ width: 300, height: 500 });
      expect(page.bodyFlow?.mode).toBe(mode);
      expect(pageBodyLayout(page)).toMatchObject({ left, top, width: 400 });
      expect(page.maxHeight).toBe(245);
      expect(page.blocks[0]!.layout!.lines[0]!.availableWidth).toBe(400);
      expect(page.headerBlocks![0]!.layout!.lines[0]!.availableWidth).toBe(245);
      expect(
        getSectionTextDirection(setSectionTextDirection(state, null)),
      ).toBeUndefined();
    },
  );

  it("starts a new sheet when a continuous section changes the flow axes", () => {
    const document = createEditorDocument([
      createEditorParagraph("Horizontal"),
    ]);
    document.sections!.push({
      id: "vertical",
      blocks: [createEditorParagraph("Vertical")],
      pageSettings: document.sections![0]!.pageSettings,
      breakType: "continuous",
      textDirection: "btLr",
    });
    const pages = projectDocumentLayout(document).pages;
    expect(pages).toHaveLength(2);
    expect(pages[0]!.bodyFlow).toBeUndefined();
    expect(pages[1]!.bodyFlow?.mode).toBe("rotate-ccw");
  });
});
