import { describe, it, expect } from "vitest";
import {
  clearProjectedParagraphLayoutCache,
  projectParagraphLayout,
  projectBlocksLayout,
  estimateParagraphBlockHeight,
} from "@/layoutProjection/index.js";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
  createEditorTable,
  createEditorTableCell,
  createEditorTableRow,
} from "@/core/editorState.js";
import { createDocumentProjectionContext } from "@/layoutProjection/paragraphPagination.js";
import { estimateTableRowHeight } from "@/layoutProjection/tablePagination.js";
import { buildCanvasTableLayout } from "@/ui/canvas/CanvasTableLayout.js";
import { domTextMeasurer } from "@/ui/textMeasurement.js";
import { buildSegmentTable } from "@/core/tableLayout.js";
import type { EditorPageSettings } from "@/core/model.js";
import type { ITextMeasurer, TextMeasureOptions } from "@/core/engine.js";

const A4: EditorPageSettings = {
  width: 816,
  height: 1056,
  orientation: "portrait",
  margins: {
    top: 96,
    right: 96,
    bottom: 96,
    left: 96,
    header: 48,
    footer: 48,
    gutter: 0,
  },
};

describe("layout projection", () => {
  it("keeps a linked sequence with a following table and honors exact row heights", () => {
    const blocks = ["prefix", "heading", "intro", "caption"].map((text, i) => {
      const p = createEditorParagraph(text);
      p.style = {
        lineHeight: 20,
        lineRule: "exact",
        spacingBefore: 0,
        spacingAfter: 0,
        keepWithNext: i > 0,
      };
      return p;
    });
    const row = createEditorTableRow([
      createEditorTableCell([createEditorParagraph("a\nb\nc")]),
    ]);
    row.style = { height: 15, heightRule: "exact" };
    const table = createEditorTable([row]);
    const pages = projectBlocksLayout({
      blocks: [...blocks, table],
      pageSettings: A4,
      maxPageHeight: 85,
    });
    expect(pages.map((p) => p.blocks.map((b) => b.sourceBlock.id))).toEqual([
      [blocks[0]!.id],
      [...blocks.slice(1).map((p) => p.id), table.id],
    ]);
    expect(pages[1]!.blocks.at(-1)!.estimatedHeight).toBe(20);
  });
  it("uses the larger of adjacent paragraph margins in layout and painting", () => {
    const a = createEditorParagraph("heading");
    const b = createEditorParagraph("body");
    a.style = {
      lineHeight: 20,
      lineRule: "exact",
      spacingBefore: 0,
      spacingAfter: 16,
    };
    b.style = {
      lineHeight: 20,
      lineRule: "exact",
      spacingBefore: 8,
      spacingAfter: 0,
    };
    const pages = projectBlocksLayout({
      blocks: [a, b],
      pageSettings: A4,
      maxPageHeight: 56,
    });
    expect(pages).toHaveLength(1);
    expect(pages[0]!.height).toBe(56);
    expect(pages[0]!.blocks[1]!.appliedSpacingBefore).toBe(0);
  });
  describe("projectParagraphLayout", () => {
    function createFixedWidthMeasurer(charWidth: number): ITextMeasurer {
      return {
        composeMeasuredParagraphLines(options: TextMeasureOptions) {
          const text = options.fragments
            .map((fragment) => fragment.text)
            .join("");
          const slots = Array.from(
            { length: text.length + 1 },
            (_, offset) => ({
              paragraphId: options.paragraph.id,
              offset,
              left: offset * charWidth,
              top: 0,
              height: 16,
            }),
          );
          return [
            {
              paragraphId: options.paragraph.id,
              index: 0,
              startOffset: 0,
              endOffset: text.length,
              top: 0,
              height: 16,
              slots,
              fragments: [],
            },
          ];
        },
        resolveRenderedLineHeightPx: () => 16,
      };
    }

    it("measures the runs on each line independently of the default style size", () => {
      const paragraph = createEditorParagraphFromRuns([
        { text: "small\n", styles: { fontSize: 10 } },
        { text: "large", styles: { fontSize: 30 } },
      ]);
      paragraph.style = { lineHeight: 1 };
      const lines = projectParagraphLayout(paragraph).lines;
      expect(lines).toHaveLength(2);
      expect(lines[0]!.height).toBeCloseTo(lines[1]!.height / 3);
      expect(lines[1]!.top).toBeCloseTo(lines[0]!.height);
    });

    it("projects a simple paragraph into a single line", () => {
      const p = createEditorParagraph("hello");
      const layout = projectParagraphLayout(p, 0, 1, undefined, 600);

      expect(layout.paragraphId).toBe(p.id);
      expect(layout.text).toBe("hello");
      expect(layout.lines).toHaveLength(1);
      expect(layout.lines[0].fragments).toHaveLength(1);
      expect(layout.lines[0].fragments[0].text).toBe("hello");
    });

    it("splits long text into multiple lines", () => {
      // With a very narrow width, text should split.
      const p = createEditorParagraph(
        "This is a very long paragraph that should definitely wrap into multiple lines given the width constraints of the layout engine.",
      );
      const layout = projectParagraphLayout(p, 0, 1, undefined, 50);

      expect(layout.lines.length).toBeGreaterThan(1);
    });

    it("slices ordered fragments across line ranges", () => {
      const paragraph = createEditorParagraphFromRuns([
        { text: "ab😀", styles: { bold: true } },
        { text: "cd", styles: { italic: true } },
      ]);
      const ranges = [
        { startOffset: 0, endOffset: 2 },
        { startOffset: 2, endOffset: 4 },
        { startOffset: 4, endOffset: 6 },
      ];
      const measurer: ITextMeasurer = {
        composeMeasuredParagraphLines: (options) =>
          ranges.map((range, index) => ({
            paragraphId: options.paragraph.id,
            index,
            ...range,
            top: index * 16,
            height: 16,
            slots: [],
            fragments: [],
          })),
        resolveRenderedLineHeightPx: () => 16,
      };

      const layout = projectParagraphLayout(
        paragraph,
        0,
        1,
        undefined,
        600,
        measurer,
      );

      expect(
        layout.lines.map((line) => line.fragments.map((f) => f.text)),
      ).toEqual([["ab"], ["😀"], ["cd"]]);
      expect(layout.lines[1]!.fragments[0]!.styles?.bold).toBe(true);
      expect(layout.lines[2]!.fragments[0]!.styles?.italic).toBe(true);
    });

    it("preserves slicing for decreasing measured ranges", () => {
      const paragraph = createEditorParagraphFromRuns([
        { text: "ab" },
        { text: "cd" },
      ]);
      const measurer: ITextMeasurer = {
        composeMeasuredParagraphLines: (options) =>
          [
            { startOffset: 2, endOffset: 4 },
            { startOffset: 0, endOffset: 2 },
          ].map((range, index) => ({
            paragraphId: options.paragraph.id,
            index,
            ...range,
            top: index * 16,
            height: 16,
            slots: [],
            fragments: [],
          })),
        resolveRenderedLineHeightPx: () => 16,
      };

      const layout = projectParagraphLayout(
        paragraph,
        0,
        1,
        undefined,
        600,
        measurer,
      );

      expect(
        layout.lines.map((line) => line.fragments.map((f) => f.text)),
      ).toEqual([["cd"], ["ab"]]);
    });

    it("can clear cached paragraph geometry after async font metrics load", () => {
      const p = createEditorParagraph("font");
      const wide = projectParagraphLayout(
        p,
        0,
        1,
        undefined,
        600,
        createFixedWidthMeasurer(10),
      );
      const stillCached = projectParagraphLayout(
        p,
        0,
        1,
        undefined,
        600,
        createFixedWidthMeasurer(5),
      );

      expect(stillCached.lines[0]!.slots.at(-1)?.left).toBe(
        wide.lines[0]!.slots.at(-1)?.left,
      );

      clearProjectedParagraphLayoutCache();
      const recalculated = projectParagraphLayout(
        p,
        0,
        1,
        undefined,
        600,
        createFixedWidthMeasurer(5),
      );

      expect(recalculated.lines[0]!.slots.at(-1)?.left).toBe(20);
    });
  });

  describe("projectBlocksLayout", () => {
    it("places blocks on a single page if they fit", () => {
      const p1 = createEditorParagraph("p1");
      const p2 = createEditorParagraph("p2");
      const pages = projectBlocksLayout({
        blocks: [p1, p2],
        pageSettings: A4,
        maxPageHeight: 800,
      });

      expect(pages).toHaveLength(1);
      expect(pages[0].blocks).toHaveLength(2);
    });

    it("keeps spacing before for the first paragraph on a page", () => {
      const p = createEditorParagraph("heading");
      p.style = { spacingBefore: 24, spacingAfter: 0 };
      const pages = projectBlocksLayout({
        blocks: [p],
        pageSettings: A4,
        maxPageHeight: 800,
      });
      const block = pages[0]!.blocks[0]!;
      const lineHeights = block.layout!.lines.reduce(
        (sum, line) => sum + line.height,
        0,
      );

      expect(block.layout?.startOffset).toBe(0);
      expect(block.estimatedHeight).toBeCloseTo(lineHeights + 24, 4);
    });

    it("suppresses spacing at automatic Word page breaks and retains it at manual breaks", () => {
      const blocks = ["first", "next", "manual"].map((text) =>
        createEditorParagraph(text),
      );
      for (const block of blocks) {
        block.style = {
          lineRule: "exact",
          lineHeight: 20,
          spacingBefore: 8,
          spacingAfter: 0,
        };
      }
      blocks[2]!.style!.pageBreakBefore = true;
      const pages = projectBlocksLayout({
        blocks,
        pageSettings: A4,
        maxPageHeight: 35,
        projectionContext: createDocumentProjectionContext({
          compatibilityMode: 15,
        }),
      });
      expect(pages.map((page) => page.blocks[0]!.appliedSpacingBefore)).toEqual(
        [8, 0, 8],
      );
      expect(pages.map((page) => page.height)).toEqual([28, 20, 28]);
    });

    it("does not repeat spacing before on a continued paragraph segment", () => {
      const p = createEditorParagraph("word ".repeat(80));
      p.style = { spacingBefore: 24, spacingAfter: 0, widowControl: false };
      const pages = projectBlocksLayout({
        blocks: [p],
        pageSettings: A4,
        maxPageHeight: 50,
      });
      const continuedBlock = pages.find(
        (page) => (page.blocks[0]?.layout?.startOffset ?? 0) > 0,
      )?.blocks[0];
      const lineHeights = continuedBlock!.layout!.lines.reduce(
        (sum, line) => sum + line.height,
        0,
      );

      expect(continuedBlock).toBeDefined();
      expect(continuedBlock!.estimatedHeight).toBeCloseTo(lineHeights, 4);
    });

    it("creates new pages for overflowing blocks", () => {
      const blocks = Array.from({ length: 50 }, (_, i) =>
        createEditorParagraph(`Paragraph ${i}`),
      );
      // maxPageHeight 100 is very small, should force many pages
      const pages = projectBlocksLayout({
        blocks,
        pageSettings: A4,
        maxPageHeight: 100,
      });

      expect(pages.length).toBeGreaterThan(1);
    });

    it("keeps a Word-like final paragraph on the page when only trailing spacing overflows", () => {
      const pageSettings: EditorPageSettings = {
        width: 794,
        height: 1123,
        orientation: "portrait",
        margins: {
          top: 94,
          right: 113,
          bottom: 94,
          left: 113,
          header: 47,
          footer: 47,
          gutter: 0,
        },
      };
      const blocks = Array.from({ length: 29 }, (_, index) => {
        const paragraph = createEditorParagraph(
          index === 28 ? "Das" : `P${index + 1}`,
        );
        paragraph.style = { spacingAfter: 11, lineHeight: 1.1 };
        return paragraph;
      });
      const nextPage = createEditorParagraph("sd");
      nextPage.style = {
        spacingAfter: 11,
        lineHeight: 1.1,
        pageBreakBefore: true,
      };

      const pages = projectBlocksLayout({
        blocks: [...blocks, nextPage],
        pageSettings,
        maxPageHeight: 935,
      });

      expect(pages).toHaveLength(2);
      expect(pages[0]!.blocks).toHaveLength(29);
      expect(pages[0]!.blocks.at(-1)?.layout?.text).toBe("Das");
      expect(pages[1]!.blocks[0]?.layout?.text).toBe("sd");
    });

    it("keeps a final paragraph on the page in fast mode when only trailing spacing overflows", () => {
      const pageSettings: EditorPageSettings = {
        width: 794,
        height: 1123,
        orientation: "portrait",
        margins: {
          top: 94,
          right: 113,
          bottom: 94,
          left: 113,
          header: 47,
          footer: 47,
          gutter: 0,
        },
      };
      const blocks = Array.from({ length: 29 }, (_, index) => {
        const paragraph = createEditorParagraph(
          index === 28 ? "Das" : `P${index + 1}`,
        );
        paragraph.style = { spacingAfter: 11, lineHeight: 1.1 };
        return paragraph;
      });
      const nextPage = createEditorParagraph("sd");
      nextPage.style = {
        spacingAfter: 11,
        lineHeight: 1.1,
        pageBreakBefore: true,
      };

      const pages = projectBlocksLayout({
        blocks: [...blocks, nextPage],
        pageSettings,
        maxPageHeight: 935,
      });

      expect(pages).toHaveLength(2);
      expect(pages[0]!.blocks).toHaveLength(29);
      expect(pages[0]!.blocks.at(-1)?.layout?.text).toBe("Das");
      expect(pages[1]!.blocks[0]?.layout?.text).toBe("sd");
    });

    it("collapses contextual spacing between adjacent same-style paragraphs", () => {
      const first = createEditorParagraph("first");
      first.style = {
        spacingBefore: 0,
        spacingAfter: 20,
        contextualSpacing: true,
      };
      const second = createEditorParagraph("second");
      second.style = {
        spacingBefore: 10,
        spacingAfter: 0,
        contextualSpacing: true,
      };

      const pages = projectBlocksLayout({
        blocks: [first, second],
        pageSettings: A4,
        maxPageHeight: 800,
      });
      const firstBlock = pages[0]!.blocks[0]!;
      const secondBlock = pages[0]!.blocks[1]!;
      const firstLineHeights = firstBlock.layout!.lines.reduce(
        (sum, line) => sum + line.height,
        0,
      );
      const secondLineHeights = secondBlock.layout!.lines.reduce(
        (sum, line) => sum + line.height,
        0,
      );

      expect(firstBlock.estimatedHeight).toBeCloseTo(firstLineHeights, 4);
      expect(secondBlock.estimatedHeight).toBeCloseTo(secondLineHeights, 4);
      expect(secondBlock.appliedSpacingBefore).toBe(0);
    });

    it("retains the larger margin between different contextual paragraph styles", () => {
      const first = createEditorParagraph("first");
      first.style = {
        spacingBefore: 0,
        spacingAfter: 20,
        contextualSpacing: true,
      };
      const second = createEditorParagraph("second");
      second.style = {
        align: "center",
        spacingBefore: 10,
        spacingAfter: 0,
        contextualSpacing: true,
      };

      const pages = projectBlocksLayout({
        blocks: [first, second],
        pageSettings: A4,
        maxPageHeight: 800,
      });
      const firstBlock = pages[0]!.blocks[0]!;
      const secondBlock = pages[0]!.blocks[1]!;
      const firstLineHeights = firstBlock.layout!.lines.reduce(
        (sum, line) => sum + line.height,
        0,
      );
      const secondLineHeights = secondBlock.layout!.lines.reduce(
        (sum, line) => sum + line.height,
        0,
      );

      expect(firstBlock.estimatedHeight).toBeCloseTo(firstLineHeights + 20, 4);
      expect(secondBlock.estimatedHeight).toBeCloseTo(secondLineHeights, 4);
    });

    it("does not collapse contextual paragraph spacing across a table boundary", () => {
      const first = createEditorParagraph("first");
      first.style = {
        spacingBefore: 0,
        spacingAfter: 20,
        contextualSpacing: true,
      };
      const second = createEditorParagraph("second");
      second.style = {
        spacingBefore: 10,
        spacingAfter: 0,
        contextualSpacing: true,
      };
      const table = createEditorTable([
        createEditorTableRow([
          createEditorTableCell([createEditorParagraph("cell")]),
        ]),
      ]);

      const pages = projectBlocksLayout({
        blocks: [first, table, second],
        pageSettings: A4,
        maxPageHeight: 800,
      });
      const firstBlock = pages[0]!.blocks[0]!;
      const secondBlock = pages[0]!.blocks[2]!;
      const firstLineHeights = firstBlock.layout!.lines.reduce(
        (sum, line) => sum + line.height,
        0,
      );
      const secondLineHeights = secondBlock.layout!.lines.reduce(
        (sum, line) => sum + line.height,
        0,
      );

      expect(firstBlock.estimatedHeight).toBeCloseTo(firstLineHeights + 20, 4);
      expect(secondBlock.estimatedHeight).toBeCloseTo(
        secondLineHeights + 10,
        4,
      );
    });

    it("keeps a floating table as a measured zero-height flow anchor", () => {
      const before = createEditorParagraph("before");
      const table = createEditorTable([
        createEditorTableRow([
          createEditorTableCell([createEditorParagraph("floating")]),
        ]),
      ]);
      table.style = {
        width: 180,
        floating: {
          horizontalAnchor: "margin",
          verticalAnchor: "text",
          x: 12,
          y: 6,
        },
      };
      const after = createEditorParagraph("after");
      const page = projectBlocksLayout({
        blocks: [before, table, after],
        pageSettings: A4,
        maxPageHeight: 800,
      })[0]!;
      const floatingBlock = page.blocks[1]!;
      expect(floatingBlock.estimatedHeight).toBe(0);
      expect(floatingBlock.floatingTableHeight).toBeGreaterThan(0);
      expect(page.height).toBeCloseTo(
        page.blocks[0]!.estimatedHeight + page.blocks[2]!.estimatedHeight,
        6,
      );
      expect(
        page.blocks[2]!.layout!.lines.some(
          (line) => (line.availableWidth ?? 624) < 624,
        ),
      ).toBe(true);
    });

    it("stacks non-overlapping floating tables vertically when tblOverlap is never", () => {
      const makeTable = (text: string) => {
        const table = createEditorTable([
          createEditorTableRow([
            createEditorTableCell([createEditorParagraph(text)]),
          ]),
        ]);
        table.style = {
          width: 180,
          tblOverlap: "never",
          floating: {
            horizontalAnchor: "margin",
            verticalAnchor: "text",
            x: 12,
            y: 6,
          },
        };
        return table;
      };
      const page = projectBlocksLayout({
        blocks: [makeTable("first"), makeTable("second")],
        pageSettings: A4,
        maxPageHeight: 800,
      })[0]!;
      expect(page.blocks).toHaveLength(2);
      expect(page.blocks[0]!.floatingTableOffsetY ?? 0).toBe(0);
      expect(page.blocks[1]!.floatingTableOffsetY ?? 0).toBeGreaterThan(0);
    });

    it("carries a floating image exclusion into following paragraphs", () => {
      const anchor = createEditorParagraphFromRuns([
        {
          text: "￼",
          image: {
            src: "asset:missing",
            width: 220,
            height: 120,
            floating: {
              type: "floating",
              wrap: "square",
              positionH: { relativeFrom: "column", offset: 0 },
              positionV: { relativeFrom: "paragraph", offset: 0 },
            },
          },
        },
      ]);
      const following = createEditorParagraph(
        "following paragraph text ".repeat(20),
      );
      const page = projectBlocksLayout({
        blocks: [anchor, following],
        pageSettings: A4,
        maxPageHeight: 800,
      })[0]!;
      expect(
        page.blocks[1]!.layout!.lines.some(
          (line) => (line.availableWidth ?? 624) < 624,
        ),
      ).toBe(true);
    });

    it("splits table rows across pages when cells contain multiple paragraphs", () => {
      const table = createEditorTable([
        createEditorTableRow([
          createEditorTableCell([
            createEditorParagraph("Paragraph 1"),
            createEditorParagraph("Paragraph 2"),
            createEditorParagraph("Paragraph 3"),
            createEditorParagraph("Paragraph 4"),
          ]),
        ]),
      ]);

      const pages = projectBlocksLayout({
        blocks: [table],
        pageSettings: A4,
        maxPageHeight: 70,
      });

      expect(pages.length).toBeGreaterThan(1);

      // Page 1 should contain a table segment for row 0, starting at block index 0 and ending before the last block
      const firstPageTable = pages[0]!.blocks[0]!;
      expect(firstPageTable.blockType).toBe("table");
      expect(firstPageTable.tableSegment).toBeDefined();
      expect(firstPageTable.tableSegment!.startRowIndex).toBe(0);
      expect(firstPageTable.tableSegment!.endRowIndex).toBe(1);
      expect(
        firstPageTable.tableSegment!.startRowCellBlockStarts,
      ).toBeUndefined();
      expect(firstPageTable.tableSegment!.endRowCellBlockEnds).toBeDefined();
      // It should have split after paragraph 1 or 2
      expect(
        firstPageTable.tableSegment!.endRowCellBlockEnds![0],
      ).toBeGreaterThan(0);
      expect(firstPageTable.tableSegment!.endRowCellBlockEnds![0]).toBeLessThan(
        4,
      );

      // Page 2 should contain the continuation of the table segment for row 0
      const secondPageTable = pages[1]!.blocks[0]!;
      expect(secondPageTable.blockType).toBe("table");
      expect(secondPageTable.tableSegment).toBeDefined();
      expect(secondPageTable.tableSegment!.startRowIndex).toBe(0);
      expect(secondPageTable.tableSegment!.endRowIndex).toBe(1);
      expect(
        secondPageTable.tableSegment!.startRowCellBlockStarts,
      ).toBeDefined();
      expect(secondPageTable.tableSegment!.startRowCellBlockStarts![0]).toBe(
        firstPageTable.tableSegment!.endRowCellBlockEnds![0],
      );
    });

    it("fills the remaining lines of a cell after a complete paragraph and counts its continuation once", () => {
      const first = createEditorParagraph("first");
      const second = createEditorParagraph("a\nb\nc\nd");
      for (const p of [first, second]) {
        p.style = {
          lineRule: "exact",
          lineHeight: 20,
          spacingBefore: 0,
          spacingAfter: 0,
        };
      }
      const table = createEditorTable([
        createEditorTableRow([createEditorTableCell([first, second])]),
        createEditorTableRow([createEditorTableCell([first])]),
      ]);
      const pages = projectBlocksLayout({
        blocks: [table],
        pageSettings: A4,
        maxPageHeight: 65,
      });
      expect(pages).toHaveLength(2);
      const start = pages[0]!.blocks[0]!.tableSegment!;
      expect(start.endRowCellBlockPositions?.[0]).toEqual({
        blockIndex: 1,
        offset: 4,
      });
      const continuation = pages[1]!.blocks[0]!;
      expect(continuation.tableSegment?.startRowCellBlockPositions).toEqual(
        start.endRowCellBlockPositions,
      );
      expect(continuation.tableSegment?.endRowIndex).toBe(2);
      expect(continuation.estimatedHeight).toBeLessThanOrEqual(65);
    });

    it("moves a lone first line of a table paragraph to the next page", () => {
      const first = createEditorParagraph("first");
      const second = createEditorParagraph("a\nb\nc");
      for (const block of [first, second]) {
        block.style = {
          lineRule: "exact",
          lineHeight: 20,
          spacingBefore: 0,
          spacingAfter: 0,
        };
      }
      const table = createEditorTable([
        createEditorTableRow([createEditorTableCell([first, second])]),
      ]);
      const pages = projectBlocksLayout({
        blocks: [table],
        pageSettings: A4,
        maxPageHeight: 45,
      });
      expect(pages[0]!.blocks[0]!.tableSegment?.endRowCellBlockEnds).toEqual([
        1,
      ]);
      expect(
        pages[0]!.blocks[0]!.tableSegment?.endRowCellBlockPositions,
      ).toBeUndefined();
    });

    it("splits a long table-cell paragraph across pages when the row can split", () => {
      const paragraph = createEditorParagraph(
        Array.from({ length: 80 }, (_, index) => `word${index}`).join(" "),
      );
      paragraph.style = { spacingBefore: 0, spacingAfter: 0, lineHeight: 1 };
      const table = createEditorTable([
        createEditorTableRow([createEditorTableCell([paragraph])]),
      ]);

      const pages = projectBlocksLayout({
        blocks: [table],
        pageSettings: A4,
        maxPageHeight: 70,
      });

      expect(pages.length).toBeGreaterThan(1);
      const firstPageTable = pages[0]!.blocks[0]!;
      const secondPageTable = pages[1]!.blocks[0]!;
      expect(
        firstPageTable.tableSegment?.endRowCellBlockPositions?.[0],
      ).toBeDefined();
      expect(
        firstPageTable.tableSegment!.endRowCellBlockPositions![0]!.offset,
      ).toBeGreaterThan(0);
      expect(
        secondPageTable.tableSegment!.startRowCellBlockPositions![0],
      ).toEqual(firstPageTable.tableSegment!.endRowCellBlockPositions![0]);

      const segmentTexts = pages.map((page) => {
        const segment = page.blocks[0]!.tableSegment!;
        const segmentTable = buildSegmentTable(table, segment);
        return segmentTable.rows[0]!.cells[0]!.blocks.flatMap((block) =>
          block.type === "paragraph"
            ? block.runs.map((run: { text: string }) => run.text)
            : [],
        ).join("");
      });
      const [firstText, secondText] = segmentTexts;
      expect(firstText.length).toBeGreaterThan(0);
      expect(secondText!.length).toBeGreaterThan(0);
      expect(segmentTexts.join("")).toBe(
        paragraph.runs.map((run) => run.text).join(""),
      );
    });

    it("moves a cantSplit row to a fresh page if the row fits there", () => {
      const paragraph = createEditorParagraph("a\nb\nc");
      paragraph.style = {
        lineHeight: 20,
        lineRule: "exact",
        spacingBefore: 0,
        spacingAfter: 0,
      };
      const prefix = createEditorParagraph("prefix");
      const row = createEditorTableRow([createEditorTableCell([paragraph])]);
      row.style = { cantSplit: true };
      const table = createEditorTable([row]);

      const pages = projectBlocksLayout({
        blocks: [prefix, table],
        pageSettings: A4,
        maxPageHeight: 70,
      });

      expect(pages).toHaveLength(2);
      expect(pages[0]!.blocks[0]!.sourceBlock).toBe(prefix);
      expect(pages[1]!.blocks[0]!.tableSegment).toBeUndefined();
    });

    it("splits a cantSplit row taller than a full page without duplicating its content", () => {
      const paragraph = createEditorParagraph("a\nb\nc\nd\ne\nf");
      paragraph.style = {
        lineHeight: 20,
        lineRule: "exact",
        spacingBefore: 0,
        spacingAfter: 0,
      };
      const row = createEditorTableRow([createEditorTableCell([paragraph])]);
      row.style = { cantSplit: true };
      const table = createEditorTable([row]);
      const pages = projectBlocksLayout({
        blocks: [table],
        pageSettings: A4,
        maxPageHeight: 70,
      });
      expect(pages).toHaveLength(2);
      const slices = pages.map(
        (page) =>
          buildSegmentTable(table, page.blocks[0]!.tableSegment!).rows[0]!
            .cells[0]!.blocks[0]!,
      );
      expect(slices[1]).toMatchObject({ continuesFromPreviousSegment: true });
      expect(
        slices
          .flatMap((p) =>
            p.type === "paragraph" ? p.runs.map((r) => r.text) : [],
          )
          .join(""),
      ).toBe("a\nb\nc\nd\ne\nf");
    });

    it("repeats the header row at the top of every continuation page", () => {
      const cellRow = (text: string, header = false) => {
        const row = createEditorTableRow([
          createEditorTableCell([createEditorParagraph(text)]),
        ]);
        if (header) row.style = { isHeader: true };
        return row;
      };
      const table = createEditorTable([
        cellRow("Header", true),
        ...Array.from({ length: 30 }, (_, index) => cellRow(`row ${index}`)),
      ]);

      const pages = projectBlocksLayout({
        blocks: [table],
        pageSettings: A4,
        maxPageHeight: 120,
      });

      expect(pages.length).toBeGreaterThan(2);
      for (const page of pages) {
        const segment = page.blocks[0]!.tableSegment!;
        const rendered = buildSegmentTable(table, segment);
        expect(
          rendered.rows[0]!.cells[0]!.blocks[0] &&
            (
              rendered.rows[0]!.cells[0]!.blocks[0] as {
                runs: { text: string }[];
              }
            ).runs[0]!.text,
        ).toBe("Header");
      }
    });
  });

  describe("estimateParagraphBlockHeight", () => {
    it("estimates height including spacing", () => {
      const p = createEditorParagraph("hello");
      p.style = { spacingBefore: 10, spacingAfter: 20 };
      const height = estimateParagraphBlockHeight(p, undefined, 600);

      // height = spacingBefore + spacingAfter + lineHeights
      // Default line height for 15px font is usually around 17-18px
      expect(height).toBeGreaterThan(30);
    });
  });
});

