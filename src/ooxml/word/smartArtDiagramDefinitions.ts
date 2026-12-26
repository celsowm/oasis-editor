// Original schema-based DiagramML definitions, shared by export and the
// strict authored-source recognizer. These are not Word gallery equivalents.
import { smartArtPaint } from "./smartArtPalette.js";
import type { SmartArtLayout, SmartArtPalette } from "./smartArtTypes.js";
import {
  diagramLayoutId,
  diagramXml,
  diagramColorId,
  SMARTART_STYLE_ID,
} from "./smartArtDiagramData.js";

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

export function layoutDefinition(layout: SmartArtLayout): string {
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

export function styleDefinition(): string {
  return diagramXml(
    "styleDef",
    ` uniqueId="${SMARTART_STYLE_ID}" minVer="12.0"`,
    '<dgm:title val="Oasis basic"/><dgm:styleLbl name="node"><dgm:style><a:lnRef idx="1"><a:schemeClr val="accent1"/></a:lnRef><a:fillRef idx="1"><a:schemeClr val="accent1"/></a:fillRef><a:effectRef idx="0"><a:schemeClr val="accent1"/></a:effectRef><a:fontRef idx="minor"><a:schemeClr val="lt1"/></a:fontRef></dgm:style></dgm:styleLbl>',
  );
}

export function colorDefinition(palette?: SmartArtPalette): string {
  const paint = smartArtPaint(palette);
  const rgb = (value: string): string => value.slice(1).toUpperCase();
  return diagramXml(
    "colorsDef",
    ` uniqueId="${diagramColorId(palette)}" minVer="12.0"`,
    `<dgm:title val="Oasis ${palette ?? "blue"}"/><dgm:styleLbl name="node"><dgm:fillClrLst><a:srgbClr val="${rgb(paint.fill)}"/></dgm:fillClrLst><dgm:linClrLst><a:srgbClr val="${rgb(paint.stroke)}"/></dgm:linClrLst><dgm:txFillClrLst><a:srgbClr val="${rgb(paint.text)}"/></dgm:txFillClrLst></dgm:styleLbl>`,
  );
}
