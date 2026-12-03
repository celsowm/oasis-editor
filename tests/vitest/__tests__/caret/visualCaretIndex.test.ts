import { describe, expect, it } from "vitest";
import type {
  CanvasLayoutSnapshot,
  CanvasSnapshotParagraph,
} from "@/ui/canvas/canvasSnapshotTypes.js";
import {
  affinityFromPointer,
  buildVisualCaretIndex,
  resolveVisualSlot,
  type VisualCaretSlot,
} from "@/ui/caret/visualCaretIndex.js";
import {
  moveVisualPage,
  moveVisualVertical,
  visualLineBoundary,
  visualLineForSlot,
} from "@/ui/caret/visualCaretNavigation.js";

interface LineSpec {
  start: number;
  end: number;
  top: number;
  xs: number[];
  paragraphId?: string;
  pageIndex?: number;
}

function snapshotOf(specs: LineSpec[]): CanvasLayoutSnapshot {
  const paragraphs: CanvasSnapshotParagraph[] = [];
  specs.forEach((spec, index) => {
    const paragraphId = spec.paragraphId ?? "p1";
    let paragraph = paragraphs.find(
      (p): boolean =>
        p.paragraphId === paragraphId && p.pageIndex === (spec.pageIndex ?? 0),
    );
    if (!paragraph) {
      paragraph = {
        paragraphId,
        paragraphIndex: paragraphs.length,
        zone: "main",
        pageIndex: spec.pageIndex ?? 0,
        startOffset: spec.start,
        endOffset: spec.end,
        textLength: spec.end,
        left: 0,
        top: spec.top,
        width: 600,
        height: 20,
        lines: [],
      } as unknown as CanvasSnapshotParagraph;
      paragraphs.push(paragraph);
    }
    paragraph.lines.push({
      startOffset: spec.start,
      endOffset: spec.end,
      top: spec.top,
      height: 16,
      slots: spec.xs.map((x, offset) => ({
        offset: spec.start + offset,
        left: x,
        top: spec.top,
        height: 16,
      })),
    });
    void index;
  });
  return {
    paragraphs,
    paragraphsById: new Map(),
  } as unknown as CanvasLayoutSnapshot;
}

