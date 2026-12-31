import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
} from "@/core/editorState.js";
import type { EditorImageRunData } from "@/core/model.js";
import { EMU_PER_PX } from "@/core/units.js";
import { projectDocumentLayout } from "@/layoutProjection/documentLayout.js";

describe("cross-column floating wrap", () => {
  it("wraps split paragraph continuations around a page-anchored image in every column", () => {
    const image: EditorImageRunData = {
      src: "asset:1",
      width: 800,
      height: 100,
      floating: {
        type: "floating",
        wrap: "square",
        positionH: { relativeFrom: "page", offset: 0 },
        positionV: { relativeFrom: "page", offset: 100 * EMU_PER_PX },
      },
    };
    const paragraph = createEditorParagraphFromRuns([
      { text: "\uFFFC", image },
      {
        text: Array.from({ length: 240 }, (_, index) => `word${index}`).join(
          " ",
        ),
      },
    ]);
    paragraph.style = {
      lineHeight: 20,
      lineRule: "exact",
      spacingBefore: 0,
      spacingAfter: 0,
    };
    const document = createEditorDocument([paragraph]);
    const section = document.sections![0]!;
    document.sections = [
      {
        ...section,
        pageSettings: {
          ...section.pageSettings,
          columns: { count: 2, space: 24 },
        },
      },
    ];
    const layout = projectDocumentLayout(document);
    const firstPage = layout.pages[0]!;
    const columnStarts = new Map<number, number>();
    for (const block of firstPage.blocks) {
      if (block.sourceBlock.type !== "paragraph" || !block.layout) continue;
      const column = block.columnIndex ?? 0;
      const firstLine = block.layout.lines[0]!;
      columnStarts.set(
        column,
        Math.min(columnStarts.get(column) ?? Infinity, firstLine.top),
      );
    }
    expect(columnStarts.get(0)).toBeGreaterThanOrEqual(104);
    expect(columnStarts.get(1)).toBeGreaterThanOrEqual(104);
  });
});
