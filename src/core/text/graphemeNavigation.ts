/**
 * OX-032 slice A — deterministic grapheme boundaries for text navigation.
 *
 * Editor offsets are UTF-16 code-unit indices (OOXML-compatible). A single
 * user-perceived character can span several code units (emoji ZWJ sequences,
 * combining marks, regional indicators). This helper exposes those boundaries
 * so cursor/selection commands can avoid landing inside a grapheme. No browser
 * canvas measurement or font shaping is involved.
 */

interface SegmentLike {
  index: number;
  segment: string;
}

const segmenter: Intl.Segmenter | undefined =
  typeof Intl !== "undefined" && "Segmenter" in Intl
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : undefined;

/** Start offsets of every grapheme, including 0, in UTF-16 code units. */
export function graphemeStarts(text: string): number[] {
  if (!text) return [0];
  if (segmenter) {
    const starts: number[] = [];
    for (const part of segmenter.segment(text) as Iterable<SegmentLike>) {
      starts.push(part.index);
    }
    return starts.length > 0 ? starts : [0];
  }
  // Fallback: code-point boundaries are at least never inside a surrogate pair.
  const starts: number[] = [0];
  for (let index = 0; index < text.length;) {
    const size = text.codePointAt(index)! > 0xffff ? 2 : 1;
    index += size;
    if (index < text.length) starts.push(index);
  }
  return starts;
}

/**
 * Move a caret by one grapheme. `undefined` means the movement would leave the
 * text, so the caller can fall back to paragraph-level navigation.
 */
export function nextGraphemeOffset(
  text: string,
  offset: number,
  direction: -1 | 1,
): number | undefined {
  const starts = graphemeStarts(text);
  const clamped = Math.min(Math.max(offset, 0), text.length);
  if (direction < 0) {
    const previous = starts.filter((start) => start < clamped).at(-1);
    return previous;
  }
  const next = starts.find((start) => start > clamped);
  return next ?? (clamped < text.length ? text.length : undefined);
}
