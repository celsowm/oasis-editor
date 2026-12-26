import type { DocContext } from "@/export/docx/docxTypes.js";
import { OFFICE_REL_NS } from "@/export/docx/xmlUtils.js";
import { DIAGRAM_NS, DRAWING_NS } from "@/ooxml/word/smartArtDiagramData.js";
import { buildDrawingContainerXml } from "./drawingContainerXml.js";

export function serializeNativeSmartArtRun(
  runId: string,
  context: DocContext,
  rPrXml: string,
): string {
  const diagram = context.smartArts.find((entry) => entry.runId === runId);
  if (!diagram) throw new Error("Missing native SmartArt export context");
  const attributes = diagram.parts
    .filter((part) => part.attribute !== "drawing")
    .map((part) => ` r:${part.attribute}="${part.rId}"`)
    .join("");
  const graphicXml = `<a:graphic xmlns:a="${DRAWING_NS}"><a:graphicData uri="${DIAGRAM_NS}"><dgm:relIds xmlns:dgm="${DIAGRAM_NS}" xmlns:r="${OFFICE_REL_NS}"${attributes}/></a:graphicData></a:graphic>`;
  return `<w:r>${rPrXml}${buildDrawingContainerXml({
    cx: diagram.cx,
    cy: diagram.cy,
    floating: undefined,
    docPrId: diagram.docPrId,
    docPrName: "SmartArt",
    altAttr: "",
    graphicXml,
  })}</w:r>`;
}