describe("visual caret index and navigation (CARET-03/04)", () => {
  it("keeps both slots of a coincident wrap offset with distinct affinity", () => {
    const index = buildVisualCaretIndex(
      snapshotOf([
        { start: 0, end: 4, top: 10, xs: [0, 20, 40, 60, 80] },
        { start: 4, end: 7, top: 30, xs: [60, 80, 100] },
      ]),
      "rev-1",
    );
    const slots = index.slotsByOffset.get(4)!;
    expect(slots).toHaveLength(2);
    expect(slots.map((slot) => slot.affinity)).toEqual([
      "upstream",
      "downstream",
    ]);
    expect(affinityFromPointer(slots[0]!, 79)).toBe("upstream");
    expect(affinityFromPointer(slots[1]!, 61)).toBe("downstream");
  });

  it("resolves a target deterministically from a line/affinity hint", () => {
    const index = buildVisualCaretIndex(
      snapshotOf([
        { start: 0, end: 4, top: 10, xs: [0, 20, 40, 60, 80] },
        { start: 4, end: 7, top: 30, xs: [60, 80, 100] },
      ]),
      "rev-1",
    );
    const slots = index.slotsByOffset.get(4)!;
    const downstream = resolveVisualSlot(index, 4, {
      lineKey: slots[1]!.lineKey,
      affinity: "downstream",
    });
    expect(downstream).toEqual(slots[1]);
    expect(
      resolveVisualSlot(index, 4, { lineKey: "missing" })?.lineKey,
    ).toBe(slots[0]!.lineKey);
  });

  it("moves one visual line at a time before leaving the paragraph", () => {
    const index = buildVisualCaretIndex(
      snapshotOf([
        { start: 0, end: 5, top: 10, xs: [0, 20, 40, 60] },
        { start: 5, end: 10, top: 30, xs: [0, 20] },
        { start: 10, end: 14, top: 50, xs: [0, 20, 40, 60], paragraphId: "p2" },
      ]),
      "rev-1",
    );
    const first = index.slotsByOffset.get(0)![0]!;
    const second = moveVisualVertical(index, first, 1, 40)!;
    expect(second.slot.lineKey).toBe(index.lines[1]!.key);
    expect(second.goalX).toBe(40);
    const third = moveVisualVertical(index, second.slot, 1, second.goalX)!;
    expect(third.slot.lineKey).toBe(index.lines[2]!.key);
    expect(third.goalX).toBe(40);
    expect(moveVisualVertical(index, third.slot, 1, third.goalX)).toBeUndefined();
  });

  it("uses visual line boundaries for Home/End", () => {
    const index = buildVisualCaretIndex(
      snapshotOf([{ start: 0, end: 4, top: 10, xs: [0, 30, 60, 90, 120] }]),
      "rev-1",
    );
    const line = index.lines[0]!;
    expect(visualLineBoundary(index, line, false)?.offset).toBe(0);
    expect(visualLineBoundary(index, line, true)?.offset).toBe(4);
  });

  it("distinguishes repeated header instances by page", () => {
    const index = buildVisualCaretIndex(
      snapshotOf([
        { start: 0, end: 1, top: 10, xs: [0], paragraphId: "header", pageIndex: 0 },
        { start: 0, end: 1, top: 10, xs: [0], paragraphId: "header", pageIndex: 1 },
      ]),
      "rev-1",
    );
    expect(new Set(index.lines.map((line) => line.key)).size).toBe(2);
    expect(index.lines[0]!.instanceKey).not.toBe(index.lines[1]!.instanceKey);
  });

  it("keeps same-page column fragments with the same paragraph id distinct", () => {
    const index = buildVisualCaretIndex(
      fragmentSnapshot([
        {
          paragraphId: "flow",
          pageIndex: 0,
          columnIndex: 0,
          lines: [{ start: 0, end: 2, top: 10, xs: [0, 20] }],
        },
        {
          paragraphId: "flow",
          pageIndex: 0,
          columnIndex: 1,
          lines: [{ start: 2, end: 4, top: 10, xs: [0, 20] }],
        },
      ]),
      "rev-1",
    );
    expect(index.lines).toHaveLength(2);
    expect(index.lines[0]!.key).not.toBe(index.lines[1]!.key);
    expect(index.lines[0]!.fragmentKey).not.toBe(index.lines[1]!.fragmentKey);
  });

  it("does not share affinity across repeated header fragments", () => {
    const index = buildVisualCaretIndex(
      fragmentSnapshot([
        {
          paragraphId: "header",
          pageIndex: 0,
          zone: "header",
          lines: [{ start: 0, end: 1, top: 0, xs: [0, 20] }],
        },
        {
          paragraphId: "header",
          pageIndex: 1,
          zone: "header",
          lines: [{ start: 0, end: 1, top: 0, xs: [0, 20] }],
        },
      ]),
      "rev-1",
    );
    const slots = index.slotsByPosition.get("header:0")!;
    expect(slots).toHaveLength(2);
    // Each fragment has a single representation, so neither is labelled.
    expect(slots.every((slot): boolean => slot.affinity === undefined)).toBe(
      true,
    );
  });

  it("resolves a repeated offset by the hinted page and line top", () => {
    const index = buildVisualCaretIndex(
      fragmentSnapshot([
        {
          paragraphId: "header",
          pageIndex: 0,
          zone: "header",
          lines: [{ start: 0, end: 1, top: 0, xs: [0, 20] }],
        },
        {
          paragraphId: "header",
          pageIndex: 1,
          zone: "header",
          lines: [{ start: 0, end: 1, top: 400, xs: [0, 20] }],
        },
      ]),
      "rev-1",
    );
    const resolved = resolveVisualSlot(index, 0, {
      paragraphId: "header",
      pageIndex: 1,
      top: 400,
    });
    expect(resolved?.pageIndex).toBe(1);
    expect(resolved?.top).toBe(400);
  });

  it("crosses to the next column only after the current column's last line", () => {
    const index = buildVisualCaretIndex(
      fragmentSnapshot([
        {
          paragraphId: "col0",
          pageIndex: 0,
          columnIndex: 0,
          lines: [
            { start: 0, end: 2, top: 10, xs: [0, 20] },
            { start: 2, end: 4, top: 30, xs: [0, 20] },
          ],
        },
        {
          paragraphId: "col1",
          pageIndex: 0,
          columnIndex: 1,
          lines: [{ start: 0, end: 2, top: 10, xs: [300, 320] }],
        },
      ]),
      "rev-1",
    );
    const first = index.slotsByPosition.get("col0:0")![0]!;
    const second = moveVisualVertical(index, first, 1, 0)!;
    expect(second.slot.lineKey).toBe(index.lines[1]!.key);
    const nextColumn = moveVisualVertical(index, second.slot, 1, 0)!;
    expect(nextColumn.slot.paragraphId).toBe("col1");
    expect(nextColumn.slot.top).toBe(10);
  });

  it("resolves a coincident offset in the hinted column", () => {
    const index = buildVisualCaretIndex(
      fragmentSnapshot([
        {
          paragraphId: "flow",
          pageIndex: 0,
          columnIndex: 0,
          lines: [{ start: 0, end: 2, top: 10, xs: [0, 20, 40] }],
        },
        {
          paragraphId: "flow",
          pageIndex: 0,
          columnIndex: 1,
          lines: [{ start: 2, end: 4, top: 10, xs: [300, 320, 340] }],
        },
      ]),
      "rev-1",
    );
    const byDefault = resolveVisualSlot(index, 2, {
      paragraphId: "flow",
      top: 10,
    });
    expect(byDefault?.columnIndex).toBe(0);
    const byColumn = resolveVisualSlot(index, 2, {
      paragraphId: "flow",
      top: 10,
      columnIndex: 1,
    });
    expect(byColumn?.columnIndex).toBe(1);
    expect(byColumn?.x).toBe(300);
  });

  it("never joins different table cells during vertical movement", () => {
    const index = buildVisualCaretIndex(
      fragmentSnapshot([
        {
          paragraphId: "a",
          pageIndex: 0,
          tableCell: { tableId: "t", rowIndex: 0, cellIndex: 0 },
          lines: [{ start: 0, end: 1, top: 10, xs: [0, 20] }],
        },
        {
          paragraphId: "b",
          pageIndex: 0,
          tableCell: { tableId: "t", rowIndex: 0, cellIndex: 1 },
          lines: [{ start: 0, end: 1, top: 10, xs: [100, 120] }],
        },
        {
          paragraphId: "c",
          pageIndex: 0,
          tableCell: { tableId: "t", rowIndex: 1, cellIndex: 0 },
          lines: [{ start: 0, end: 1, top: 40, xs: [0, 20] }],
        },
      ]),
      "rev-1",
    );
    const first = index.slotsByPosition.get("a:0")![0]!;
    expect(moveVisualVertical(index, first, 1, 0)).toBeUndefined();
  });

  it("resolves the visual line of a slot whose snapshot key was renumbered", () => {
    const index = buildVisualCaretIndex(
      snapshotOf([{ start: 0, end: 4, top: 10, xs: [0, 30, 60, 90, 120] }]),
      "rev-1",
    );
    const line = index.lines[0]!;
    // A new snapshot can shift the fragment ordinal embedded in the key.
    const stale = { ...line.slots[2]!, lineKey: `${line.fragmentKey}:l99` };
    expect(visualLineForSlot(index, stale)?.key).toBe(line.key);
  });

  it("page movement never falls back to a line behind the caret", () => {
    const index = buildVisualCaretIndex(
      snapshotOf([{ start: 0, end: 2, top: 10, xs: [0, 20] }]),
      "rev-1",
    );
    const current = index.slotsByOffset.get(0)![0]!;
    expect(moveVisualPage(index, current, 1, 0, 100)).toBeUndefined();
  });
});

