import type {
  EditorBlockNode,
  EditorNamedStyle,
  EditorShapeEffects,
  EditorShapeFreeform,
  EditorTextBoxData,
  EditorTextRun,
} from "@/core/model.js";
import { inkShapeName } from "@/core/geometry/freeformGeometry.js";
import type { DocContext } from "@/export/docx/docxTypes.js";
import { escapeXml } from "@/export/docx/xmlUtils.js";
import {
  EMU_PER_PT,
  EMU_PER_PX,
  OOXML_PERCENT_DENOMINATOR,
  OOXML_ROTATION_UNITS,
} from "./constants.js";
import { buildDrawingContainerXml } from "./drawingContainerXml.js";
import { buildOutlineLineXml } from "./outlineLineXml.js";
import { sanitizeTextWarp } from "@/ooxml/word/textWarp.js";

/**
 * Serializes a list of blocks (paragraphs/tables) to `w:p`/`w:tbl` XML. A text
 * box's body recurses into this. Injected as a callback by the orchestrator
 * (`blocksXml`) rather than imported, so this module does not import back into
 * `blocksXml` (which serializes runs through `runXml` -> here).
 */
export type SerializeBlocksXml = (
  blocks: EditorBlockNode[],
  context: DocContext,
  styles: Record<string, EditorNamedStyle> | undefined,
) => string;

