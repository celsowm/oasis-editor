import type {
  EditorLayoutLine,
  EditorNamedStyle,
  EditorParagraphNode,
  EditorParagraphStyle,
} from "@/core/model.js";
import { resolveEffectiveParagraphStyle } from "@/core/model.js";
import { getAvailableWidth } from "@/core/geometry/indentation.js";
import { shiftLine } from "./layoutLine.js";
import { JUSTIFY_MAX_SPACE_SHRINK } from "./constants.js";
import { graphemeStarts } from "@/core/text/graphemeNavigation.js";

/**
 * Offset of the last non-whitespace character on the line, or `null` when the
 * line has no visible content (only spaces/tabs/newlines).
 */
function lastContentOffset(
  line: EditorLayoutLine,
  charByOffset: Map<number, string>,
): number | null {
  for (
    let offset = line.endOffset - 1;
    offset >= line.startOffset;
    offset -= 1
  ) {
    const char = charByOffset.get(offset);
    if (char && char !== " " && char !== "\t" && char !== "\n") {
      return offset;
    }
  }
  return null;
}

/**
 * Rendered width of the line's visible content: from the first slot up to the
 * trailing edge of the last non-whitespace character. Trailing whitespace is
 * excluded so alignment fills to the real content edge.
 */
function getLineContentWidth(
  line: EditorLayoutLine,
  charByOffset: Map<number, string>,
): number {
  const firstSlot = line.slots[0];
  if (!firstSlot) {
    return 0;
  }
  const contentOffset = lastContentOffset(line, charByOffset);
  if (contentOffset === null) {
    return 0;
  }
  // Slot positions are keyed by offset; the slot after the last content char
  // marks that character's trailing edge.
  const trailingSlot =
    line.slots.find((slot): boolean => slot.offset === contentOffset + 1) ??
    line.slots.find((slot): boolean => slot.offset === contentOffset);
  if (!trailingSlot) {
    return 0;
  }
  // An automatic hyphen is drawn past the last char's trailing edge; count it so
  // right/center/justify alignment reserves room and the hyphen stays in-margin.
  const hyphenWidth = line.trailingHyphen ? (line.trailingHyphenWidth ?? 0) : 0;
  return Math.max(0, trailingSlot.left - firstSlot.left + hyphenWidth);
}

/** Distribute the last tab-separated span, keeping leading and trailing blanks intact. */
function distributeLine(
  line: EditorLayoutLine,
  extraSpace: number,
  charByOffset: Map<number, string>,
): EditorLayoutLine {
  const end = lastContentOffset(line, charByOffset);
  if (end === null) return line;
  let start = line.startOffset;
  for (let i = start; i < end; i++) {
    if (charByOffset.get(i) === "\t") start = i + 1;
  }
  while (start < end && charByOffset.get(start) === " ") start++;
  let text = "";
  const offsets = new Map<number, number>();
  for (let i = start; i <= end; i++) {
    const char = charByOffset.get(i);
    if (!char) continue;
    offsets.set(text.length, i);
    text += char;
  }
  const gaps = graphemeStarts(text)
    .slice(1)
    .map((index) => offsets.get(index)!);
  if (!gaps.length) return line;
  let gapIndex = 0;
  return {
    ...line,
    positionedText: true,
    slots: line.slots.map((slot) => {
      while (gapIndex < gaps.length && slot.offset >= gaps[gapIndex]!)
        gapIndex++;
      return {
        ...slot,
        left: slot.left + (extraSpace * gapIndex) / gaps.length,
      };
    }),
  };
}

/**
 * Word-like justification: expand the inter-word spaces of an already-broken
 * line so its content fills `extraSpace` (negative shrinks them). Each slot
 * positioned after the i-th justifiable space is shifted by `i * gap`.
 */
function justifyLineBySpaces(
  line: EditorLayoutLine,
  extraSpace: number,
  charByOffset: Map<number, string>,
): EditorLayoutLine {
  const contentOffset = lastContentOffset(line, charByOffset);
  if (extraSpace === 0 || contentOffset === null) {
    return line;
  }

  // Justifiable spaces sit strictly before the last visible character; spaces
  // trailing the content are not expanded.
  const spaceOffsets: number[] = [];
  for (let offset = line.startOffset; offset < contentOffset; offset += 1) {
    if (charByOffset.get(offset) === " ") {
      spaceOffsets.push(offset);
    }
  }
  if (spaceOffsets.length === 0) {
    return line;
  }

  const gap = extraSpace / spaceOffsets.length;
  let spaceIndex = 0;
  let shift = 0;
  return {
    ...line,
    slots: line.slots.map(
      (
        slot,
      ): {
        left: number;
        paragraphId: string;
        offset: number;
        top: number;
        height: number;
      } => {
        while (
          spaceIndex < spaceOffsets.length &&
          slot.offset > spaceOffsets[spaceIndex]!
        ) {
          shift += gap;
          spaceIndex += 1;
        }
        return {
          ...slot,
          left: slot.left + shift,
        };
      },
    ),
  };
}

