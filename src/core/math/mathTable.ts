/**
 * Bounded reader for the OpenType `MATH` table (OpenType 1.9).
 *
 * The parser is deliberately fail-closed: any truncated table, out-of-range
 * offset, unsupported version or malformed subtable returns `undefined`, and
 * the caller keeps using the deterministic `mathConstants.ts` fallback. No
 * font bytes are fetched or executed here.
 */
import type { MathConstants } from "./mathConstants.js";

export interface MathGlyphPart {
  glyphId: number;
  startConnector: number;
  endConnector: number;
  fullAdvance: number;
  extender: boolean;
}

export interface MathGlyphAssembly {
  italicsCorrection: number;
  parts: readonly MathGlyphPart[];
}

export interface MathGlyphVariant {
  glyphId: number;
  advance: number;
}

export interface MathGlyphVariants {
  variants: readonly MathGlyphVariant[];
  assembly?: MathGlyphAssembly;
}

export interface MathTable {
  unitsPerEm: number;
  scriptPercentScaleDown: number;
  scriptScriptPercentScaleDown: number;
  delimitedSubFormulaMinHeight: number;
  displayOperatorMinHeight: number;
  mathLeading: number;
  axisHeight: number;
  accentBaseHeight: number;
  flattenedAccentBaseHeight: number;
  fractionNumeratorShiftUp: number;
  fractionNumeratorDisplayStyleShiftUp: number;
  fractionDenominatorShiftDown: number;
  fractionDenominatorDisplayStyleShiftDown: number;
  fractionNumeratorGapMin: number;
  fractionNumDisplayStyleGapMin: number;
  fractionRuleThickness: number;
  fractionDenominatorGapMin: number;
  fractionDenomDisplayStyleGapMin: number;
  skewedFractionHorizontalGap: number;
  skewedFractionVerticalGap: number;
  overbarVerticalGap: number;
  overbarRuleThickness: number;
  overbarExtraAscender: number;
  underbarVerticalGap: number;
  underbarRuleThickness: number;
  underbarExtraDescender: number;
  radicalVerticalGap: number;
  radicalDisplayStyleVerticalGap: number;
  radicalRuleThickness: number;
  radicalExtraAscender: number;
  radicalKernBeforeDegree: number;
  radicalKernAfterDegree: number;
  italics: ReadonlyMap<number, number>;
  topAccent: ReadonlyMap<number, number>;
  minConnectorOverlap: number;
  variants: ReadonlyMap<number, MathGlyphVariants>;
}

class Reader {
  private readonly view: DataView;

