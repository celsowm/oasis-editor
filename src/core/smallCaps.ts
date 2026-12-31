import { symbolChar } from "./model/symbolFonts.js";

/** True when Word small-caps formatting must uppercase and reduce this glyph. */
/** Whether a run's vanish/specVanish text is hidden in print-layout output.
 * `w:webHidden` is intentionally visible in print layout and PDF; it only
 * hides in web/HTML output. */
export function isHiddenTextSuppressed(
  styles: { hidden?: boolean; specVanish?: boolean } | undefined,
  showHiddenText = false,
): boolean {
  return Boolean(styles?.hidden || styles?.specVanish) && !showHiddenText;
}

export function isLowercaseSmallCapsChar(char: string): boolean {
  return char.toUpperCase() !== char;
}

/** Applies the display-only casing used by w:caps and w:smallCaps, plus
 * deterministic symbol-font Unicode mapping for layout/painting/PDF. */
export function resolveRenderedTextChar(
  char: string,
  styles:
    | {
        allCaps?: boolean;
        smallCaps?: boolean;
        fontFamily?: string | null;
      }
    | undefined,
): string {
  const mapped = styles?.fontFamily
    ? (symbolChar(styles.fontFamily, char) ?? char)
    : char;
  return styles?.allCaps || styles?.smallCaps ? mapped.toUpperCase() : mapped;
}
