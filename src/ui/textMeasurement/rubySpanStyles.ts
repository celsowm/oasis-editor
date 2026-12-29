import type { EditorTextStyle } from "@/core/model.js";

/** Look up a run by UTF-16 offset, matching the editor's paragraph offsets. */
export function rubySpanAtOffset(
  spans: ReadonlyArray<{ text: string; styles?: EditorTextStyle }>,
  offset: number,
): { text: string; styles?: EditorTextStyle } | undefined {
  let end = 0;
  for (const span of spans) {
    end += span.text.length;
    if (offset < end) return span;
  }
  return undefined;
}
