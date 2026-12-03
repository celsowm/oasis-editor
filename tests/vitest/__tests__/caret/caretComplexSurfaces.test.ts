import { describe, expect, it } from "vitest";
import type {
  CanvasLayoutSnapshot,
  CanvasSnapshotParagraph,
} from "@/ui/canvas/canvasSnapshotTypes.js";
import {
  buildVisualCaretIndex,
  resolveVisualSlot,
} from "@/ui/caret/visualCaretIndex.js";
import { moveVisualVertical } from "@/ui/caret/visualCaretNavigation.js";

function paragraph(
  id: string,
  zone: string,
  pageIndex: number,
  lines: Array<{ start: number; top: number; xs: number[] }>,
  tableCell?: CanvasSnapshotParagraph["tableCell"],
): CanvasSnapshotParagraph {
  return {
    paragraphId: id,
    paragraphIndex: 0,
    zone,
    pageIndex,
    startOffset: 0,
    endOffset: 20,
    textLength: 20,
    left: 0,
    top: 0,
    width: 600,
    height: 20,
    tableCell,
    lines: lines.map((line, index) => ({
      startOffset: line.start,
      endOffset: line.start + line.xs.length - 1,
      top: line.top,
      height: 16,
      slots: line.xs.map((x, offset) => ({
        offset: line.start + offset,
        left: x,
        top: line.top,
        height: 16,
      })),
    })),
  } as unknown as CanvasSnapshotParagraph;
}

function snapshotOf(paragraphs: CanvasSnapshotParagraph[]): CanvasLayoutSnapshot {
  return {
    paragraphs,
    paragraphsById: new Map(),
  } as unknown as CanvasLayoutSnapshot;
}

describe("caret across complex editing surfaces (CARET-08)", () => {
  it("indexes body, header, footnote and multi-column lines without collisions", () => {
    const snapshot = snapshotOf([
      paragraph("header", "header", 0, [{ start: 0, top: 10, xs: [72, 90] }]),
      paragraph("body", "main", 0, [{ start: 0, top: 100, xs: [72, 90] }]),
      paragraph("note", "footnote", 0, [{ start: 0, top: 700, xs: [72, 90] }]),
      paragraph("col2", "main", 0, [{ start: 0, top: 100, xs: [330, 350] }]),
      paragraph("body", "main", 1, [{ start: 0, top: 100, xs: [72, 90] }]),
    ]);
    const index = buildVisualCaretIndex(snapshot, "rev-1");
    expect(new Set(index.lines.map((line) => line.key)).size).toBe(5);
    expect(index.lines.map((line) => line.zone)).toEqual([
      "header",
      "main",
      "footnote",
      "main",
      "main",
    ]);
    const headerSlot = index.slotsByOffset.get(0)![0]!;
    expect(resolveVisualSlot(index, 0)).toBeDefined();
    expect(resolveVisualSlot(index, 0, {
      lineKey: headerSlot.lineKey,
    })).toEqual(headerSlot);
  });

  it("keeps table-cell and nested table lines addressable", () => {
    const outer = paragraph(
      "cell-body",
      "main",
      0,
      [{ start: 0, top: 50, xs: [100, 120] }],
      {
        tableId: "t1",
        rowIndex: 0,
        cellIndex: 0,
        left: 80,
        top: 40,
        width: 200,
        height: 40,
        anchorPosition: { paragraphId: "cell-body", runId: "", offset: 0 },
      },
    );
    const index = buildVisualCaretIndex(snapshotOf([outer]), "rev-1");
    expect(index.lines).toHaveLength(1);
    expect(index.lines[0]!.key).toContain(":tt1:r0:c0:l0");
    const slot = index.slotsByOffset.get(1)![0]!;
    expect(moveVisualVertical(index, slot, 1)).toBeUndefined();
  });
});
