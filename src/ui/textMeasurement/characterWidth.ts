import { resolveTextStyleForChar, type EditorTextStyle } from "@/core/model.js";
import { getFontMetricsProvider } from "@/text/fonts/FontMetricsProvider.js";
import { PX_PER_POINT } from "./constants.js";
import {
  buildCanvasFont,
  getMeasuredFontSize,
  getRenderedMeasureChar,
  measureCanvasTextWidth,
} from "./fontMetrics.js";
import { isRemoteWebFontActive } from "@/text/fonts/remoteWebFonts.js";

const TAB_SIZE = 4;

const textMeasureCache = new Map<string, number>();

/**
 * Clears the per-character width cache. Call this after font metrics become
 * available asynchronously (browser preload), so cached heuristic widths are
 * recomputed from the real TrueType metrics.
 */
export function clearTextMeasureCache(): void {
  textMeasureCache.clear();
  kerningCache.clear();
}

/**
 * Last-ditch advance-width heuristic, used only when no bundled metric face can
 * supply a glyph (e.g. an unbundled family whose CJK/emoji/symbol glyphs even
 * the Roboto fallback lacks). The Calibri/Arial/Times corpus never reaches this
 * path — those go through real TrueType metrics in {@link measureBaseCharacterWidth}.
 */
function measureFallbackCharacterWidth(char: string, fontSize: number): number {
  if (char === " ") {
    return fontSize * 0.35;
  }
  if (char === "\t") {
    return fontSize * 0.35 * TAB_SIZE;
  }
  if (".,;:!'`|ilI".includes(char)) {
    return fontSize * 0.3;
  }
  if ("mwMW@#%&".includes(char)) {
    return fontSize * 0.92;
  }
  if ("0123456789".includes(char)) {
    return fontSize * 0.6;
  }
  if (/[A-Z]/.test(char)) {
    return fontSize * 0.72;
  }
  if (/[a-z]/.test(char)) {
    return fontSize * 0.62;
  }
  // Intentionally matches any non-Latin-1 character (control range included).
  // eslint-disable-next-line no-control-regex
  if (/[^\u0000-\u00ff]/.test(char)) {
    return fontSize;
  }
  return fontSize * 0.66;
}

/**
 * Resolves the raw advance width (px) of a single rendered character from the
 * bundled TrueType metrics, falling back to the heuristic only when no metric
 * face can supply the glyph.
 */
function measureBaseCharacterWidth(
  renderedChar: string,
  styles: EditorTextStyle | undefined,
  fontSize: number,
  canvasFont: string,
): number {
  const provider = getFontMetricsProvider();
  const bold = Boolean(styles?.bold);
  const italic = Boolean(styles?.italic);
  const fontFamily = styles?.fontFamily ?? "Calibri";

  if (isRemoteWebFontActive(fontFamily)) {
    const text = renderedChar === "\t" ? " ".repeat(TAB_SIZE) : renderedChar;
    const measured = measureCanvasTextWidth(text, canvasFont);
    if (measured !== null) return measured;
  }

  if (renderedChar === "\t") {
    // A tab renders as TAB_SIZE spaces; measure one space and scale.
    const space = provider.getAdvanceWidthPx(
      fontFamily,
      bold,
      italic,
      0x20,
      fontSize,
    );
    return space !== null
      ? space * TAB_SIZE
      : measureFallbackCharacterWidth("\t", fontSize);
  }

  const codePoint = renderedChar.codePointAt(0);
  if (codePoint !== undefined) {
    const advance = provider.getAdvanceWidthPx(
      fontFamily,
      bold,
      italic,
      codePoint,
      fontSize,
    );
    if (advance !== null) {
      return advance;
    }
  }

  return measureFallbackCharacterWidth(renderedChar, fontSize);
}

export function measureCharacterWidth(
  char: string,
  styles: EditorTextStyle | undefined,
  fallbackFontSize: number,
): number {
  if (char === "\n") {
    return 0;
  }

  const charStyles = resolveTextStyleForChar(styles, char);
  const fontSize = getMeasuredFontSize(charStyles, fallbackFontSize, char);
  const font = buildCanvasFont(charStyles, fallbackFontSize, char);
  const renderedChar = getRenderedMeasureChar(char, charStyles);
  const scale =
    charStyles?.characterScale && charStyles.characterScale > 0
      ? charStyles.characterScale / 100
      : 1;
  const spacing = (charStyles?.characterSpacing ?? 0) * PX_PER_POINT;
  const cacheKey = `${font}|${renderedChar}|${scale}|${spacing}`;
  const cached = textMeasureCache.get(cacheKey);
  if (cached !== undefined) {
    return cached;
  }

  let width = measureBaseCharacterWidth(
    renderedChar,
    charStyles,
    fontSize,
    font,
  );
  width = Math.max(0, width * scale + spacing);
  textMeasureCache.set(cacheKey, width);
  return width;
}

/**
 * Whether Word's "Kerning for fonts" (`w:kern`, stored in pt as
 * `kerningThreshold`) applies to a run: only when its size meets the threshold.
 */
export function isKerningActive(
  styles: EditorTextStyle | undefined,
  fallbackFontSize: number,
): boolean {
  const threshold = styles?.kerningThreshold;
  // `w:kern="0"` turns kerning off, as in Word.
  if (
    threshold === undefined ||
    threshold === null ||
    !Number.isFinite(threshold) ||
    threshold <= 0
  ) {
    return false;
  }
  const fontSize = styles?.fontSize ?? fallbackFontSize;
  return fontSize / PX_PER_POINT >= threshold;
}

const kerningCache = new Map<string, number>();

/**
 * Pair-kerning adjustment (px, negative tightens) to add to the advance of
 * `char` when `nextChar` follows it in the same run, matching Word, which kerns
 * a run only when its size meets `w:kern`. Returns 0 when kerning is off, for
 * small caps (mixed sizes) and for remote web fonts (measured by the canvas).
 */
export function measureKerningAdjustment(
  char: string,
  nextChar: string,
  styles: EditorTextStyle | undefined,
  fallbackFontSize: number,
): number {
  const charStyles = resolveTextStyleForChar(styles, char);
  if (!isKerningActive(charStyles, fallbackFontSize) || charStyles?.smallCaps) {
    return 0;
  }
  const fontFamily = charStyles?.fontFamily ?? "Calibri";
  if (isRemoteWebFontActive(fontFamily)) return 0;
  const left = getRenderedMeasureChar(char, charStyles).codePointAt(0);
  const right = getRenderedMeasureChar(nextChar, charStyles).codePointAt(0);
  if (left === undefined || right === undefined) return 0;
  const fontSize = charStyles?.fontSize ?? fallbackFontSize;
  const bold = Boolean(charStyles?.bold);
  const italic = Boolean(charStyles?.italic);
  const scale =
    charStyles?.characterScale && charStyles.characterScale > 0
      ? charStyles.characterScale / 100
      : 1;
  const cacheKey = `${fontFamily}|${bold}|${italic}|${fontSize}|${scale}|${left}|${right}`;
  const cached = kerningCache.get(cacheKey);
  if (cached !== undefined) return cached;
  const adjustment =
    getFontMetricsProvider().getKerningAdjustmentPx(
      fontFamily,
      bold,
      italic,
      left,
      right,
      fontSize,
    ) * scale;
  kerningCache.set(cacheKey, adjustment);
  return adjustment;
}