/**
 * Word 2013+ space shrinking: pull an overflowing line back by taking `overflow`
 * out of its inner spaces, at most `maxRatio` of their width. Spaces trailing
 * the content hang and are left alone. Lines with tabs are never shrunk.
 */
function shrinkLineSpaces(
  line: EditorLayoutLine,
  overflow: number,
  charByOffset: Map<number, string>,
  maxRatio: number,
): EditorLayoutLine {
  const contentOffset = lastContentOffset(line, charByOffset);
  if (overflow <= 0 || contentOffset === null) return line;
  let spaceTotal = 0;
  for (let offset = line.startOffset; offset < line.endOffset; offset += 1) {
    if (charByOffset.get(offset) === "\t") return line;
  }
  const leftByOffset = new Map(
    line.slots.map((slot): [number, number] => [slot.offset, slot.left]),
  );
  for (let offset = line.startOffset; offset < contentOffset; offset += 1) {
    if (charByOffset.get(offset) !== " ") continue;
    const left = leftByOffset.get(offset);
    const right = leftByOffset.get(offset + 1);
    if (left !== undefined && right !== undefined) spaceTotal += right - left;
  }
  if (spaceTotal <= 0) return line;
  return justifyLineBySpaces(
    line,
    -Math.min(overflow, spaceTotal * maxRatio),
    charByOffset,
  );
}

export function applyParagraphAlignment(
  paragraph: EditorParagraphNode,
  styles: Record<string, EditorNamedStyle> | undefined,
  contentWidth: number,
  lines: EditorLayoutLine[],
  lineHardBreaks: boolean[],
  charByOffset: Map<number, string>,
  shrinkSpaces = false,
  expandSoftBreaks = false,
  alignOverride?: EditorParagraphStyle["align"],
): EditorLayoutLine[] {
  if (lines.length === 0) {
    return lines;
  }
  const paragraphStyle = resolveEffectiveParagraphStyle(
    paragraph.style,
    styles,
  );
  let align = alignOverride ?? paragraphStyle.align ?? "left";
  if (align === "start") align = paragraphStyle.bidi ? "right" : "left";
  if (align === "end") align = paragraphStyle.bidi ? "left" : "right";
  if (
    paragraphStyle.bidi &&
    paragraph.style?.align === undefined &&
    align === "left"
  ) {
    align = "right";
  }
  if (align === "left") {
    return lines;
  }

  return lines.map((line, lineIndex): EditorLayoutLine => {
    const availableWidth =
      line.availableWidth ??
      getAvailableWidth(paragraph, styles, contentWidth, lineIndex === 0);
    const lineWidth = getLineContentWidth(line, charByOffset);
    // A line that only fits with shrunk spaces is shrunk (the last line too).
    if (shrinkSpaces && align === "justify" && lineWidth > availableWidth) {
      return shrinkLineSpaces(
        line,
        lineWidth - availableWidth,
        charByOffset,
        JUSTIFY_MAX_SPACE_SHRINK,
      );
    }
    const extraSpace = Math.max(0, availableWidth - lineWidth);
    if (extraSpace <= 0) {
      return line;
    }
    if (align === "center") {
      return shiftLine(line, extraSpace / 2);
    }
    if (align === "right") {
      return shiftLine(line, extraSpace);
    }
    if (align === "distribute" || align === "thaiDistribute") {
      return distributeLine(line, extraSpace, charByOffset);
    }
    // The final line stays natural. Word can also suppress expansion on Shift+Enter.
    const isLastLine = lineIndex === lines.length - 1;
    const endsWithHardBreak = lineHardBreaks[lineIndex] === true;
    if (
      align === "justify" &&
      !isLastLine &&
      (!endsWithHardBreak || expandSoftBreaks)
    ) {
      return justifyLineBySpaces(line, extraSpace, charByOffset);
    }
    return line;
  });
}
