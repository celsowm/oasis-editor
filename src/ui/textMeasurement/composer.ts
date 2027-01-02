import type {
  EditorLayoutLine,
  EditorNamedStyle,
  EditorParagraphNode,
  EditorTextStyle,
} from "@/core/model.js";
import {
  getRunHorizontalRule,
  getRunSignatureLine,
  getRunImage,
  getRunTextBox,
  resolveEffectiveParagraphStyle,
  resolveEffectiveTextStyleForParagraph,
} from "@/core/model.js";
import { PX_PER_POINT } from "@/core/units.js";
import { DEFAULT_FONT_SIZE, JUSTIFY_MAX_SPACE_SHRINK } from "./constants.js";
import type {
  MeasuredChar,
  MeasuredToken,
  TextMeasureOptions,
} from "./types.js";
import {
  buildMeasuredChars,
  buildParagraphFragments,
  tokenizeMeasuredChars,
} from "./tokenizer.js";
import { getLineStartInset } from "@/core/geometry/indentation.js";
import { resolveFontVerticalMetrics } from "./fontMetrics.js";
import {
  resolveLineFlowBox,
  type LineFlowBox,
} from "@/core/geometry/lineFlow.js";
import { resolveParagraphLineMetrics } from "./paragraphLineHeight.js";
import { prepareTabLayout } from "./tabStops.js";
import type { EditorResolvedTab } from "@/core/model.js";
import { commitLine } from "./layoutLine.js";
import { applyParagraphAlignment } from "./alignment.js";
import { measureCharacterWidth } from "./characterWidth.js";
import { isHangingPunctuation, isOpeningPunctuation } from "./scriptSpacing.js";
import {
  findHyphenationPoints,
  resolveHyphenationLanguage,
  shouldHyphenateWord,
} from "./hyphenation.js";
import {
  bidiVisualOrder,
  isBidiCombiningMark,
  mirrorBidiChar,
  resolveBidiLevels,
} from "@/core/text/bidi.js";

const DEFAULT_CONTENT_WIDTH = 624;
const MIN_CONTENT_WIDTH = 120;

export function measureParagraphMinContentWidthPx(
  paragraph: EditorParagraphNode,
  styles?: Record<string, EditorNamedStyle>,
): number {
  const fragments = buildParagraphFragments(paragraph);
  const paragraphStyle = resolveEffectiveParagraphStyle(
    paragraph.style,
    styles,
  );
  const measuredChars = buildMeasuredChars(
    paragraph,
    fragments,
    styles,
    paragraphStyle,
  );
  const tokens = tokenizeMeasuredChars(measuredChars, paragraphStyle);
  const firstLineInset = Math.max(
    0,
    getLineStartInset(paragraph, styles, true),
  );
  const otherLineInset = Math.max(
    0,
    getLineStartInset(paragraph, styles, false),
  );
  const inset = Math.max(firstLineInset, otherLineInset);
  const largestUnbreakableToken = tokens.reduce((largest, token): number => {
    if (token.kind !== "text") return largest;
    return Math.max(
      largest,
      token.width - (token.chars.at(-1)?.scriptGap ?? 0),
    );
  }, 0);
  const largestInlineObject = paragraph.runs.reduce((largest, run): number => {
    const image = getRunImage(run);
    const textBox = getRunTextBox(run);
    const horizontalRule = getRunHorizontalRule(run);
    const signatureLine = getRunSignatureLine(run);
    const imageWidth = image && !image.floating ? image.width : 0;
    const textBoxWidth = textBox && !textBox.floating ? textBox.width : 0;

    return Math.max(
      largest,
      imageWidth,
      textBoxWidth,
      horizontalRule
        ? horizontalRule.widthPercent > 0
          ? 1
          : horizontalRule.width
        : 0,
      signatureLine && !signatureLine.floating ? signatureLine.width : 0,
      run.kind === "nativeChart" && !run.nativeChart.floating
        ? run.nativeChart.width
        : 0,
      run.kind === "nativeSmartArt" ? run.nativeSmartArt.width : 0,
      run.kind === "opaque" ? run.opaque.width : 0,
    );
  }, 0);

  return Math.max(1, inset + largestUnbreakableToken, largestInlineObject);
}

