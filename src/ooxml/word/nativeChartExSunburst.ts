import type { Element as XmlElement } from "@xmldom/xmldom";
import type { ChartExInput } from "./nativeChartExCommon.js";
import { parseChartExHierarchy } from "./nativeChartExHierarchy.js";
import type { NativeChartParseResult } from "./nativeChartModel.js";

export function parseSunburstChart(
  input: ChartExInput,
  series: XmlElement,
): NativeChartParseResult {
  const parsed = parseChartExHierarchy(input, series, "sunburst", [
    "tx",
    "dataLabels",
    "dataId",
  ]);
  return {
    kind: "projected",
    chart: {
      kind: "sunburstChart",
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
      sunburst: {
        parents: parsed.parents,
        showCategory: parsed.showCategory,
      },
      ...(parsed.dataLabels ? { dataLabels: parsed.dataLabels } : {}),
    },
  };
}
