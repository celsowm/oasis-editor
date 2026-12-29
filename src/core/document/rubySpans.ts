import type { EditorRubyData } from "@/core/model.js";

type Span = NonNullable<EditorRubyData["readingRuns"]>[number];

/** Preserve unchanged styled prefix/suffix; inserted text inherits its left edge. */
export function updateRubyReadingRuns(spans: Span[], text: string): Span[] {
  const old = spans.map((span) => span.text).join("");
  const before = Array.from(old);
  const after = Array.from(text);
  let prefix = 0;
  while (
    prefix < before.length &&
    prefix < after.length &&
    before[prefix] === after[prefix]
  )
    prefix++;
  let suffix = 0;
  while (
    suffix < before.length - prefix &&
    suffix < after.length - prefix &&
    before[before.length - 1 - suffix] === after[after.length - 1 - suffix]
  )
    suffix++;
  const left = before.slice(0, prefix).join("").length;
  const right =
    old.length - before.slice(before.length - suffix).join("").length;
  const insertion = after.slice(prefix, after.length - suffix).join("");
  const result: Span[] = [];
  let position = 0;
  let inserted = false;
  for (const span of spans) {
    const start = position;
    const end = start + span.text.length;
    const head = span.text.slice(
      0,
      Math.max(0, Math.min(span.text.length, left - start)),
    );
    if (head) result.push({ ...span, text: head });
    if (!inserted && left <= end) {
      if (insertion) result.push({ ...span, text: insertion });
      inserted = true;
    }
    const tail = span.text.slice(
      Math.max(0, Math.min(span.text.length, right - start)),
    );
    if (tail) result.push({ ...span, text: tail });
    position = end;
  }
  if (!inserted && insertion)
    result.push({ text: insertion, styles: spans.at(-1)?.styles });
  return result;
}
