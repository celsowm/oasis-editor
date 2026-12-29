import type { EditorRubyAlign, EditorTextStyle } from "@/core/model.js";

const graphemeSegmenter =
  typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : undefined;

export function segmentRubyReading(text: string): string[] {
  const clusters: string[] = graphemeSegmenter
    ? Array.from(graphemeSegmenter.segment(text), (segment) => segment.segment)
    : [];
  if (!graphemeSegmenter) {
    for (const char of Array.from(text)) {
      if (
        clusters.length &&
        (/\p{Mark}/u.test(char) ||
          char === "\u200d" ||
          clusters.at(-1)!.endsWith("\u200d"))
      )
        clusters[clusters.length - 1] += char;
      else clusters.push(char);
    }
  }
  return clusters;
}

/** Compute the visual origin of each reading cluster within a ruby group. */
export function placeRubyReading(
  text: string,
  groupWidth: number,
  align: EditorRubyAlign,
  measure: (text: string) => number,
): Array<{ text: string; x: number }> {
  const clusters = segmentRubyReading(text);
  if (!clusters.length) return [];
  if (align !== "distributeLetter" && align !== "distributeSpace") {
    const spare = Math.max(0, groupWidth - measure(text));
    return [
      {
        text,
        x:
          align === "left"
            ? 0
            : align === "right" || align === "rightVertical"
              ? spare
              : spare / 2,
      },
    ];
  }
  const widths = clusters.map(measure);
  const spare = Math.max(
    0,
    groupWidth - widths.reduce((sum, width) => sum + width, 0),
  );
  if (clusters.length === 1) return [{ text, x: spare / 2 }];
  const gap =
    spare /
    (align === "distributeLetter" ? clusters.length - 1 : clusters.length);
  let x = align === "distributeSpace" ? gap / 2 : 0;
  return clusters.map((cluster, index) => {
    const result = { text: cluster, x };
    x += widths[index]! + gap;
    return result;
  });
}

/** Place styled reading spans without splitting grapheme clusters. */
export function placeStyledRubyReading(
  spans: ReadonlyArray<{ text: string; styles?: EditorTextStyle }>,
  groupWidth: number,
  align: EditorRubyAlign,
  measure: (text: string, style: EditorTextStyle | undefined) => number,
): Array<{ text: string; x: number; styles?: EditorTextStyle }> {
  const text = spans.map((span) => span.text).join("");
  const clusters = segmentRubyReading(text);
  let offset = 0;
  let spanEnd = spans[0]?.text.length ?? 0;
  let spanIndex = 0;
  const pieces = clusters.map((cluster) => {
    while (offset >= spanEnd && spanIndex < spans.length - 1) {
      spanEnd += spans[++spanIndex]!.text.length;
    }
    offset += cluster.length;
    return { text: cluster, styles: spans[spanIndex]?.styles };
  });
  if (!pieces.length) return [];
  const widths = pieces.map((piece) => measure(piece.text, piece.styles));
  const spare = Math.max(0, groupWidth - widths.reduce((a, b) => a + b, 0));
  const distributed =
    align === "distributeLetter" || align === "distributeSpace";
  const gap =
    distributed && pieces.length > 1
      ? spare /
        (align === "distributeLetter" ? pieces.length - 1 : pieces.length)
      : 0;
  let x = distributed
    ? pieces.length === 1
      ? spare / 2
      : align === "distributeSpace"
        ? gap / 2
        : 0
    : align === "left"
      ? 0
      : align === "right" || align === "rightVertical"
        ? spare
        : spare / 2;
  return pieces.map((piece, index) => {
    const placed = { ...piece, x };
    x += widths[index]! + gap;
    return placed;
  });
}
