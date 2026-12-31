import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorStateFromDocument,
  createEditorTable,
  createEditorTableCell,
  createEditorTableRow,
} from "@/core/editorState.js";
import {
  buildCanvasTableLayout,
  resolveCanvasTableWidth,
} from "@/ui/canvas/CanvasTableLayout.js";
import { projectDocumentLayout } from "@/layoutProjection/index.js";
import { resolveBorder } from "@/ui/canvas/table/tableCellGeometry.js";
import { NO_TABLE_BORDER } from "@/core/commands/table.js";
import {
  estimateTableBlockHeight,
  resolveCellMeasurement,
} from "@/layoutProjection/tablePagination.js";

function lineWidth(line: { slots: Array<{ left: number }> }): number {
  const first = line.slots[0]?.left ?? 0;
  const last = line.slots[line.slots.length - 1]?.left ?? first;
  return last - first;
}

describe("buildCanvasTableLayout", () => {
  it("shares intrinsic AutoFit widths between layout and painting, including no-wrap cells", () => {
    const short = createEditorTableCell([createEditorParagraph("A")]);
    const long = createEditorTableCell([
      createEditorParagraph("A longer label with spaces"),
    ]);
    long.style = { noWrap: true };
    const table = createEditorTable(
      [createEditorTableRow([short, long])],
      [100, 100],
    );
    table.style = { layout: "autofit", width: "auto", cellSpacing: 3 };
    const state = createEditorStateFromDocument(createEditorDocument([table]));
    const layout = buildCanvasTableLayout({
      table,
      state,
      pageIndex: 0,
      originX: 0,
      originY: 0,
      contentWidth: 600,
      estimatedHeight: 50,
    });
    expect(layout.width).toBeLessThan(600);
    expect(layout.cells[1]!.width).toBeGreaterThan(layout.cells[0]!.width);
    for (const [i, cell] of [short, long].entries()) {
      const measure = resolveCellMeasurement(
        cell,
        i,
        state.document.styles,
        600,
        table,
        0,
      );
      expect(measure.cellContentWidth).toBeCloseTo(
        layout.cells[i]!.contentWidth,
        5,
      );
    }
    expect(layout.cells[1]!.paragraphs[0]!.lines).toHaveLength(1);
  });
  it("distinguishes an absent default border from an explicit no-border value", () => {
    expect(resolveBorder(undefined).width).toBeGreaterThan(0);
    expect(resolveBorder(NO_TABLE_BORDER)).toEqual({
      width: 0,
      color: "transparent",
      type: "none",
    });
    expect(
      resolveBorder({ width: 2, color: "#000000", type: "none" }).width,
    ).toBe(0);
  });

  it("wraps text inside a narrowed final column instead of letting it overflow", () => {
    const row = createEditorTableRow([
      createEditorTableCell([createEditorParagraph("Linha 1 Col 1")]),
      createEditorTableCell([createEditorParagraph("Linha 1 Col 2")]),
      createEditorTableCell([createEditorParagraph("Linha 1 Col 3")]),
      createEditorTableCell([createEditorParagraph("Linha 1 Col 4")]),
    ]);
    const table = createEditorTable([row], [120, 120, 120, 60]);
    table.style = { width: 420 };
    const state = createEditorStateFromDocument(createEditorDocument([table]));

    const layout = buildCanvasTableLayout({
      table,
      state,
      pageIndex: 0,
      originX: 0,
      originY: 0,
      contentWidth: 624,
      estimatedHeight: 20,
    });

    const finalCell = layout.cells.find((cell) => cell.cellIndex === 3);
    expect(finalCell).toBeDefined();
    const paragraph = finalCell!.paragraphs[0];
    expect(paragraph).toBeDefined();
    expect(paragraph!.lines.length).toBeGreaterThan(1);
    for (const line of paragraph!.lines) {
      expect(lineWidth(line)).toBeLessThanOrEqual(
        finalCell!.contentWidth + 0.01,
      );
    }
  });

  it("uses cell horizontal alignment as the paragraph fallback", () => {
    const paragraph = createEditorParagraph("Aligned cell text");
    const cell = createEditorTableCell([paragraph]);
    cell.style = { horizontalAlign: "right" };
    const table = createEditorTable([createEditorTableRow([cell])], [160]);

    const layout = buildCanvasTableLayout({
      table,
      state: createEditorStateFromDocument(createEditorDocument([table])),
      pageIndex: 0,
      originX: 0,
      originY: 0,
      contentWidth: 624,
      estimatedHeight: 20,
    });

    expect(layout.cells[0]!.paragraphs[0]!.paragraph.style?.align).toBe(
      "right",
    );
  });

  it("keeps paragraph alignment ahead of cell horizontal alignment", () => {
    const paragraph = createEditorParagraph("Explicit paragraph alignment");
    paragraph.style = { align: "center" };
    const cell = createEditorTableCell([paragraph]);
    cell.style = { horizontalAlign: "right" };
    const table = createEditorTable([createEditorTableRow([cell])], [160]);

    const layout = buildCanvasTableLayout({
      table,
      state: createEditorStateFromDocument(createEditorDocument([table])),
      pageIndex: 0,
      originX: 0,
      originY: 0,
      contentWidth: 624,
      estimatedHeight: 20,
    });

    expect(layout.cells[0]!.paragraphs[0]!.paragraph.style?.align).toBe(
      "center",
    );
  });

  it("applies table left indent to the rendered table geometry", () => {
    const row = createEditorTableRow([
      createEditorTableCell([createEditorParagraph("Linha 1 Col 1")]),
      createEditorTableCell([createEditorParagraph("Linha 1 Col 2")]),
    ]);
    const table = createEditorTable([row], [80, 80]);
    table.style = { width: 160, indentLeft: 24 };
    const state = createEditorStateFromDocument(createEditorDocument([table]));

    const layout = buildCanvasTableLayout({
      table,
      state,
      pageIndex: 0,
      originX: 100,
      originY: 0,
      contentWidth: 624,
      estimatedHeight: 20,
    });

    expect(layout.left).toBeCloseTo(132, 6);
    expect(layout.cells[0]!.left).toBeCloseTo(132, 6);
    expect(layout.cells[1]!.left).toBeCloseTo(238.67, 1);
  });

  it("centers and right-aligns a narrower table within the content width", () => {
    const makeTable = (align: "center" | "right") => {
      const row = createEditorTableRow([
        createEditorTableCell([createEditorParagraph("A")]),
        createEditorTableCell([createEditorParagraph("B")]),
      ]);
      const table = createEditorTable([row], [80, 80]);
      table.style = { width: 160, align };
      return table;
    };

    const contentWidth = 624;
    const tableWidth = resolveCanvasTableWidth(
      makeTable("center"),
      contentWidth,
    );

    const centered = makeTable("center");
    const centeredLayout = buildCanvasTableLayout({
      table: centered,
      state: createEditorStateFromDocument(createEditorDocument([centered])),
      pageIndex: 0,
      originX: 100,
      originY: 0,
      contentWidth,
      estimatedHeight: 20,
    });
    expect(centeredLayout.left).toBeCloseTo(
      100 + (contentWidth - tableWidth) / 2,
      6,
    );

    const right = makeTable("right");
    const rightLayout = buildCanvasTableLayout({
      table: right,
      state: createEditorStateFromDocument(createEditorDocument([right])),
      pageIndex: 0,
      originX: 100,
      originY: 0,
      contentWidth,
      estimatedHeight: 20,
    });
    expect(rightLayout.left).toBeCloseTo(100 + (contentWidth - tableWidth), 6);
  });

  it("positions right-to-left tables from the right margin and mirrors indentation", () => {
    const make = (align?: "left" | "center" | "right", indentLeft?: number) => {
      const row = createEditorTableRow([
        createEditorTableCell([createEditorParagraph("A")]),
        createEditorTableCell([createEditorParagraph("B")]),
      ]);
      const table = createEditorTable([row], [80, 80]);
      table.style = {
        width: 120,
        bidiVisual: true,
        ...(align ? { align } : {}),
        ...(indentLeft !== undefined ? { indentLeft } : {}),
      };
      return table;
    };
    const layoutOf = (table: ReturnType<typeof make>) =>
      buildCanvasTableLayout({
        table,
        state: createEditorStateFromDocument(createEditorDocument([table])),
        pageIndex: 0,
        originX: 100,
        originY: 0,
        contentWidth: 624,
        estimatedHeight: 20,
      });

    expect(layoutOf(make()).left).toBeCloseTo(100 + 624 - 160, 5);
    expect(layoutOf(make(undefined, 20)).left).toBeCloseTo(
      100 + 624 - 160 - 20 * (96 / 72),
      5,
    );
    expect(layoutOf(make("right")).left).toBeCloseTo(100, 5);
    expect(layoutOf(make("center")).left).toBeCloseTo(
      100 + (624 - 160) / 2,
      5,
    );
  });

  it("does not shift a full-width table even when aligned center", () => {
    const row = createEditorTableRow([
      createEditorTableCell([createEditorParagraph("A")]),
    ]);
    const table = createEditorTable([row], [624]);
    table.style = { align: "center" };
    const layout = buildCanvasTableLayout({
      table,
      state: createEditorStateFromDocument(createEditorDocument([table])),
      pageIndex: 0,
      originX: 100,
      originY: 0,
      contentWidth: 624,
      estimatedHeight: 20,
    });
    expect(layout.left).toBeCloseTo(100, 6);
  });

  it("reserves trailing grid columns for rows with w:gridAfter", () => {
    const fullRow = createEditorTableRow([
      createEditorTableCell([createEditorParagraph("A")]),
      createEditorTableCell([createEditorParagraph("B")]),
      createEditorTableCell([createEditorParagraph("C")]),
    ]);
    const shortRow = createEditorTableRow([
      createEditorTableCell([createEditorParagraph("X")]),
      createEditorTableCell([createEditorParagraph("Y")]),
    ]);
    shortRow.style = { gridAfter: 1 };
    const table = createEditorTable([fullRow, shortRow], [100, 100, 100]);
    table.style = { width: 300, layout: "fixed" };
    const layout = buildCanvasTableLayout({
      table,
      state: createEditorStateFromDocument(createEditorDocument([table])),
      pageIndex: 0,
      originX: 0,
      originY: 0,
      contentWidth: 624,
      estimatedHeight: 20,
    });

    const fullCells = layout.cells.filter((c) => c.rowIndex === 0);
    const shortCells = layout.cells.filter((c) => c.rowIndex === 1);

    // The short row emits only its two cells, occupying the first two grid
    // columns; the trailing column is left empty (no third cell) but the full
    // row keeps the grid's three columns at their scaled widths.
    expect(fullCells).toHaveLength(3);
    expect(shortCells).toHaveLength(2);
    expect(shortCells[0]!.left).toBeCloseTo(fullCells[0]!.left, 6);
    expect(shortCells[0]!.width).toBeCloseTo(fullCells[0]!.width, 6);
    expect(shortCells[1]!.left).toBeCloseTo(fullCells[1]!.left, 6);
  });

  it("inserts w:tblCellSpacing gaps between cells and at the table edges", () => {
    const POINT_TO_PX = 96 / 72;
    const spacingPt = 6;
    const spacingPx = spacingPt * POINT_TO_PX; // 8px
    const row = createEditorTableRow([
      createEditorTableCell([createEditorParagraph("A")]),
      createEditorTableCell([createEditorParagraph("B")]),
    ]);
    const table = createEditorTable([row], [100, 100]);
    table.style = { cellSpacing: spacingPt };
    const layout = buildCanvasTableLayout({
      table,
      state: createEditorStateFromDocument(createEditorDocument([table])),
      pageIndex: 0,
      originX: 0,
      originY: 0,
      contentWidth: 300,
      estimatedHeight: 20,
    });

    const [a, b] = [layout.cells[0]!, layout.cells[1]!];
    // Leading gap before the first cell, and a gap before the second cell.
    expect(a.left).toBeCloseTo(spacingPx, 4);
    expect(a.top).toBeCloseTo(spacingPx, 4);
    expect(b.left).toBeCloseTo(a.left + a.width + spacingPx, 4);
    // Columns + the three horizontal gaps fill the table width exactly.
    expect(a.width + b.width + 3 * spacingPx).toBeCloseTo(300, 3);
    // Total height carries the leading + trailing vertical gaps.
    expect(layout.height).toBeCloseTo(layout.rowHeights[0]! + 2 * spacingPx, 4);
  });

  it("applies row-level cell spacing overrides to geometry and measurement", () => {
    const POINT_TO_PX = 96 / 72;
    const tableSpacingPt = 6;
    const firstRowSpacingPt = 2;
    const secondRowSpacingPt = 4;
    const firstRow = createEditorTableRow([
      createEditorTableCell([createEditorParagraph("A")]),
      createEditorTableCell([createEditorParagraph("B")]),
    ]);
    firstRow.style = { cellSpacing: firstRowSpacingPt };
    // `w:tblPrEx` is a row table-property exception; `w:trPr` wins if both exist.
    firstRow.propertyExceptions = { cellSpacing: 5 };
    const secondRow = createEditorTableRow([
      createEditorTableCell([createEditorParagraph("C")]),
      createEditorTableCell([createEditorParagraph("D")]),
    ]);
    secondRow.propertyExceptions = { cellSpacing: secondRowSpacingPt };
    const table = createEditorTable([firstRow, secondRow], [100, 100]);
    table.style = { cellSpacing: tableSpacingPt };
    const state = createEditorStateFromDocument(createEditorDocument([table]));
    const layout = buildCanvasTableLayout({
      table,
      state,
      pageIndex: 0,
      originX: 0,
      originY: 0,
      contentWidth: 300,
      estimatedHeight: 40,
    });

    const [firstA, firstB, secondA, secondB] = layout.cells;
    const firstSpacingPx = firstRowSpacingPt * POINT_TO_PX;
    const secondSpacingPx = secondRowSpacingPt * POINT_TO_PX;

    // Row 0 uses w:trPr spacing and still spans the table width.
    expect(firstA!.left).toBeCloseTo(firstSpacingPx, 4);
    expect(firstB!.left).toBeCloseTo(
      firstA!.left + firstA!.width + firstSpacingPx,
      4,
    );
    expect(
      firstA!.width + firstB!.width + 3 * firstSpacingPx,
    ).toBeCloseTo(300, 3);

    // Row 1 uses its w:tblPrEx spacing override and spans the same table width.
    expect(secondA!.left).toBeCloseTo(secondSpacingPx, 4);
    expect(
      secondA!.width + secondB!.width + 3 * secondSpacingPx,
    ).toBeCloseTo(300, 3);

    // Vertical gaps use the larger spacing of adjacent rows.
    expect(firstA!.top).toBeCloseTo(firstSpacingPx, 4);
    expect(secondA!.top).toBeCloseTo(
      firstSpacingPx +
        layout.rowHeights[0]! +
        Math.max(firstSpacingPx, secondSpacingPx),
      4,
    );
    expect(layout.height).toBeCloseTo(
      secondA!.top + layout.rowHeights[1]! + secondSpacingPx,
      4,
    );

    expect(
      estimateTableBlockHeight(table, state.document.styles, 300),
    ).toBeCloseTo(layout.height, 3);

    for (const [rowIndex, row] of table.rows.entries()) {
      for (const [cellIndex, cell] of row.cells.entries()) {
        const measure = resolveCellMeasurement(
          cell,
          cellIndex,
          state.document.styles,
          300,
          table,
          rowIndex,
        );
        const cellLayout = layout.cells.find(
          (candidate) =>
            candidate.rowIndex === rowIndex &&
            candidate.cellIndex === cellIndex,
        );
        expect(measure.cellContentWidth).toBeCloseTo(
          cellLayout!.contentWidth,
          5,
        );
      }
    }
  });

  it("applies row-level tblPrEx width, alignment and indentation to geometry and measurement", () => {
    const firstRow = createEditorTableRow([
      createEditorTableCell([createEditorParagraph("A")]),
      createEditorTableCell([createEditorParagraph("B")]),
    ]);
    const secondRow = createEditorTableRow([
      createEditorTableCell([createEditorParagraph("C")]),
      createEditorTableCell([createEditorParagraph("D")]),
    ]);
    secondRow.propertyExceptions = {
      width: 150,
      align: "right",
    };
    const table = createEditorTable([firstRow, secondRow], [150, 150]);
    table.style = { width: 300, layout: "fixed" };
    const state = createEditorStateFromDocument(createEditorDocument([table]));
    const layout = buildCanvasTableLayout({
      table,
      state,
      pageIndex: 0,
      originX: 0,
      originY: 0,
      contentWidth: 600,
      estimatedHeight: 40,
    });
    const firstCells = layout.cells.filter((cell) => cell.rowIndex === 0);
    const secondCells = layout.cells.filter((cell) => cell.rowIndex === 1);
    const firstWidth = firstCells[0]!.width + firstCells[1]!.width;
    const secondWidth = secondCells[0]!.width + secondCells[1]!.width;
    expect(firstWidth).toBeCloseTo(300 * (96 / 72), 3);
    expect(secondWidth).toBeCloseTo(150 * (96 / 72), 3);
    expect(secondCells[0]!.left).toBeCloseTo(
      600 - secondWidth,
      3,
    );
    expect(secondCells[1]!.left).toBeCloseTo(
      secondCells[0]!.left + secondCells[0]!.width,
      3,
    );
    for (const [rowIndex, row] of table.rows.entries()) {
      for (const [cellIndex, cell] of row.cells.entries()) {
        const measure = resolveCellMeasurement(
          cell,
          cellIndex,
          state.document.styles,
          600,
          table,
          rowIndex,
        );
        const cellLayout = layout.cells.find(
          (candidate) =>
            candidate.rowIndex === rowIndex &&
            candidate.cellIndex === cellIndex,
        );
        expect(measure.cellContentWidth).toBeCloseTo(
          cellLayout!.contentWidth,
          5,
        );
      }
    }
  });

  it("uses the unwrapped width as the AutoFit minimum across covered columns", () => {
    const merged = createEditorTableCell([
      createEditorParagraph("UnbreakableLongCellContentWithoutSpaces"),
    ], 2);
    merged.style = { noWrap: true };
    const tail = createEditorTableCell([createEditorParagraph("tail")]);
    const table = createEditorTable(
      [createEditorTableRow([merged, tail])],
      [100, 100, 100],
    );
    table.style = { layout: "autofit", width: "auto" };
    const state = createEditorStateFromDocument(createEditorDocument([table]));
    const layout = buildCanvasTableLayout({
      table,
      state,
      pageIndex: 0,
      originX: 0,
      originY: 0,
      contentWidth: 180,
      estimatedHeight: 20,
    });
    const mergedLayout = layout.cells[0]!;
    expect(mergedLayout.paragraphs[0]!.lines).toHaveLength(1);
    expect(mergedLayout.width).toBeGreaterThan(mergedLayout.contentWidth);
    expect(layout.width).toBeGreaterThan(180);
    expect(mergedLayout.width).toBeGreaterThan(layout.cells[1]!.width);
  });

  it("keeps the gap-free layout when w:tblCellSpacing is absent", () => {
    const row = createEditorTableRow([
      createEditorTableCell([createEditorParagraph("A")]),
      createEditorTableCell([createEditorParagraph("B")]),
    ]);
    const table = createEditorTable([row], [100, 100]);
    const layout = buildCanvasTableLayout({
      table,
      state: createEditorStateFromDocument(createEditorDocument([table])),
      pageIndex: 0,
      originX: 0,
      originY: 0,
      contentWidth: 300,
      estimatedHeight: 20,
    });
    expect(layout.cells[0]!.left).toBeCloseTo(0, 4);
    expect(layout.cells[1]!.left).toBeCloseTo(layout.cells[0]!.width, 4);
    expect(layout.cells[0]!.width + layout.cells[1]!.width).toBeCloseTo(300, 3);
  });

  it("positions cell paragraphs using vertical alignment within explicit row height", () => {
    const topCell = createEditorTableCell([createEditorParagraph("Top")]);
    topCell.style = { verticalAlign: "top" };
    const middleCell = createEditorTableCell([createEditorParagraph("Middle")]);
    middleCell.style = { verticalAlign: "middle" };
    const bottomCell = createEditorTableCell([createEditorParagraph("Bottom")]);
    bottomCell.style = { verticalAlign: "bottom" };
    const row = createEditorTableRow([topCell, middleCell, bottomCell]);
    row.style = { height: 90 };
    const table = createEditorTable([row], [80, 80, 80]);
    table.style = { width: 240 };
    const state = createEditorStateFromDocument(createEditorDocument([table]));

    const layout = buildCanvasTableLayout({
      table,
      state,
      pageIndex: 0,
      originX: 0,
      originY: 0,
      contentWidth: 624,
      estimatedHeight: 20,
    });

    const renderedTopCell = layout.cells[0]!;
    const renderedMiddleCell = layout.cells[1]!;
    const renderedBottomCell = layout.cells[2]!;
    const topParagraph = renderedTopCell.paragraphs[0]!;
    const middleParagraph = renderedMiddleCell.paragraphs[0]!;
    const bottomParagraph = renderedBottomCell.paragraphs[0]!;

    expect(topParagraph.originY).toBeCloseTo(renderedTopCell.contentTop, 6);
    expect(middleParagraph.originY).toBeCloseTo(
      renderedMiddleCell.contentTop +
        (renderedMiddleCell.contentHeight - middleParagraph.height) / 2,
      6,
    );
    expect(bottomParagraph.originY).toBeCloseTo(
      renderedBottomCell.contentTop +
        renderedBottomCell.contentHeight -
        bottomParagraph.height,
      6,
    );
  });

  it("includes paragraph spacing when measuring and positioning table cell text", () => {
    const paragraph = createEditorParagraph("Com espaco");
    paragraph.style = { spacingBefore: 12, spacingAfter: 8, lineHeight: 1 };
    const cell = createEditorTableCell([paragraph]);
    const table = createEditorTable([createEditorTableRow([cell])], [180]);
    table.style = { width: 180 };
    const state = createEditorStateFromDocument(createEditorDocument([table]));

    const layout = buildCanvasTableLayout({
      table,
      state,
      pageIndex: 0,
      originX: 0,
      originY: 0,
      contentWidth: 624,
      estimatedHeight: 1,
    });

    const renderedCell = layout.cells[0]!;
    const renderedParagraph = renderedCell.paragraphs[0]!;
    const linesBottom = Math.max(
      ...renderedParagraph.lines.map((line) => line.top + line.height),
    );

    expect(renderedParagraph.originY).toBeCloseTo(
      renderedCell.contentTop + 12,
      6,
    );
    expect(renderedParagraph.height).toBeCloseTo(12 + linesBottom + 8, 6);
    expect(layout.height).toBeGreaterThan(linesBottom);
  });

  it("collapses adjacent paragraph spacing inside table cells", () => {
    const first = createEditorParagraph("Primeiro paragrafo");
    first.style = { spacingBefore: 0, spacingAfter: 16, lineHeight: 1 };
    const second = createEditorParagraph("Segundo paragrafo");
    second.style = { spacingBefore: 16, spacingAfter: 0, lineHeight: 1 };
    const cell = createEditorTableCell([first, second]);
    const table = createEditorTable([createEditorTableRow([cell])], [240]);
    table.style = { width: 240 };
    const state = createEditorStateFromDocument(createEditorDocument([table]));

    const layout = buildCanvasTableLayout({
      table,
      state,
      pageIndex: 0,
      originX: 0,
      originY: 0,
      contentWidth: 624,
      estimatedHeight: 1,
    });

    const renderedCell = layout.cells[0]!;
    const firstParagraph = renderedCell.paragraphs[0]!;
    const secondParagraph = renderedCell.paragraphs[1]!;
    const firstLinesBottom = Math.max(
      ...firstParagraph.lines.map((line) => line.top + line.height),
    );
    const secondLinesBottom = Math.max(
      ...secondParagraph.lines.map((line) => line.top + line.height),
    );

    expect(
      secondParagraph.originY - (firstParagraph.originY + firstLinesBottom),
    ).toBeCloseTo(16, 6);
    expect(renderedCell.contentHeight).toBeCloseTo(
      firstLinesBottom + 16 + secondLinesBottom,
      6,
    );
  });

  it("uses the same contextual spacing for table pagination and painting", () => {
    const first = createEditorParagraph("First");
    const second = createEditorParagraph("Second");
    first.style = {
      contextualSpacing: true,
      spacingAfter: 12,
      spacingBefore: 0,
    };
    second.style = {
      contextualSpacing: true,
      spacingBefore: 0,
      spacingAfter: 0,
    };
    const table = createEditorTable([
      createEditorTableRow([createEditorTableCell([first, second])]),
    ]);
    const measure = (allowSpaceOfSameStyleInTable: boolean) => {
      const document = createEditorDocument([table]);
      document.settings = { allowSpaceOfSameStyleInTable };
      const estimatedHeight =
        projectDocumentLayout(document).pages[0]!.blocks[0]!.estimatedHeight;
      const layout = buildCanvasTableLayout({
        table,
        state: createEditorStateFromDocument(document),
        pageIndex: 0,
        originX: 0,
        originY: 0,
        contentWidth: 624,
        estimatedHeight,
      });
      return { estimatedHeight, height: layout.height };
    };
    const collapsed = measure(false);
    const spaced = measure(true);
    expect(spaced.height - collapsed.height).toBeCloseTo(12);
    expect(spaced.estimatedHeight - collapsed.estimatedHeight).toBeCloseTo(12);
  });

  it("carries diagonal borders and resolves logical edges for RTL tables", () => {
    const cell = createEditorTableCell([createEditorParagraph("RTL")]);
    cell.style = {
      borderStart: { width: 2, type: "solid", color: "#ff0000" },
      borderEnd: { width: 3, type: "dashed", color: "#00ff00" },
      borderTopLeftToBottomRight: {
        width: 1,
        type: "dotted",
        color: "#0000ff",
      },
      borderTopRightToBottomLeft: {
        width: 1.5,
        type: "solid",
        color: "#111111",
      },
    };
    const table = createEditorTable([createEditorTableRow([cell])], [120]);
    table.style = { width: 120, bidiVisual: true };
    const state = createEditorStateFromDocument(createEditorDocument([table]));
    const rendered = buildCanvasTableLayout({
      table,
      state,
      pageIndex: 0,
      originX: 0,
      originY: 0,
      contentWidth: 624,
      estimatedHeight: 20,
    }).cells[0]!;

    expect(rendered.borders.right.color).toBe("#ff0000");
    expect(rendered.borders.left.color).toBe("#00ff00");
    expect(rendered.borders.topLeftToBottomRight?.color).toBe("#0000ff");
    expect(rendered.borders.topRightToBottomLeft?.color).toBe("#111111");
  });

  it("scales w:tcFitText cell text so all runs carry a characterScale", () => {
    const cell = createEditorTableCell([createEditorParagraph("Hello World")]);
    cell.style = { fitText: true };
    const table = createEditorTable([createEditorTableRow([cell])], [200]);
    table.style = { width: 200 };
    const state = createEditorStateFromDocument(createEditorDocument([table]));

    const layout = buildCanvasTableLayout({
      table,
      state,
      pageIndex: 0,
      originX: 0,
      originY: 0,
      contentWidth: 624,
      estimatedHeight: 20,
    });

    const renderedCell = layout.cells[0]!;
    const para = renderedCell.paragraphs[0]!;
    // Every run must carry a characterScale so the measurement/paint layers
    // know to compress or expand the glyphs to fill the cell width.
    for (const run of para.paragraph.runs) {
      expect(typeof run.styles?.characterScale).toBe("number");
      expect(run.styles!.characterScale).toBeGreaterThan(0);
    }
    // The projected lines should still fit within the content width.
    for (const line of para.lines) {
      expect(lineWidth(line)).toBeLessThanOrEqual(
        renderedCell.contentWidth + 1,
      );
    }
  });
});

