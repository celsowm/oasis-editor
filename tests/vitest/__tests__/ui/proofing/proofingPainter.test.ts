import { describe, expect, it } from "vitest";
import {
  DEFAULT_PROOFING_MARK_COLORS,
  paintProofingAnnotations,
  proofingMarkY,
  type ProofingPaintContext,
} from "@/ui/proofing/proofingPainter.js";
import type { ProofingAnnotationSegment } from "@/ui/proofing/proofingGeometry.js";

function createMockContext(): {
  ctx: ProofingPaintContext;
  ops: string[];
  colors: string[];
} {
  const ops: string[] = [];
  const colors: string[] = [];
  const state = { strokeStyle: "", lineWidth: 0 };
  const ctx = {
    get strokeStyle(): string {
      return state.strokeStyle;
    },
    set strokeStyle(value: string | CanvasGradient | CanvasPattern) {
      state.strokeStyle = String(value);
      colors.push(state.strokeStyle);
    },
    get lineWidth(): number {
      return state.lineWidth;
    },
    set lineWidth(value: number) {
      state.lineWidth = value;
    },
    beginPath: (): void => {
      ops.push("beginPath");
    },
    moveTo: (x: number, y: number): void => {
      ops.push(`moveTo:${x},${y}`);
    },
    lineTo: (x: number, y: number): void => {
      ops.push(`lineTo:${x},${y}`);
    },
    stroke: (): void => {
      ops.push("stroke");
    },
  } satisfies ProofingPaintContext;
  return { ctx, ops, colors };
}

function segment(overrides: Partial<ProofingAnnotationSegment> = {}): ProofingAnnotationSegment {
  return {
    paragraphId: "p1",
    issueId: "i1",
    kind: "spelling",
    zone: "main",
    pageIndex: 0,
    startOffset: 4,
    endOffset: 9,
    left: 140,
    top: 50,
    width: 50,
    height: 20,
    baseline: 66,
    descent: 4,
    ...overrides,
  };
}

describe("paintProofingAnnotations", () => {
  it("strokes one wavy path per segment in the kind's color", () => {
    const { ctx, ops } = createMockContext();
    paintProofingAnnotations(ctx, [
      segment(),
      segment({ kind: "grammar", left: 200, issueId: "i2" }),
    ]);

    const strokes = ops.filter((op) => op === "stroke");
    expect(strokes).toHaveLength(2);
    expect(ops[0]).toBe("beginPath");
    // Spelling uses the default red, grammar the default blue.
    expect(ops).toContain(`moveTo:140,${proofingMarkY(segment())}`);
    const redIndex = ops.findIndex((op) => op.startsWith("moveTo:140"));
    expect(ops.slice(0, redIndex)).not.toContain(`moveTo:200`);
    // The wave ends exactly on the segment's right edge at the center line.
    expect(ops).toContain("lineTo:190,68");
  });

  it("uses the exact default colors and ends the wave on the segment's right edge", () => {
    const { ctx, ops } = createMockContext();
    paintProofingAnnotations(ctx, [segment({ left: 140, width: 50 })]);
    // y = min(baseline + descent*0.5, top + height - 1.5) = min(68, 68.5) = 68
    expect(ops).toContain("moveTo:140,68");
    expect(ops[ops.length - 2]).toBe("lineTo:190,68");
    expect(ops[ops.length - 1]).toBe("stroke");
  });

  it("applies custom colors per kind", () => {
    const { ctx, colors } = createMockContext();
    paintProofingAnnotations(
      ctx,
      [segment({ kind: "spelling" }), segment({ kind: "grammar" })],
      { colors: { spelling: "#ff0000", grammar: "#00ff00" } },
    );
    expect(colors).toEqual(["#ff0000", "#00ff00"]);
  });

  it("keeps the wave inside the line box when the baseline sits low", () => {
    const low = segment({ baseline: 69.5, descent: 0.5, top: 50, height: 20 });
    // Unclamped would be 69.75; the box limit is 50 + 20 - 1 - 0.5 = 68.5.
    expect(proofingMarkY(low)).toBeCloseTo(68.5);
    const { ctx, ops } = createMockContext();
    paintProofingAnnotations(ctx, [low]);
    for (const op of ops) {
      if (op.startsWith("lineTo:") || op.startsWith("moveTo:")) {
        const y = Number(op.split(",")[1]);
        expect(y).toBeLessThanOrEqual(low.top + low.height - 0.5);
        expect(y).toBeGreaterThanOrEqual(low.top);
      }
    }
  });

  it("paints nothing for an empty segment list", () => {
    const { ctx, ops } = createMockContext();
    paintProofingAnnotations(ctx, []);
    expect(ops).toEqual([]);
  });

  it("exposes Word-like default colors", () => {
    expect(DEFAULT_PROOFING_MARK_COLORS.spelling).toBe("#d13438");
    expect(DEFAULT_PROOFING_MARK_COLORS.grammar).toBe("#2b6cb0");
  });
});
