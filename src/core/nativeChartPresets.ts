import type {
  ChartKind,
  NativeChartModel,
  NativeChartStyleConfig,
} from "@/ooxml/word/nativeChartModel.js";

/** Declarative chart design presets (OX-021 R). IDs are stable API. */
export interface NativeChartPaletteDef {
  id: string;
  labelKey: string;
  /** `theme` resolves series colours from document accent slots. */
  theme?: true;
  colors: readonly string[];
}

export interface NativeChartStylePresetDef {
  id: string;
  labelKey: string;
  /** Office chart style id stored in `NativeChartStyleConfig.chartStyle`. */
  chartStyle: string;
  kinds?: readonly ChartKind[];
  gridlines: boolean;
}

export interface NativeChartQuickLayoutDef {
  id: string;
  labelKey: string;
  kinds?: readonly ChartKind[];
  title: boolean;
  legend: false | "t" | "b" | "l" | "r";
  gridlines: boolean;
  dataLabels: boolean;
}

export const NATIVE_CHART_PALETTES: readonly NativeChartPaletteDef[] = [
  {
    id: "theme-accents",
    labelKey: "chart.palette.themeAccents",
    theme: true,
    colors: [],
  },
  {
    id: "classic",
    labelKey: "chart.palette.classic",
    colors: ["#4472C4", "#ED7D31", "#A5A5A5", "#FFC000", "#5B9BD5", "#70AD47"],
  },
  {
    id: "cool",
    labelKey: "chart.palette.cool",
    colors: ["#1F4E79", "#2E75B6", "#00B0F0", "#7030A0", "#00B050", "#548235"],
  },
  {
    id: "warm",
    labelKey: "chart.palette.warm",
    colors: ["#C00000", "#ED7D31", "#FFC000", "#BF8F00", "#843C0C", "#FF6699"],
  },
  {
    id: "monochrome",
    labelKey: "chart.palette.monochrome",
    colors: ["#262626", "#595959", "#7F7F7F", "#A6A6A6", "#BFBFBF", "#D9D9D9"],
  },
];

export const NATIVE_CHART_STYLE_PRESETS: readonly NativeChartStylePresetDef[] =
  [
    {
      id: "style-1",
      labelKey: "chart.style.default",
      chartStyle: "201",
      gridlines: true,
    },
    {
      id: "style-2",
      labelKey: "chart.style.clean",
      chartStyle: "202",
      gridlines: false,
    },
    {
      id: "style-3",
      labelKey: "chart.style.gridded",
      chartStyle: "203",
      kinds: ["barChart", "lineChart", "areaChart", "scatterChart"],
      gridlines: true,
    },
  ];

export const NATIVE_CHART_QUICK_LAYOUTS: readonly NativeChartQuickLayoutDef[] =
  [
    {
      id: "layout-1",
      labelKey: "chart.layout.titleLegendBottom",
      title: true,
      legend: "b",
      gridlines: true,
      dataLabels: false,
    },
    {
      id: "layout-2",
      labelKey: "chart.layout.titleOnly",
      title: true,
      legend: false,
      gridlines: true,
      dataLabels: false,
    },
    {
      id: "layout-3",
      labelKey: "chart.layout.labelsNoLegend",
      title: true,
      legend: false,
      gridlines: false,
      dataLabels: true,
    },
    {
      id: "layout-4",
      labelKey: "chart.layout.legendRight",
      title: false,
      legend: "r",
      gridlines: true,
      dataLabels: false,
    },
  ];

function appliesTo(
  kinds: readonly ChartKind[] | undefined,
  kind: ChartKind,
): boolean {
  return !kinds || kinds.includes(kind);
}

export function listNativeChartStylePresets(
  kind: ChartKind,
): readonly NativeChartStylePresetDef[] {
  return NATIVE_CHART_STYLE_PRESETS.filter((p) => appliesTo(p.kinds, kind));
}

export function listNativeChartQuickLayouts(
  kind: ChartKind,
): readonly NativeChartQuickLayoutDef[] {
  return NATIVE_CHART_QUICK_LAYOUTS.filter((p) => appliesTo(p.kinds, kind));
}

export type NativeChartPresetRef =
  | { type: "palette"; id: string }
  | { type: "style"; id: string }
  | { type: "layout"; id: string };

/**
 * Pure preset application: returns the model patched by the preset, or null
 * when the preset id is unknown or not applicable to the chart family.
 * Direct per-series formatting (`seriesColor`) is never touched; palettes
 * only write the style-level colour list.
 */
export function applyNativeChartPreset(
  model: NativeChartModel,
  ref: NativeChartPresetRef,
): NativeChartModel | null {
  const style: NativeChartStyleConfig = { ...(model.style ?? {}) };
  const next: NativeChartModel = { ...model };
  if (ref.type === "palette") {
    const palette = NATIVE_CHART_PALETTES.find((p) => p.id === ref.id);
    if (!palette) return null;
    if (palette.theme) {
      style.useThemeColors = true;
      delete style.seriesColors;
    } else {
      style.useThemeColors = false;
      style.seriesColors = [...palette.colors];
    }
  } else if (ref.type === "style") {
    const preset = NATIVE_CHART_STYLE_PRESETS.find((p) => p.id === ref.id);
    if (!preset || !appliesTo(preset.kinds, model.kind)) return null;
    style.chartStyle = preset.chartStyle;
    style.gridlines = { visible: preset.gridlines };
  } else {
    const layout = NATIVE_CHART_QUICK_LAYOUTS.find((p) => p.id === ref.id);
    if (!layout || !appliesTo(layout.kinds, model.kind)) return null;
    style.title = { ...(style.title ?? {}), visible: layout.title };
    // Rendering follows `title` / `legendPosition`; the style flags only
    // mirror them (same convention as the toggle commands).
    if (layout.title) next.title = model.title ?? "Chart Title";
    else delete next.title;
    style.legend = layout.legend
      ? { visible: true, position: layout.legend }
      : { visible: false };
    if (layout.legend) next.legendPosition = layout.legend;
    else delete next.legendPosition;
    style.gridlines = { visible: layout.gridlines };
    if (layout.dataLabels) next.dataLabels = { showValue: true };
    else delete next.dataLabels;
  }
  next.style = style;
  return next;
}
