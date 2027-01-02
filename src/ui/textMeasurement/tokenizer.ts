import type {
  EditorLayoutFragment,
  EditorMathSettings,
  EditorNamedStyle,
  EditorParagraphNode,
  EditorParagraphStyle,
  EditorTextRun,
} from "@/core/model.js";
import {
  getRunImage,
  getRunTextBox,
  getRunHorizontalRule,
  getRunSignatureLine,
  getRunNativeChart,
  getRunNativeSmartArt,
  getRunMath,
  getRunOpaque,
  getRunRuby,
  resolveEffectiveParagraphStyle,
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
import { applyScriptSpacing, canBreakBetween } from "./scriptSpacing.js";
import { rubySpanAtOffset } from "./rubySpanStyles.js";

export function buildParagraphFragments(
  paragraph: EditorParagraphNode,
): EditorLayoutFragment[] {
  let paragraphOffset = 0;
  return paragraph.runs.map((run): EditorLayoutFragment => {
    let runOffset = 0;
    const chars = Array.from(run.text).map(
      (
        char,
        index,
      ): { char: string; paragraphOffset: number; runOffset: number } => {
        void index;
        const offset = runOffset;
        runOffset += char.length;
        return {
          char,
          paragraphOffset: paragraphOffset + offset,
          runOffset: offset,
        };
      },
    );
    const runImage = getRunImage(run);
    const runTextBox = getRunTextBox(run);
    const runHorizontalRule = getRunHorizontalRule(run);
    const runSignatureLine = getRunSignatureLine(run);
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
      horizontalRule: runHorizontalRule ? { ...runHorizontalRule } : undefined,
      signatureLine: runSignatureLine ? { ...runSignatureLine } : undefined,
      nativeChart: runNativeChart ? { ...runNativeChart } : undefined,
      nativeSmartArt: getRunNativeSmartArt(run),
      math: getRunMath(run),
      opaque: getRunOpaque(run),
      ruby: getRunRuby(run),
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
  paragraphStyle = resolveEffectiveParagraphStyle(paragraph.style, styles),
  mathOptions: { mathSettings?: EditorMathSettings; maxWidth?: number } = {},
): MeasuredChar[] {
  const measured: MeasuredChar[] = [];
  const rubyGroups = new Map<string, MeasuredChar[]>();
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
    let previousText: MeasuredChar | null = null;
    let previousSpan: object | undefined;

    for (const char of fragment.chars) {
      const span =
        fragment.ruby?.baseRuns &&
        rubySpanAtOffset(fragment.ruby.baseRuns, char.runOffset);
      const charStyles = span
        ? resolveEffectiveTextStyleForParagraph(
            span.styles,
            paragraph.style?.styleId,
            styles,
          )
        : effectiveStyles;
      let width: number;
      let objectHeight: number | undefined;
      let isText = false;

      if (char.char === "\uFFFC" && fragment.opaque) {
        width = fragment.floatingChart ? 0 : fragment.opaque.width;
        objectHeight = fragment.floatingChart
          ? undefined
          : fragment.opaque.height;
      } else if (char.char === "\uFFFC" && fragment.image) {
        if (fragment.image.hidden) {
          width = 0;
          objectHeight = 0;
        } else {
          width = fragment.image.floating ? 0 : fragment.image.width;
          objectHeight = fragment.image.floating
            ? undefined
            : fragment.image.height;
        }
      } else if (char.char === "\uFFFC" && fragment.textBox) {
        if (fragment.textBox.hidden) {
          width = 0;
          objectHeight = 0;
        } else {
          width = fragment.textBox.floating ? 0 : fragment.textBox.width;
          objectHeight = fragment.textBox.floating
            ? undefined
            : fragment.textBox.height;
        }
      } else if (char.char === "\uFFFC" && fragment.horizontalRule) {
        const rule = fragment.horizontalRule;
        width = rule.widthPercent > 0 ? 1 : Math.max(1, rule.width);
        objectHeight = Math.max(1, rule.height);
      } else if (char.char === "\uFFFC" && fragment.signatureLine) {
        const line = fragment.signatureLine;
        if (line.floating) {
          width = 0;
          objectHeight = undefined;
        } else {
          width = Math.max(1, line.width);
          objectHeight = Math.max(1, line.height);
        }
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
        const metrics = measureMathExpression(
          fragment.math,
          fontSize,
          mathOptions,
        );
        width = Math.max(fontSize, metrics.width);
        objectHeight = metrics.height;
      } else {
        width = measureCharacterWidth(char.char, charStyles, fallbackFontSize);
        isText = char.char !== "\n" && char.char !== "\t";
      }

      const entry: MeasuredChar = {
        char: char.char,
        offset: char.paragraphOffset,
        width,
        ...(objectHeight !== undefined ? { objectHeight } : {}),
        ...(fragment.math ? { isMath: true } : {}),
        ...(fragment.ruby ? { rubyGroup: fragment.runId } : {}),
        ...(objectHeight === undefined ? { style: charStyles } : {}),
      };
      if (
        isKerningActive(charStyles, fallbackFontSize) &&
        isText &&
        previousText &&
        previousSpan === span
      ) {
        previousText.width = Math.max(
          0,
          previousText.width +
            measureKerningAdjustment(
              previousText.char,
              char.char,
              charStyles,
              fallbackFontSize,
            ),
        );
      }
      previousText = isText ? entry : null;
      previousSpan = span;
      measured.push(entry);
      if (fragment.ruby) {
        const group = rubyGroups.get(fragment.runId) ?? [];
        group.push(entry);
        rubyGroups.set(fragment.runId, group);
      }
    }
  }

  applyScriptSpacing(measured, paragraphStyle, styles);
  for (const fragment of fragments) {
    if (fragment.ruby) {
      const group = rubyGroups.get(fragment.runId) ?? [];
      if (!group.length) continue;
      const effectiveStyles = resolveEffectiveTextStyleForParagraph(
        runsById.get(fragment.runId)?.styles,
        paragraph.style?.styleId,
        styles,
      );
      const rubyStyle = {
        ...effectiveStyles,
        ...fragment.ruby.styles,
        fontSize: (fragment.ruby.size * 4) / 3,
      };
      const readingWidth = (
        fragment.ruby.readingRuns ?? [
          { text: fragment.ruby.ruby, styles: fragment.ruby.styles },
        ]
      ).reduce(
        (sum, span) =>
          sum +
          Array.from(span.text).reduce(
            (width, char) =>
              width +
              measureCharacterWidth(
                char,
                {
                  ...(fragment.ruby?.readingRuns
                    ? resolveEffectiveTextStyleForParagraph(
                        span.styles,
                        paragraph.style?.styleId,
                        styles,
                      )
                    : { ...effectiveStyles, ...span.styles }),
                  fontSize: rubyStyle.fontSize,
                },
                fallbackFontSize,
              ),
            0,
          ),
        0,
      );
      const baseWidth = group.reduce((sum, char) => sum + char.width, 0);
      const extra = Math.max(0, readingWidth - baseWidth);
      if (extra) {
        group[0]!.glyphOffset = (group[0]!.glyphOffset ?? 0) + extra / 2;
        group[0]!.width += extra / 2;
        group[group.length - 1]!.width += extra / 2;
      }
      group[0]!.objectHeight = Math.max(
        0,
        ((fragment.ruby.raise +
          fragment.ruby.size +
          fragment.ruby.baseSize * 0.2) *
          4) /
          3,
      );
    }
  }

  return measured;
}

export function tokenizeMeasuredChars(
  chars: MeasuredChar[],
  style: EditorParagraphStyle,
): MeasuredToken[] {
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
    if (char.rubyGroup) {
      if (currentKind && current.at(-1)?.rubyGroup !== char.rubyGroup) flush();
      currentKind = "text";
      current.push(char);
      continue;
    }
    if (current.at(-1)?.rubyGroup) flush();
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
    if (
      currentKind &&
      (currentKind !== nextKind ||
        (currentKind === "text" &&
          canBreakBetween(current.at(-1)!.char, char.char, style)))
    ) {
      flush();
    }
    currentKind = nextKind;
    current.push(char);
  }

  flush();
  return tokens;
}
