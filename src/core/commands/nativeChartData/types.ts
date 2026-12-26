import type {
  ChartKind,
  ChartDataLabelModel,
  NativeChartModel,
  NativeChartStyleConfig,
  NativeChartValueAxisScale,
} from "@/ooxml/word/nativeChartModel.js";
import type {
  EditorNativeChartDataDraft,
  EditorNativeChartDataDraftSeries,
} from "@/core/model.js";

export type { NativeChartModel, NativeChartStyleConfig };

/**
 * Editable data draft for one chart. Series keep their original `index`/`order`
 * identities across edits so adding/removing rows never renumbers or rewrites
 * unrelated series caches.
 */
export type NativeChartDataDraftSeries = EditorNativeChartDataDraftSeries;
export type NativeChartDataDraft = EditorNativeChartDataDraft;

export interface NativeChartDataParseOptions {
  /** Permit editing cached data for source-backed formulas with supported refs. */
  allowSourceFormulas?: boolean;
  /** Preserve the source model's exact series/point shape for workbook safety. */
  lockShape?: boolean;
}

export type NativeChartDataErrorCode =
  | "kind-mismatch"
  | "no-series"
  | "too-many-series"
  | "no-points"
  | "too-many-points"
  | "invalid-series-identity"
  | "duplicate-series-index"
  | "duplicate-series-order"
  | "invalid-number"
  | "invalid-shape"
  | "unsupported-formula";

export interface NativeChartDataError {
  code: NativeChartDataErrorCode;
  field: "series" | "name" | "value" | "category" | "xValue";
  seriesPosition?: number;
  seriesIndex?: number;
  pointIndex?: number;
}

export type NativeChartDataParseResult =
  | { ok: true; model: NativeChartModel }
  | { ok: false; errors: NativeChartDataError[] };

export interface SelectedNativeChartData {
  model: NativeChartModel;
  sourceBacked: boolean;
}

/**
 * Options for updating an authored chart's model-level properties (title,
 * legend, axes, style, chart type, etc.). Only fields present in the payload
 * are changed; absent fields are preserved.
 */
export interface UpdateNativeChartPropertiesOptions {
  kind?: ChartKind;
  title?: string | null;
  direction?: "bar" | "col" | null;
  grouping?: string | null;
  legendPosition?: string | null;
  numberFormat?: string | null;
  dataLabels?: ChartDataLabelModel | null;
  firstSliceAngle?: number | null;
  holeSize?: number | null;
  varyColors?: boolean | null;
  scatterStyle?: string | null;
  style?: NativeChartStyleConfig | null;
  valueAxisScale?: NativeChartValueAxisScale | null;
  /** Chart-area fill (#RRGGBB) or null to clear. */
  areaFill?: string | null;
  /** Direct colour (#RRGGBB) for one series by series index; null clears. */
  seriesColor?: { series: number; color: string | null };
  /** Symmetric fixed-value error bars on one series; value null clears. */
  errorBars?: { series: number; value: number | null };
  /** Toggle a linear trendline on one series (by series index). */
  trendline?: { series: number; enabled: boolean };
}
