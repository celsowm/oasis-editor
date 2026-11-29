import { describe, expect, it } from "vitest";
import {
  mathConstantsFromTable,
  parseMathTable,
} from "@/core/math/mathTable.js";

/** Synthetic MATH table using the real OpenType 1.9 record layout. */
function buildTable(): Uint8Array {
  const bytes = new Uint8Array(600);
  const view = new DataView(bytes.buffer);
  const w16 = (offset: number, value: number): void =>
    view.setUint16(offset, value);
  const i16 = (offset: number, value: number): void =>
    view.setInt16(offset, value);

  // Header: version 1.0, constants at 10, glyphInfo at 230, variants at 360.
  w16(0, 1);
  w16(4, 10);
  w16(6, 230);
  w16(8, 360);

  // MathConstants: four leading scalars then 51 MathValueRecords (4 bytes each).
  i16(10, 70); // scriptPercentScaleDown
  i16(12, 50); // scriptScriptPercentScaleDown
  w16(14, 1200); // delimitedSubFormulaMinHeight
  w16(16, 1500); // displayOperatorMinHeight
  const record = (index: number, value: number): void =>
    i16(18 + index * 4, value);
  record(1, 250); // axisHeight
  record(2, 500); // accentBaseHeight
  record(28, 420); // fractionNumeratorShiftUp
  record(30, 340); // fractionDenominatorShiftDown
  record(32, 40); // fractionNumeratorGapMin
  record(34, 50); // fractionRuleThickness
  record(35, 40); // fractionDenominatorGapMin
  record(39, 150); // overbarVerticalGap
  record(45, 50); // radicalVerticalGap
  record(46, 150); // radicalDisplayStyleVerticalGap

  // MathGlyphInfo: italics at +16, top accents at +64.
  w16(230, 16);
  w16(232, 64);
  w16(246, 40); // italics coverage offset (relative to 246)
  w16(248, 1); // value count
  i16(250, 120); // italic correction
  w16(286, 1); // coverage format
  w16(288, 1); // count
  w16(290, 42); // glyph
  w16(294, 40); // top-accent coverage offset (relative to 294)
  w16(296, 1);
  w16(298, 300); // top-accent attachment
  w16(334, 1);
  w16(336, 1);
  w16(338, 42);

  // MathVariants: vertical coverage at +100, construction at +60.
  w16(360, 30); // minConnectorOverlap
  w16(362, 100); // vertical coverage offset (relative to 360)
  w16(364, 120); // horizontal coverage offset
  w16(366, 1); // vertical glyph count
  w16(368, 0); // horizontal glyph count
  w16(370, 60); // construction offset (relative to 360)
  w16(420, 30); // assembly offset (relative to 420)
  w16(422, 1); // variant count
  w16(424, 41); // variant glyph
  w16(426, 1000); // advance
  i16(450, 20); // assembly italic correction
  w16(454, 2); // part count
  [100, 10, 10, 500, 0, 101, 10, 10, 600, 1].forEach((value, index) =>
    w16(456 + index * 2, value),
  );
  w16(460, 1); // vertical coverage format
  w16(462, 1);
  w16(464, 40); // glyph
  w16(480, 1); // horizontal coverage format (empty)
  w16(482, 0);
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
    new DataView(badOffsets.buffer).setUint16(4, 4000);
    expect(parseMathTable(badOffsets, 1000)).toBeUndefined();
  });
});
