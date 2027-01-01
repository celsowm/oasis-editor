import { describe, expect, it } from "vitest";
import type { EditorMathExpression } from "@/core/model.js";
import { layoutMathExpression } from "@/core/math/mathLayout.js";
import { DEFAULT_MATH_CONSTANTS } from "@/core/math/mathConstants.js";
import { mathTableFromConstants } from "@/core/math/mathTable.js";

const expression = (
  children: EditorMathExpression["children"],
): EditorMathExpression => ({ version: 1, children });

const fixedAdvance = (text: string): number => [...text].length * 10;
const glyphTexts = (
  layout: ReturnType<typeof layoutMathExpression>,
): string[] =>
  layout.ops.flatMap((op) => (op.kind === "glyph" ? [op.text] : []));
const ruleOps = (layout: ReturnType<typeof layoutMathExpression>) =>
  layout.ops.filter((op) => op.kind === "rule");
const glyphOps = (layout: ReturnType<typeof layoutMathExpression>) =>
  layout.ops.filter(
    (op): op is Extract<typeof op, { kind: "glyph" }> => op.kind === "glyph",
  );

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
      { fontSize: 20, advanceWidth: fixedAdvance },
    );
    const glyphs = layout.ops.filter((op) => op.kind === "glyph");
    const rules = ruleOps(layout);
    expect(glyphTexts(layout)).toEqual(["a", "b"]);
    expect(rules).toHaveLength(1);
    expect(layout.width).toBeGreaterThan(10);
    expect(layout.height).toBeGreaterThan(20);
    const numerator = glyphs[0]!;
    const denominator = glyphs[1]!;
    expect(numerator.kind === "glyph" && numerator.baseline).toBeLessThan(rules[0]!.y);
    expect(
      denominator.kind === "glyph" && denominator.baseline,
    ).toBeGreaterThan(0);
    expect(rules[0]!.y).toBeLessThan(0);
    expect(rules[0]!.x2).toBeGreaterThan(rules[0]!.x1);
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
    expect(ruleOps(layout)).toHaveLength(0);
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
    const byText = (text: string) =>
      glyphOps(layout).find((op) => op.text === text);
    expect(byText("x")!.baseline).toBe(0);
    expect(byText("2")!.baseline).toBeLessThan(0);
    expect(byText("i")!.baseline).toBeGreaterThan(0);
  });

  it("places pre-scripts before the base", () => {
    const layout = layoutMathExpression(
      expression([
        {
          kind: "script",
          base: [{ kind: "text", value: "x" }],
          preSubscript: [{ kind: "text", value: "i" }],
          preSuperscript: [{ kind: "text", value: "n" }],
        },
      ]),
      { fontSize: 20, advanceWidth: fixedAdvance },
    );
    const glyphs = glyphOps(layout);
    expect(glyphs.map((op) => op.text)).toEqual(["i", "n", "x"]);
    expect(glyphs[0]!.x).toBeLessThan(glyphs[2]!.x);
  });

  it("keeps unknown OMML as a fallback glyph instead of dropping it", () => {
    const layout = layoutMathExpression(
      expression([{ kind: "raw", xml: "<m:custom/>", fallbackText: "z" }]),
      { fontSize: 20 },
    );
    expect(glyphTexts(layout)).toEqual(["z"]);
  });

  it("assembles a tall delimiter into bracket pieces", () => {
    const layout = layoutMathExpression(
      expression([
        {
          kind: "delimiter",
          begin: "(",
          end: ")",
          children: [
            [
              {
                kind: "fraction",
                numerator: [{ kind: "text", value: "a" }],
                denominator: [{ kind: "text", value: "b" }],
              },
            ],
          ],
        },
      ]),
      { fontSize: 20, advanceWidth: fixedAdvance },
    );
    const texts = glyphTexts(layout);
    expect(texts).toContain("⎛");
    expect(texts).toContain("⎝");
    expect(texts.filter((text) => text === "⎜").length).toBeGreaterThanOrEqual(
      1,
    );
    expect(texts).toContain("a");
    expect(texts).toContain("b");
  });

  it("falls back to a scaled glyph for delimiters without an assembly", () => {
    const layout = layoutMathExpression(
      expression([
        {
          kind: "delimiter",
          begin: "⟪",
          end: "⟫",
          children: [[{ kind: "text", value: "a" }]],
        },
      ]),
      { fontSize: 20, advanceWidth: fixedAdvance },
    );
    const glyphs = layout.ops.filter(
      (op): op is Extract<typeof op, { kind: "glyph" }> =>
        op.kind === "glyph" && (op.text === "⟪" || op.text === "⟫"),
    );
    expect(glyphs).toHaveLength(2);
    expect(glyphs.every((op) => op.fontSize > 20)).toBe(true);
  });

  it("uses a plain glyph when a delimiter cannot grow", () => {
    const layout = layoutMathExpression(
      expression([
        {
          kind: "delimiter",
          grow: false,
          begin: "[",
          end: "]",
          children: [
            [
              {
                kind: "fraction",
                numerator: [{ kind: "text", value: "a" }],
                denominator: [{ kind: "text", value: "b" }],
              },
            ],
          ],
        },
      ]),
      { fontSize: 20 },
    );
    expect(glyphTexts(layout)).toEqual(expect.arrayContaining(["[", "]"]));
    expect(glyphTexts(layout)).not.toContain("⎡");
  });

  it("paints accent bars as rules and other accents as centred glyphs", () => {
    const overline = layoutMathExpression(
      expression([
        {
          kind: "accent",
          accent: "¯",
          children: [{ kind: "text", value: "x" }],
        },
      ]),
      { fontSize: 20, advanceWidth: fixedAdvance },
    );
    expect(ruleOps(overline)).toHaveLength(1);
    expect(ruleOps(overline)[0]!.y).toBeLessThan(0);

    const hat = layoutMathExpression(
      expression([
        {
          kind: "accent",
          accent: "^",
          children: [{ kind: "text", value: "x" }],
        },
      ]),
      { fontSize: 20, advanceWidth: fixedAdvance },
    );
    expect(ruleOps(hat)).toHaveLength(0);
    expect(glyphTexts(hat)).toContain("^");
  });

  it("places n-ary limits under/over or to the side", () => {
    const base = {
      kind: "nary" as const,
      operator: "∑",
      children: [{ kind: "text" as const, value: "i" }],
      subscript: [{ kind: "text" as const, value: "1" }],
      superscript: [{ kind: "text" as const, value: "n" }],
    };
    const display = layoutMathExpression(expression([base]), {
      fontSize: 20,
      advanceWidth: fixedAdvance,
    });
    const byText = (layout: typeof display, text: string) =>
      glyphOps(layout).find((op) => op.text === text);
    expect(byText(display, "n")!.baseline).toBeLessThan(0);
    expect(byText(display, "1")!.baseline).toBeGreaterThan(0);

    const inline = layoutMathExpression(
      expression([{ ...base, limitLocation: "subSup" }]),
      { fontSize: 20, advanceWidth: fixedAdvance },
    );
    expect(byText(inline, "∑")!.x).toBe(0);
    expect(byText(inline, "i")!.x).toBeGreaterThan(byText(inline, "∑")!.x);
  });

  it("lays out matrix cells on a shared grid", () => {
    const layout = layoutMathExpression(
      expression([
        {
          kind: "matrix",
          rows: [
            [[{ kind: "text", value: "a" }], [{ kind: "text", value: "b" }]],
            [[{ kind: "text", value: "c" }], [{ kind: "text", value: "d" }]],
          ],
        },
      ]),
      { fontSize: 20, advanceWidth: fixedAdvance },
    );
    const glyphs = layout.ops.filter((op) => op.kind === "glyph");
    expect(glyphs.map((op) => (op.kind === "glyph" ? op.text : ""))).toEqual([
      "a",
      "b",
      "c",
      "d",
    ]);
    expect(glyphs[0]!.x).toBe(glyphs[2]!.x);
    expect(glyphs[1]!.x).toBe(glyphs[3]!.x);
    expect(glyphs[1]!.x).toBeGreaterThan(glyphs[0]!.x);
    expect(glyphs[2]!.baseline).toBeGreaterThan(glyphs[0]!.baseline);
  });

  it("stacks equation array rows with a shared left alignment", () => {
    const layout = layoutMathExpression(
      expression([
        {
          kind: "equationArray",
          alignment: "left",
          rows: [
            [{ kind: "text", value: "a" }],
            [
              { kind: "text", value: "b" },
              { kind: "text", value: "c" },
            ],
          ],
        },
      ]),
      { fontSize: 20, advanceWidth: fixedAdvance },
    );
    expect(glyphTexts(layout)).toEqual(["a", "b", "c"]);
    const glyphs = glyphOps(layout);
    // Rows without '&' are centred on the shared grid, like Word.
    expect(glyphs[2]!.x).toBeGreaterThan(glyphs[1]!.x);
    expect(glyphs[0]!.x).toBeGreaterThan(glyphs[1]!.x);
    expect(glyphs[1]!.baseline).toBeGreaterThan(glyphs[0]!.baseline);
  });

  it("splits equation array rows into columns and reserves numbering space", () => {
    const layout = layoutMathExpression(
      expression([
        {
          kind: "equationArray",
          rows: [
            [
              { kind: "text", value: "a" },
              { kind: "text", value: "b" },
            ],
            [{ kind: "text", value: "c" }],
          ],
          columnStarts: [[1], []],
          columnJustification: ["left", "center"],
          numbered: true,
        },
      ]),
      { fontSize: 20, advanceWidth: fixedAdvance },
    );
    expect(glyphTexts(layout)).toEqual(["a", "b", "c", "(1)"]);
    const byText = (text: string) =>
      glyphOps(layout).find((op) => op.text === text);
    expect(byText("b")!.x).toBeGreaterThan(byText("a")!.x);
    expect(byText("c")!.x).toBeGreaterThanOrEqual(0);
    expect(byText("(1)")!.x).toBeGreaterThan(byText("b")!.x);
  });

  it("applies mathematical alphanumeric variants to styled text", () => {
    const layout = layoutMathExpression(
      expression([
        {
          kind: "text",
          value: "R",
          style: { script: "doubleStruck" },
        },
      ]),
      { fontSize: 20 },
    );
    expect(glyphTexts(layout)).toEqual(["ℝ"]);
  });

  it("uses real font constants when a MATH table is supplied", () => {
    const table = mathTableFromConstants({
      ...DEFAULT_MATH_CONSTANTS,
      fractionBarThickness: 0.1,
    });
    const layout = layoutMathExpression(
      expression([
        {
          kind: "fraction",
          numerator: [{ kind: "text", value: "a" }],
          denominator: [{ kind: "text", value: "b" }],
        },
      ]),
      { fontSize: 20, mathTable: table },
    );
    expect(ruleOps(layout)[0]!.thickness).toBe(2);
  });

  it("uses a font size variant for a tall delimiter", () => {
    const table = {
      ...mathTableFromConstants(DEFAULT_MATH_CONSTANTS),
      variants: new Map([[40, { variants: [{ glyphId: 41, advance: 2400 }] }]]),
    };
    const layout = layoutMathExpression(
      expression([
        {
          kind: "delimiter",
          begin: "(",
          end: ")",
          children: [
            [
              {
                kind: "fraction",
                numerator: [{ kind: "text", value: "a" }],
                denominator: [{ kind: "text", value: "b" }],
              },
            ],
          ],
        },
      ]),
      {
        fontSize: 20,
        mathTable: table,
        glyphIdForChar: (char) => (char === "(" ? 40 : undefined),
      },
    );
    const paren = glyphOps(layout).find((op) => op.text === "(");
    expect(paren?.fontSize).toBeCloseTo(48);
  });

  it("applies the font italic correction to a superscript", () => {
    const base = expression([
      {
        kind: "script",
        base: [{ kind: "text", value: "x" }],
        superscript: [{ kind: "text", value: "2" }],
      },
    ]);
    const table = {
      ...mathTableFromConstants(DEFAULT_MATH_CONSTANTS),
      italics: new Map([[42, 100]]),
    };
    const plain = layoutMathExpression(base, { fontSize: 20 });
    const withFont = layoutMathExpression(base, {
      fontSize: 20,
      mathTable: table,
      glyphIdForChar: (char) => (char === "x" ? 42 : undefined),
    });
    const supX = (layout: typeof plain) =>
      glyphOps(layout).find((op) => op.text === "2")!.x;
    expect(supX(withFont)).toBe(supX(plain) + 2);
  });

  it("emits glyph-id ops from the font's glyph assembly", () => {
    const base = mathTableFromConstants(DEFAULT_MATH_CONSTANTS);
    const table = {
      ...base,
      minConnectorOverlap: 10,
      variants: new Map([
        [
          40,
          {
            assembly: {
              italicsCorrection: 0,
              parts: [
                {
                  glyphId: 100,
                  startConnector: 0,
                  endConnector: 0,
                  fullAdvance: 500,
                  extender: false,
                },
                {
                  glyphId: 101,
                  startConnector: 0,
                  endConnector: 0,
                  fullAdvance: 500,
                  extender: true,
                },
                {
                  glyphId: 102,
                  startConnector: 0,
                  endConnector: 0,
                  fullAdvance: 500,
                  extender: false,
                },
              ],
            },
            variants: [{ glyphId: 41, advance: 600 }],
          },
        ],
      ]),
    };
    const layout = layoutMathExpression(
      expression([
        {
          kind: "delimiter",
          begin: "(",
          end: ")",
          children: [[{ kind: "text", value: "a" }]],
        },
      ]),
      {
        fontSize: 20,
        mathTable: table,
        glyphIdForChar: (char) => (char === "(" ? 40 : undefined),
        charForGlyphId: (glyphId) => `g${glyphId}`,
      },
    );
    const ids = glyphOps(layout).flatMap((op) =>
      op.glyphId === undefined ? [] : [op.glyphId],
    );
    expect(ids).toContain(100);
    expect(ids).toContain(101);
    expect(ids).toContain(102);
    expect(
      glyphOps(layout).filter((op) => op.glyphId === 101).length,
    ).toBeGreaterThan(1);
    expect(glyphOps(layout).some((op) => op.text === "g100")).toBe(true);
  });

  it("centres an accent on the font's top-accent attachment point", () => {
    const base = mathTableFromConstants(DEFAULT_MATH_CONSTANTS);
    const table = {
      ...base,
      topAccent: new Map([[42, 300]]),
    };
    const nodes: EditorMathExpression["children"] = [
      {
        kind: "accent",
        accent: "ˆ",
        children: [{ kind: "text", value: "x" }],
      },
    ];
    const plain = layoutMathExpression(expression(nodes), {
      fontSize: 20,
      glyphIdForChar: (char) => (char === "ˆ" ? 42 : undefined),
    });
    const withFont = layoutMathExpression(expression(nodes), {
      fontSize: 20,
      mathTable: table,
      glyphIdForChar: (char) => (char === "ˆ" ? 42 : undefined),
    });
    const accentX = (layout: typeof plain): number =>
      glyphOps(layout).find((op) => op.text === "ˆ")!.x;
    // 300/1000 em of the 18 px accent font = 5.4 px.
    expect(accentX(withFont)).toBeCloseTo(accentX(plain) - 5.4, 5);
    expect(glyphOps(withFont).find((op) => op.text === "ˆ")!.glyphId).toBe(42);
  });

  it("honours constant overrides", () => {
    const script = expression([
      {
        kind: "script",
        base: [{ kind: "text", value: "x" }],
        superscript: [{ kind: "text", value: "2" }],
      },
    ]);
    const normal = layoutMathExpression(script, { fontSize: 20 });
    const overridden = layoutMathExpression(script, {
      fontSize: 20,
      constants: { scriptScale: 0.5 },
    });
    expect(overridden.width).toBeLessThan(normal.width);
  });
});
