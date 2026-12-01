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
  moveVisualVertical,
  visualLineBoundary,
  visualLineBounds,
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
    expect(visualLineBounds(line)).toEqual({ start: 0, end: 4, last: false });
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
});
