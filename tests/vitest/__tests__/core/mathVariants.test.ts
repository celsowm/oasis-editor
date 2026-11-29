import { describe, expect, it } from "vitest";
import {
  applyMathVariant,
  mathVariantCodePoint,
  variantForStyle,
} from "@/core/math/mathVariants.js";

describe("math variants", () => {
  it("maps letters and digits into the mathematical alphanumeric block", () => {
    expect(mathVariantCodePoint("A", "bold")).toBe("\u{1D400}");
    expect(mathVariantCodePoint("z", "bold")).toBe("\u{1D433}");
    expect(mathVariantCodePoint("1", "doubleStruck")).toBe("\u{1D7D9}");
    expect(mathVariantCodePoint("3", "monospace")).toBe("\u{1D7EF}");
  });

  it("honours the code points that interrupt the ranges", () => {
    expect(mathVariantCodePoint("h", "italic")).toBe("\u{210E}");
    expect(mathVariantCodePoint("R", "script")).toBe("\u{211B}");
    expect(mathVariantCodePoint("C", "fraktur")).toBe("\u{212D}");
    expect(mathVariantCodePoint("R", "doubleStruck")).toBe("\u{211D}");
  });

  it("leaves punctuation and spaces unchanged", () => {
    expect(applyMathVariant("A + B", "bold")).toBe("\u{1D400} + \u{1D401}");
    expect(mathVariantCodePoint("+", "italic")).toBeUndefined();
  });

  it("derives a variant from run style", () => {
    expect(variantForStyle({ script: "doubleStruck" })).toBe("doubleStruck");
    expect(variantForStyle({ script: "fraktur" })).toBe("fraktur");
    expect(variantForStyle({ script: "roman" })).toBe("normal");
    expect(variantForStyle({ normalText: true, script: "script" })).toBe("normal");
    expect(variantForStyle()).toBe("normal");
  });
});
