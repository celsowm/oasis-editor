import type { ChartKind } from "@/ooxml/word/nativeChartModel.js";
import { layoutBoxWhisker } from "./boxWhisker.js";
import { layoutCartesian } from "./cartesian.js";
import type { ChartFamilyEntry } from "./familyTypes.js";
import { layoutFunnel } from "./funnel.js";
import { layoutHistogram } from "./histogram.js";
import { layoutPareto } from "./pareto.js";
import { layoutRadar } from "./radar.js";
import { layoutRadial } from "./radial.js";
import { layoutScatter } from "./scatter.js";
import { layoutStock } from "./stock.js";
import { layoutSunburst } from "./sunburst.js";
import { layoutTreemap } from "./treemap.js";
import { layoutWaterfall } from "./waterfall.js";

const CHART_FAMILIES: readonly ChartFamilyEntry[] = [
  {
    kinds: ["pieChart", "doughnutChart"],
    orientation: "radial",
    usesXValues: false,
    grouping: "basic",
    pointLimit: "categories",
    layout: layoutRadial,
  },
  {
    kinds: ["radarChart"],
    orientation: "radial",
    usesXValues: false,
    grouping: "basic",
    pointLimit: "categories",
    layout: layoutRadar,
  },
  {
    kinds: ["barChart", "lineChart", "areaChart"],
    orientation: "axis",
    usesXValues: false,
    grouping: "stacking",
    pointLimit: "categories",
    layout: layoutCartesian,
  },
  {
    kinds: ["scatterChart", "bubbleChart"],
    orientation: "vertical",
    usesXValues: true,
    grouping: "basic",
    pointLimit: "categories",
    layout: layoutScatter,
  },
  {
    kinds: ["stockChart"],
    orientation: "vertical",
    usesXValues: false,
    grouping: "basic",
    pointLimit: "categories",
    layout: layoutStock,
  },
  {
    kinds: ["waterfallChart"],
    orientation: "vertical",
    usesXValues: false,
    grouping: "forbidden",
    pointLimit: "categories",
    layout: layoutWaterfall,
  },
  {
    kinds: ["funnelChart"],
    orientation: "horizontal",
    usesXValues: false,
    grouping: "forbidden",
    pointLimit: "categories",
    layout: layoutFunnel,
  },
  {
    kinds: ["treemapChart"],
    orientation: "radial",
    usesXValues: false,
    grouping: "forbidden",
    pointLimit: "categories",
    emptyReason: "empty-treemap-data",
    layout: layoutTreemap,
  },
  {
    kinds: ["sunburstChart"],
    orientation: "radial",
    usesXValues: false,
    grouping: "forbidden",
    pointLimit: "categories",
    emptyReason: "empty-sunburst-data",
    layout: layoutSunburst,
  },
  {
    kinds: ["histogramChart"],
    orientation: "vertical",
    usesXValues: false,
    grouping: "forbidden",
    pointLimit: "large",
    emptyReason: "empty-histogram-data",
    layout: layoutHistogram,
  },
  {
    kinds: ["paretoChart"],
    orientation: "vertical",
    usesXValues: false,
    grouping: "forbidden",
    pointLimit: "large",
    emptyReason: "empty-pareto-data",
    layout: layoutPareto,
  },
  {
    kinds: ["boxWhiskerChart"],
    orientation: "vertical",
    usesXValues: false,
    grouping: "forbidden",
    pointLimit: "boxWhisker",
    emptyReason: "empty-box-whisker-data",
    layout: layoutBoxWhisker,
  },
];

export function findChartFamily(kind: ChartKind): ChartFamilyEntry | undefined {
  return CHART_FAMILIES.find((entry) => entry.kinds.includes(kind));
}
