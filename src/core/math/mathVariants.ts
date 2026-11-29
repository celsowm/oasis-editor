/**
 * Unicode mathematical alphanumeric variants.
 *
 * OMML run properties (`m:sty`, `m:b`, `m:i`) map to these variants.  Mapping
 * to the Mathematical Alphanumeric Symbols block keeps layout and both
 * backends simple: a variant glyph is an ordinary (single code point) string.
 */
import type { EditorMathStyle } from "@/core/model.js";

export type MathVariant =
  | "normal"
  | "bold"
  | "italic"
  | "boldItalic"
  | "script"
  | "fraktur"
  | "doubleStruck"
  | "sansSerif"
  | "monospace";

interface VariantRanges {
  capital: number;
  small: number;
  digit?: number;
  exceptions?: Record<string, number>;
}

const RANGES: Record<Exclude<MathVariant, "normal">, VariantRanges> = {
  bold: { capital: 0x1d400, small: 0x1d41a, digit: 0x1d7ce },
  italic: {
    capital: 0x1d434,
    small: 0x1d44e,
    exceptions: { h: 0x210e },
  },
  boldItalic: { capital: 0x1d468, small: 0x1d482 },
  script: {
    capital: 0x1d49c,
    small: 0x1d4b6,
    exceptions: {
      B: 0x212c,
      E: 0x2130,
      F: 0x2131,
      H: 0x210b,
      I: 0x2110,
      L: 0x2112,
      M: 0x2133,
      R: 0x211b,
      e: 0x212f,
      g: 0x210a,
      o: 0x2134,
    },
  },
  fraktur: {
    capital: 0x1d504,
    small: 0x1d51e,
    exceptions: {
      C: 0x212d,
      H: 0x210c,
      I: 0x2111,
      R: 0x211c,
      Z: 0x2128,
    },
  },
  doubleStruck: {
    capital: 0x1d538,
    small: 0x1d552,
    digit: 0x1d7d8,
    exceptions: {
      B: 0x2102,
      D: 0x2146,
      P: 0x2119,
      Q: 0x211a,
      R: 0x211d,
      Z: 0x2124,
    },
  },
  sansSerif: { capital: 0x1d5a0, small: 0x1d5ba, digit: 0x1d7e2 },
  monospace: { capital: 0x1d670, small: 0x1d68a, digit: 0x1d7ec },
};

export function variantForStyle(style?: EditorMathStyle): MathVariant {
  if (!style || style.normalText) return "normal";
  switch (style.script) {
    case "script":
      return "script";
    case "fraktur":
      return "fraktur";
    case "doubleStruck":
      return "doubleStruck";
    case "roman":
    case undefined:
      return "normal";
  }
  return "normal";
}

export function mathVariantCodePoint(
  char: string,
  variant: MathVariant,
): string | undefined {
  if (variant === "normal" || char.length !== 1) return undefined;
  const ranges = RANGES[variant];
  const exception = ranges.exceptions?.[char];
  if (exception !== undefined) return String.fromCodePoint(exception);
  const code = char.codePointAt(0)!;
  if (code >= 0x41 && code <= 0x5a) {
    return String.fromCodePoint(ranges.capital + code - 0x41);
  }
  if (code >= 0x61 && code <= 0x7a) {
    return String.fromCodePoint(ranges.small + code - 0x61);
  }
  if (ranges.digit !== undefined && code >= 0x30 && code <= 0x39) {
    return String.fromCodePoint(ranges.digit + code - 0x30);
  }
  return undefined;
}

export function applyMathVariant(text: string, variant: MathVariant): string {
  if (variant === "normal") return text;
  let result = "";
  for (const char of text) {
    result += mathVariantCodePoint(char, variant) ?? char;
  }
  return result;
}
