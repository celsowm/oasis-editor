import { describe, expect, it } from "vitest";
import {
  createEditorParagraph,
  createEditorTable,
  createEditorTableCell,
  createEditorTableRow,
} from "@/core/editorState.js";
import type { EditorParagraphNode } from "@/core/model.js";
import { projectBlocksLayout } from "@/layoutProjection/blocksPagination.js";
import { buildSegmentTable } from "@/core/tableLayout.js";

const pageSettings = {
  width: 600,
  height: 400,
  orientation: "portrait" as const,
  margins: {
    top: 40,
    right: 40,
    bottom: 40,
    left: 40,
    header: 20,
    footer: 20,
    gutter: 0,
  },
};

function lineParagraph(text: string, lineHeight = 16): EditorParagraphNode {
  const paragraph = createEditorParagraph(text);
  paragraph.style = {
    lineHeight,
    lineRule: "exact",
    spacingBefore: 0,
    spacingAfter: 0,
  };
  return paragraph;
}

describe("row splitting matrix coverage", () => {
  it("splits multi-page cell content while repeating header rows", () => {
    const header = createEditorTableRow(
      [createEditorTableCell([lineParagraph("Header")])],
      { isHeader: true },
    );
    const body = createEditorTableRow([
      createEditorTableCell([
        lineParagraph(
          Array.from({ length: 24 }, (_, index) => `line${index}`).join("\n"),
        ),
      ]),
    ]);
    const table = createEditorTable([header, body]);
    const pages = projectBlocksLayout({
      blocks: [table],
      pageSettings,
      maxPageHeight: 120,
    });
    expect(pages.length).toBeGreaterThan(1);
    const allText: string[] = [];
    for (const page of pages) {
      const segment = page.blocks[0]!.tableSegment!;
      const segmentTable = buildSegmentTable(table, segment);
      expect(segmentTable.rows[0]!.cells[0]!.blocks.length).toBeGreaterThan(0);
      const pageText = segmentTable.rows
        .flatMap((row) => row.cells)
        .flatMap((cell) => cell.blocks)
        .filter(
          (block): block is EditorParagraphNode => block.type === "paragraph",
        )
        .map((block) => block.runs.map((run) => run.text).join(""))
        .join("");
      allText.push(pageText);
    }
    const joined = allText.join("");
    expect(joined).toContain("line0");
    expect(joined).toContain("line23");
    expect(allText[0]).toContain("Header");
  });

  it("keeps a cantSplit row together when it fits and splits only when taller than a page", () => {
    const prefix = lineParagraph("prefix");
    const shortRow = createEditorTableRow([
      createEditorTableCell([lineParagraph("a\nb\nc\nd")]),
    ]);
    shortRow.style = { cantSplit: true };
    const shortTable = createEditorTable([shortRow]);
    const pages = projectBlocksLayout({
      blocks: [prefix, shortTable],
      pageSettings,
      maxPageHeight: 70,
    });
    expect(pages).toHaveLength(2);
    expect(pages[1]!.blocks[0]!.tableSegment).toBeUndefined();

    const tallRow = createEditorTableRow([
      createEditorTableCell([lineParagraph("a\nb\nc\nd\ne\nf")]),
    ]);
    tallRow.style = { cantSplit: true };
    const tallTable = createEditorTable([tallRow]);
    const tallPages = projectBlocksLayout({
      blocks: [tallTable],
      pageSettings,
      maxPageHeight: 70,
    });
    expect(tallPages.length).toBeGreaterThan(1);
    expect(
      tallPages.some((page) => page.blocks[0]!.tableSegment !== undefined),
    ).toBe(true);
  });
});
