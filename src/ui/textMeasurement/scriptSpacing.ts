import type { EditorNamedStyle, EditorParagraphStyle } from "@/core/model.js";
import { getCharacterGrid } from "@/core/geometry/indentation.js";
import { getFontMetricsProvider } from "@/text/fonts/FontMetricsProvider.js";
import { DEFAULT_FONT_SIZE } from "./constants.js";
import type { MeasuredChar } from "./types.js";

const eastAsianText =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Bopomofo}]/u;
const eastAsianCell =
  /[\p{Script=Hangul}\u3000-\u303f\uff01-\uff60\uffe0-\uffe6]/u;
const latin = /\p{Script=Latin}/u;
const cannotStartLine =
  /^[、。，．・：；？！〉》」』】〕〗〙〛〞〟）］｝｠｡｣､･％￠ー々ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ]$/u;
const cannotEndLine = /^[〈《「『【〔〖〘〚〝（［｛｟｢＄￡￥]$/u;

export function canBreakBetween(
  left: string,
  right: string,
  style: EditorParagraphStyle,
): boolean {
  if (
    style.wordWrap !== false &&
    left.charCodeAt(0) < 128 &&
    right.charCodeAt(0) < 128
  )
    return false;
  if (/\p{Mark}/u.test(right) || right === "\u200d" || left === "\u200d")
    return false;
  if (
    style.kinsoku !== false &&
    (cannotEndLine.test(left) || cannotStartLine.test(right))
  )
    return false;
  if (
    eastAsianText.test(left) ||
    eastAsianText.test(right) ||
    eastAsianCell.test(left) ||
    eastAsianCell.test(right)
  )
    return true;
  return (
    style.wordWrap === false &&
    /[\p{L}\p{Nd}]/u.test(left) &&
    /[\p{L}\p{Nd}]/u.test(right)
  );
}

function needsSpacing(char: string, style: EditorParagraphStyle): boolean {
  return (
    (style.autoSpaceDE !== false && latin.test(char)) ||
    (style.autoSpaceDN !== false && /[0-9]/.test(char))
  );
}

/** Adjust advances after kerning, across run boundaries, without adding text offsets. */
export function applyScriptSpacing(
  chars: MeasuredChar[],
  style: EditorParagraphStyle,
  styles: Record<string, EditorNamedStyle> | undefined,
): void {
  const grid = getCharacterGrid(style, styles);
  const spacing = style.autoSpaceDE !== false || style.autoSpaceDN !== false;
  if (!grid && !spacing) return;
  if (!grid && !chars.some((entry) => entry.char.charCodeAt(0) >= 0x2e80))
    return;
  const fonts = getFontMetricsProvider();
  let previous: MeasuredChar | undefined;
  let previousAsian = false;
  for (const current of chars) {
    const asian = eastAsianText.test(current.char);
    if (
      grid &&
      current.style?.snapToGrid !== false &&
      current.width > 0 &&
      current.char !== "\uFFFC" &&
      current.char !== "\t"
    ) {
      const wide = asian || eastAsianCell.test(current.char);
      if (
        wide ||
        (style.lineGridType === "snapToChars" && !/\s/u.test(current.char))
      ) {
        const size = current.style?.fontSize ?? grid.em;
        const cells = wide
          ? Math.round(size / grid.em)
          : Math.ceil(current.width / grid.pitch - 0.01);
        const advance = Math.max(1, Math.min(64, cells)) * grid.pitch;
        current.glyphOffset = (advance - current.width) / 2;
        current.width = advance;
      }
    }
    if (
      previous &&
      spacing &&
      previousAsian !== asian &&
      needsSpacing(asian ? previous.char : current.char, style)
    ) {
      const run = previous.style;
      const size = run?.fontSize ?? DEFAULT_FONT_SIZE;
      const ratio = previousAsian
        ? 0.5
        : (fonts.getAverageWidthRatio?.(
            run?.fontFamily,
            !!run?.bold,
            !!run?.italic,
          ) ?? 0.5);
      previous.scriptGap = (size * ratio) / 2;
      previous.width += previous.scriptGap;
    }
    previous = current;
    previousAsian = asian;
  }
}
