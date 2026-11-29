import { describe, expect, it } from "vitest";
import {
  assembleVerticalDelimiter,
  hasDelimiterAssembly,
  stretchedDelimiterGlyph,
} from "@/core/math/delimiterAssembly.js";

describe("delimiter assembly", () => {
  it("knows which characters can be assembled", () => {
    expect(hasDelimiterAssembly("(")).toBe(true);
    expect(hasDelimiterAssembly("{")).toBe(true);
    expect(hasDelimiterAssembly("⟪")).toBe(false);
  });

  it("builds top, extender and bottom pieces for a tall delimiter", () => {
    const pieces = assembleVerticalDelimiter("(", {
      height: 80,
      ascent: 40,
      fontSize: 20,
    });
    expect(pieces).toBeDefined();
    expect(pieces![0]!.text).toBe("⎛");
    expect(pieces![pieces!.length - 1]!.text).toBe("⎝");
    expect(pieces!.some((piece) => piece.text === "⎜")).toBe(true);
    for (let index = 1; index < pieces!.length; index += 1) {
      expect(pieces![index]!.baseline).toBeGreaterThan(
        pieces![index - 1]!.baseline,
      );
    }
  });

  it("does not assemble a delimiter that already fits", () => {
    expect(
      assembleVerticalDelimiter("(", {
        height: 20,
        ascent: 16,
        fontSize: 20,
      }),
    ).toBeUndefined();
  });

  it("scales glyphs without an assembly", () => {
    const scaled = stretchedDelimiterGlyph("⟪", 60, 20);
    expect(scaled.text).toBe("⟪");
    expect(scaled.fontSize).toBeGreaterThan(20);
  });
});
