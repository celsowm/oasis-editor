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

/**
 * Coarse contiguous script runs used by physical-arrow policy. This is not a
 * Unicode BiDi implementation: neutral gaps between two strong runs inherit the
 * next run's direction, while leading/trailing neutrals inherit the previous
 * run (or default to LTR). Mixed-direction boundaries remain flagged by
 * {@link bidiCaretEdge} until the shaping pipeline exposes embedded levels.
 */
export function bidiRunsForText(text: string): BidiRun[] {
  const strong: { start: number; end: number; rtl: boolean }[] = [];
  let offset = 0;
  for (const char of text) {
    const next = offset + char.length;
    const direction = strongDirection(char);
    if (direction !== null)
      strong.push({ start: offset, end: next, rtl: direction });
    offset = next;
  }
  if (strong.length === 0) {
    return text.length > 0 ? [{ start: 0, end: text.length, rtl: false }] : [];
  }
  const runs: BidiRun[] = [];
  const push = (start: number, end: number, rtl: boolean): void => {
    if (end <= start) return;
    const last = runs[runs.length - 1];
    if (last && last.rtl === rtl) last.end = end;
    else runs.push({ start, end, rtl });
  };
  const first = strong[0]!;
  if (first.start > 0) push(0, first.start, first.rtl);
  strong.forEach((run, index): void => {
    push(run.start, run.end, run.rtl);
    const next = strong[index + 1];
    if (next && next.start > run.end) push(run.end, next.start, next.rtl);
  });
  const last = strong[strong.length - 1]!;
  if (last.end < text.length) push(last.end, text.length, last.rtl);
  return runs;
}

function strongDirection(char: string): boolean | null {
  if (RTL_SCRIPT.test(char)) return true;
  if (/[\p{L}\p{N}]/u.test(char)) return false;
  return null;
}

/** Resolve a physical arrow key to a logical move for the active run. */
export function logicalHorizontalDirection(
  text: string,
  offset: number,
  physical: "left" | "right",
): "left" | "right" {
  const edge = bidiCaretEdge(bidiRunsForText(text), offset);
  // At a direction transition the two visual edges cannot be inferred without
  // full shaping; preserve conventional logical movement rather than guessing.
  if (edge.needsShaping) return physical;
  if (edge.edge !== "trailing") return physical;
  return physical === "left" ? "right" : "left";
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
