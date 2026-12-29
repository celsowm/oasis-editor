import {
  TWIPS_PER_INCH,
  PX_PER_INCH,
  EMU_PER_PT,
  OOXML_PERCENT_DENOMINATOR,
  OOXML_ROTATION_UNITS,
} from "@/core/units.js";
import { roundTo } from "@/utils/round.js";
export {
  TWIPS_PER_INCH,
  PX_PER_INCH,
  EMU_PER_PT,
  OOXML_PERCENT_DENOMINATOR,
  OOXML_ROTATION_UNITS,
};
export const PAGE_BREAK_MARKER = "\f";
export { COLUMN_BREAK_MARKER } from "@/core/units.js";
export const DOCX_IMPLICIT_SINGLE_LINE_HEIGHT = 1.1;

export function twipsToPx(
  value: string | null | undefined,
  fallback: number,
): number {
  const parsed = value ? Number(value) : Number.NaN;
  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  return Math.round((parsed / TWIPS_PER_INCH) * PX_PER_INCH);
}

/**
 * Like {@link twipsToPx} without rounding to whole pixels (kept to 0.0001 px).
 * Page margins use it: Word places text at the exact twip, so 1701 twips (3 cm)
 * is 113.4 px, not 113 — the rounded value moved text and widened the line.
 */
export function twipsToExactPx(
  value: string | null | undefined,
  fallback: number,
): number {
  const parsed = value ? Number(value) : Number.NaN;
  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  return roundTo((parsed / TWIPS_PER_INCH) * PX_PER_INCH, 4);
}

export function twipsToPoints(
  value: string | null | undefined,
): number | undefined {
  const parsed = value ? Number(value) : Number.NaN;
  if (!Number.isFinite(parsed)) {
    return undefined;
  }

  return roundTo(parsed / 20, 4);
}

export function halfPointsToPx(
  value: string | null | undefined,
): number | null {
  const parsed = value ? Number(value) : Number.NaN;
  if (!Number.isFinite(parsed)) {
    return null;
  }

  return roundTo((parsed / 2 / 72) * PX_PER_INCH, 4);
}

export function normalizeImportedFontFamily(
  value: string | null | undefined,
  embeddedFontAliases?: ReadonlyMap<string, string>,
): string | undefined {
  const family = value?.trim();
  if (!family) {
    return undefined;
  }
  const quoted = /[\s,]/.test(family)
    ? `"${family.replace(/"/g, '\\"')}"`
    : family;
  const alias = embeddedFontAliases?.get(family.toLowerCase());
  const fallback = alias
    ? `${alias}, sans-serif`
    : /times/i.test(family)
      ? "serif"
      : /^courier(?: new)?$/i.test(family)
        ? "monospace"
        : "sans-serif";
  return `${quoted}, ${fallback}`;
}

export function normalizeImportedHexColor(
  value: string | null | undefined,
): string | undefined {
  const color = value?.trim();
  if (!color || color === "auto" || color === "none") {
    return undefined;
  }
  return color.startsWith("#") ? color : `#${color.toUpperCase()}`;
}
