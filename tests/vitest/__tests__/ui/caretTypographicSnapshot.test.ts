import { describe, expect, it } from "vitest";
import { toSnapshotLines } from "@/ui/canvas/canvasSnapshotLines.js";
import { resolveCaretMetrics } from "@/ui/caret/caretMetrics.js";

describe("typographic caret metrics in canvas snapshots (CARET-02)", () => {
  it("derives baseline/ascent/descent with the painter's 0.8 ratio", () => {
    const lines = toSnapshotLines(
      [
        {
          startOffset: 0,
          endOffset: 4,
          top: 10,
          height: 20,
          slots: [
            { offset: 0, left: 5, top: 10, height: 20 },
            { offset: 4, left: 45, top: 10, height: 20 },
          ],
        },
      ],
      100,
      200,
    );
    expect(lines[0]).toMatchObject({
      top: 210,
      baseline: 226,
      ascent: 16,
      descent: 4,
    });
    expect(lines[0]!.slots[0]).toMatchObject({
      left: 105,
      top: 210,
      baseline: 226,
      ascent: 16,
      descent: 4,
    });
    const metrics = resolveCaretMetrics({
      left: lines[0]!.slots[0]!.left,
      top: lines[0]!.slots[0]!.top,
      height: lines[0]!.slots[0]!.height,
      baseline: lines[0]!.slots[0]!.baseline,
      ascent: lines[0]!.slots[0]!.ascent,
      descent: lines[0]!.slots[0]!.descent,
    });
    expect(metrics.height).toBe(20);
    expect(metrics.bar).toEqual({
      start: { x: 105, y: 210 },
      end: { x: 105, y: 230 },
    });
  });

  it("preserves producer-supplied metrics instead of overwriting them", () => {
    const lines = toSnapshotLines(
      [
        {
          startOffset: 0,
          endOffset: 1,
          top: 0,
          height: 30,
          baseline: 24,
          ascent: 20,
          descent: 6,
          slots: [
            {
              offset: 0,
              left: 0,
              top: 0,
              height: 30,
              baseline: 24,
              ascent: 20,
              descent: 6,
            },
          ],
        },
      ],
      0,
      50,
    );
    expect(lines[0]!.baseline).toBe(74);
    expect(lines[0]!.slots[0]!.ascent).toBe(20);
    expect(lines[0]!.slots[0]!.descent).toBe(6);
  });
});
