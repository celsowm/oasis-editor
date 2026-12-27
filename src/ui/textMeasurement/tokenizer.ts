import type {
  EditorLayoutFragment,
  EditorNamedStyle,
  EditorParagraphNode,
  EditorTextRun,
} from "@/core/model.js";
import {
  getRunImage,
  getRunTextBox,
  getRunNativeChart,
  getRunNativeSmartArt,
  getRunMath,
  getRunOpaque,
  resolveEffectiveTextStyleForParagraph,
} from "@/core/model.js";
import { DEFAULT_FONT_SIZE } from "./constants.js";
import {
  isKerningActive,
  measureCharacterWidth,
  measureKerningAdjustment,
} from "./characterWidth.js";
import type { MeasuredChar, MeasuredToken } from "./types.js";
import { measureMathExpression } from "@/ui/math/mathPainter.js";
import { COLUMN_BREAK_MARKER } from "@/core/units.js";

export function buildParagraphFragments(
  paragraph: EditorParagraphNode,
): EditorLayoutFragment[] {
  let paragraphOffset = 0;
  return paragraph.runs.map((run): EditorLayoutFragment => {
    const chars = Array.from(run.text).map(
      (
        char,
        index,
      ): { char: string; paragraphOffset: number; runOffset: number } => ({
        char,
        paragraphOffset: paragraphOffset + index,
        runOffset: index,
      }),
    );
    const runImage = getRunImage(run);
    const runTextBox = getRunTextBox(run);
    const runNativeChart = getRunNativeChart(run);
    const fragment: EditorLayoutFragment = {
      paragraphId: paragraph.id,
      runId: run.id,
      startOffset: paragraphOffset,
      endOffset: paragraphOffset + run.text.length,
      text: run.text,
      styles: run.styles ? { ...run.styles } : undefined,
      image: runImage ? { ...runImage } : undefined,
      textBox: runTextBox ? { ...runTextBox } : undefined,
      nativeChart: runNativeChart ? { ...runNativeChart } : undefined,
      nativeSmartArt: getRunNativeSmartArt(run),
      math: getRunMath(run),
      opaque: getRunOpaque(run),
      revision: run.revision ? { ...run.revision } : undefined,
      chars,
    };
    paragraphOffset += run.text.length;
    return fragment;
  });
}

export function buildMeasuredChars(
  paragraph: EditorParagraphNode,
  fragments: EditorLayoutFragment[],
  styles: Record<string, EditorNamedStyle> | undefined,
): MeasuredChar[] {
  const measured: MeasuredChar[] = [];
  const runsById = new Map(
    paragraph.runs.map(
      (run): readonly [string, EditorTextRun] => [run.id, run] as const,
    ),
  );
  const fallbackFontSize = Math.max(
    DEFAULT_FONT_SIZE,
    ...paragraph.runs.map(
      (run): number =>
        resolveEffectiveTextStyleForParagraph(
          run.styles,
          paragraph.style?.styleId,
          styles,
        ).fontSize ?? DEFAULT_FONT_SIZE,
    ),
  );

  for (const fragment of fragments) {
    const run = runsById.get(fragment.runId);
    const effectiveStyles = resolveEffectiveTextStyleForParagraph(
      run?.styles,
      paragraph.style?.styleId,
      styles,
    );

    // Word kerns adjacent glyphs of a run when its size meets `w:kern`; the
    // pair adjustment goes on the left glyph's advance.
    const kern = isKerningActive(effectiveStyles, fallbackFontSize);
    let previousText: MeasuredChar | null = null;

    for (const char of fragment.chars) {
      let width: number;
      let objectHeight: number | undefined;
      let isText = false;

      if (char.char === "\uFFFC" && fragment.opaque) {
        width = fragment.floatingChart ? 0 : fragment.opaque.width;
        objectHeight = fragment.floatingChart
          ? undefined
          : fragment.opaque.height;
      } else if (char.char === "\uFFFC" && fragment.image) {
        width = fragment.image.floating ? 0 : fragment.image.width;
        objectHeight = fragment.image.floating
          ? undefined
          : fragment.image.height;
      } else if (char.char === "\uFFFC" && fragment.textBox) {
        width = fragment.textBox.floating ? 0 : fragment.textBox.width;
        objectHeight = fragment.textBox.floating
          ? undefined
          : fragment.textBox.height;
      } else if (char.char === "\uFFFC" && fragment.nativeChart) {
        width = fragment.floatingChart ? 0 : fragment.nativeChart.width;
        objectHeight = fragment.floatingChart
          ? undefined
          : fragment.nativeChart.height;
      } else if (char.char === "\uFFFC" && fragment.nativeSmartArt) {
        width = fragment.nativeSmartArt.width;
        objectHeight = fragment.nativeSmartArt.height;
      } else if (char.char === "\uFFFC" && fragment.math) {
        const fontSize = effectiveStyles.fontSize ?? fallbackFontSize;
        const metrics = measureMathExpression(fragment.math, fontSize);
        width = Math.max(fontSize, metrics.width);
        objectHeight = metrics.height;
      } else {
        width = measureCharacterWidth(
          char.char,
          effectiveStyles,
          fallbackFontSize,
        );
        isText = char.char !== "\n" && char.char !== "\t";
      }

      const entry: MeasuredChar = {
        char: char.char,
        offset: char.paragraphOffset,
        width,
        ...(objectHeight !== undefined ? { objectHeight } : {}),
        ...(fragment.math ? { isMath: true } : {}),
        ...(objectHeight === undefined ? { style: effectiveStyles } : {}),
      };
      if (kern && isText && previousText) {
        previousText.width = Math.max(
          0,
          previousText.width +
            measureKerningAdjustment(
              previousText.char,
              char.char,
              effectiveStyles,
              fallbackFontSize,
            ),
        );
      }
      previousText = isText ? entry : null;
      measured.push(entry);
    }
  }

  return measured;
}

export function tokenizeMeasuredChars(chars: MeasuredChar[]): MeasuredToken[] {
  const tokens: MeasuredToken[] = [];
  let current: MeasuredChar[] = [];
  let currentKind: MeasuredToken["kind"] | null = null;

  const flush = (): void => {
    if (current.length === 0 || !currentKind) {
      return;
    }

    tokens.push({
      kind: currentKind,
      chars: current,
      width: current.reduce((sum, char): number => sum + char.width, 0),
    });
    current = [];
    currentKind = null;
  };

  for (const char of chars) {
    if (char.char === "\n" || char.char === COLUMN_BREAK_MARKER) {
      flush();
      tokens.push({ kind: "newline", chars: [char], width: 0 });
      continue;
    }

    if (char.char === "\t") {
      flush();
      tokens.push({ kind: "whitespace", chars: [char], width: char.width });
      continue;
    }
    const nextKind: MeasuredToken["kind"] = /\s/.test(char.char)
      ? "whitespace"
      : "text";
    if (currentKind && currentKind !== nextKind) {
      flush();
    }
    currentKind = nextKind;
    current.push(char);
  }

  flush();
  return tokens;
}
