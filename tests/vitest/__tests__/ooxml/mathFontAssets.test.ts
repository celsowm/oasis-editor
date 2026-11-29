import { describe, expect, it } from "vitest";
import {
  readMathFontTable,
  STIX_TWO_MATH_UNITS_PER_EM,
} from "@/export/pdf/fonts/officeFontAssets.js";
import { mathFontLayoutDefaults } from "@/export/pdf/fonts/mathFont.js";
import { parseMathTable } from "@/core/math/mathTable.js";
import { parseUnicodeCmap } from "@/core/math/cmap.js";

describe("bundled OFL math font tables", () => {
  it("bundles only the MATH and cmap tables, not glyph outlines", () => {
    const math = readMathFontTable("STIXTwoMath-MATH.bin");
    const cmap = readMathFontTable("STIXTwoMath-cmap.bin");
    expect(math).not.toBeNull();
    expect(cmap).not.toBeNull();
    expect(math!.byteLength).toBeGreaterThan(1000);
    expect(math!.byteLength).toBeLessThan(40_000);
    expect(readMathFontTable("STIXTwoMath-MATH.otf")).toBeNull();
  });

  it("parses real MATH constants, corrections and variants", () => {
    const bytes = readMathFontTable("STIXTwoMath-MATH.bin")!;
    const table = parseMathTable(bytes, STIX_TWO_MATH_UNITS_PER_EM);
    expect(table).toBeDefined();
    expect(table!.unitsPerEm).toBe(1000);
    expect(table!.scriptPercentScaleDown).toBeGreaterThan(0);
    expect(table!.axisHeight).toBeGreaterThan(0);
    expect(table!.fractionRuleThickness).toBeGreaterThan(0);
    expect(table!.italics.size).toBeGreaterThan(0);
    expect(table!.topAccent.size).toBeGreaterThan(0);
    expect(table!.variants.size).toBeGreaterThan(0);
  });

  it("maps characters to glyph ids through the real cmap", () => {
    const bytes = readMathFontTable("STIXTwoMath-cmap.bin")!;
    const cmap = parseUnicodeCmap(bytes);
    expect(cmap).toBeDefined();
    const x = cmap!.get("x".codePointAt(0)!);
    const paren = cmap!.get("(".codePointAt(0)!);
    expect(x).toBeGreaterThan(0);
    expect(paren).toBeGreaterThan(0);
    expect(x).not.toBe(paren);
  });

  it("fails closed when the cmap is malformed", () => {
    const bytes = readMathFontTable("STIXTwoMath-cmap.bin")!.slice();
    new DataView(bytes.buffer).setUint16(0, 9);
    expect(parseUnicodeCmap(bytes)).toBeUndefined();
  });

  it("supplies font options to the PDF layout defaults", () => {
    const defaults = mathFontLayoutDefaults();
    expect(defaults.mathTable).toBeDefined();
    expect(defaults.glyphIdForChar?.("x")).toBeGreaterThan(0);
    expect(defaults.glyphIdForChar?.("\u{1F600}")).toBeUndefined();
    const parenId = defaults.glyphIdForChar?.("(")!;
    expect(defaults.charForGlyphId?.(parenId)).toBe("(");
    expect(defaults.mathTable!.variants.get(parenId)?.assembly).toBeDefined();
  });
});
