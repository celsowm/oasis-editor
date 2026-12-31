/**
 * The single number-formatting service for list labels, page fields, note
 * markers and sequence fields.
 *
 * Formatters are pure and deterministic. Locale-dependent forms come from a
 * registry so a new language can be added without touching the engine. A token
 * without a registered formatter falls back to decimal while callers keep the
 * original OOXML token for export — preserving a format is not the same as
 * rendering it.
 */
import {
  isKnownNumberFormat,
  type NumberFormatToken,
} from "@/ooxml/word/numberFormat.js";

import { countingFormats, thaiCounting } from "./numberFormatCounting.js";
import { sequenceFormats } from "./numberFormatSequences.js";
import { enOrdinal, lookupFormatters } from "./numberFormatLocales.js";

export {
  registerNumberFormatLocale,
  type LocaleNumberFormatters,
} from "./numberFormatLocales.js";

const ROMAN_SYMBOLS: ReadonlyArray<[number, string]> = [
  [1000, "M"],
  [900, "CM"],
  [500, "D"],
  [400, "CD"],
  [100, "C"],
  [90, "XC"],
  [50, "L"],
  [40, "XL"],
  [10, "X"],
  [9, "IX"],
  [5, "V"],
  [4, "IV"],
  [1, "I"],
];

function toRoman(value: number): string {
  if (value <= 0 || value >= 4000) return String(value);
  let remaining = value;
  let result = "";
  for (const [amount, glyph] of ROMAN_SYMBOLS) {
    while (remaining >= amount) {
      result += glyph;
      remaining -= amount;
    }
  }
  return result;
}

function toAlpha(value: number): string {
  if (value <= 0) return String(value);
  let remaining = value;
  let result = "";
  while (remaining > 0) {
    result = String.fromCharCode(65 + ((remaining - 1) % 26)) + result;
    remaining = Math.floor((remaining - 1) / 26);
  }
  return result;
}

const FULL_WIDTH_DIGITS = "０１２３４５６７８９";

function enclosed(value: number, start: number, last: number): string {
  return value >= 1 && value <= last
    ? String.fromCodePoint(start + value - 1)
    : String(value);
}

function fullWidth(value: number): string {
  return String(value).replace(
    /\d/g,
    (digit) => FULL_WIDTH_DIGITS[Number(digit)]!,
  );
}

const formats: Record<
  NumberFormatToken,
  (value: number, locale?: string) => string
> = {
  ...sequenceFormats,
  ...countingFormats,
  none: () => "",
  bullet: () => "",
  decimal: String,
  decimalHalfWidth: String,
  decimalZero: (value) => String(value).padStart(2, "0"),
  decimalFullWidth: fullWidth,
  decimalFullWidth2: fullWidth,
  decimalEnclosedCircle: (value) => enclosed(value, 0x2460, 20),
  decimalEnclosedCircleChinese: (value) => enclosed(value, 0x3280, 10),
  decimalEnclosedFullstop: (value) => enclosed(value, 0x2488, 20),
  decimalEnclosedParen: (value) => enclosed(value, 0x2474, 20),
  ideographEnclosedCircle: (value) => enclosed(value, 0x3280, 10),
  hex: (value) =>
    value > 0 ? value.toString(16).toUpperCase() : String(value),
  lowerRoman: (value) => toRoman(value).toLowerCase(),
  upperRoman: toRoman,
  lowerLetter: (value) => toAlpha(value).toLowerCase(),
  upperLetter: toAlpha,
  ordinal: (value, locale) =>
    lookupFormatters(locale).ordinal?.(value) ?? enOrdinal(value),
  ordinalText: (value, locale) =>
    lookupFormatters(locale).ordinalText?.(value) ?? String(value),
  cardinalText: (value, locale) =>
    lookupFormatters(locale).cardinal?.(value) ?? String(value),
  chicago: (value, locale) =>
    lookupFormatters(locale).chicago?.(value) ?? String(value),
  custom: String,
  bahtText: (value) => `${thaiCounting(value)}บาทถ้วน`,
  dollarText: (value) => {
    const words = lookupFormatters("en-US").cardinal?.(value);
    const text = words ?? String(value);
    const capitalized = text.charAt(0).toUpperCase() + text.slice(1);
    return `${capitalized} Dollar${Math.abs(value) === 1 ? "" : "s"}`;
  },
};

/** Render one value under one ST_NumberFormat token. Never returns null. */
export function formatNumberValue(
  value: number,
  token: string | undefined,
  locale?: string,
): string {
  const numeric = Number.isFinite(value) ? Math.floor(value) : Number(value);
  if (!isKnownNumberFormat(token)) return String(numeric);
  if (!Number.isFinite(numeric) && token !== "none" && token !== "bullet") {
    return String(numeric);
  }
  return formats[token](numeric, locale);
}

const fieldSwitches = new Map<NumberFormatToken, string>([
  ["lowerRoman", "roman"],
  ["upperRoman", "ROMAN"],
  ["lowerLetter", "alphabetic"],
  ["upperLetter", "ALPHABETIC"],
  ["ordinal", "Ordinal"],
]);

/** `\*` field switch for a format token (absent means decimal). */
export function numberFormatToFieldSwitch(
  token: NumberFormatToken | undefined,
): string | undefined {
  return token && fieldSwitches.get(token);
}

/** Parse a `\*` switch, preserving the case-sensitive roman/alphabetic forms. */
export function fieldSwitchToNumberFormat(
  switchValue: string | undefined,
): NumberFormatToken | undefined {
  if (!switchValue) return undefined;
  if (switchValue.toUpperCase() === "ARABIC") return "decimal";
  for (const [token, fieldSwitch] of fieldSwitches) {
    if (fieldSwitch === switchValue) return token;
  }
  return undefined;
}