/**
 * Width (px) of the paragraph laid on a single line, i.e. its widest
 * newline-delimited segment. Used by table AutoFit as the column's preferred
 * (maximum) content width.
 */
export function measureParagraphMaxContentWidthPx(
  paragraph: EditorParagraphNode,
  styles?: Record<string, EditorNamedStyle>,
): number {
  const fragments = buildParagraphFragments(paragraph);
  const paragraphStyle = resolveEffectiveParagraphStyle(
    paragraph.style,
    styles,
  );
  const tokens = tokenizeMeasuredChars(
    buildMeasuredChars(paragraph, fragments, styles, paragraphStyle),
    paragraphStyle,
  );
  const inset = Math.max(
    getLineStartInset(paragraph, styles, true),
    getLineStartInset(paragraph, styles, false),
    0,
  );
  let widest = 0;
  let current = 0;
  for (const token of tokens) {
    if (token.kind === "newline") {
      widest = Math.max(widest, current);
      current = 0;
    } else {
      current += token.width;
    }
  }
  widest = Math.max(widest, current);
  const inlineObject = paragraph.runs.reduce((largest, run): number => {
    const image = getRunImage(run);
    const textBox = getRunTextBox(run);
    const horizontalRule = getRunHorizontalRule(run);
    const signatureLine = getRunSignatureLine(run);
    return Math.max(
      largest,
      image && !image.floating ? image.width : 0,
      textBox && !textBox.floating ? textBox.width : 0,
      horizontalRule
        ? horizontalRule.widthPercent > 0
          ? 1
          : horizontalRule.width
        : 0,
      signatureLine && !signatureLine.floating ? signatureLine.width : 0,
      run.kind === "nativeChart" && !run.nativeChart.floating
        ? run.nativeChart.width
        : 0,
      run.kind === "nativeSmartArt" ? run.nativeSmartArt.width : 0,
    );
  }, 0);
  return Math.max(1, inset + widest, inlineObject);
}

