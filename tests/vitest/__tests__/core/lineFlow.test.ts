import { describe, expect, it } from "vitest";
import { createEditorParagraphFromRuns } from "@/core/editorState.js";
import type { FloatingExclusionRect } from "@/core/engine.js";
import { resolveLineFlowBox } from "@/core/geometry/lineFlow.js";
import { getAvailableWidth, getLineStartInset } from "@/core/geometry/indentation.js";

function paragraph() {
  return createEditorParagraphFromRuns([{ text: "flow" }]);
}

function exclusion(
  overrides: Partial<FloatingExclusionRect>,
): FloatingExclusionRect {
  return {
    x: 150,
    y: 100,
    width: 100,
    height: 20,
    wrap: "square",
    sourceRunId: "run",
    ...overrides,
  };
}

const base = {
  contentWidth: 400,
  isFirstLine: true,
  lineTop: 100,
  lineHeight: 20,
};

describe("resolveLineFlowBox", () => {
  it("uses the full content width without exclusions", () => {
    const box = resolveLineFlowBox({ paragraph: paragraph(), ...base });
    expect(box.left).toBe(0);
    expect(box.width).toBe(400);
    expect(box.forcedTop).toBeUndefined();
    expect(box.segments).toEqual([{ left: 0, width: 400 }]);
  });

  it("keeps the widest single side for square wrapping", () => {
    const box = resolveLineFlowBox({
      paragraph: paragraph(),
      ...base,
      exclusions: [exclusion({ x: 100, width: 100 })],
    });
    // Left gap 100 vs right gap 200: the right side wins and stays single.
    expect(box.segments).toEqual([{ left: 200, width: 200 }]);
    expect(box.left).toBe(200);
    expect(box.width).toBe(200);
  });

  it("flows across multiple gaps for through wrapping", () => {
    const box = resolveLineFlowBox({
      paragraph: paragraph(),
      ...base,
      exclusions: [
        exclusion({
          wrap: "through",
          polygon: [
            { x: 100, y: 90 },
            { x: 200, y: 90 },
            { x: 200, y: 130 },
            { x: 100, y: 130 },
          ],
        }),
      ],
    });
    expect(box.segments).toEqual([
      { left: 0, width: 100 },
      { left: 200, width: 200 },
    ]);
  });

  it("pushes the line below a top-and-bottom exclusion", () => {
    const box = resolveLineFlowBox({
      paragraph: paragraph(),
      ...base,
      exclusions: [exclusion({ wrap: "topAndBottom", y: 90, height: 25 })],
    });
    expect(box.forcedTop).toBe(115);
    expect(box.segments).toEqual([{ left: 0, width: 400 }]);
  });

  it("honours wrapText restricting flow to the left side", () => {
    const box = resolveLineFlowBox({
      paragraph: paragraph(),
      ...base,
      exclusions: [exclusion({ x: 200, width: 100, wrapText: "left" })],
    });
    expect(box.segments).toEqual([{ left: 0, width: 200 }]);
  });

  it("honours wrapText restricting flow to the right side", () => {
    const box = resolveLineFlowBox({
      paragraph: paragraph(),
      ...base,
      exclusions: [exclusion({ x: 100, width: 100, wrapText: "right" })],
    });
    expect(box.segments).toEqual([{ left: 200, width: 200 }]);
  });

  it("ignores exclusions outside the line's vertical band", () => {
    const box = resolveLineFlowBox({
      paragraph: paragraph(),
      ...base,
      exclusions: [exclusion({ y: 200, height: 50 })],
    });
    expect(box.segments).toEqual([{ left: 0, width: 400 }]);
  });

  it("falls back to the base width when every segment is cut away", () => {
    const box = resolveLineFlowBox({
      paragraph: paragraph(),
      ...base,
      exclusions: [
        exclusion({ x: -10, width: 1000, wrapText: "left" }),
      ],
    });
    expect(box.segments).toEqual([{ left: 0, width: 400 }]);
  });

  it("respects paragraph indentation", () => {
    const indented = createEditorParagraphFromRuns([{ text: "flow" }]);
    indented.style = { indentLeft: 40, indentRight: 60 };
    expect(getLineStartInset(indented, undefined, false)).toBe(40);
    expect(getAvailableWidth(indented, undefined, 400, false)).toBe(300);
    const box = resolveLineFlowBox({ paragraph: indented, ...base });
    expect(box.left).toBe(40);
    expect(box.width).toBe(300);
  });
});
