// Original Microsoft persisted diagram drawing using the shared Oasis scene.
// MS-ODRAWXML 2.1.3, 5.6. This is a cached drawing, not an emulation of
// Word's layout algorithms after a native node edit.
import { smartArtPaint, type SmartArtPaint } from "./smartArtPalette.js";
import type { SmartArtModel } from "./smartArtTypes.js";
import {
  layoutSmartArtGeometry,
  type SmartArtBox,
  type SmartArtPoint,
  type SmartArtSceneNode,
} from "./smartArtSceneGeometry.js";
import {
  DIAGRAM_DRAWING_NS,
  DRAWING_NS,
  diagramTextXml,
  serializeDiagramDataWithPresentation,
} from "./smartArtDiagramData.js";

const EMU_PER_PX = 9525;
const emu = (px: number): number => Math.round(px * EMU_PER_PX);
const rgb = (color: string): string => color.slice(1).toUpperCase();

interface EmuBox {
  x: number;
  y: number;
  w: number;
  h: number;
}
function bounds(points: readonly SmartArtPoint[]): EmuBox {
  const x = emu(Math.min(...points.map((point) => point.x)));
  const y = emu(Math.min(...points.map((point) => point.y)));
  return {
    x,
    y,
    w: Math.max(1, emu(Math.max(...points.map((point) => point.x))) - x),
    h: Math.max(1, emu(Math.max(...points.map((point) => point.y))) - y),
  };
}
function transform(box: EmuBox): string {
  return `<a:xfrm><a:off x="${box.x}" y="${box.y}"/><a:ext cx="${box.w}" cy="${box.h}"/></a:xfrm>`;
}
function pathGeometry(
  points: readonly SmartArtPoint[],
  box: EmuBox,
  closed: boolean,
): string {
  const path = points
    .map((p, i) => {
      const tag = i === 0 ? "moveTo" : "lnTo";
      return `<a:${tag}><a:pt x="${emu(p.x) - box.x}" y="${emu(p.y) - box.y}"/></a:${tag}>`;
    })
    .join("");
  return `<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="l" t="t" r="r" b="b"/><a:pathLst><a:path w="${box.w}" h="${box.h}" fill="${closed ? "norm" : "none"}" stroke="1" extrusionOk="0">${path}${closed ? "<a:close/>" : ""}</a:path></a:pathLst></a:custGeom>`;
}
function shape(
  id: number,
  ordinal: number,
  points: readonly SmartArtPoint[],
  closed: boolean,
  paint: SmartArtPaint,
  text = "",
): string {
  const box = bounds(points);
  return `<dsp:sp modelId="${id}"><dsp:nvSpPr><dsp:cNvPr id="${ordinal}" name="SmartArt ${closed ? "node" : "connector"} ${ordinal}"/><dsp:cNvSpPr/></dsp:nvSpPr><dsp:spPr>${transform(box)}${pathGeometry(points, box, closed)}${closed ? `<a:solidFill><a:srgbClr val="${rgb(paint.fill)}"/></a:solidFill>` : "<a:noFill/>"}<a:ln w="${emu(1.5)}"><a:solidFill><a:srgbClr val="${rgb(paint.stroke)}"/></a:solidFill></a:ln></dsp:spPr>${text}</dsp:sp>`;
}
function textBody(
  node: SmartArtSceneNode,
  text: string,
  paint: SmartArtPaint,
): string {
  const label = node.labelBox,
    box: SmartArtBox = node.box;
  // Native text wraps inside the shared label box. Keep full logical text
  // (not the preview's platform-dependent ellipsis/wrapping) for editing.
  const size = Math.max(
    100,
    Math.round(Math.min(14, label.height / 2.4, label.width / 3) * 75),
  );
  const left = emu(label.x - box.x + label.width * 0.06);
  const right = emu(
    box.x + box.width - label.x - label.width + label.width * 0.06,
  );
  const top = emu(label.y - box.y + label.height * 0.07);
  const bottom = emu(
    box.y + box.height - label.y - label.height + label.height * 0.07,
  );
  const paragraphs = text
    .split(/\r\n|\r|\n/)
    .map(
      (line) =>
        `<a:p><a:pPr algn="ctr"/><a:r><a:rPr sz="${size}"><a:solidFill><a:srgbClr val="${rgb(paint.text)}"/></a:solidFill><a:latin typeface="Arial"/></a:rPr><a:t>${diagramTextXml(line)}</a:t></a:r></a:p>`,
    )
    .join("");
  return `<dsp:txBody><a:bodyPr wrap="square" anchor="ctr" lIns="${left}" rIns="${right}" tIns="${top}" bIns="${bottom}"><a:noAutofit/></a:bodyPr><a:lstStyle/>${paragraphs}</dsp:txBody>`;
}
export function serializeSmartArtDrawingCache(
  model: SmartArtModel,
  width: number,
  height: number,
  relationshipId: string,
): { data: string; drawing: string } {
  // Normalize to the actual integer DOCX extent. A source imported from
  // that extent must reproduce the same drawing bytes.
  const w = emu(width),
    h = emu(height);
  if (!Number.isSafeInteger(w) || !Number.isSafeInteger(h) || w <= 0 || h <= 0)
    throw Error("Invalid diagram drawing extent");
  const scene = layoutSmartArtGeometry(model, w / EMU_PER_PX, h / EMU_PER_PX);
  const presentation = serializeDiagramDataWithPresentation(
    model,
    scene,
    relationshipId,
  );
  const paint = smartArtPaint(model.palette);
  let ordinal = 1;
  const shapes = [
    ...scene.connectors.map((connector, i) =>
      shape(
        presentation.connectorIds[i]!,
        ordinal++,
        connector.points,
        false,
        paint,
      ),
    ),
    ...scene.nodes.map((node) =>
      shape(
        presentation.nodeIds.get(node.id)!,
        ordinal++,
        node.polygon,
        true,
        paint,
        textBody(node, model.nodes.get(node.id)?.text ?? "", paint),
      ),
    ),
  ];
  const group = `<dsp:nvGrpSpPr><dsp:cNvPr id="0" name="SmartArt"/><dsp:cNvGrpSpPr/></dsp:nvGrpSpPr><dsp:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${w}" cy="${h}"/><a:chOff x="0" y="0"/><a:chExt cx="${w}" cy="${h}"/></a:xfrm></dsp:grpSpPr>`;
  return {
    data: presentation.xml,
    drawing: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><dsp:drawing xmlns:dsp="${DIAGRAM_DRAWING_NS}" xmlns:a="${DRAWING_NS}"><dsp:spTree>${group}${shapes.join("")}</dsp:spTree></dsp:drawing>`,
  };
}
