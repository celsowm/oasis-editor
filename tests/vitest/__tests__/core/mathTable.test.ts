import { describe, expect, it } from "vitest";
import {
  mathConstantsFromTable,
  parseMathTable,
} from "@/core/math/mathTable.js";

function buildTable(): Uint8Array {
  const bytes = new Uint8Array(256);
  const view = new DataView(bytes.buffer);
  const w16 = (offset: number, value: number): void =>
    view.setUint16(offset, value);
  const i16 = (offset: number, value: number): void =>
    view.setInt16(offset, value);

  // Header: version 1.0, constants at 10, glyphInfo at 74, variants at 114.
  w16(0, 1);
  w16(2, 0);
  w16(4, 10);
  w16(6, 74);
  w16(8, 114);

  // MathConstants (font units, upem = 1000).
  i16(10, 70); // scriptPercentScaleDown
  i16(12, 50); // scriptScriptPercentScaleDown
  w16(14, 1200); // delimitedSubFormulaMinHeight
  w16(16, 1500); // displayOperatorMinHeight
  i16(18, 100); // mathLeading
  i16(20, 250); // axisHeight
  w16(22, 500); // accentBaseHeight
  w16(24, 600); // flattenedAccentBaseHeight
  w16(26, 420); // fractionNumeratorShiftUp
  w16(28, 680); // display
  w16(30, 340); // denominatorShiftDown
  w16(32, 690); // display
  w16(34, 40); // numeratorGapMin
  w16(36, 120); // display gap
  w16(38, 50); // fractionRuleThickness
  w16(40, 40); // denominatorGapMin
  w16(42, 120); // display gap
  w16(44, 350); // skewedFractionHorizontalGap
  w16(46, 100); // skewedFractionVerticalGap
  w16(48, 150); // overbarVerticalGap
  w16(50, 50); // overbarRuleThickness
  w16(52, 50); // overbarExtraAscender
  w16(54, 150); // underbarVerticalGap
  w16(56, 50); // underbarRuleThickness
  w16(58, 50); // underbarExtraDescender
  w16(60, 50); // radicalVerticalGap
  w16(62, 150); // radicalDisplayStyleVerticalGap
  w16(64, 50); // radicalRuleThickness
  w16(66, 50); // radicalExtraAscender
  w16(68, 280); // radicalKernBeforeDegree
  i16(70, -550); // radicalKernAfterDegree

  // MathGlyphInfo: italics at +16, top accents at +32.
  w16(74, 16);
  w16(76, 32);
  w16(90, 1); // coverage format
  w16(92, 1); // count
  w16(94, 42); // glyph
  i16(96, 120); // italic correction
  w16(106, 1);
  w16(108, 1);
  w16(110, 42);
  w16(112, 300); // top-accent attachment

  // MathVariants: coverage at +24/+32, vertical variants at +40.
  w16(114, 30); // minConnectorOverlap
  w16(116, 24);
  w16(118, 32);
  w16(120, 1); // vertical glyph count
  w16(122, 0); // horizontal glyph count
  w16(124, 40); // offset of glyph 40's variant table
  w16(138, 1); // vertical coverage format
  w16(140, 1);
  w16(142, 40);
  w16(146, 1); // horizontal coverage format (empty)
  w16(148, 0);
  w16(154, 1); // variantCount
  w16(156, 41); // variant glyph
  w16(158, 1000); // advance
  i16(160, 20); // assembly italic correction
  w16(162, 2); // partCount
  // Two ten-byte part records.
  [100, 10, 10, 500, 0, 101, 10, 10, 600, 1].forEach((value, index) =>
    w16(164 + index * 2, value),
  );
  return bytes;
}

describe("OpenType MATH table", () => {
  it("reads constants, corrections and glyph assemblies", () => {
    const table = parseMathTable(buildTable(), 1000);
    expect(table).toBeDefined();
    expect(table!.scriptPercentScaleDown).toBe(70);
    expect(table!.axisHeight).toBe(250);
    expect(table!.fractionRuleThickness).toBe(50);
    expect(table!.italics.get(42)).toBe(120);
    expect(table!.topAccent.get(42)).toBe(300);
    expect(table!.minConnectorOverlap).toBe(30);
    const variants = table!.variants.get(40)!;
    expect(variants.variants).toEqual([{ glyphId: 41, advance: 1000 }]);
    expect(variants.assembly?.parts).toHaveLength(2);
    expect(variants.assembly?.parts[1]).toMatchObject({
      glyphId: 101,
      extender: true,
    });
  });

  it("converts font units into deterministic em ratios", () => {
    const table = parseMathTable(buildTable(), 1000)!;
    const constants = mathConstantsFromTable(table);
    expect(constants.scriptScale).toBe(0.7);
    expect(constants.scriptScriptScale).toBe(0.5);
    expect(constants.axisHeight).toBe(0.25);
    expect(constants.fractionBarThickness).toBe(0.05);
    expect(constants.accentGap).toBe(0.15);
  });

  it("fails closed on malformed or unsupported tables", () => {
    const bytes = buildTable();
    expect(parseMathTable(bytes, 0)).toBeUndefined();
    bytes[0] = 2;
    expect(parseMathTable(bytes, 1000)).toBeUndefined();
    bytes[0] = 1;
    expect(parseMathTable(bytes.subarray(0, 100), 1000)).toBeUndefined();
    const badOffsets = buildTable();
    new DataView(badOffsets.buffer).setUint16(6, 4000);
    expect(parseMathTable(badOffsets, 1000)).toBeUndefined();
  });
});
