import type {
  ChartKind,
  NativeChartModel,
} from "@/ooxml/word/nativeChartModel.js";

/** Placement contract for source-backed native chart anchors. */
export type ChartWrap = "square" | "topAndBottom" | "front" | "behind";

export interface NativeChartAnchorPlacement {
  horizontal: "column" | "page" | "margin";
  vertical: "paragraph" | "page" | "margin";
  x: number;
  y: number;
  wrap: ChartWrap;
  relativeHeight: number;
  distances: { top: number; right: number; bottom: number; left: number };
  locked: boolean;
  allowOverlap: boolean;
}

/**
 * Authored inline native chart stored directly in the editor model. Unlike an
 * opaque source-backed chart, its dimensions and cached chart model are owned
 * by Oasis and serialized into a new ChartML part on DOCX export.
 */
export interface EditorNativeChartData {
  /** Inline drawing width in CSS pixels (`wp:extent/@cx`, originally EMU). */
  width: number;
  /** Inline drawing height in CSS pixels (`wp:extent/@cy`, originally EMU). */
  height: number;
  model: NativeChartModel;
}

/** Editable cached data for one chart series, retaining its OOXML identity. */
export interface EditorNativeChartDataDraftSeries {
  index: number;
  order: number;
  name: string;
  values: string[];
  categories?: string[];
  xValues?: string[];
}

/** Editable cached data draft for either an authored or a source-backed chart. */
export interface EditorNativeChartDataDraft {
  kind: ChartKind;
  pointCount: number;
  series: EditorNativeChartDataDraftSeries[];
}
