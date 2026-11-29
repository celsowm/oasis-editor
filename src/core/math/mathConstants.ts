/**
 * Deterministic stand-ins for the OpenType MATH table.
 *
 * A licensed MATH font may expose real constants, but the editor must lay out
 * equations without one.  The defaults below are em fractions modelled on the
 * fallback MATH table used by the WordCraft Rust reference, expressed as
 * ratios of the current font size.  They can be overridden per layout so a
 * font with a real MATH table can be plugged in later without changing
 * backends.
 */
export interface MathConstants {
  /** `MathConstants::ScriptPercentScaleDown` / 100. */
  scriptScale: number;
  /** `ScriptScriptPercentScaleDown` / 100. */
  scriptScriptScale: number;
  /** `RadicalDegreeBottomRaisePercent` / 100. */
  radicalDegreeRaise: number;
  /** `FractionRuleThickness` as an em fraction. */
  fractionBarThickness: number;
  /** Total gap around a fraction bar as an em fraction. */
  fractionGap: number;
  /** `FractionNumeratorShiftUp` as an em fraction. */
  numeratorShift: number;
  /** `FractionDenominatorShiftDown` as an em fraction. */
  denominatorShift: number;
  /** `AxisHeight` as an em fraction. */
  axisHeight: number;
  /** Minimum gap around stretched delimiters as an em fraction. */
  delimiterGap: number;
  /** `OverbarVerticalGap` as an em fraction. */
  accentGap: number;
  /** `AccentBaseHeight` as an em fraction. */
  accentBaseHeight: number;
  /** `UpperLimitGapMin` as an em fraction. */
  naryLimitGap: number;
  /** `LowerLimitGapMin` as an em fraction. */
  limitGap: number;
  /** `StackGapMin` as an em fraction. */
  stackGap: number;
  /** Gap between matrix columns as an em fraction. */
  columnGap: number;
  /** Scale applied to a display-style n-ary operator (`size * 1.5` fallback). */
  displayOperatorScale: number;
  /** Height of one assembly extender piece as an em fraction. */
  assemblyStep: number;
  /** `RadicalVerticalGap` as an em fraction. */
  radicalGap: number;
}

export const DEFAULT_MATH_CONSTANTS: MathConstants = {
  scriptScale: 0.7,
  scriptScriptScale: 0.5,
  radicalDegreeRaise: 0.6,
  fractionBarThickness: 0.05,
  fractionGap: 0.4,
  numeratorShift: 0.39,
  denominatorShift: 0.34,
  axisHeight: 0.25,
  delimiterGap: 0.08,
  accentGap: 0.15,
  accentBaseHeight: 0.45,
  naryLimitGap: 0.1,
  limitGap: 0.1,
  stackGap: 0.12,
  columnGap: 0.45,
  displayOperatorScale: 1.5,
  assemblyStep: 0.62,
  radicalGap: 0.05,
};

export function resolveMathConstants(
  overrides?: Partial<MathConstants>,
): MathConstants {
  return overrides
    ? { ...DEFAULT_MATH_CONSTANTS, ...overrides }
    : DEFAULT_MATH_CONSTANTS;
}
