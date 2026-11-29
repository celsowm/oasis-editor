/**
 * Bounded reader for the OpenType `MATH` table (OpenType 1.9), modelled on the
 * layout used by the WordCraft reference parser. Every read is checked; a
 * truncated table, bad offset or unsupported version returns `undefined`, and
 * the caller keeps using the deterministic `mathConstants.ts` fallback.
 *
 * All returned lengths stay in font units so callers can scale by font size.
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
  assembly?: MathGlyphAssembly;
  variants: readonly MathGlyphVariant[];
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

  get length(): number {
    return this.bytes.length;
  }

  u16(offset: number): number | undefined {
    if (offset < 0 || offset + 2 > this.bytes.length) return undefined;
    return this.view.getUint16(offset);
  }

  i16(offset: number): number | undefined {
    if (offset < 0 || offset + 2 > this.bytes.length) return undefined;
    return this.view.getInt16(offset);
  }

  /** Resolve an Offset16 from `at`, where 0 means "absent". */
  sub(base: number, at: number): number | undefined {
    const offset = this.u16(at);
    if (offset === undefined || offset === 0) return undefined;
    const resolved = base + offset;
    return resolved < this.bytes.length ? resolved : undefined;
  }
}

/** Coverage formats 1 and 2, returned as glyph → coverage index. */
function readCoverage(
  reader: Reader,
  offset: number | undefined,
): Map<number, number> | undefined {
  if (offset === undefined) return undefined;
  const format = reader.u16(offset);
  const count = reader.u16(offset + 2);
  if ((format !== 1 && format !== 2) || count === undefined || count > 65535) {
    return undefined;
  }
  const result = new Map<number, number>();
  if (format === 1) {
    for (let index = 0; index < count; index += 1) {
      const glyph = reader.u16(offset + 4 + index * 2);
      if (glyph === undefined) return undefined;
      result.set(glyph, index);
    }
  } else {
    for (let index = 0; index < count; index += 1) {
      const at = offset + 4 + index * 6;
      const start = reader.u16(at);
      const end = reader.u16(at + 2);
      const startIndex = reader.u16(at + 4);
      if (
        start === undefined ||
        end === undefined ||
        startIndex === undefined ||
        end < start
      ) {
        return undefined;
      }
      for (let glyph = start; glyph <= end; glyph += 1) {
        const coverageIndex = startIndex + (glyph - start);
        if (coverageIndex > 65535) return undefined;
        result.set(glyph, coverageIndex);
      }
    }
  }
  return result.size > 0 ? result : undefined;
}

/**
 * MathValueRecord array: `coverageOffset, count, [FWord value, Offset16
 * device][count]`. Device offsets are intentionally ignored.
 */
function readValueMap(
  reader: Reader,
  offset: number | undefined,
): Map<number, number> | undefined {
  if (offset === undefined) return undefined;
  const coverage = readCoverage(reader, reader.sub(offset, offset));
  if (!coverage) return undefined;
  const count = reader.u16(offset + 2);
  if (count === undefined) return undefined;
  const glyphs = [...coverage.keys()].sort(
    (a, b) => coverage.get(a)! - coverage.get(b)!,
  );
  const result = new Map<number, number>();
  for (let index = 0; index < Math.min(count, glyphs.length); index += 1) {
    const value = reader.i16(offset + 4 + index * 4);
    if (value === undefined) return undefined;
    result.set(glyphs[index]!, value);
  }
  return result;
}

function readAssembly(
  reader: Reader,
  offset: number,
): MathGlyphAssembly | undefined {
  const italicsCorrection = reader.i16(offset);
  const partCount = reader.u16(offset + 4);
  if (italicsCorrection === undefined || partCount === undefined) {
    return undefined;
  }
  const parts: MathGlyphPart[] = [];
  for (let index = 0; index < Math.min(partCount, 64); index += 1) {
    const at = offset + 6 + index * 10;
    const glyphId = reader.u16(at);
    const startConnector = reader.u16(at + 2);
    const endConnector = reader.u16(at + 4);
    const fullAdvance = reader.u16(at + 6);
    const flags = reader.u16(at + 8);
    if (
      glyphId === undefined ||
      startConnector === undefined ||
      endConnector === undefined ||
      fullAdvance === undefined ||
      flags === undefined
    ) {
      return undefined;
    }
    parts.push({
      glyphId,
      startConnector,
      endConnector,
      fullAdvance,
      extender: (flags & 1) === 1,
    });
  }
  return { italicsCorrection, parts };
}

/** MathGlyphVariantRecord[count] plus an optional glyph assembly. */
function readVariants(
  reader: Reader,
  offset: number | undefined,
): MathGlyphVariants | undefined {
  if (offset === undefined) return undefined;
  const assemblyOffset = reader.u16(offset);
  const variantCount = reader.u16(offset + 2);
  if (assemblyOffset === undefined || variantCount === undefined) {
    return undefined;
  }
  const variants: MathGlyphVariant[] = [];
  for (let index = 0; index < Math.min(variantCount, 256); index += 1) {
    const at = offset + 4 + index * 4;
    const glyphId = reader.u16(at);
    const advance = reader.u16(at + 2);
    if (glyphId === undefined || advance === undefined) return undefined;
    variants.push({ glyphId, advance });
  }
  const assembly = reader.sub(offset, offset)
    ? readAssembly(reader, offset + assemblyOffset)
    : undefined;
  return { variants, ...(assembly ? { assembly } : {}) };
}

