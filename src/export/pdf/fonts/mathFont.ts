/**
 * Font-driven layout options for the PDF math backend. The bundled STIX Two
 * Math tables are OFL licensed and provide real MATH constants, italic
 * corrections, top-accent attachments and glyph variants. Glyph outlines are
 * intentionally NOT embedded (the face is CFF while our PDF subsetter is
 * TrueType-only), so backends keep painting text while geometry comes from the
 * font. Fail-closed: if either table is malformed the caller gets `undefined`
 * and MathLayout falls back to deterministic constants.
 */
import { parseUnicodeCmap } from "@/core/math/cmap.js";
import { parseMathTable, type MathTable } from "@/core/math/mathTable.js";
import type { MathLayoutOptions } from "@/core/math/mathLayout.js";
import {
  readMathFontTable,
  STIX_TWO_MATH_UNITS_PER_EM,
} from "./officeFontAssets.js";

export interface MathFontLayoutOptions {
  mathTable: MathTable;
  glyphIdForChar: (char: string) => number | undefined;
  charForGlyphId: (glyphId: number) => string | undefined;
}

let cached: MathFontLayoutOptions | null | undefined;

/** Returns bundled font math options, or `undefined` when unavailable. */
export function loadMathFontLayoutOptions(): MathFontLayoutOptions | undefined {
  if (cached !== undefined) return cached ?? undefined;
  const mathBytes = readMathFontTable("STIXTwoMath-MATH.bin");
  const cmapBytes = readMathFontTable("STIXTwoMath-cmap.bin");
  const mathTable = mathBytes
    ? parseMathTable(mathBytes, STIX_TWO_MATH_UNITS_PER_EM)
    : undefined;
  const cmap = cmapBytes ? parseUnicodeCmap(cmapBytes) : undefined;
  const reverse = new Map<number, number>();
  for (const [codePoint, glyphId] of cmap ?? []) {
    if (!reverse.has(glyphId)) reverse.set(glyphId, codePoint);
  }
  cached =
    mathTable && cmap
      ? {
          mathTable,
          glyphIdForChar: (char): number | undefined => {
            const codePoint = [...char][0]?.codePointAt(0);
            return codePoint === undefined ? undefined : cmap.get(codePoint);
          },
          charForGlyphId: (glyphId): string | undefined => {
            const codePoint = reverse.get(glyphId);
            return codePoint === undefined
              ? undefined
              : String.fromCodePoint(codePoint);
          },
        }
      : null;
  return cached ?? undefined;
}

/** Applied by `drawMathExpressionToPdf` so geometry uses the real font. */
export function mathFontLayoutDefaults(): Pick<
  MathLayoutOptions,
  "mathTable" | "glyphIdForChar" | "charForGlyphId"
> {
  return loadMathFontLayoutOptions() ?? {};
}
