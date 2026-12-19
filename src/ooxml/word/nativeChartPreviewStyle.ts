import { getFontMetricsProvider } from "@/text/fonts/FontMetricsProvider.js";
import type {
  ChartTextMetrics,
  ChartTextRole,
} from "./nativeChartDecorations.js";

/** Provisional deterministic palette shared by chart preview backends. */
const COLORS = [
  "#4472c4",
  "#ed7d31",
  "#70ad47",
  "#a5a5a5",
  "#ffc000",
  "#5b9bd5",
  "#8064a2",
];

export function chartPreviewColor(series: number, point?: number): string {
  const index = point ?? series;
  return COLORS[((index % COLORS.length) + COLORS.length) % COLORS.length]!;
}

export const CHART_PREVIEW_FONT = "Arial";

export function chartPreviewFontSize(role: ChartTextRole): number {
  return role === "title" ? 14 : role === "dataLabel" ? 10 : 11;
}

/** Shared advances and baseline metrics, independent of a Canvas instance. */
export function measureChartPreviewText(
  text: string,
  role: ChartTextRole,
): ChartTextMetrics {
  const provider = getFontMetricsProvider();
  const size = chartPreviewFontSize(role);
  const bold = role === "title";
  let width = 0;
  for (const char of text) {
    width +=
      provider.getAdvanceWidthPx(
        CHART_PREVIEW_FONT,
        bold,
        false,
        char.codePointAt(0)!,
        size,
      ) ?? size * 0.6;
  }
  const vertical = provider.getVerticalMetricsPx(
    CHART_PREVIEW_FONT,
    bold,
    false,
    size,
  );
  return {
    width,
    ascent: vertical?.ascent ?? size * 0.8,
    descent: vertical?.descent ?? size * 0.2,
  };
}
