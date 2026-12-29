import type { EditorParagraphNode } from "@/core/model.js";

/** Return the ruby containing an interior offset, optionally including one edge. */
export function rubyRangeAtOffset(
  paragraph: EditorParagraphNode,
  offset: number,
  edge: "interior" | "left" | "right" = "interior",
): { start: number; end: number } | undefined {
  let start = 0;
  for (const run of paragraph.runs) {
    const end = start + run.text.length;
    if (
      run.kind === "ruby" &&
      end > start &&
      (offset > start || (edge === "left" && offset === start)) &&
      (offset < end || (edge === "right" && offset === end))
    )
      return { start, end };
    start = end;
  }
  return undefined;
}

export function snapRubyOffset(
  paragraph: EditorParagraphNode,
  offset: number,
): number {
  const range = rubyRangeAtOffset(paragraph, offset);
  return range
    ? offset - range.start < range.end - offset
      ? range.start
      : range.end
    : offset;
}
