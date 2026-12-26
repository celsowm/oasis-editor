// Original, schema-based DiagramML layout/style/color definitions.
// Word layout execution and visual parity must be qualified separately.
import type { SmartArtModel } from "@/ooxml/word/smartArtModel.js";
import {
  DIAGRAM_DRAWING_CONTENT,
  DIAGRAM_DRAWING_REL,
  serializeDiagramData,
} from "@/ooxml/word/smartArtDiagramData.js";
import { serializeSmartArtDrawingCache } from "@/ooxml/word/smartArtDrawingCache.js";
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
  includeCache = false,
): Omit<DocSmartArtPart, "xml">[] {
  const parts: Omit<DocSmartArtPart, "xml">[] = partTypes.map(
    ([name, attribute, relationship, contentType]) => ({
      attribute,
      relationship,
      rId: `rIdOasisDiagram${number}${attribute}`,
      path: `word/diagrams/${name}${number}.xml`,
      contentType: `application/vnd.openxmlformats-officedocument.drawingml.${contentType}+xml`,
    }),
  );
  if (includeCache)
    parts.push({
      attribute: "drawing",
      relationship: DIAGRAM_DRAWING_REL,
      rId: `rIdOasisDiagram${number}drawing`,
      path: `word/diagrams/drawing${number}.xml`,
      contentType: DIAGRAM_DRAWING_CONTENT,
    });
  return parts;
}

export function serializeNativeSmartArtParts(
  model: SmartArtModel,
  number: number,
  cacheDimensions?: { width: number; height: number },
): DocSmartArtPart[] {
  const descriptors = smartArtPartDescriptors(
    number,
    cacheDimensions !== undefined,
  );
  const cache = cacheDimensions
    ? serializeSmartArtDrawingCache(
        model,
        cacheDimensions.width,
        cacheDimensions.height,
        descriptors[4]!.rId,
      )
    : undefined;
  const xml = [
    cache?.data ?? serializeDiagramData(model),
    layoutDefinition(model.layout),
    styleDefinition(),
    colorDefinition(model.palette),
    ...(cache ? [cache.drawing] : []),
  ];
  return descriptors.map((part, index) => ({
    ...part,
    xml: xml[index]!,
  }));
}