function serializeShapeEffectColor(
  color: string,
  alpha: number | undefined,
): string {
  const hex = escapeXml(color.replace(/^#/, ""));
  const alphaXml =
    alpha !== undefined
      ? `<a:alpha val="${Math.round(Math.max(0, Math.min(1, alpha)) * OOXML_PERCENT_DENOMINATOR)}"/>`
      : "";
  return alphaXml
    ? `<a:srgbClr val="${hex}">${alphaXml}</a:srgbClr>`
    : `<a:srgbClr val="${hex}"/>`;
}

export function serializeShapeEffectsXml(
  effects: EditorShapeEffects | undefined,
): string {
  if (!effects) return "";
  const parts: string[] = [];
  if (effects.outerShadow) {
    const s = effects.outerShadow;
    parts.push(
      `<a:outerShdw blurRad="${Math.round(Math.max(0, s.blurPt) * EMU_PER_PT)}" ` +
        `dist="${Math.round(Math.max(0, s.distPt) * EMU_PER_PT)}" ` +
        `dir="${Math.round(s.dirDeg * OOXML_ROTATION_UNITS)}" ` +
        `sx="100000" sy="100000" kx="0" ky="0" algn="tl">` +
        serializeShapeEffectColor(s.color, s.alpha) +
        `</a:outerShdw>`,
    );
  }
  if (effects.glow) {
    const g = effects.glow;
    parts.push(
      `<a:glow rad="${Math.round(Math.max(0, g.radiusPt) * EMU_PER_PT)}">` +
        serializeShapeEffectColor(g.color, g.alpha) +
        `</a:glow>`,
    );
  }
  if (effects.softEdge) {
    parts.push(
      `<a:softEdge rad="${Math.round(Math.max(0, effects.softEdge.radiusPt) * EMU_PER_PT)}"/>`,
    );
  }
  return parts.length > 0 ? `<a:effectLst>${parts.join("")}</a:effectLst>` : "";
}

function serializeFreeformXml(
  freeform: EditorShapeFreeform,
  shapeWidthPx: number,
  shapeHeightPx: number,
): string {
  const coordinateWidth = freeform.width ?? shapeWidthPx;
  const coordinateHeight = freeform.height ?? shapeHeightPx;
  const pathWidth = Math.round(coordinateWidth * EMU_PER_PX);
  const pathHeight = Math.round(coordinateHeight * EMU_PER_PX);
  const pointXml = (tag: string, point: { x: number; y: number }): string =>
    `<${tag}><a:pt x="${Math.round(point.x * EMU_PER_PX)}" y="${Math.round(point.y * EMU_PER_PX)}"/></${tag}>`;
  const paths = freeform.paths
    .slice(0, 256)
    .map((path): string => {
      const points = path.points.slice(0, 5000);
      if (points.length === 0) return "";
      const fillNone =
        Boolean(freeform.ink) || !path.closed || path.fill === false;
      const body = points
        .map((point, index) =>
          pointXml(index === 0 ? "a:moveTo" : "a:lnTo", point),
        )
        .join("");
      const dot = points.length === 1 ? pointXml("a:lnTo", points[0]!) : "";
      return (
        `<a:path w="${pathWidth}" h="${pathHeight}"${fillNone ? ' fill="none"' : ""}>` +
        body +
        dot +
        (path.closed ? "<a:close/>" : "") +
        `</a:path>`
      );
    })
    .filter(Boolean)
    .join("");
  return (
    `<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/>` +
    `<a:rect l="l" t="t" r="r" b="b"/><a:pathLst>${paths}</a:pathLst></a:custGeom>`
  );
}

function buildTextBoxGraphicXml(
  textBox: EditorTextBoxData,
  cx: number,
  cy: number,
  context: DocContext,
  styles: Record<string, EditorNamedStyle> | undefined,
  serializeBlocksXml: SerializeBlocksXml,
): string {
  const shape = textBox.shape;
  const preset = escapeXml(shape?.preset ?? "rect");
  const rotValue = textBox.rotation
    ? Math.round(textBox.rotation * OOXML_ROTATION_UNITS)
    : 0;
  const xfrmRotAttr = rotValue !== 0 ? ` rot="${rotValue}"` : "";

  const fillXml =
    shape?.fill && !shape.freeform?.ink
      ? `<a:solidFill><a:srgbClr val="${escapeXml(shape.fill.replace(/^#/, ""))}"/></a:solidFill>`
      : "";
  const adjustmentEntries = Object.entries(shape?.adjustments ?? {}).filter(
    ([, value]) => Number.isFinite(value),
  );
  const adjustmentXml = adjustmentEntries.length
    ? `<a:avLst>${adjustmentEntries
        .map(
          ([name, value]) =>
            `<a:gd name="${escapeXml(name)}" fmla="val ${Math.trunc(value)}"/>`,
        )
        .join("")}</a:avLst>`
    : "<a:avLst/>";
  const geometryXml = shape?.freeform
    ? serializeFreeformXml(shape.freeform, textBox.width, textBox.height)
    : `<a:prstGeom prst="${preset}">${adjustmentXml}</a:prstGeom>`;
  const hasOutline =
    Boolean(shape?.borderColor) ||
    shape?.borderWidthPt !== undefined ||
    shape?.borderCap !== undefined ||
    shape?.borderJoin !== undefined ||
    shape?.borderMiterLimit !== undefined ||
    shape?.borderDash !== undefined ||
    (shape?.borderCustomDash?.length ?? 0) > 0;
  let lnXml = "";
  if (hasOutline) {
    const colorXml = shape?.borderColor
      ? `<a:solidFill><a:srgbClr val="${escapeXml(shape.borderColor.replace(/^#/, ""))}"/></a:solidFill>`
      : "";
    lnXml = buildOutlineLineXml({
      widthPt: shape?.borderWidthPt,
      fillXml: colorXml,
      defaultMiterJoin: true,
      style: {
        cap: shape?.borderCap,
        join: shape?.borderJoin,
        miterLimit: shape?.borderMiterLimit,
        dash: shape?.borderDash,
        customDash: shape?.borderCustomDash,
      },
    });
  }

  const effectsXml = serializeShapeEffectsXml(shape?.effects);

  const body = textBox.body;
  const bodyAttrs: string[] = [
    'rot="0"',
    `vert="${escapeXml(body?.vert ?? "horz")}"`,
  ];
  bodyAttrs.push(`wrap="${escapeXml(body?.wrap ?? "square")}"`);
  if (body?.paddingLeft !== undefined) {
    bodyAttrs.push(`lIns="${Math.round(body.paddingLeft * EMU_PER_PX)}"`);
  }
  if (body?.paddingTop !== undefined) {
    bodyAttrs.push(`tIns="${Math.round(body.paddingTop * EMU_PER_PX)}"`);
  }
  if (body?.paddingRight !== undefined) {
    bodyAttrs.push(`rIns="${Math.round(body.paddingRight * EMU_PER_PX)}"`);
  }
  if (body?.paddingBottom !== undefined) {
    bodyAttrs.push(`bIns="${Math.round(body.paddingBottom * EMU_PER_PX)}"`);
  }
  bodyAttrs.push(`anchor="${escapeXml(body?.anchor ?? "t")}"`);
  bodyAttrs.push('anchorCtr="0"');
  const autoFitXml = body?.autoFit ? "<a:spAutoFit/>" : "";
  const warp = sanitizeTextWarp(textBox.textWarp);
  const warpXml = warp
    ? `<a:prstTxWarp prst="${escapeXml(warp.preset)}">${
        warp.adjustments
          ? `<a:avLst>${Object.entries(warp.adjustments)
              .map(
                ([name, value]) =>
                  `<a:gd name="${escapeXml(name)}" fmla="val ${Math.trunc(value)}"/>`,
              )
              .join("")}</a:avLst>`
          : "<a:avLst/>"
      }</a:prstTxWarp>`
    : "";

  const hasTextBoxContent = textBox.blocks.length > 0;
  const innerXml = hasTextBoxContent
    ? serializeBlocksXml(textBox.blocks, context, styles)
    : "";
  const cNvSpPrXml = hasTextBoxContent
    ? '<wps:cNvSpPr txBox="1"><a:spLocks noChangeArrowheads="1"/></wps:cNvSpPr>'
    : "<wps:cNvSpPr/>";
  const txbxXml = hasTextBoxContent
    ? `<wps:txbx><w:txbxContent>${innerXml}</w:txbxContent></wps:txbx>`
    : "";

  return (
    '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">' +
    '<a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape">' +
    "<wps:wsp>" +
    cNvSpPrXml +
    '<wps:spPr bwMode="auto">' +
    `<a:xfrm${xfrmRotAttr}><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>` +
    geometryXml +
    fillXml +
    lnXml +
    effectsXml +
    "</wps:spPr>" +
    (shape?.styleXml ?? "") +
    txbxXml +
    `<wps:bodyPr ${bodyAttrs.join(" ")}>${warpXml}${autoFitXml}</wps:bodyPr>` +
    "</wps:wsp>" +
    "</a:graphicData>" +
    "</a:graphic>"
  );
}

export function serializeTextBoxRun(
  run: EditorTextRun,
  textBox: EditorTextBoxData,
  context: DocContext,
  styles: Record<string, EditorNamedStyle> | undefined,
  rPrXml: string,
  serializeBlocksXml: SerializeBlocksXml,
): string {
  const cx = Math.round(textBox.width * EMU_PER_PX);
  const cy = Math.round(textBox.height * EMU_PER_PX);
  const docPrId = context.textBoxDocPrIds.get(run.id) ?? 1;
  const metadata = context.textBoxDrawingMetadata?.get(run.id);
  const ink = textBox.shape?.freeform?.ink;
  const docPrName =
    textBox.name ??
    (ink ? inkShapeName(ink.tool, docPrId, ink.order) : "Text Box");
  const altAttr = `${
    textBox.alt !== undefined ? ` descr="${escapeXml(textBox.alt)}"` : ""
  }${
    textBox.title !== undefined
      ? ` title="${escapeXml(textBox.title)}"`
      : textBox.alt !== undefined
        ? ` title="${escapeXml(textBox.alt)}"`
        : ""
  }`;
  const graphicXml = buildTextBoxGraphicXml(
    textBox,
    cx,
    cy,
    context,
    styles,
    serializeBlocksXml,
  );
  const drawing = buildDrawingContainerXml({
    cx,
    cy,
    floating: textBox.floating,
    docPrId,
    docPrName,
    altAttr,
    graphicXml,
    hidden: metadata?.hidden ?? textBox.hidden,
    decorative: metadata?.decorative ?? textBox.decorative,
    linkRId: metadata?.hyperlink
      ? context.hyperlinkMap.get(metadata.hyperlink)
      : undefined,
    relativeWidth: metadata?.relativeWidth ?? textBox.relativeWidth,
    relativeHeight: metadata?.relativeHeight ?? textBox.relativeHeight,
  });
  return `<w:r>${rPrXml}${drawing}</w:r>`;
}
