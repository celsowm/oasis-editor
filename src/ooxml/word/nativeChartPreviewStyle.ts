import { getFontMetricsProvider } from "@/text/fonts/FontMetricsProvider.js";
import type {
  ChartTextMetrics,
  ChartTextRole,
  ResolvedChartStyle,
} from "./nativeChartDecorations.js";
import type { EditorThemeData } from "@/core/model.js";
import type { NativeChartModel } from "./nativeChartModel.js";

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

/** Theme accent slots used for chart series colours, in order. */
const THEME_ACCENT_SLOTS: readonly string[] = [
  "accent1",
  "accent2",
  "accent3",
  "accent4",
  "accent5",
  "accent6",
];

/** Fixed fallback colours when no theme is present or theme colours are off. */
const FIXED_TEXT_COLOR = "#1e293b";
const FIXED_GRID_COLOR = "#e2e8f0";
const FIXED_AXIS_COLOR = "#64748b";
const FIXED_PAPER_COLOR = "#ffffff";
const FIXED_INSIDE_LABEL_COLOR = "#ffffff";

export const CHART_PREVIEW_FONT = "Arial";

export function chartPreviewFontSize(role: ChartTextRole): number {
  return role === "title" ? 14 : role === "dataLabel" ? 10 : 11;
}

/**
 * Resolves a chart style from the document theme and model configuration.
 * Returns fixed fallbacks when no theme is available or the model opts out.
 */
export function resolveChartStyle(
  theme: EditorThemeData | undefined,
  model: NativeChartModel | undefined,
): ResolvedChartStyle {
  const useThemeColors = Boolean(theme?.colors && model?.style?.useThemeColors);
  const useThemeFonts = Boolean(theme?.fonts && model?.style?.useThemeFonts);
  const colors = theme?.colors ?? {};

  const seriesColors: string[] = [];
  for (let i = 0; i < (model?.series.length ?? 0); i += 1) {
    // Direct series formatting wins over theme accents and palettes.
    const direct = model?.series[i]?.seriesColor;
    if (direct && /^#[0-9A-Fa-f]{6}$/.test(direct)) {
      seriesColors.push(direct);
    } else if (useThemeColors) {
      const slot = THEME_ACCENT_SLOTS[i % THEME_ACCENT_SLOTS.length]!;
      seriesColors.push(colors[slot] ?? COLORS[i % COLORS.length]!);
    } else {
      const override = model?.style?.seriesColors?.[i];
      seriesColors.push(override ?? COLORS[i % COLORS.length]!);
    }
  }
  // A Pareto line overlays the single column series but takes the next
  // palette slot (or its own stroke colour) rather than the column colour.
  if (model?.kind === "paretoChart" && seriesColors.length < 2) {
    const direct = model.pareto?.lineColor;
    if (direct && /^#[0-9A-Fa-f]{6}$/.test(direct)) {
      seriesColors.push(direct);
    } else if (useThemeColors) {
      seriesColors.push(
        colors[THEME_ACCENT_SLOTS[1]!] ?? COLORS[1 % COLORS.length]!,
      );
    } else {
      const override = model.style?.seriesColors?.[1];
      seriesColors.push(override ?? COLORS[1 % COLORS.length]!);
    }
  }

  const textColor = colors.dk1 ?? FIXED_TEXT_COLOR;
  const gridColor = colors.lt2 ?? FIXED_GRID_COLOR;
  const axisColor = colors.dk2 ?? FIXED_AXIS_COLOR;

  const fontFor = (role: ChartTextRole): string => {
    if (!useThemeFonts) return CHART_PREVIEW_FONT;
    const scheme = role === "title" ? theme!.fonts!.major : theme!.fonts!.minor;
    return scheme?.latin ?? CHART_PREVIEW_FONT;
  };

  return {
    seriesColors,
    textColor,
    gridColor,
    axisColor,
    paperColor: model?.style?.areaFill ?? FIXED_PAPER_COLOR,
    insideLabelColor: FIXED_INSIDE_LABEL_COLOR,
    fontFor,
    useThemeFonts,
  };
}

/**
 * Resolves a single series colour, honouring per-series overrides and theme
 * accents. Falls back to the fixed palette.
 */
export function chartPreviewColor(
  series: number,
  point?: number,
  style?: ResolvedChartStyle,
): string {
  const index = point ?? series;
  if (style) {
    return style.seriesColors[index % style.seriesColors.length]!;
  }
  return COLORS[((index % COLORS.length) + COLORS.length) % COLORS.length]!;
}

/** Shared advances and baseline metrics, independent of a Canvas instance. */
export function measureChartPreviewText(
  text: string,
  role: ChartTextRole,
  style?: ResolvedChartStyle,
): ChartTextMetrics {
  const provider = getFontMetricsProvider();
  const size = chartPreviewFontSize(role);
  const bold = role === "title";
  const font = style?.fontFor(role) ?? CHART_PREVIEW_FONT;
  let width = 0;
  for (const char of text) {
    width +=
      provider.getAdvanceWidthPx(
        font,
        bold,
        false,
        char.codePointAt(0)!,
        size,
      ) ?? size * 0.6;
  }
  const vertical = provider.getVerticalMetricsPx(font, bold, false, size);
  return {
    width,
    ascent: vertical?.ascent ?? size * 0.8,
    descent: vertical?.descent ?? size * 0.2,
  };
}