function applyBidiLineVisualOrder(
  lines: EditorLayoutLine[],
  measuredChars: MeasuredChar[],
  baseRtl: boolean,
): EditorLayoutLine[] {
  const needsBidi =
    baseRtl ||
    measuredChars.some(
      (entry) =>
        entry.style?.rtl === true ||
        /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/u.test(entry.char),
    );
  if (!needsBidi) return lines;
  const levels = resolveBidiLevels(
    measuredChars.map((entry) => ({
      char: entry.char,
      rtl: entry.style?.rtl,
    })),
    baseRtl,
  );
  return lines.map((line): EditorLayoutLine => {
    if (line.startOffset === line.endOffset) return line;
    const slotByOffset = new Map(
      line.slots.map((slot): [number, typeof slot] => [slot.offset, slot]),
    );
    interface Cluster {
      start: number;
      end: number;
      level: number;
      char: string;
      width: number;
    }
    const clusters: Cluster[] = [];
    for (let index = 0; index < measuredChars.length; index += 1) {
      const entry = measuredChars[index]!;
      if (entry.offset < line.startOffset || entry.offset >= line.endOffset)
        continue;
      if (isBidiCombiningMark(entry.char) && clusters.length > 0) {
        const last = clusters[clusters.length - 1]!;
        last.end = entry.offset + entry.char.length;
        continue;
      }
      clusters.push({
        start: entry.offset,
        end: entry.offset + entry.char.length,
        level: levels[index] ?? 0,
        char: entry.char,
        width: 0,
      });
    }
    if (clusters.length === 0) return line;
    for (const cluster of clusters) {
      const startSlot = slotByOffset.get(cluster.start);
      const endSlot = slotByOffset.get(cluster.end);
      cluster.width =
        startSlot && endSlot ? Math.max(0, endSlot.left - startSlot.left) : 0;
    }
    const order = bidiVisualOrder(clusters.map((cluster) => cluster.level));
    const hasOddLevel = clusters.some((cluster) => cluster.level % 2 === 1);
    if (!hasOddLevel && order.every((value, index) => value === index)) {
      return line;
    }
    const startLeft = line.slots[0]?.left ?? 0;
    const leftByOffset = new Map<number, number>();
    const mirrorByOffset = new Map<number, boolean>();
    const levelByOffset = new Map<number, number>();
    let cursor = startLeft;
    for (const clusterIndex of order) {
      const cluster = clusters[clusterIndex]!;
      for (let offset = cluster.start; offset < cluster.end; offset += 1) {
        leftByOffset.set(offset, cursor);
        levelByOffset.set(offset, cluster.level);
      }
      if (mirrorBidiChar(cluster.char, cluster.level) !== cluster.char) {
        mirrorByOffset.set(cluster.start, true);
      }
      cursor += cluster.width;
    }
    const endLeft = cursor;
    return {
      ...line,
      positionedText: true,
      slots: line.slots.map((slot) => {
        if (slot.offset === line.endOffset) {
          return { ...slot, left: endLeft };
        }
        const left = leftByOffset.get(slot.offset);
        if (left === undefined) return slot;
        const level = levelByOffset.get(slot.offset);
        return {
          ...slot,
          left,
          ...(level !== undefined ? { bidiLevel: level } : {}),
          ...(mirrorByOffset.get(slot.offset) ? { mirrored: true } : {}),
        };
      }),
    };
  });
}