describe("w:hideMark cell layout", () => {
  function layoutFor(table: ReturnType<typeof createEditorTable>) {
    const state = createEditorStateFromDocument(createEditorDocument([table]));
    return buildCanvasTableLayout({
      table,
      state,
      pageIndex: 0,
      originX: 0,
      originY: 0,
      contentWidth: 624,
      estimatedHeight: 20,
    });
  }

  function emptyMarkParagraph() {
    const mark = createEditorParagraph("");
    mark.style = { spacingBefore: 10, spacingAfter: 10 };
    return mark;
  }

  it("collapses a row of hidden empty cells to its borders", () => {
    const rowHeight = (hide: [boolean, boolean]) => {
      const makeCell = (hidden: boolean) => {
        const cell = createEditorTableCell([emptyMarkParagraph()]);
        cell.style = { hideMark: hidden };
        return cell;
      };
      const table = createEditorTable(
        [createEditorTableRow([makeCell(hide[0]), makeCell(hide[1])])],
        [100, 100],
      );
      return layoutFor(table).rowHeights[0]!;
    };
    const plain = rowHeight([false, false]);
    const mixed = rowHeight([true, false]);
    const hidden = rowHeight([true, true]);
    expect(plain).toBeGreaterThan(15);
    expect(hidden).toBeLessThan(5);
    expect(hidden).toBeCloseTo(2, 4);
    expect(mixed).toBeCloseTo(plain, 4);
  });

  it("hides only the cell's last empty paragraph", () => {
    const text = createEditorParagraph("Tx");
    text.style = {
      spacingBefore: 0,
      spacingAfter: 0,
      lineHeight: 20,
      lineRule: "exact",
    };
    const withMark = createEditorTableCell([
      { ...text },
      emptyMarkParagraph(),
    ]);
    withMark.style = { hideMark: true };
    const withTwoEmpty = createEditorTableCell([
      (() => {
        const first = createEditorParagraph("");
        first.style = {
          spacingBefore: 0,
          spacingAfter: 0,
          lineHeight: 20,
          lineRule: "exact",
        };
        return first;
      })(),
      emptyMarkParagraph(),
    ]);
    withTwoEmpty.style = { hideMark: true };
    const baseline = layoutFor(
      createEditorTable([createEditorTableRow([createEditorTableCell([text])])], [100]),
    ).rowHeights[0]!;
    const textAndMark = layoutFor(
      createEditorTable([createEditorTableRow([withMark])], [100]),
    ).rowHeights[0]!;
    const twoEmpty = layoutFor(
      createEditorTable([createEditorTableRow([withTwoEmpty])], [100]),
    ).rowHeights[0]!;
    expect(textAndMark).toBeCloseTo(baseline, 4);
    expect(twoEmpty).toBeCloseTo(baseline, 4);
  });

  it("hides the mark line after a closing line break and its space after", () => {
    const rowHeight = (
      hide: boolean,
      text: string,
      spacingAfter: number,
      next?: string,
    ) => {
      const paragraph = createEditorParagraph(text);
      paragraph.style = {
        spacingBefore: 0,
        spacingAfter,
        lineHeight: 20,
        lineRule: "exact",
      };
      const cell = createEditorTableCell([paragraph]);
      if (next !== undefined) {
        const following = createEditorParagraph(next);
        following.style = {
          spacingBefore: 0,
          spacingAfter: 0,
          lineHeight: 20,
          lineRule: "exact",
        };
        cell.blocks.push(following);
      }
      cell.style = { hideMark: hide };
      return layoutFor(
        createEditorTable([createEditorTableRow([cell])], [100]),
      ).rowHeights[0]!;
    };
    const line = 20;
    const base = rowHeight(false, "Tx", 0);
    const one = rowHeight(true, "Tx\n", 12);
    const shown = rowHeight(false, "Tx\n", 12);
    const two = rowHeight(true, "Tx\n\n", 12);
    const next = rowHeight(true, "Tx\n", 0, "Ty");
    expect(base).toBeCloseTo(line + 2, 4);
    expect(one).toBeCloseTo(base, 4);
    expect(shown).toBeGreaterThan(2 * line + 10);
    expect(two).toBeGreaterThan(one + line - 1);
    expect(two).toBeLessThan(2 * line + 5);
    expect(next).toBeGreaterThan(2.5 * line);
  });

  it("centres a middle-aligned cell without the hidden mark after a closing break", () => {
    const originFor = (text: string) => {
      const label = createEditorParagraph("Label");
      label.style = {
        spacingBefore: 0,
        spacingAfter: 0,
        lineHeight: 20,
        lineRule: "exact",
      };
      const labelCell = createEditorTableCell([label]);
      labelCell.style = { verticalAlign: "middle" };
      const paragraph = createEditorParagraph(text);
      paragraph.style = {
        spacingBefore: 0,
        spacingAfter: 12,
        lineHeight: 20,
        lineRule: "exact",
      };
      const contentCell = createEditorTableCell([paragraph]);
      contentCell.style = { hideMark: true };
      const row = createEditorTableRow([labelCell, contentCell]);
      row.style = { height: 80 };
      const table = createEditorTable([row], [100, 100]);
      table.style = { width: 200 };
      return layoutFor(table).cells[0]!.paragraphs[0]!.originY;
    };
    const plain = originFor("Tx");
    const hidden = originFor("Tx\n");
    expect(hidden).toBeCloseTo(plain, 4);
  });

  it("honours hideMark across rotated cells for closing breaks and empty last paragraphs", () => {
    const rotatedOffset = (
      direction: "tbRl" | "btLr",
      verticalAlign: "middle" | "bottom",
      hide: boolean,
      text: string,
      spacingAfter: number,
      emptyTail: boolean,
    ) => {
      const paragraph = createEditorParagraph(text);
      paragraph.style = {
        spacingBefore: 0,
        spacingAfter,
        lineHeight: 20,
        lineRule: "exact",
      };
      const cell = createEditorTableCell([paragraph]);
      if (emptyTail) cell.blocks.push(createEditorParagraph(""));
      cell.style = {
        padding: 0,
        textDirection: direction,
        verticalAlign,
        hideMark: hide,
      };
      const row = createEditorTableRow([cell]);
      row.style = { height: 80, heightRule: "exact" };
      const table = createEditorTable([row], [120]);
      table.style = { width: 120, layout: "fixed" };
      return layoutFor(table).cells[0]!;
    };
    for (const direction of ["tbRl", "btLr"] as const) {
      for (const verticalAlign of ["middle", "bottom"] as const) {
        const base = rotatedOffset(
          direction,
          verticalAlign,
          false,
          "Tx",
          0,
          false,
        );
        const hiddenBreak = rotatedOffset(
          direction,
          verticalAlign,
          true,
          "Tx\n",
          12,
          false,
        );
        const hiddenEmpty = rotatedOffset(
          direction,
          verticalAlign,
          true,
          "Tx",
          0,
          true,
        );
        const shownBreak = rotatedOffset(
          direction,
          verticalAlign,
          false,
          "Tx\n",
          12,
          false,
        );
        expect(hiddenBreak.rotatedAcrossOffset).toBeCloseTo(
          base.rotatedAcrossOffset!,
          4,
        );
        expect(hiddenBreak.paragraphs[0]!.height).toBeCloseTo(
          base.paragraphs[0]!.height,
          4,
        );
        expect(hiddenEmpty.rotatedAcrossOffset).toBeCloseTo(
          base.rotatedAcrossOffset!,
          4,
        );
        expect(hiddenEmpty.paragraphs[1]!.height).toBe(0);
        expect(
          Math.abs(
            shownBreak.rotatedAcrossOffset! - base.rotatedAcrossOffset!,
          ),
        ).toBeGreaterThan(10);
      }
    }
  });

  it("lets rotated atLeast rows fit wrapped lines when hideMark hides the closing mark", () => {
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
      return layoutFor(table).rowHeights[0]!;
    };
    const hidden = rowHeight(true);
    const shown = rowHeight(false);
    expect(hidden).toBeCloseTo((40 * 4) / 3, 4);
    expect(shown).toBeGreaterThan((45 * 4) / 3);
    expect(shown).toBeGreaterThan(hidden + 10);
  });
});