interface FragmentSpec {
  paragraphId: string;
  pageIndex: number;
  zone?: string;
  columnIndex?: number;
  tableCell?: { tableId: string; rowIndex: number; cellIndex: number };
  lines: LineSpec[];
}

function fragmentSnapshot(fragments: FragmentSpec[]): CanvasLayoutSnapshot {
  const paragraphs = fragments.map((fragment, index) => {
    const lines = fragment.lines.map((spec) => ({
      startOffset: spec.start,
      endOffset: spec.end,
      top: spec.top,
      height: 16,
      slots: spec.xs.map((x, offset) => ({
        offset: spec.start + offset,
        left: x,
        top: spec.top,
        height: 16,
      })),
    }));
    return {
      paragraphId: fragment.paragraphId,
      paragraphIndex: index,
      zone: fragment.zone ?? "main",
      pageIndex: fragment.pageIndex,
      columnIndex: fragment.columnIndex,
      startOffset: fragment.lines[0]?.start ?? 0,
      endOffset: fragment.lines.at(-1)?.end ?? 0,
      textLength: fragment.lines.at(-1)?.end ?? 0,
      left: 0,
      top: fragment.lines[0]?.top ?? 0,
      width: 600,
      height: 16,
      lines,
      ...(fragment.tableCell
        ? {
            tableCell: {
              ...fragment.tableCell,
              left: 0,
              top: fragment.lines[0]?.top ?? 0,
              width: 100,
              height: 16,
              anchorPosition: {
                paragraphId: fragment.paragraphId,
                runId: "",
                offset: 0,
              },
            },
          }
        : {}),
    } as unknown as CanvasSnapshotParagraph;
  });
  const paragraphsById = new Map<string, CanvasSnapshotParagraph[]>();
  for (const paragraph of paragraphs) {
    const entries = paragraphsById.get(paragraph.paragraphId) ?? [];
    entries.push(paragraph);
    paragraphsById.set(paragraph.paragraphId, entries);
  }
  return { paragraphs, paragraphsById } as unknown as CanvasLayoutSnapshot;
}