export function composeMeasuredParagraphLines(
  options: TextMeasureOptions,
): EditorLayoutLine[] {
  const { paragraph, fragments, styles, contentWidth, defaultTabStop } =
    options;
  const exclusions = options.exclusions ?? [];
  // `w:suppressAutoHyphens`: a paragraph may opt out of document-wide
  // auto-hyphenation. Resolved here (not at the caller) so every composer entry
  // point — measure, project, min-width — stays in sync.
  const effectiveParagraphStyle = resolveEffectiveParagraphStyle(
    paragraph.style,
    styles,
  );
  const displayMath = paragraph.runs.filter(
    (run): run is Extract<typeof run, { kind: "math" }> =>
      run.kind === "math" && run.math.display === true,
  );
  if (
    displayMath.length === 1 &&
    paragraph.runs.every(
      (run) =>
        run.kind === "math" || (run.kind === "text" && run.text.trim() === ""),
    )
  ) {
    const alignment =
      displayMath[0]!.math.displayAlignment ??
      options.mathSettings?.defJc ??
      "centerGroup";
    effectiveParagraphStyle.align =
      alignment === "left"
        ? "left"
        : alignment === "right"
          ? "right"
          : "center";
  }
  const hyphenation = effectiveParagraphStyle.suppressAutoHyphens
    ? undefined
    : options.hyphenation;
  const shrinkSpaces =
    options.justifySpaceShrink === true &&
    effectiveParagraphStyle.align === "justify";
  const width =
    contentWidth === undefined
      ? Math.max(MIN_CONTENT_WIDTH, DEFAULT_CONTENT_WIDTH)
      : Math.max(1, contentWidth);
  const measuredChars = buildMeasuredChars(
    paragraph,
    fragments,
    styles,
    effectiveParagraphStyle,
    { mathSettings: options.mathSettings, maxWidth: width },
  );

  const tabLayout = prepareTabLayout(
    effectiveParagraphStyle.tabs ?? [],
    defaultTabStop,
    measuredChars,
    width,
    effectiveParagraphStyle,
  );
  const tokens = tokenizeMeasuredChars(measuredChars, effectiveParagraphStyle);
  const charByOffset = new Map<number, string>(
    measuredChars.map(
      (char): readonly [number, string] => [char.offset, char.char] as const,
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

  // Real typographic metrics per caret slot. Inline-object placeholder chars
  // have no style, so resolve the nearest styled char at/after the slot offset
  // and fall back to the closest preceding run. `null` keeps the deterministic
  // 0.8/0.2 ratio for fonts without a parsed metric face.
  const styleByOffset = new Map<number, EditorTextStyle>();
  for (const characterized of measuredChars) {
    if (characterized.style && !styleByOffset.has(characterized.offset)) {
      styleByOffset.set(characterized.offset, characterized.style);
    }
  }
  const styledAtOrAfter = (offset: number): EditorTextStyle | undefined => {
    let low = 0;
    let high = measuredChars.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (measuredChars[mid]!.offset >= offset) high = mid;
      else low = mid + 1;
    }
    for (let index = low; index < measuredChars.length; index += 1) {
      const current = measuredChars[index]!;
      if (current.style) return current.style;
    }
    return undefined;
  };
  const styledBefore = (offset: number): EditorTextStyle | undefined => {
    for (let index = measuredChars.length - 1; index >= 0; index -= 1) {
      const current = measuredChars[index]!;
      if (current.offset <= offset && current.style) return current.style;
    }
    return undefined;
  };
  const verticalMetricsCache = new Map<
    number,
    { ascent: number; descent: number } | null
  >();
  const verticalMetricsAt = (
    offset: number,
  ): { ascent: number; descent: number } | null => {
    const cached = verticalMetricsCache.get(offset);
    if (cached !== undefined) return cached;
    const style =
      styleByOffset.get(offset) ??
      styledAtOrAfter(offset) ??
      styledBefore(offset);
    const metrics = style
      ? resolveFontVerticalMetrics(style, fallbackFontSize)
      : null;
    verticalMetricsCache.set(offset, metrics);
    return metrics;
  };
  const { lineHeight, textHeight, drawingHeight } = resolveParagraphLineMetrics(
    paragraph,
    styles,
    fallbackFontSize,
    effectiveParagraphStyle,
  );
  // A full-width exclusion may reveal another exclusion at its lower edge.
  // Advance monotonically, recomputing horizontal gaps at the final band.
  const resolveWritableBand = (
    initialTop: number,
    isFirstLine: boolean,
  ): { top: number; flow: LineFlowBox } => {
    let bandTop = initialTop;
    let flow = resolveLineFlowBox({
      paragraph,
      styles,
      contentWidth: width,
      isFirstLine,
      lineTop: bandTop,
      lineHeight,
      exclusions,
    });
    for (let i = 0; i < exclusions.length; i += 1) {
      const forced = flow.forcedTop;
      if (forced === undefined || !Number.isFinite(forced) || forced <= bandTop)
        break;
      bandTop = forced;
      flow = resolveLineFlowBox({
        paragraph,
        styles,
        contentWidth: width,
        isFirstLine,
        lineTop: bandTop,
        lineHeight,
        exclusions,
      });
    }
    return { top: bandTop, flow };
  };

  if (tokens.length === 0) {
    const firstLineInset = getLineStartInset(paragraph, styles, true);
    const emptyLine: EditorLayoutLine = {
      paragraphId: paragraph.id,
      index: 0,
      startOffset: 0,
      endOffset: 0,
      top: 0,
      height: lineHeight,
      slots: [
        {
          paragraphId: paragraph.id,
          offset: 0,
          left: firstLineInset,
          top: 0,
          height: lineHeight,
        },
      ],
      fragments: [],
      ...(tabLayout.barPositionsPx.length
        ? { barTabPositionsPx: tabLayout.barPositionsPx }
        : {}),
    };

    if (exclusions.length > 0) {
      const band = resolveWritableBand(0, true);
      emptyLine.top = band.top;
      emptyLine.slots[0]!.left = band.flow.left;
      emptyLine.slots[0]!.top = band.top;
      emptyLine.availableWidth = band.flow.width;
    }

    return [emptyLine];
  }

  const lines: EditorLayoutLine[] = [];
  const lineHardBreaks: boolean[] = [];
  let lineStartOffset =
    tokens[0]!.kind === "newline"
      ? tokens[0]!.chars[0]!.offset + 1
      : tokens[0]!.chars[0]!.offset;
  let lineWidth = 0;
  let lineEndOffset = lineStartOffset;
  let lineMaxObjectHeight = 0;
  let lineTextHeight = 0;
  let top = 0;
  let isFirstLine = true;

  const computeFlow = (): LineFlowBox => {
    const band = resolveWritableBand(top, isFirstLine);
    top = band.top;
    return band.flow;
  };

  // A visual "band" at vertical position `top` may expose several writable
  // segments (gaps) when wrapping is "through". We fill the leftmost gap first,
  // then jump to the next gap on the SAME band before advancing `top`.
  let currentFlow = computeFlow();
  let segmentIndex = 0;
  let bandHeight = 0;
  let lineStartInset = currentFlow.segments[0]!.left;
  let lineAvailableWidth = currentFlow.segments[0]!.width;
  let lineSlotLefts = [lineStartInset];
  let lineTabs: Record<number, EditorResolvedTab> | undefined;
  // Width of the spaces placed on the line so far, and whether it holds a tab:
  // Word 2013+ lets a justified line without tabs shrink those spaces.
  let lineSpaceWidth = 0;
  let lineHasTab = false;
  let trailingScriptGap = 0;
  const customAdvances = new Map<number, number>();
  const shrinkAllowance = (): number =>
    shrinkSpaces && !lineHasTab ? lineSpaceWidth * JUSTIFY_MAX_SPACE_SHRINK : 0;

  const applySegment = (nextOffset: number): void => {
    lineStartOffset = nextOffset;
    lineEndOffset = nextOffset;
    lineWidth = 0;
    lineMaxObjectHeight = 0;
    lineTextHeight = 0;
    const segment =
      currentFlow.segments[segmentIndex] ?? currentFlow.segments[0]!;
    lineStartInset = segment.left;
    lineAvailableWidth = segment.width;
    lineSlotLefts = [lineStartInset];
    lineTabs = undefined;
    lineSpaceWidth = 0;
    lineHasTab = false;
    trailingScriptGap = 0;
  };

  // Count of consecutive lines ending with an automatic hyphen, for
  // `w:consecutiveHyphenLimit`. A plain (non-hyphen) flush resets it.
  let consecutiveHyphens = 0;

  // Commit the current segment as a layout line. Does not advance `top`; that
  // happens once per band in `advanceRegion`. When `trailingHyphenWidth` is set
  // the line was broken mid-word: mark it so renderers draw a trailing hyphen.
  const flushLine = (hardBreak = false, trailingHyphenWidth?: number): void => {
    // An inline image/text box grows the line so it does not overlap adjacent
    // lines; normal text lines keep their font-derived height.
    const effectiveHeight = Math.max(
      lineTextHeight || lineHeight,
      lineMaxObjectHeight,
    );
    if (trailingScriptGap) {
      lineSlotLefts[lineSlotLefts.length - 1]! -= trailingScriptGap;
    }
    commitLine(
      lines,
      paragraph.id,
      lineStartOffset,
      lineEndOffset,
      lineSlotLefts,
      top,
      effectiveHeight,
      lineAvailableWidth,
      verticalMetricsAt,
    );
    const committedLine = lines[lines.length - 1]!;
    for (const slot of committedLine.slots) {
      const offset = customAdvances.get(slot.offset);
      if (offset === undefined) continue;
      committedLine.positionedText = true;
      if (offset) slot.glyphOffset = offset;
    }
    if (lineTabs) committedLine.resolvedTabs = lineTabs;
    if (tabLayout.barPositionsPx.length)
      committedLine.barTabPositionsPx = tabLayout.barPositionsPx;
    if (trailingHyphenWidth !== undefined) {
      const committed = lines[lines.length - 1]!;
      committed.trailingHyphen = true;
      committed.trailingHyphenWidth = trailingHyphenWidth;
      consecutiveHyphens += 1;
    } else {
      consecutiveHyphens = 0;
    }
    lineHardBreaks.push(hardBreak);
    bandHeight = Math.max(bandHeight, effectiveHeight);
  };

  // Move to the next writable region after a wrap. A soft wrap first tries the
  // next gap on the current band (same `top`); a hard break, or an exhausted
  // band, advances `top` to a fresh band and recomputes its segments.
  const resetLine = (nextOffset: number, softWrap = true): void => {
    if (softWrap && segmentIndex + 1 < currentFlow.segments.length) {
      segmentIndex += 1;
      applySegment(nextOffset);
      return;
    }
    top += bandHeight > 0 ? bandHeight : lineHeight;
    bandHeight = 0;
    segmentIndex = 0;
    isFirstLine = false;
    currentFlow = computeFlow();
    applySegment(nextOffset);
  };

  const measureCharsAt = (
    chars: MeasuredChar[],
    startLineWidth: number,
  ): number => {
    let widthAt = startLineWidth;
    for (const char of chars) {
      widthAt +=
        char.char === "\t"
          ? tabLayout.resolve(lineStartInset + widthAt, char.offset).advancePx
          : char.width;
    }
    return widthAt - startLineWidth;
  };

  const measureTokenAt = (token: MeasuredToken): number =>
    token.chars.some((char): boolean => char.char === "\t")
      ? measureCharsAt(token.chars, lineWidth)
      : token.width;

  const appendChars = (chars: MeasuredChar[]): void => {
    for (const char of chars) {
      trailingScriptGap = char.scriptGap ?? 0;
      if (char.scriptGap || char.glyphOffset !== undefined)
        customAdvances.set(char.offset, char.glyphOffset ?? 0);
      if (char.char === "\t") {
        const resolved = tabLayout.resolve(
          lineStartInset + lineWidth,
          char.offset,
        );
        (lineTabs ??= {})[char.offset] = resolved.stop;
        lineWidth += resolved.advancePx;
        lineHasTab = true;
      } else {
        // `w:topLinePunct`: opening punctuation at the start of a line is
        // compressed to half its advance, pulling the following text left.
        const compressTopLine =
          effectiveParagraphStyle.topLinePunct === true &&
          lineWidth === 0 &&
          lineEndOffset === lineStartOffset &&
          isOpeningPunctuation(char.char);
        const advance = compressTopLine ? char.width / 2 : char.width;
        if (compressTopLine) {
          customAdvances.set(
            char.offset,
            (char.glyphOffset ?? 0) - char.width / 2,
          );
        }
        lineWidth += advance;
        if (char.char === " ") lineSpaceWidth += advance;
      }
      if (char.style)
        lineTextHeight = Math.max(lineTextHeight, textHeight(char.style));
      if (char.objectHeight !== undefined) {
        const height = char.isMath
          ? char.objectHeight
          : drawingHeight(char.objectHeight);
        lineMaxObjectHeight = Math.max(lineMaxObjectHeight, height);
      }
      lineEndOffset = char.offset + char.char.length;
      lineSlotLefts.push(lineStartInset + lineWidth);
      for (let index = 1; index < char.char.length; index += 1) {
        lineSlotLefts.push(lineStartInset + lineWidth);
      }
    }
  };

  // Lay a word's characters onto the current line, breaking between characters
  // only when an individual chunk would overflow. Last-resort fallback for words
  // with no usable hyphenation point.
  const layoutByChars = (chars: MeasuredChar[]): void => {
    let currentChunk: MeasuredChar[] = [];
    let currentChunkWidth = 0;
    for (const char of chars) {
      const compressTopLine =
        effectiveParagraphStyle.topLinePunct === true &&
        currentChunk.length === 0 &&
        lineWidth === 0 &&
        lineStartOffset === lineEndOffset &&
        isOpeningPunctuation(char.char);
      const baseWidth =
        char.char === "\t"
          ? tabLayout.resolve(lineStartInset + currentChunkWidth, char.offset)
              .advancePx
          : char.width;
      const charWidth = compressTopLine ? baseWidth / 2 : baseWidth;
      if (
        currentChunk.length > 0 &&
        currentChunkWidth + charWidth - (char.scriptGap ?? 0) >
          lineAvailableWidth
      ) {
        appendChars(currentChunk);
        flushLine();
        resetLine(char.offset);
        currentChunk = [];
        currentChunkWidth = 0;
      }
      currentChunk.push(char);
      currentChunkWidth += charWidth;
    }
    if (currentChunk.length > 0) {
      appendChars(currentChunk);
    }
  };

  const hyphenLimit = hyphenation?.consecutiveLimit ?? 0;
  const canHyphenateMore = (): boolean =>
    hyphenLimit <= 0 || consecutiveHyphens < hyphenLimit;

  // How many leading chars of `chars` to keep on the current line (with a
  // trailing hyphen) plus the hyphen advance, or null when the word cannot be
  // hyphenated to fit `remainingWidth`.
  const tryHyphenate = (
    chars: MeasuredChar[],
    remainingWidth: number,
  ): { breakIndex: number; hyphenWidth: number } | null => {
    if (!hyphenation?.enabled || !canHyphenateMore()) return null;
    const word = chars.map((char): string => char.char).join("");
    if (
      !shouldHyphenateWord(word, {
        doNotHyphenateCaps: hyphenation.doNotHyphenateCaps,
      })
    ) {
      return null;
    }
    const langTag = chars.find(
      (char): string | null | undefined => char.style?.language?.value,
    )?.style?.language?.value;
    const points = findHyphenationPoints(
      word,
      resolveHyphenationLanguage(langTag ?? undefined),
    );
    if (points.length === 0) return null;
    const hyphenWidth = measureCharacterWidth(
      "-",
      chars[0]?.style,
      fallbackFontSize,
    );
    let prefixWidth = 0;
    let scanned = 0;
    let chosen = -1;
    for (const point of points) {
      while (scanned < point) {
        prefixWidth += chars[scanned]!.width;
        scanned += 1;
      }
      if (prefixWidth + hyphenWidth <= remainingWidth) {
        chosen = point;
      } else {
        break;
      }
    }
    return chosen > 0 ? { breakIndex: chosen, hyphenWidth } : null;
  };

  // Place a word that begins a fresh line. Fits whole when possible; otherwise
  // hyphenates an oversized word and recurses on the remainder; falls back to
  // character breaking only when nothing else fits.
  const layoutFreshWord = (chars: MeasuredChar[]): void => {
    if (chars[0]?.rubyGroup) {
      appendChars(chars);
      return;
    }
    if (measureCharsAt(chars, 0) <= lineAvailableWidth) {
      appendChars(chars);
      return;
    }
    const hy = tryHyphenate(chars, lineAvailableWidth);
    if (hy) {
      appendChars(chars.slice(0, hy.breakIndex));
      flushLine(false, hy.hyphenWidth);
      resetLine(chars[hy.breakIndex]!.offset);
      layoutFreshWord(chars.slice(hy.breakIndex));
      return;
    }
    layoutByChars(chars);
  };

  for (const token of tokens) {
    if (token.kind === "newline") {
      const breakStyle = token.chars[0]?.style;
      if (breakStyle)
        lineTextHeight = Math.max(lineTextHeight, textHeight(breakStyle));
      flushLine(true);
      resetLine(token.chars[0]!.offset + 1, false);
      continue;
    }

    const tokenWidth =
      measureTokenAt(token) - (token.chars.at(-1)?.scriptGap ?? 0);
    const isEmptyLine = lineStartOffset === lineEndOffset;
    const isTab = token.chars.some((char): boolean => char.char === "\t");
    // `w:overflowPunct`: trailing closing punctuation may hang past the right
    // margin instead of wrapping the whole token to the next line.
    let hangingAllowance = 0;
    if (
      effectiveParagraphStyle.overflowPunct !== false &&
      token.kind === "text"
    ) {
      for (let index = token.chars.length - 1; index >= 0; index -= 1) {
        if (!isHangingPunctuation(token.chars[index]!.char)) break;
        hangingAllowance += token.chars[index]!.width;
      }
    }
    // A shrinkable justified line keeps its spaces (they hang or shrink) and
    // fits a word while the overflow stays within the spaces' allowance.
    const fitsCurrentLine =
      lineWidth + tokenWidth <=
        lineAvailableWidth + shrinkAllowance() + hangingAllowance ||
      (shrinkSpaces && token.kind === "whitespace" && !isTab);

    if (token.kind === "whitespace") {
      // Unlike ordinary trailing spaces, a literal tab must retain its caret
      // slot when it crosses a wrap boundary.
      if (!fitsCurrentLine && !isEmptyLine && token.chars[0]?.char === "\t") {
        flushLine();
        resetLine(token.chars[0].offset);
        appendChars(token.chars);
      } else if (fitsCurrentLine || isEmptyLine) {
        appendChars(token.chars);
      } else {
        flushLine();
        resetLine(token.chars[token.chars.length - 1]!.offset + 1);
      }
      continue;
    }

    if (fitsCurrentLine) {
      appendChars(token.chars);
      continue;
    }

    // Word does not fit the remaining space. Prefer an automatic hyphen onto the
    // current line (only when the trailing gap exceeds the hyphenation zone),
    // otherwise wrap the whole word to a fresh line.
    if (!isEmptyLine) {
      const remaining = lineAvailableWidth - lineWidth;
      const zonePx = (hyphenation?.zone ?? 0) * PX_PER_POINT;
      if (remaining > zonePx && !token.chars[0]?.rubyGroup) {
        const hy = tryHyphenate(token.chars, remaining);
        if (hy) {
          appendChars(token.chars.slice(0, hy.breakIndex));
          flushLine(false, hy.hyphenWidth);
          resetLine(token.chars[hy.breakIndex]!.offset);
          layoutFreshWord(token.chars.slice(hy.breakIndex));
          continue;
        }
      }
      flushLine();
      resetLine(token.chars[0]!.offset);
    }
    layoutFreshWord(token.chars);
  }

  // A paragraph ending with a hard line break (trailing `<w:br/>`) reserves an
  // empty final line in Word. The newline branch leaves an empty working line,
  // so flush it here to match Word's paragraph/header height.
  const endsWithTrailingLineBreak =
    tokens[tokens.length - 1]?.kind === "newline" &&
    !paragraph.continuesInNextSegment;

  if (
    lines.length === 0 ||
    lineStartOffset !== lineEndOffset ||
    lineSlotLefts.length > 1 ||
    endsWithTrailingLineBreak
  ) {
    flushLine();
  }

  const aligned = applyParagraphAlignment(
    paragraph,
    styles,
    width,
    lines,
    lineHardBreaks,
    charByOffset,
    shrinkSpaces,
    options.expandSoftBreaks,
    effectiveParagraphStyle.align,
  );
  return applyBidiLineVisualOrder(
    aligned,
    measuredChars,
    effectiveParagraphStyle.bidi === true,
  );
}
