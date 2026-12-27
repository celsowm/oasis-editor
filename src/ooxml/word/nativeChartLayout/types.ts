import type { ChartLabelPosition } from "@/ooxml/word/nativeChartModel.js";

export interface ChartXY {
  x: number;
  y: number;
}

export interface ChartBox extends ChartXY {
  width: number;
  height: number;
}

export type ChartMarkerShape = "circle" | "diamond" | "x";

/** Optional paint overrides carried by chartEx box-and-whisker primitives. */
export interface ChartPrimitiveStyle {
  /** `undefined` resolves to the series colour; `null` suppresses the fill. */
  fillColor?: string | null;
  /** `undefined` resolves to the series colour; `null` suppresses the stroke. */
  strokeColor?: string | null;
  /** Darken the resolved stroke colour by this factor (default line shade). */
  strokeShade?: number;
  /** Stroke width in scene pixels. */
  strokeWidth?: number;
  /** Shared palette slot for marks in the same treemap/sunburst group. */
  paletteIndex?: number;
  /** Semantic mark role (used by box-and-whisker charts). */
  role?: string;
}

export type ChartPrimitive =
  | ({
      kind: "rect";
      box: ChartBox;
      series: number;
      point: number;
    } & ChartPrimitiveStyle)
  | ({
      kind: "line";
      from: ChartXY;
      to: ChartXY;
      series: number;
      point?: number;
    } & ChartPrimitiveStyle)
  | ({
      kind: "polygon";
      points: ChartXY[];
      series: number;
    } & ChartPrimitiveStyle)
  | ({
      kind: "marker";
      center: ChartXY;
      radius: number;
      series: number;
      point: number;
      shape?: ChartMarkerShape;
    } & ChartPrimitiveStyle)
  | ({
      kind: "sector";
      center: ChartXY;
      radius: number;
      innerRadius: number;
      startAngle: number;
      endAngle: number;
      series: number;
      point: number;
    } & ChartPrimitiveStyle);

export interface ChartDataLabelAnchor {
  series: number;
  point: number;
  /** Original data value (not the stacked/percent normalized share). */
  value: number;
  x: number;
  y: number;
  position: ChartLabelPosition;
  inside?: boolean;
  /** Per-label number format (chartEx box-and-whisker). */
  formatCode?: string;
  /** Per-label gap from the anchor in scene pixels. */
  gap?: number;
  /** Per-label cap for the bottom of the label box in scene pixels. */
  maxBottom?: number;
  /** Label is configured per series instead of by model.dataLabels. */
  independent?: boolean;
}

export interface ChartScene {
  bounds: ChartBox;
  plot: ChartBox;
  title?: string;
  orientation: "vertical" | "horizontal" | "radial";
  ticks: { value: number; position: number }[];
  /** Numeric horizontal axis ticks for scatter charts. */
  xTicks?: { value: number; position: number }[];
  /** Secondary value-axis ticks of a combo chart (right side, vertical). */
  secondaryTicks?: { value: number; position: number }[];
  /** Radar: spoke ends with their category text, plus ring polygons. */
  radar?: {
    center: ChartXY;
    spokes: { index: number; end: ChartXY; angle: number; text: string }[];
    rings: { value: number; points: ChartXY[] }[];
  };
  categories: { index: number; text: string; position: number }[];
  legend: { series: number; point?: number; text: string }[];
  primitives: ChartPrimitive[];
  dataLabels: ChartDataLabelAnchor[];
  /** Measured within the space left by the treemap partition or sunburst ring sector. */
  tileLabels?: {
    box: ChartBox;
    text: string;
    point?: number;
    inside: boolean;
  }[];
}

export type ChartLayoutResult =
  | { kind: "scene"; scene: ChartScene }
  | { kind: "unsupported"; reason: string };
