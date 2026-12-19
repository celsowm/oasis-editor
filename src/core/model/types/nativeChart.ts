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
