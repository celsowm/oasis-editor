// Font-aware layout shared by the two readers of the read-only DSP scene.
// Keep this outside the source/worker-safe drawing parser.
import { getFontMetricsProvider } from "@/text/fonts/FontMetricsProvider.js";
import type { CachedSmartArtText } from "./smartArtCachedScene.js";

type Paragraph = CachedSmartArtText["paragraphs"][number];
export interface CachedSmartArtLabel {
  text: string;
  x: number;
  baseline: number;
  size: number;
  family: string;
  color: string;
  bold: boolean;
  italic: boolean;
}
function width(text: string, p: Paragraph): number {
  const provider = getFontMetricsProvider();
  let result = 0;
  for (const character of text)
    result +=
      provider.getAdvanceWidthPx(
        p.family,
        p.bold,
        p.italic,
        character.codePointAt(0)!,
        p.size,
      ) ?? p.size * 0.6;
  return result;
}
function lines(
  text: string,
  p: Paragraph,
  available: number,
  wrap: boolean,
): string[] {
  if (!wrap || available <= 0) return [text];
  const result: string[] = [];
  let line = "",
    lineWidth = 0;
  // Wrap at spaces first; break overlong tokens at Unicode code point boundaries.
  for (const word of text.split(/\s+/)) {
    const token = (line ? " " : "") + word;
    if (line && lineWidth + width(token, p) > available) {
      result.push(line);
      line = "";
      lineWidth = 0;
    }
    for (const ch of (line ? " " : "") + word) {
      const w = width(ch, p);
      if (line && lineWidth + w > available) {
        result.push(line);
        line = "";
        lineWidth = 0;
      }
      line += ch;
      lineWidth += w;
    }
  }
  result.push(line);
  return result;
}
export function layoutSmartArtCachedText(
  text: CachedSmartArtText,
): CachedSmartArtLabel[] {
  const provider = getFontMetricsProvider(),
    { box } = text;
  if (box.width <= 0 || box.height <= 0) return [];
  const labels: CachedSmartArtLabel[] = [];
  let total = 0;
  for (const [index, p] of text.paragraphs.entries()) {
    const metrics = provider.getVerticalMetricsPx(
      p.family,
      p.bold,
      p.italic,
      p.size,
    ) ?? { ascent: p.size * 0.8, descent: p.size * 0.2 };
    const natural =
      provider.getNaturalLineHeightPx(p.family, p.bold, p.italic, p.size) ??
      p.size * 1.2;
    const step = Math.max(p.size * 0.1, natural * p.lineSpacing);
    total += p.before * p.size;
    for (const line of lines(p.text, p, box.width, text.wrap)) {
      const w = width(line, p);
      labels.push({
        text: line,
        x:
          box.x +
          (p.align === "ctr"
            ? (box.width - w) / 2
            : p.align === "r"
              ? box.width - w
              : 0),
        baseline:
          total +
          (step - metrics.ascent - metrics.descent) / 2 +
          metrics.ascent,
        size: p.size,
        family: p.family,
        color: p.color,
        bold: p.bold,
        italic: p.italic,
      });
      total += step;
    }
    if (index < text.paragraphs.length - 1) total += p.after * p.size;
  }
  const offset =
    box.y +
    Math.max(
      0,
      text.anchor === "ctr"
        ? (box.height - total) / 2
        : text.anchor === "b"
          ? box.height - total
          : 0,
    );
  return labels
    .map((label) => ({ ...label, baseline: label.baseline + offset }))
    .filter((label) => label.baseline <= box.y + box.height);
}
