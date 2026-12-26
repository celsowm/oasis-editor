// Original, schema-based DiagramML layout/style/color definitions.
// Word layout execution and visual parity must be qualified separately.
import type {
  SmartArtLayout,
  SmartArtModel,
} from "@/ooxml/word/smartArtModel.js";
import {
  diagramLayoutId,
  diagramXml,
  serializeDiagramData,
  SMARTART_COLORS_ID,
  SMARTART_STYLE_ID,
} from "@/ooxml/word/smartArtDiagramData.js";
import type { DocSmartArtPart } from "./docxTypes.js";

const algorithms: Record<SmartArtLayout, string> = {
  orgChart: "hierRoot",
  hierarchy: "hierRoot",
  process: "lin",
  cycle: "cycle",
  list: "lin",
  relationship: "cycle",
  matrix: "snake",
  pyramid: "pyra",
  unknown: "lin",
};

function layoutDefinition(layout: SmartArtLayout): string {
  const algorithm = algorithms[layout];
  // A layout node selects each logical descendant; the data part retains the
  // parent/child graph even when the visual algorithm is not hierarchical.
  const shape =
    layout === "cycle" || layout === "relationship" ? "ellipse" : "rect";
  return diagramXml(
    "layoutDef",
    ` uniqueId="${diagramLayoutId(layout)}" minVer="12.0" defStyle="${SMARTART_STYLE_ID}"`,
    `<dgm:title val="Oasis ${layout}"/><dgm:layoutNode name="diagram"><dgm:alg type="${algorithm}"/><dgm:shape type="none"/><dgm:presOf axis="self" ptType="doc"/><dgm:forEach axis="des" ptType="node"><dgm:layoutNode name="node" styleLbl="node"><dgm:alg type="tx"/><dgm:shape type="${shape}"/><dgm:presOf axis="self" ptType="node"/></dgm:layoutNode></dgm:forEach></dgm:layoutNode>`,
  );
}

function styleDefinition(): string {
  return diagramXml(
    "styleDef",
    ` uniqueId="${SMARTART_STYLE_ID}" minVer="12.0"`,
    '<dgm:title val="Oasis basic"/><dgm:styleLbl name="node"><dgm:style><a:lnRef idx="1"><a:schemeClr val="accent1"/></a:lnRef><a:fillRef idx="1"><a:schemeClr val="accent1"/></a:fillRef><a:effectRef idx="0"><a:schemeClr val="accent1"/></a:effectRef><a:fontRef idx="minor"><a:schemeClr val="lt1"/></a:fontRef></dgm:style></dgm:styleLbl>',
  );
}

function colorDefinition(): string {
  return diagramXml(
    "colorsDef",
    ` uniqueId="${SMARTART_COLORS_ID}" minVer="12.0"`,
    '<dgm:title val="Oasis blue"/><dgm:styleLbl name="node"><dgm:fillClrLst><a:srgbClr val="4472C4"/></dgm:fillClrLst><dgm:linClrLst><a:srgbClr val="264478"/></dgm:linClrLst><dgm:txFillClrLst><a:srgbClr val="FFFFFF"/></dgm:txFillClrLst></dgm:styleLbl>',
  );
}

const partTypes = [
  ["data", "dm", "diagramData", "diagramData"],
  ["layout", "lo", "diagramLayout", "diagramLayout"],
  ["style", "qs", "diagramQuickStyle", "diagramStyle"],
  ["colors", "cs", "diagramColors", "diagramColors"],
] as const;

export function smartArtPartDescriptors(
  number: number,
): Omit<DocSmartArtPart, "xml">[] {
  return partTypes.map(([name, attribute, relationship, contentType]) => ({
    attribute,
    relationship,
    rId: `rIdOasisDiagram${number}${attribute}`,
    path: `word/diagrams/${name}${number}.xml`,
    contentType: `application/vnd.openxmlformats-officedocument.drawingml.${contentType}+xml`,
  }));
}

export function serializeNativeSmartArtParts(
  model: SmartArtModel,
  number: number,
): DocSmartArtPart[] {
  const xml = [
    serializeDiagramData(model),
    layoutDefinition(model.layout),
    styleDefinition(),
    colorDefinition(),
  ];
  return smartArtPartDescriptors(number).map((part, index) => ({
    ...part,
    xml: xml[index]!,
  }));
}
