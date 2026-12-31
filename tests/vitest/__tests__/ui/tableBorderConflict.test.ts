import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorStateFromDocument,
  createEditorTable,
  createEditorTableCell,
  createEditorTableRow,
} from "@/core/editorState.js";
import { buildCanvasTableLayout } from "@/ui/canvas/CanvasTableLayout.js";

describe("table border conflict resolution", () => {
  it("uses the wider border on shared edges, then style precedence", () => {
    const left = createEditorTableCell([createEditorParagraph("L")]);
    const right = createEditorTableCell([createEditorParagraph("R")]);
    const lowerLeft = createEditorTableCell([createEditorParagraph("LL")]);
    const lowerRight = createEditorTableCell([createEditorParagraph("LR")]);
    left.style = {
      borderRight: { width: 4, color: "#FF0000", type: "solid" },
      borderBottom: { width: 1, color: "#000000", type: "dashed" },
    };
    right.style = {
      borderLeft: { width: 1, color: "#0000FF", type: "dashed" },
    };
    lowerLeft.style = {
      borderTop: { width: 1, color: "#00FF00", type: "solid" },
    };
    const table = createEditorTable(
      [
        createEditorTableRow([left, right]),
        createEditorTableRow([lowerLeft, lowerRight]),
      ],
      [150, 150],
    );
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
    const a = layout.cells.find(
      (cell) => cell.rowIndex === 0 && cell.cellIndex === 0,
    )!;
    const b = layout.cells.find(
      (cell) => cell.rowIndex === 0 && cell.cellIndex === 1,
    )!;
    const lower = layout.cells.find(
      (cell) => cell.rowIndex === 1 && cell.cellIndex === 0,
    )!;
    expect(a.borders.right).toMatchObject({
      width: 4 * (96 / 72),
      color: "#FF0000",
      type: "solid",
    });
    expect(b.borders.left).toEqual(a.borders.right);
    // Equal width solid wins over dashed on the bottom edge.
    expect(a.borders.bottom).toMatchObject({ color: "#00FF00", type: "solid" });
    expect(lower.borders.top).toEqual(a.borders.bottom);
  });
});
