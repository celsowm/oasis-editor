import { describe, expect, it } from "vitest";
import { createEditorParagraph } from "@/core/editorState.js";
import { computeProofingAnnotations } from "@/ui/proofing/proofingGeometry.js";
import type { ProofingIssueRange } from "@/ui/proofing/proofingGeometry.js";
import type {
  CanvasLayoutSnapshot,
  CanvasSnapshotLine,
  CanvasSnapshotParagraph,
} from "@/ui/canvas/CanvasLayoutSnapshot.js";
import type { CanvasSnapshotSlot } from "@/ui/canvas/canvasSnapshotTypes.js";

function ltrSlots(
  startOffset: number,
  endOffset: number,
  left: number,
  top: number,
  step: number,
  height = 20,
): CanvasSnapshotSlot[] {
  return Array.from({ length: endOffset - startOffset + 1 }, (_, index) => ({
    offset: startOffset + index,
    left: left + index * step,
    top,
    height,
  }));
}

function ltrLine(
  startOffset: number,
  endOffset: number,
  left: number,
  top: number,
  step: number,
  height = 20,
): CanvasSnapshotLine {
  return {
    startOffset,
    endOffset,
    top,
    height,
    slots: ltrSlots(startOffset, endOffset, left, top, step, height),
  };
}

function occurrence(
  paragraphId: string,
  overrides: Partial<CanvasSnapshotParagraph> = {},
): CanvasSnapshotParagraph {
  const textLength = overrides.textLength ?? 20;
  return {
    paragraph: createEditorParagraph("x".repeat(textLength)),
    paragraphId,
    paragraphIndex: 0,
    zone: "main",
    pageIndex: 0,
    startOffset: 0,
    endOffset: textLength,
    textLength,
    left: 100,
    top: 50,
    width: 400,
    height: 20,
    lines: [ltrLine(0, textLength, 100, 50, 10)],
    ...overrides,
  };
}

function snapshotOf(
  paragraphs: CanvasSnapshotParagraph[],
): CanvasLayoutSnapshot {
  return {
    surfaceRect: { left: 0, top: 0, width: 900, height: 700 } as DOMRect,
    pages: [],
    paragraphs,
    paragraphsById: new Map(
      paragraphs.map((entry) => [entry.paragraphId, [entry]]),
    ),
    inlineImages: [],
    floatingImages: [],
    inlineTextBoxes: [],
    floatingTextBoxes: [],
    floatingTables: [],
    unsupportedRegions: [],
  } as unknown as CanvasLayoutSnapshot;
}

function snapshotOfRepeated(
  entries: CanvasSnapshotParagraph[],
): CanvasLayoutSnapshot {
  const byId = new Map<string, CanvasSnapshotParagraph[]>();
  for (const entry of entries) {
    const list = byId.get(entry.paragraphId) ?? [];
    list.push(entry);
    byId.set(entry.paragraphId, list);
  }
  return {
    surfaceRect: { left: 0, top: 0, width: 900, height: 700 } as DOMRect,
    pages: [],
    paragraphs: entries,
    paragraphsById: byId,
    inlineImages: [],
    floatingImages: [],
    inlineTextBoxes: [],
    floatingTextBoxes: [],
    floatingTables: [],
    unsupportedRegions: [],
  } as unknown as CanvasLayoutSnapshot;
}

function issue(overrides: Partial<ProofingIssueRange> = {}): ProofingIssueRange {
  return {
    paragraphKey: "p1",
    start: 4,
    end: 9,
    kind: "spelling",
    issueId: "issue-1",
    ...overrides,
  };
}

