import { describe, expect, it } from "vitest";
import type { EditorMathExpression } from "@/core/model.js";
import { layoutMathExpression } from "@/core/math/mathLayout.js";

const expression = (children: EditorMathExpression["children"]): EditorMathExpression => ({
  version: 1,
  children,
});

describe("shared MathLayout", () => {
  it("lays out a fraction as glyph runs and one fraction rule", () => {
    const layout = layoutMathExpression(
      expression([
        {
          kind: "fraction",
          numerator: [{ kind: "text", value: "a" }],
          denominator: [{ kind: "text", value: "b" }],
        },
      ]),
      { fontSize: 20, advanceWidth: (text) => text.length * 10 },
    );
    const glyphs = layout.ops.filter((op) => op.kind === "glyph");
    const rules = layout.ops.filter((op) => op.kind === "rule");
    expect(glyphs.map((op) => (op.kind === "glyph" ? op.text : ""))).toEqual([
      "a",
      "b",
    ]);
    expect(rules).toHaveLength(1);
    expect(layout.width).toBe(18);
    expect(layout.height).toBe(20 * 0.82 * 2 + 8);
    const numerator = glyphs[0]!;
    const denominator = glyphs[1]!;
    expect(numerator.kind === "glyph" && numerator.baseline).toBeLessThan(0);
    expect(denominator.kind === "glyph" && denominator.baseline).toBeGreaterThan(0);
    expect(rules[0]!.y).toBeLessThan(0);
  });

  it("omits the rule for a bar-less fraction", () => {
    const layout = layoutMathExpression(
      expression([
        {
          kind: "fraction",
          bar: false,
          numerator: [{ kind: "text", value: "a" }],
          denominator: [{ kind: "text", value: "b" }],
        },
      ]),
      { fontSize: 20 },
    );
    expect(layout.ops.some((op) => op.kind === "rule")).toBe(false);
  });

  it("places scripts above and below the baseline", () => {
    const layout = layoutMathExpression(
      expression([
        {
          kind: "script",
          base: [{ kind: "text", value: "x" }],
          superscript: [{ kind: "text", value: "2" }],
          subscript: [{ kind: "text", value: "i" }],
        },
      ]),
      { fontSize: 20 },
    );
    const glyphs = layout.ops.filter((op) => op.kind === "glyph");
    const byText = (text: string) =>
      glyphs.find((op) => op.kind === "glyph" && op.text === text);
    expect(byText("x")!.baseline).toBe(0);
    expect(byText("2")!.baseline).toBeLessThan(0);
    expect(byText("i")!.baseline).toBeGreaterThan(0);
  });

  it("keeps unknown OMML as a fallback glyph instead of dropping it", () => {
    const layout = layoutMathExpression(
      expression([
        { kind: "raw", xml: "<m:custom/>", fallbackText: "z" },
      ]),
      { fontSize: 20 },
    );
    expect(
      layout.ops.filter((op) => op.kind === "glyph").map((op) => op.text),
    ).toEqual(["z"]);
  });
});
