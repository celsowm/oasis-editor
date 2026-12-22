import type { DocContext } from "@/export/docx/docxTypes.js";
import { OFFICE_REL_NS } from "@/export/docx/xmlUtils.js";
import { CHART_NS } from "@/export/docx/nativeChartXml.js";
import { buildDrawingContainerXml } from "./drawingContainerXml.js";

const A_NS = "http://schemas.openxmlformats.org/drawingml/2006/main";
const CHART_GRAPHIC_URI =
  "http://schemas.openxmlformats.org/drawingml/2006/chart";

/**
 * Serialize an authored inline chart run (`w:drawing` referencing a generated
 * ChartML part). Returns null if the part context did not allocate a chart.
 */
export function serializeNativeChartRun(
  runId: string,
  rId: string,
  context: DocContext,
  rPrXml: string,
): string | null {
  const chart = context.charts.find((entry): boolean => entry.rId === rId);
  if (!chart || chart.runId !== runId) return null;
  const graphicXml =
    `<a:graphic xmlns:a="${A_NS}">` +
    `<a:graphicData uri="${CHART_GRAPHIC_URI}">` +
    `<c:chart xmlns:c="${CHART_NS}" xmlns:r="${OFFICE_REL_NS}" r:id="${rId}"/>` +
    "</a:graphicData></a:graphic>";
  const drawing = buildDrawingContainerXml({
    cx: chart.cx,
    cy: chart.cy,
    floating: chart.floating,
    docPrId: chart.docPrId,
    docPrName: "Chart",
    altAttr: "",
    graphicXml,
  });
  return `<w:r>${rPrXml}${drawing}</w:r>`;
}