describe("computeProofingAnnotations", () => {
  it("maps a single-line issue to one exact slot-boundary segment", () => {
    const snapshot = snapshotOf([occurrence("p1")]);
    const result = computeProofingAnnotations(snapshot, [issue()]);

    expect(result.skipped).toEqual([]);
    expect(result.segments).toHaveLength(1);
    const segment = result.segments[0]!;
    expect(segment).toMatchObject({
      paragraphId: "p1",
      issueId: "issue-1",
      kind: "spelling",
      zone: "main",
      pageIndex: 0,
      startOffset: 4,
      endOffset: 9,
      left: 140, // slot[4].left = 100 + 4*10
      top: 50,
      width: 50, // slot[9].left - slot[4].left
      height: 20,
      baseline: 66, // 50 + 20*0.8
      descent: 4,
    });
  });

  it("splits a wrapped issue into one clipped segment per line", () => {
    const wrapped = occurrence("p1", {
      lines: [
        ltrLine(0, 10, 100, 50, 10),
        ltrLine(10, 20, 100, 70, 10),
      ],
      height: 40,
    });
    const result = computeProofingAnnotations(snapshotOf([wrapped]), [
      issue({ start: 8, end: 14 }),
    ]);

    expect(result.segments).toHaveLength(2);
    expect(result.segments[0]).toMatchObject({
      startOffset: 8, endOffset: 10, left: 180, width: 20, top: 50,
    });
    expect(result.segments[1]).toMatchObject({
      startOffset: 10, endOffset: 14, left: 100, width: 40, top: 70,
    });
  });

  it("clamps issues to a page/column fragment occurrence range", () => {
    const fragment = occurrence("p1", {
      startOffset: 10,
      endOffset: 20,
      lines: [ltrLine(10, 20, 100, 50, 10)],
    });
    const result = computeProofingAnnotations(snapshotOf([fragment]), [
      issue({ start: 0, end: 25 }),
    ]);
    expect(result.segments).toHaveLength(1);
    expect(result.segments[0]).toMatchObject({
      startOffset: 10, endOffset: 20, left: 100, width: 100,
    });
  });

  it("clamps out-of-bounds issue ends to the line end", () => {
    const result = computeProofingAnnotations(snapshotOf([occurrence("p1")]), [
      issue({ start: 18, end: 100 }),
    ]);
    expect(result.segments).toHaveLength(1);
    expect(result.segments[0]).toMatchObject({
      startOffset: 18, endOffset: 20, width: 20,
    });
  });

  it("draws repeated header occurrences on every page", () => {
    const page0 = occurrence("hdr", { pageIndex: 0, lines: [ltrLine(0, 20, 100, 50, 10)] });
    const page1 = occurrence("hdr", { pageIndex: 1, lines: [ltrLine(0, 20, 100, 300, 10)] });
    const result = computeProofingAnnotations(snapshotOfRepeated([page0, page1]), [
      issue({ paragraphKey: "hdr", start: 2, end: 5 }),
    ]);
    expect(result.segments).toHaveLength(2);
    expect(result.segments[0]).toMatchObject({ pageIndex: 0, top: 50, left: 120, width: 30 });
    expect(result.segments[1]).toMatchObject({ pageIndex: 1, top: 300, left: 120, width: 30 });
  });

  it("honours the visiblePages filter", () => {
    const page0 = occurrence("hdr", { pageIndex: 0 });
    const page1 = occurrence("hdr", { pageIndex: 1 });
    const result = computeProofingAnnotations(
      snapshotOfRepeated([page0, page1]),
      [issue({ paragraphKey: "hdr" })],
      { visiblePages: new Set([1]) },
    );
    expect(result.segments).toHaveLength(1);
    expect(result.segments[0]?.pageIndex).toBe(1);
    // Filtered-out pages are not reported as skipped.
    expect(result.skipped).toEqual([]);
  });

  it("reports table-cell paragraphs with their occurrence zone and cell", () => {
    const cellParagraph = occurrence("cell-p", {
      zone: "main",
      tableCell: {
        tableId: "t1",
        rowIndex: 0,
        cellIndex: 0,
        left: 150,
        top: 400,
        width: 200,
        height: 20,
        anchorPosition: { paragraphId: "cell-p", runId: "r", offset: 0 },
      },
      lines: [ltrLine(0, 20, 150, 400, 8)],
      left: 150,
      top: 400,
    });
    const result = computeProofingAnnotations(snapshotOf([cellParagraph]), [
      issue({ paragraphKey: "cell-p", start: 0, end: 3 }),
    ]);
    expect(result.segments).toHaveLength(1);
    expect(result.segments[0]).toMatchObject({
      zone: "main", left: 150, width: 24, top: 400,
    });
  });

  it("skips vertical-text occurrences as unsupported layout", () => {
    const vertical = occurrence("p1", { verticalMode: "stack" as never });
    const result = computeProofingAnnotations(snapshotOf([vertical]), [issue()]);
    expect(result.segments).toEqual([]);
    expect(result.skipped).toEqual([
      { paragraphKey: "p1", reason: "unsupported-layout" },
    ]);
  });

  it("reports issues for paragraphs missing from the snapshot", () => {
    const result = computeProofingAnnotations(snapshotOf([occurrence("p1")]), [
      issue({ paragraphKey: "ghost" }),
    ]);
    expect(result.segments).toEqual([]);
    expect(result.skipped).toEqual([
      { paragraphKey: "ghost", reason: "not-in-snapshot" },
    ]);
  });

  it("computes correct bounds for RTL runs (decreasing slot lefts)", () => {
    const rtlSlots: CanvasSnapshotSlot[] = Array.from(
      { length: 6 },
      (_, offset) => ({ offset, left: 300 - offset * 10, top: 50, height: 20 }),
    );
    const rtl = occurrence("p1", {
      textLength: 5,
      endOffset: 5,
      lines: [
        { startOffset: 0, endOffset: 5, top: 50, height: 20, slots: rtlSlots },
      ],
    });
    const result = computeProofingAnnotations(snapshotOf([rtl]), [
      issue({ start: 1, end: 4 }),
    ]);
    expect(result.segments).toHaveLength(1);
    // Chars 1..3 occupy x from slot[4].left (260) to slot[1].left + advance (300).
    expect(result.segments[0]).toMatchObject({ left: 260, width: 40 });
  });

  it("ignores empty issue ranges without reporting them skipped", () => {
    const result = computeProofingAnnotations(snapshotOf([occurrence("p1")]), [
      issue({ start: 5, end: 5 }),
    ]);
    expect(result.segments).toEqual([]);
    expect(result.skipped).toEqual([]);
  });

  it("produces segments for several issues in the same paragraph", () => {
    const result = computeProofingAnnotations(snapshotOf([occurrence("p1")]), [
      issue({ start: 1, end: 3, issueId: "a", kind: "spelling" }),
      issue({ start: 10, end: 12, issueId: "b", kind: "grammar" }),
    ]);
    expect(result.segments).toHaveLength(2);
    expect(result.segments[0]).toMatchObject({ issueId: "a", kind: "spelling", left: 110, width: 20 });
    expect(result.segments[1]).toMatchObject({ issueId: "b", kind: "grammar", left: 200, width: 20 });
  });

  it("interpolates boundaries when a slot is missing (compressed display offsets)", () => {
    // Slots exist only for even offsets, as if a display map removed odd ones.
    const sparse: CanvasSnapshotSlot[] = [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20].map(
      (offset) => ({ offset, left: 100 + offset * 10, top: 50, height: 20 }),
    );
    const sparseParagraph = occurrence("p1", {
      lines: [{ startOffset: 0, endOffset: 20, top: 50, height: 20, slots: sparse }],
    });
    const result = computeProofingAnnotations(snapshotOf([sparseParagraph]), [
      issue({ start: 3, end: 7 }),
    ]);
    expect(result.segments).toHaveLength(1);
    // start 3 interpolates between slot 2 (120) and 4 (140) → 130;
    // end 7 interpolates between 6 (160) and 8 (180) → 170.
    expect(result.segments[0]).toMatchObject({ left: 130, width: 40 });
  });
});