  constructor(private readonly bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  u16(offset: number): number | undefined {
    if (offset < 0 || offset + 2 > this.bytes.length) return undefined;
    return this.view.getUint16(offset);
  }

  i16(offset: number): number | undefined {
    if (offset < 0 || offset + 2 > this.bytes.length) return undefined;
    return this.view.getInt16(offset);
  }
}

function readCoverage(
  reader: Reader,
  bytes: Uint8Array,
  offset: number | undefined,
): Map<number, number> | undefined {
  if (offset === undefined) return undefined;
  const format = reader.u16(offset);
  const count = reader.u16(offset + 2);
  if (format !== 1 || count === undefined) return undefined;
  const result = new Map<number, number>();
  for (let index = 0; index < count; index += 1) {
    const glyph = reader.u16(offset + 4 + index * 2);
    if (glyph === undefined) return undefined;
    result.set(glyph, index);
  }
  if (offset + 4 + count * 2 > bytes.length) return undefined;
  return result;
}

function readValueMap(
  reader: Reader,
  bytes: Uint8Array,
  offset: number | undefined,
  signed: boolean,
): Map<number, number> | undefined {
  if (offset === undefined) return undefined;
  const coverage = readCoverage(reader, bytes, offset);
  if (!coverage) return undefined;
  const valueOffset = offset + 4 + coverage.size * 2;
  const result = new Map<number, number>();
  let cursor = valueOffset;
  for (const glyph of coverage.keys()) {
    const value = signed ? reader.i16(cursor) : reader.u16(cursor);
    if (value === undefined) return undefined;
    result.set(glyph, value);
    cursor += 2;
  }
  return result;
}

function readAssembly(
  reader: Reader,
  offset: number,
): MathGlyphAssembly | undefined {
  const italicsCorrection = reader.i16(offset);
  const partCount = reader.u16(offset + 2);
  if (italicsCorrection === undefined || partCount === undefined)
    return undefined;
  const parts: MathGlyphPart[] = [];
  let cursor = offset + 4;
  for (let index = 0; index < partCount; index += 1) {
    const glyphId = reader.u16(cursor);
    const startConnector = reader.u16(cursor + 2);
    const endConnector = reader.u16(cursor + 4);
    const fullAdvance = reader.u16(cursor + 6);
    const partFlags = reader.u16(cursor + 8);
    if (
      glyphId === undefined ||
      startConnector === undefined ||
      endConnector === undefined ||
      fullAdvance === undefined ||
      partFlags === undefined
    ) {
      return undefined;
    }
    parts.push({
      glyphId,
      startConnector,
      endConnector,
      fullAdvance,
      extender: (partFlags & 1) === 1,
    });
    cursor += 10;
  }
  return { italicsCorrection, parts };
}

function readVariants(
  reader: Reader,
  offset: number | undefined,
): MathGlyphVariants | undefined {
  if (offset === undefined) return undefined;
  const variantCount = reader.u16(offset);
  if (variantCount === undefined) return undefined;
  const variants: MathGlyphVariant[] = [];
  let cursor = offset + 2;
  for (let index = 0; index < variantCount; index += 1) {
    const glyphId = reader.u16(cursor);
    const advance = reader.u16(cursor + 2);
    if (glyphId === undefined || advance === undefined) return undefined;
    variants.push({ glyphId, advance });
    cursor += 4;
  }
  const assembly = readAssembly(reader, cursor);
  return { variants, ...(assembly ? { assembly } : {}) };
}

function readGlyphVariants(
  reader: Reader,
  bytes: Uint8Array,
  offset: number | undefined,
  base: number,
  coverage: ReadonlyMap<number, number>,
): Map<number, MathGlyphVariants> | undefined {
  if (offset === undefined) return undefined;
  const glyphs = [...coverage.keys()];
  const result = new Map<number, MathGlyphVariants>();
  let cursor = offset;
  for (let index = 0; index < glyphs.length; index += 1) {
    const variantOffset = reader.u16(cursor);
    if (variantOffset === undefined) return undefined;
    const value = readVariants(reader, base + variantOffset);
    if (!value) return undefined;
    result.set(glyphs[index]!, value);
    cursor += 2;
  }
  if (cursor > bytes.length) return undefined;
  return result;
}

/**
 * Parse a `MATH` table blob. `unitsPerEm` comes from the font's `head` table;
 * all returned lengths remain in font units so callers can scale by font size.
 */
export function parseMathTable(
  input: Uint8Array,
  unitsPerEm: number,
): MathTable | undefined {
  if (!Number.isFinite(unitsPerEm) || unitsPerEm <= 0) return undefined;
  const reader = new Reader(input);
  const major = reader.u16(0);
  if (major !== 1) return undefined;
  const constantsOffset = reader.u16(4);
  const glyphInfoOffset = reader.u16(6);
  const variantsOffset = reader.u16(8);
  if (
    constantsOffset === undefined ||
    glyphInfoOffset === undefined ||
    variantsOffset === undefined
  ) {
    return undefined;
  }

  const c = constantsOffset;
  const readU = (at: number): number | undefined => reader.u16(c + at);
  const readI = (at: number): number | undefined => reader.i16(c + at);
  const values = [
    readI(0),
    readI(2),
    readU(4),
    readU(6),
    readI(8),
    readI(10),
    readU(12),
    readU(14),
    readU(16),
    readU(18),
    readU(20),
    readU(22),
    readU(24),
    readU(26),
    readU(28),
    readU(30),
    readU(32),
    readU(34),
    readU(36),
    readU(38),
    readU(40),
    readU(42),
    readU(44),
    readU(46),
    readU(48),
    readU(50),
    readU(52),
    readU(54),
    readU(56),
    readU(58),
    readI(60),
  ];
  if (values.some((value) => value === undefined)) return undefined;
  const v = values as number[];

  const info = glyphInfoOffset;
  const rawItalicsOffset = reader.u16(info);
  const rawTopAccentOffset = reader.u16(info + 2);
  const italicsOffset =
    rawItalicsOffset === undefined ? undefined : info + rawItalicsOffset;
  const topAccentOffset =
    rawTopAccentOffset === undefined ? undefined : info + rawTopAccentOffset;
  const italics = readValueMap(reader, input, italicsOffset, true);
  const topAccent = readValueMap(reader, input, topAccentOffset, false);
  if (!italics || !topAccent) return undefined;

  const vars = variantsOffset;
  const minConnectorOverlap = reader.u16(vars);
  const rawVertCoverageOffset = reader.u16(vars + 2);
  const rawHorizCoverageOffset = reader.u16(vars + 4);
  const vertCoverageOffset =
    rawVertCoverageOffset === undefined
      ? undefined
      : vars + rawVertCoverageOffset;
  const horizCoverageOffset =
    rawHorizCoverageOffset === undefined
      ? undefined
      : vars + rawHorizCoverageOffset;
  const vertCount = reader.u16(vars + 6);
  const horizCount = reader.u16(vars + 8);
  if (
    minConnectorOverlap === undefined ||
    vertCount === undefined ||
    horizCount === undefined
  ) {
    return undefined;
  }
  const vertCoverage = readCoverage(reader, input, vertCoverageOffset);
  const horizCoverage = readCoverage(reader, input, horizCoverageOffset);
  if (!vertCoverage || !horizCoverage) return undefined;
  const variantsStart = vars + 10;
  const vertVariants = readGlyphVariants(
    reader,
    input,
    variantsStart,
    vars,
    vertCoverage,
  );
  const horizVariants = readGlyphVariants(
    reader,
    input,
    variantsStart + vertCount * 2,
    vars,
    horizCoverage,
  );
  if (!vertVariants || !horizVariants) return undefined;
  const variants = new Map<number, MathGlyphVariants>(
    [...vertCoverage.keys(), ...horizCoverage.keys()].map((glyph) => [
      glyph,
      vertVariants.get(glyph) ?? horizVariants.get(glyph)!,
    ]),
  );

  return {
    unitsPerEm,
    scriptPercentScaleDown: v[0]!,
    scriptScriptPercentScaleDown: v[1]!,
    delimitedSubFormulaMinHeight: v[2]!,
    displayOperatorMinHeight: v[3]!,
    mathLeading: v[4]!,
    axisHeight: v[5]!,
    accentBaseHeight: v[6]!,
    flattenedAccentBaseHeight: v[7]!,
    fractionNumeratorShiftUp: v[8]!,
    fractionNumeratorDisplayStyleShiftUp: v[9]!,
    fractionDenominatorShiftDown: v[10]!,
    fractionDenominatorDisplayStyleShiftDown: v[11]!,
    fractionNumeratorGapMin: v[12]!,
    fractionNumDisplayStyleGapMin: v[13]!,
    fractionRuleThickness: v[14]!,
    fractionDenominatorGapMin: v[15]!,
    fractionDenomDisplayStyleGapMin: v[16]!,
    skewedFractionHorizontalGap: v[17]!,
    skewedFractionVerticalGap: v[18]!,
    overbarVerticalGap: v[19]!,
    overbarRuleThickness: v[20]!,
    overbarExtraAscender: v[21]!,
    underbarVerticalGap: v[22]!,
    underbarRuleThickness: v[23]!,
    underbarExtraDescender: v[24]!,
    radicalVerticalGap: v[25]!,
    radicalDisplayStyleVerticalGap: v[26]!,
    radicalRuleThickness: v[27]!,
    radicalExtraAscender: v[28]!,
    radicalKernBeforeDegree: v[29]!,
    radicalKernAfterDegree: v[30]!,
    italics,
    topAccent,
    minConnectorOverlap,
    variants,
  };
}

/** Build a synthetic MATH table from em-ratio constants (tests/embedded fallback). */
export function mathTableFromConstants(
  constants: MathConstants,
  unitsPerEm = 1000,
): MathTable {
  const units = (ratio: number): number => Math.round(ratio * unitsPerEm);
  return {
    unitsPerEm,
    scriptPercentScaleDown: Math.round(constants.scriptScale * 100),
    scriptScriptPercentScaleDown: Math.round(constants.scriptScriptScale * 100),
    delimitedSubFormulaMinHeight: units(constants.delimiterGap * 4),
    displayOperatorMinHeight: units(constants.displayOperatorScale),
    mathLeading: 0,
    axisHeight: units(constants.axisHeight),
    accentBaseHeight: units(constants.accentBaseHeight),
    flattenedAccentBaseHeight: units(constants.accentBaseHeight),
    fractionNumeratorShiftUp: units(constants.numeratorShift),
    fractionNumeratorDisplayStyleShiftUp: units(constants.numeratorShift),
    fractionDenominatorShiftDown: units(constants.denominatorShift),
    fractionDenominatorDisplayStyleShiftDown: units(constants.denominatorShift),
    fractionNumeratorGapMin: units(constants.fractionGap / 2),
    fractionNumDisplayStyleGapMin: units(constants.fractionGap / 2),
    fractionRuleThickness: units(constants.fractionBarThickness),
    fractionDenominatorGapMin: units(constants.fractionGap / 2),
    fractionDenomDisplayStyleGapMin: units(constants.fractionGap / 2),
    skewedFractionHorizontalGap: units(constants.columnGap * 2),
    skewedFractionVerticalGap: 0,
    overbarVerticalGap: units(constants.accentGap),
    overbarRuleThickness: units(constants.fractionBarThickness),
    overbarExtraAscender: 0,
    underbarVerticalGap: units(constants.accentGap),
    underbarRuleThickness: units(constants.fractionBarThickness),
    underbarExtraDescender: 0,
    radicalVerticalGap: units(constants.radicalGap),
    radicalDisplayStyleVerticalGap: units(constants.radicalGap),
    radicalRuleThickness: units(constants.fractionBarThickness),
    radicalExtraAscender: 0,
    radicalKernBeforeDegree: 0,
    radicalKernAfterDegree: 0,
    italics: new Map(),
    topAccent: new Map(),
    minConnectorOverlap: 0,
    variants: new Map(),
  };
}

/** Convert parsed font-unit constants into the `MathConstants` em ratios. */
export function mathConstantsFromTable(table: MathTable): MathConstants {
  const em = (value: number): number => value / table.unitsPerEm;
  return {
    scriptScale: table.scriptPercentScaleDown / 100,
    scriptScriptScale: table.scriptScriptPercentScaleDown / 100,
    radicalDegreeRaise: 60 / 100,
    fractionBarThickness: em(table.fractionRuleThickness),
    fractionGap: em(
      table.fractionNumeratorGapMin + table.fractionDenominatorGapMin,
    ),
    numeratorShift: em(table.fractionNumeratorShiftUp),
    denominatorShift: em(table.fractionDenominatorShiftDown),
    axisHeight: em(table.axisHeight),
    delimiterGap: em(table.delimitedSubFormulaMinHeight) / 4,
    accentGap: em(table.overbarVerticalGap),
    accentBaseHeight: em(table.accentBaseHeight),
    naryLimitGap: em(table.axisHeight) / 2,
    limitGap: em(table.axisHeight) / 2,
    stackGap: em(table.axisHeight) / 2,
    columnGap: em(table.skewedFractionHorizontalGap) / 2,
    displayOperatorScale:
      table.displayOperatorMinHeight / table.unitsPerEm || 1.5,
    assemblyStep: em(table.unitsPerEm / 2),
    radicalGap: em(table.radicalVerticalGap),
  };
}
