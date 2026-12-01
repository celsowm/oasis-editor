/**
 * BiDi caret edge policy (CARET-07).
 *
 * Determines which visual edge of a cluster an insertion point snaps to. This
 * is a *policy* layer over already-shaped slots: it never reorders strings or
 * invents glyph geometry. Full shaping (ligatures, embedded-level runs) stays
 * the responsibility of the measurement pipeline; unsupported cases are
 * reported rather than fabricated.
 */
import { graphemeStarts } from "@/core/text/graphemeNavigation.js";

const RTL_SCRIPT = /[\u0590-\u05FF\u0600-\u06FF\u0700-\u074F\u08A0-\u08FF]/;

export interface BidiRun {
  start: number;
  end: number;
  rtl: boolean;
}

export interface BidiCaretEdge {
  /** x edge of the cluster: RTL clusters anchor on their right side. */
  edge: "leading" | "trailing";
  /** True when the offset cannot be represented without shaping support. */
  needsShaping: boolean;
}

/** Conservative paragraph direction detection (first strong character wins). */
export function isRtlParagraph(text: string): boolean {
  const strong = text.replace(/[\s\d\p{P}\p{S}]/gu, "");
  if (!strong) return false;
  return RTL_SCRIPT.test(strong[0] ?? "");
}

/** Grapheme boundaries are the only editable insertion points we emit. */
export function caretClusterStops(text: string): number[] {
  const stops = graphemeStarts(text);
  // The end of the text is a valid insertion point even though Segmenter only
  // reports starts of clusters (Wordcraft's line_offsets includes `l.stop`).
  return stops.includes(text.length) ? stops : [...stops, text.length];
}

/**
 * Decide the visual edge for an offset inside a run sequence.
 * A boundary shared by an RTL cluster to the left and an LTR cluster to the
 * right needs shaping data to separate the two edges; we flag it instead of
 * guessing.
 */
export function bidiCaretEdge(
  runs: readonly BidiRun[],
  offset: number,
): BidiCaretEdge {
  const sorted = [...runs].sort((a, b): number => a.start - b.start);
  const left = [...sorted]
    .reverse()
    .find((run): boolean => run.start <= offset);
  const right = sorted.find((run): boolean => run.end >= offset);
  const rtl = left?.rtl ?? right?.rtl ?? false;
  const needsShaping =
    left !== undefined &&
    right !== undefined &&
    left !== right &&
    left.rtl !== right.rtl;
  return { edge: rtl ? "trailing" : "leading", needsShaping };
}
