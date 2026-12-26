// Original, schema-based DiagramML layout/style/color definitions.
// Word layout execution and visual parity must be qualified separately.
import type { SmartArtModel } from "@/ooxml/word/smartArtModel.js";
import { serializeDiagramData } from "@/ooxml/word/smartArtDiagramData.js";
import {
  layoutDefinition,
  styleDefinition,
  colorDefinition,
} from "@/ooxml/word/smartArtDiagramDefinitions.js";
import type { DocSmartArtPart } from "./docxTypes.js";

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
