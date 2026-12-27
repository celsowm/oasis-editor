import type { Element as XmlElement } from "@xmldom/xmldom";
import { child, children, type ChartExInput } from "./nativeChartExCommon.js";
import { parseChartExHierarchy } from "./nativeChartExHierarchy.js";
import type {
  NativeChartModel,
  NativeChartParseResult,
} from "./nativeChartModel.js";

function parentLayout(
  series: XmlElement,
): NonNullable<NativeChartModel["treemap"]>["parentLabels"] {
  const layout = child(series, "layoutPr");
  if (!layout) return "none";
  const entries = children(layout);
  if (!entries.length) return "none";
  if (entries.length === 1 && entries[0]!.localName === "parentLabelLayout") {
    const value = entries[0]!.getAttribute("val");
    if (value === "none" || value === "banner" || value === "overlapping") {
      return value;
    }
  }
  throw new Error("unsupported-chartex-layout-properties");
}

export function parseTreemapChart(
  input: ChartExInput,
  series: XmlElement,
): NativeChartParseResult {
  const parsed = parseChartExHierarchy(input, series, "treemap", [
    "tx",
    "dataLabels",
    "dataId",
    "layoutPr",
  ]);
  return {
    kind: "projected",
    chart: {
      kind: "treemapChart",
      ...parsed.presentation,
      axisIds: [],
      series: [
        {
          index: 0,
          order: 0,
          categories: parsed.categories,
          values: parsed.values,
        },
      ],
      treemap: {
        parents: parsed.parents,
        parentLabels: parentLayout(series),
        showCategory: parsed.showCategory,
      },
      ...(parsed.dataLabels ? { dataLabels: parsed.dataLabels } : {}),
    },
  };
}
