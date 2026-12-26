import type {
  ChartKind,
  NativeChartModel,
} from "@/ooxml/word/nativeChartModel.js";
import type { ChartBox, ChartLayoutResult, ChartScene } from "./types.js";

export interface ChartLayoutContext {
  model: NativeChartModel;
  scene: ChartScene;
  count: number;
  plot: ChartBox;
  horizontal: boolean;
  isBubble: boolean;
}

export type ChartFamilyLayout = (ctx: ChartLayoutContext) => ChartLayoutResult;

export type ChartFamilyOrientation =
  "radial" | "horizontal" | "vertical" | "axis";

export type ChartFamilyPointLimit = "categories" | "large" | "boxWhisker";

export type ChartFamilyGrouping = "forbidden" | "basic" | "stacking";

export interface ChartFamilyEntry {
  kinds: readonly ChartKind[];
  orientation: ChartFamilyOrientation;
  usesXValues: boolean;
  grouping: ChartFamilyGrouping;
  pointLimit: ChartFamilyPointLimit;
  /** Reason returned when a large-input family receives zero data points. */
  emptyReason?: string;
  layout: ChartFamilyLayout;
}