function readConstructions(
  reader: Reader,
  variantsBase: number,
  coverageOffsetAt: number,
  countAt: number,
  offsetsAt: number,
): Map<number, MathGlyphVariants> {
  const result = new Map<number, MathGlyphVariants>();
  const coverage = readCoverage(
    reader,
    reader.sub(variantsBase, coverageOffsetAt),
  );
  const count = reader.u16(countAt);
  if (!coverage || count === undefined) return result;
  const glyphs = [...coverage.keys()].sort(
    (a, b) => coverage.get(a)! - coverage.get(b)!,
  );
  for (let index = 0; index < Math.min(count, glyphs.length); index += 1) {
    const construction = reader.sub(variantsBase, offsetsAt + index * 2);
    if (construction === undefined) continue;
    const value = readVariants(reader, construction);
    if (value) result.set(glyphs[index]!, value);
  }
  return result;
}

/** Parse a `MATH` table blob; `unitsPerEm` comes from the face's `head`. */
export function parseMathTable(
  input: Uint8Array,
  unitsPerEm: number,
): MathTable | undefined {
  if (!Number.isFinite(unitsPerEm) || unitsPerEm <= 0) return undefined;
  const reader = new Reader(input);
  if (reader.u16(0) !== 1) return undefined;
  const constants = reader.sub(0, 4);
  if (constants === undefined) return undefined;

  const value = (index: number): number | undefined =>
    reader.i16(constants + 8 + index * 4);
  const leading = [
    reader.i16(constants),
    reader.i16(constants + 2),
    reader.u16(constants + 4),
    reader.u16(constants + 6),
  ];
  const values = Array.from({ length: 51 }, (_, index) => value(index));
  if (
    leading.some((entry) => entry === undefined) ||
    values.some((entry) => entry === undefined)
  ) {
    return undefined;
  }
  const v = values as number[];

  let italics = new Map<number, number>();
  let topAccent = new Map<number, number>();
  const glyphInfo = reader.sub(0, 6);
  if (glyphInfo !== undefined) {
    italics = readValueMap(reader, reader.sub(glyphInfo, glyphInfo)) ?? italics;
    topAccent =
      readValueMap(reader, reader.sub(glyphInfo, glyphInfo + 2)) ?? topAccent;
  }

  let minConnectorOverlap = 0;
  let variants = new Map<number, MathGlyphVariants>();
  const variantsBase = reader.sub(0, 8);
  if (variantsBase !== undefined) {
    minConnectorOverlap = reader.u16(variantsBase) ?? 0;
    const verticalCount = reader.u16(variantsBase + 6) ?? 0;
    const horizontalCount = reader.u16(variantsBase + 8) ?? 0;
    const vertical = readConstructions(
      reader,
      variantsBase,
      variantsBase + 2,
      variantsBase + 6,
      variantsBase + 10,
    );
    const horizontal = readConstructions(
      reader,
      variantsBase,
      variantsBase + 4,
      variantsBase + 8,
      variantsBase + 10 + verticalCount * 2,
    );
    variants = new Map([...vertical, ...horizontal]);
    // Empty counts with non-empty coverage indicate a truncated table.
    if (
      (vertical.size > 0 && verticalCount === 0) ||
      (horizontal.size > 0 && horizontalCount === 0)
    ) {
      return undefined;
    }
  }

  return {
    unitsPerEm,
    scriptPercentScaleDown: leading[0]!,
    scriptScriptPercentScaleDown: leading[1]!,
    delimitedSubFormulaMinHeight: leading[2]!,
    displayOperatorMinHeight: leading[3]!,
    mathLeading: v[0]!,
    axisHeight: v[1]!,
    accentBaseHeight: v[2]!,
    flattenedAccentBaseHeight: v[3]!,
    fractionNumeratorShiftUp: v[28]!,
    fractionNumeratorDisplayStyleShiftUp: v[29]!,
    fractionDenominatorShiftDown: v[30]!,
    fractionDenominatorDisplayStyleShiftDown: v[31]!,
    fractionNumeratorGapMin: v[32]!,
    fractionNumDisplayStyleGapMin: v[33]!,
    fractionRuleThickness: v[34]!,
    fractionDenominatorGapMin: v[35]!,
    fractionDenomDisplayStyleGapMin: v[36]!,
    skewedFractionHorizontalGap: v[37]!,
    skewedFractionVerticalGap: v[38]!,
    overbarVerticalGap: v[39]!,
    overbarRuleThickness: v[40]!,
    overbarExtraAscender: v[41]!,
    underbarVerticalGap: v[42]!,
    underbarRuleThickness: v[43]!,
    underbarExtraDescender: v[44]!,
    radicalVerticalGap: v[45]!,
    radicalDisplayStyleVerticalGap: v[46]!,
    radicalRuleThickness: v[47]!,
    radicalExtraAscender: v[48]!,
    radicalKernBeforeDegree: v[49]!,
    radicalKernAfterDegree: v[50]!,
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