describe("w:hideMark pagination layout", () => {
  function estimateRow(
    row: ReturnType<typeof createEditorTableRow>,
    widths: number[],
  ): { canvas: number; pagination: number } {
    const table = createEditorTable([row], widths);
    const state = createEditorStateFromDocument(
      createEditorDocument([table]),
    );
    const canvas = buildCanvasTableLayout({
      table,
      state,
      pageIndex: 0,
      originX: 0,
      originY: 0,
      contentWidth: 624,
      estimatedHeight: 20,
    }).rowHeights[0]!;
    const pagination = estimateTableRowHeight(
      row,
      undefined,
      domTextMeasurer,
      undefined,
      624,
      table,
      0,
    );
    return { canvas, pagination };
  }

  it("matches canvas layout for hidden empty cells and closing line breaks", () => {
    const mark = () => {
      const paragraph = createEditorParagraph("");
      paragraph.style = { spacingBefore: 10, spacingAfter: 10 };
      return paragraph;
    };
    const rowOf = (hide: [boolean, boolean]) => {
      const cell = (hidden: boolean) => {
        const value = createEditorTableCell([mark()]);
        value.style = { hideMark: hidden };
        return value;
      };
      return createEditorTableRow([cell(hide[0]), cell(hide[1])]);
    };
    const plain = estimateRow(rowOf([false, false]), [100, 100]);
    const mixed = estimateRow(rowOf([true, false]), [100, 100]);
    const hidden = estimateRow(rowOf([true, true]), [100, 100]);
    expect(hidden.canvas).toBeCloseTo(2, 4);
    expect(hidden.pagination).toBeCloseTo(hidden.canvas, 4);
    expect(mixed.pagination).toBeCloseTo(plain.pagination, 4);
    expect(mixed.canvas).toBeCloseTo(mixed.pagination, 4);

    const rowOfBreak = (hide: boolean, text: string, spacingAfter: number) => {
      const paragraph = createEditorParagraph(text);
      paragraph.style = {
        spacingBefore: 0,
        spacingAfter,
        lineHeight: 20,
        lineRule: "exact",
      };
      const cell = createEditorTableCell([paragraph]);
      cell.style = { hideMark: hide };
      return createEditorTableRow([cell]);
    };
    const base = estimateRow(rowOfBreak(false, "Tx", 0), [100]);
    const one = estimateRow(rowOfBreak(true, "Tx\n", 12), [100]);
    const shown = estimateRow(rowOfBreak(false, "Tx\n", 12), [100]);
    expect(one.canvas).toBeCloseTo(base.canvas, 4);
    expect(one.pagination).toBeCloseTo(base.pagination, 4);
    expect(one.pagination).toBeCloseTo(one.canvas, 4);
    expect(shown.pagination).toBeGreaterThan(2 * 20 + 10);
    expect(shown.pagination).toBeCloseTo(shown.canvas, 4);
  });

  it("honours hideMark for rotated atLeast row heights", () => {
    const rowHeight = (hide: boolean) => {
      const paragraph = createEditorParagraph("Hello world\n");
      paragraph.style = {
        spacingBefore: 0,
        spacingAfter: 0,
        lineHeight: 16,
        lineRule: "exact",
      };
      const cell = createEditorTableCell([paragraph]);
      cell.style = { padding: 0, textDirection: "tbRl", hideMark: hide };
      const row = createEditorTableRow([cell]);
      row.style = { height: 40, heightRule: "atLeast" };
      const nextRow = createEditorTableRow([
        createEditorTableCell([createEditorParagraph("R2")]),
      ]);
      const table = createEditorTable([row, nextRow], [30]);
      table.style = { width: 30, layout: "fixed" };
      return estimateTableRowHeight(
        row,
        undefined,
        domTextMeasurer,
        undefined,
        624,
        table,
        0,
      );
    };
    const hidden = rowHeight(true);
    const shown = rowHeight(false);
    expect(hidden).toBeCloseTo((40 * 4) / 3, 4);
    expect(shown).toBeGreaterThan((45 * 4) / 3);
    expect(shown).toBeGreaterThan(hidden + 10);
  });

  it("needs no room above a row split for a hidden closing mark", () => {
    const splitTable = (hide: boolean) => {
      const exact = {
        spacingBefore: 0,
        spacingAfter: 0,
        lineHeight: 12,
        lineRule: "exact" as const,
      };
      const cell0 = createEditorTableCell(
        Array.from({ length: 30 }, (_, index) => {
          const paragraph = createEditorParagraph(`Line ${index}`);
          paragraph.style = { ...exact };
          return paragraph;
        }),
      );
      const text =
        Array.from({ length: 23 }, (_, index) => `Text ${index}`).join("\n") +
        "\n";
      const paragraph = createEditorParagraph(text);
      paragraph.style = { ...exact, widowControl: true };
      const cell1 = createEditorTableCell([paragraph]);
      cell1.style = { hideMark: hide };
      const row = createEditorTableRow([cell0, cell1]);
      const table = createEditorTable([row], [150, 150]);
      table.style = { width: 300, layout: "fixed" };
      const filler = createEditorParagraph("Filler");
      filler.style = { ...exact, lineHeight: 6 };
      return { table, filler };
    };
    const hidden = splitTable(true);
    const hiddenPages = projectBlocksLayout({
      blocks: [hidden.filler, hidden.table],
      pageSettings: A4,
      maxPageHeight: 288,
    });
    const hiddenSegment =
      hiddenPages[0]!.blocks.find((block) => block.blockType === "table")!
        .tableSegment!;
    expect(hiddenSegment.endRowCellBlockEnds).toEqual([23, 1]);
    expect(hiddenSegment.endRowCellBlockPositions).toBeUndefined();

    const shown = splitTable(false);
    const shownPages = projectBlocksLayout({
      blocks: [shown.filler, shown.table],
      pageSettings: A4,
      maxPageHeight: 288,
    });
    const shownSegment =
      shownPages[0]!.blocks.find((block) => block.blockType === "table")!
        .tableSegment!;
    expect(shownSegment.endRowCellBlockEnds).toEqual([23, 0]);
    expect(shownSegment.endRowCellBlockPositions?.[1]?.offset).toBeGreaterThan(
      0,
    );
  });

  it("leaves a split row's centred cell in place with a hidden closing mark", () => {
    const centredTop = (text: string) => {
      const exact = {
        spacingBefore: 0,
        spacingAfter: 0,
        lineHeight: 12,
        lineRule: "exact" as const,
        widowControl: false,
      };
      const paragraph = (value: string, lineHeight = 12) => {
        const node = createEditorParagraph(value);
        node.style = { ...exact, lineHeight };
        return node;
      };
      const labelCell = createEditorTableCell([paragraph("Label")]);
      labelCell.style = { verticalAlign: "middle" };
      const contentCell = createEditorTableCell([paragraph(text)]);
      contentCell.style = { hideMark: true };
      const tallCell = createEditorTableCell(
        Array.from({ length: 20 }, (_, index) =>
          paragraph(`Line ${index}`, 25),
        ),
      );
      const row = createEditorTableRow([labelCell, contentCell, tallCell]);
      const table = createEditorTable([row], [100, 100, 100]);
      table.style = { width: 300, layout: "fixed" };
      const filler = createEditorParagraph("Filler");
      filler.style = { ...exact, lineHeight: 6 };
      const pages = projectBlocksLayout({
        blocks: [filler, table],
        pageSettings: A4,
        maxPageHeight: 288,
      });
      const block = pages[0]!.blocks.find(
        (candidate) => candidate.blockType === "table",
      )!;
      const segmentTable = buildSegmentTable(table, block.tableSegment!);
      const state = createEditorStateFromDocument(
        createEditorDocument([segmentTable]),
      );
      const layout = buildCanvasTableLayout({
        table: segmentTable,
        state,
        pageIndex: 0,
        originX: 0,
        originY: 0,
        contentWidth: 624,
        estimatedHeight: block.estimatedHeight,
      });
      return layout.cells[0]!.paragraphs[0]!.originY;
    };
    const lines = Array.from({ length: 23 }, (_, index) => `Text ${index}`);
    const plain = centredTop(lines.join("\n"));
    const hidden = centredTop(`${lines.join("\n")}\n`);
    expect(hidden).toBeCloseTo(plain, 4);
  });
});
