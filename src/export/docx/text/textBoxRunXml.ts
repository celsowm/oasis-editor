import type {
  EditorBlockNode,
  EditorNamedStyle,
  EditorShapeCanvasStyle,
  EditorShapeEffects,
  EditorShapeFreeform,
  EditorTextBoxData,
  EditorTextBoxShape,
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

function serializeShapeFillXml(
  shape: EditorTextBoxShape | undefined,
  context: DocContext,
  runId: string | undefined,
): string {
  const fill = shape?.fillStyle;
  if (fill?.type === "gradient") {
    const stops = fill.stops
      .map((stop): string => {
        const hex = escapeXml(stop.color.replace(/^#/, ""));
        const alpha =
          stop.alpha !== undefined && stop.alpha < 1
            ? `<a:alpha val="${Math.round(Math.max(0, stop.alpha) * OOXML_PERCENT_DENOMINATOR)}"/>`
            : "";
        return `<a:gs pos="${Math.round(stop.position * OOXML_PERCENT_DENOMINATOR)}"><a:srgbClr val="${hex}">${alpha}</a:srgbClr></a:gs>`;
      })
      .join("");
    const lin = `<a:lin ang="${Math.round((fill.angle ?? 0) * OOXML_ROTATION_UNITS)}" scaled="${fill.scaled ? "1" : "0"}"/>`;
    return `<a:gradFill>${stops ? `<a:gsLst>${stops}</a:gsLst>` : ""}${lin}</a:gradFill>`;
  }
  if (fill?.type === "pattern") {
    const color = (value: string): string =>
      `<a:srgbClr val="${escapeXml(value.replace(/^#/, ""))}"/>`;
    return (
      `<a:pattFill prst="${escapeXml(fill.preset)}">` +
      `<a:fgClr>${color(fill.fgColor)}</a:fgClr>` +
      (fill.bgColor ? `<a:bgClr>${color(fill.bgColor)}</a:bgClr>` : "") +
      "</a:pattFill>"
    );
  }
  if (fill?.type === "picture" && runId) {
    const rId = context.imageMap.get(runId);
    if (rId) {
      const entry = context.images.find((image) => image.rId === rId);
      const attr = entry?.kind === "linked" ? "r:link" : "r:embed";
      const fillRect = fill.fillRect
        ? `<a:fillRect${
            fill.fillRect.left !== undefined
              ? ` l="${Math.round(fill.fillRect.left * OOXML_PERCENT_DENOMINATOR)}"`
              : ""
          }${
            fill.fillRect.top !== undefined
              ? ` t="${Math.round(fill.fillRect.top * OOXML_PERCENT_DENOMINATOR)}"`
              : ""
          }${
            fill.fillRect.right !== undefined
              ? ` r="${Math.round(fill.fillRect.right * OOXML_PERCENT_DENOMINATOR)}"`
              : ""
          }${
            fill.fillRect.bottom !== undefined
              ? ` b="${Math.round(fill.fillRect.bottom * OOXML_PERCENT_DENOMINATOR)}"`
              : ""
          }/>`
        : "<a:fillRect/>";
      const tile = fill.tile
        ? `<a:tile${
            fill.tile.offsetX !== undefined
              ? ` tx="${Math.round(fill.tile.offsetX * EMU_PER_PX)}"`
              : ""
          }${
            fill.tile.offsetY !== undefined
              ? ` ty="${Math.round(fill.tile.offsetY * EMU_PER_PX)}"`
              : ""
          }${
            fill.tile.scaleX !== undefined
              ? ` sx="${Math.round(fill.tile.scaleX * OOXML_PERCENT_DENOMINATOR)}"`
              : ""
          }${
            fill.tile.scaleY !== undefined
              ? ` sy="${Math.round(fill.tile.scaleY * OOXML_PERCENT_DENOMINATOR)}"`
              : ""
          }${fill.tile.flip ? ` flip="${escapeXml(fill.tile.flip)}"` : ""}${
            fill.tile.alignment
              ? ` algn="${escapeXml(fill.tile.alignment)}"`
              : ""
          }/>`
        : "";
      return `<a:blipFill><a:blip ${attr}="${escapeXml(rId)}"/>${
        tile || `<a:stretch>${fillRect}</a:stretch>`
      }</a:blipFill>`;
    }
  }
  return shape?.fill && !shape.freeform?.ink
    ? `<a:solidFill><a:srgbClr val="${escapeXml(shape.fill.replace(/^#/, ""))}"/></a:solidFill>`
    : "";
}

function buildWspXml(
  textBox: EditorTextBoxData,
  cx: number,
  cy: number,
  context: DocContext,
  styles: Record<string, EditorNamedStyle> | undefined,
  serializeBlocksXml: SerializeBlocksXml,
  runId?: string,
  offXEmu = 0,
  offYEmu = 0,
): string {
  const shape = textBox.shape;
  const preset = escapeXml(shape?.preset ?? "rect");
  const rotValue = textBox.rotation
    ? Math.round(textBox.rotation * OOXML_ROTATION_UNITS)
    : 0;
  const xfrmRotAttr = rotValue !== 0 ? ` rot="${rotValue}"` : "";

  const fillXml = serializeShapeFillXml(shape, context, runId);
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
    shape?.headEnd !== undefined ||
    shape?.tailEnd !== undefined ||
    (shape?.borderCustomDash?.length ?? 0) > 0;
  let lnXml = "";
  if (hasOutline) {
    const colorXml = shape?.borderColor
      ? `<a:solidFill><a:srgbClr val="${escapeXml(shape.borderColor.replace(/^#/, ""))}"/></a:solidFill>`
      : "";
    const arrowXml = (
      tag: "headEnd" | "tailEnd",
      arrow: NonNullable<typeof shape>["headEnd"],
    ): string =>
      arrow
        ? `<a:${tag} type="${escapeXml(arrow.type)}"${
            arrow.width ? ` w="${escapeXml(arrow.width)}"` : ""
          }${arrow.length ? ` len="${escapeXml(arrow.length)}"` : ""}/>`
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
    }).replace(
      "</a:ln>",
      `${arrowXml("headEnd", shape?.headEnd)}${arrowXml("tailEnd", shape?.tailEnd)}</a:ln>`,
    );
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

  const link = textBox.link;
  const continuation = link && link.sequence > 0 && !textBox.blocks.length;
  const hasTextBoxContent = textBox.blocks.length > 0 || !!link;
  const innerXml = textBox.blocks.length
    ? serializeBlocksXml(textBox.blocks, context, styles)
    : "";
  const cNvSpPrXml = shape?.connector
    ? `<wps:cNvCnPr>${
        shape.connector.start
          ? `<a:stCxn id="${escapeXml(shape.connector.start.shapeId)}" idx="${Math.max(0, Math.trunc(shape.connector.start.siteIndex))}"/>`
          : ""
      }${
        shape.connector.end
          ? `<a:endCxn id="${escapeXml(shape.connector.end.shapeId)}" idx="${Math.max(0, Math.trunc(shape.connector.end.siteIndex))}"/>`
          : ""
      }</wps:cNvCnPr>`
    : hasTextBoxContent
      ? '<wps:cNvSpPr txBox="1"><a:spLocks noChangeArrowheads="1"/></wps:cNvSpPr>'
      : "<wps:cNvSpPr/>";
  const txbxXml = continuation
    ? `<wps:linkedTxbx id="${link.id}" seq="${link.sequence}"/>`
    : hasTextBoxContent
      ? `<wps:txbx${link?.sequence === 0 ? ` id="${link.id}"` : ""}><w:txbxContent>${innerXml || "<w:p/>"}</w:txbxContent></wps:txbx>`
      : "";

  return (
    "<wps:wsp>" +
    cNvSpPrXml +
    '<wps:spPr bwMode="auto">' +
    `<a:xfrm${xfrmRotAttr}><a:off x="${offXEmu}" y="${offYEmu}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>` +
    geometryXml +
    fillXml +
    lnXml +
    effectsXml +
    "</wps:spPr>" +
    (shape?.styleXml ?? "") +
    txbxXml +
    `<wps:bodyPr ${bodyAttrs.join(" ")}>${warpXml}${autoFitXml}</wps:bodyPr>` +
    "</wps:wsp>"
  );
}

function buildGroupElementXml(
  textBox: EditorTextBoxData,
  cx: number,
  cy: number,
  offXEmu: number,
  offYEmu: number,
  context: DocContext,
  styles: Record<string, EditorNamedStyle> | undefined,
  serializeBlocksXml: SerializeBlocksXml,
  runId: string | undefined,
  tag: "wgp" | "grpSp",
): string {
  const group = textBox.group!;
  const rotValue = textBox.rotation
    ? Math.round(textBox.rotation * OOXML_ROTATION_UNITS)
    : 0;
  const attrs = [
    rotValue !== 0 ? `rot="${rotValue}"` : "",
    group.flipH ? 'flipH="1"' : "",
    group.flipV ? 'flipV="1"' : "",
  ]
    .filter(Boolean)
    .join(" ");
  const childXml = group.children
    .map((child, index): string => {
      const childCx = Math.round(child.data.width * EMU_PER_PX);
      const childCy = Math.round(child.data.height * EMU_PER_PX);
      const childOffX = Math.round(child.offsetX * EMU_PER_PX);
      const childOffY = Math.round(child.offsetY * EMU_PER_PX);
      const childRunId = runId ? `${runId}:${index}` : undefined;
      if (child.data.group) {
        return buildGroupElementXml(
          child.data,
          childCx,
          childCy,
          childOffX,
          childOffY,
          context,
          styles,
          serializeBlocksXml,
          childRunId,
          "grpSp",
        );
      }
      return buildWspXml(
        child.data,
        childCx,
        childCy,
        context,
        styles,
        serializeBlocksXml,
        childRunId,
        childOffX,
        childOffY,
      );
    })
    .join("");
  return (
    `<wpg:${tag}>` +
    "<wpg:cNvGrpSpPr/>" +
    "<wpg:grpSpPr>" +
    `<a:xfrm${attrs ? ` ${attrs}` : ""}>` +
    `<a:off x="${offXEmu}" y="${offYEmu}"/>` +
    `<a:ext cx="${cx}" cy="${cy}"/>` +
    `<a:chOff x="${Math.round(group.childOffsetX * EMU_PER_PX)}" y="${Math.round(group.childOffsetY * EMU_PER_PX)}"/>` +
    `<a:chExt cx="${Math.round(group.childExtentX * EMU_PER_PX)}" cy="${Math.round(group.childExtentY * EMU_PER_PX)}"/>` +
    "</a:xfrm>" +
    "</wpg:grpSpPr>" +
    childXml +
    `</wpg:${tag}>`
  );
}

const CANVAS_URI =
  "http://schemas.microsoft.com/office/word/2010/wordprocessingCanvas";
const CANVAS_XFRM_URI = "urn:wordcraft:canvas-xfrm";

/** Serialize a canvas background fill, reusing the shape-fill serializers. */
function serializeCanvasFillXml(
  canvas: EditorShapeCanvasStyle | undefined,
  context: DocContext,
  runId: string | undefined,
): string {
  if (!canvas) return "";
  const pseudoShape: EditorTextBoxShape = {
    fill: canvas.fill,
    fillStyle: canvas.fillStyle,
  };
  return serializeShapeFillXml(pseudoShape, context, runId);
}

/** Serialize a picture group child as `pic:pic`. */
function buildPicXml(
  textBox: EditorTextBoxData,
  cx: number,
  cy: number,
  offXEmu: number,
  offYEmu: number,
  context: DocContext,
  runId?: string,
): string {
  const shape = textBox.shape;
  const cNvPrAttrs: string[] = [];
  if (textBox.name) cNvPrAttrs.push(`name="${escapeXml(textBox.name)}"`);
  if (textBox.alt) cNvPrAttrs.push(`descr="${escapeXml(textBox.alt)}"`);
  // Use a stable id based on the run/child index.
  const id = runId ? runId.replace(/[^0-9]/g, "") || "0" : "0";
  if (id) cNvPrAttrs.unshift(`id="${id}"`);

  let blipFillXml = "";
  if (shape?.fillStyle?.type === "picture" && runId) {
    const rId = context.imageMap.get(runId);
    if (rId) {
      const entry = context.images.find((image) => image.rId === rId);
      const attr = entry?.kind === "linked" ? "r:link" : "r:embed";
      blipFillXml = `<a:blipFill><a:blip ${attr}="${escapeXml(rId)}"/><a:stretch><a:fillRect/></a:stretch></a:blipFill>`;
    }
  }

  const fillXml = serializeShapeFillXml(shape, context, runId);
  const hasOutline =
    Boolean(shape?.borderColor) ||
    shape?.borderWidthPt !== undefined ||
    shape?.borderCap !== undefined ||
    shape?.borderJoin !== undefined ||
    shape?.borderMiterLimit !== undefined ||
    shape?.borderDash !== undefined ||
    shape?.headEnd !== undefined ||
    shape?.tailEnd !== undefined ||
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

  const preset = escapeXml(shape?.preset ?? "rect");
  const geometryXml = `<a:prstGeom prst="${preset}"><a:avLst/></a:prstGeom>`;

  const rotValue = textBox.rotation
    ? Math.round(textBox.rotation * OOXML_ROTATION_UNITS)
    : 0;
  const xfrmRotAttr = rotValue !== 0 ? ` rot="${rotValue}"` : "";

  return (
    `<pic:pic>` +
    `<pic:nvPicPr><pic:cNvPr ${cNvPrAttrs.join(" ")}/></pic:nvPicPr>` +
    blipFillXml +
    `<pic:spPr>` +
    `<a:xfrm${xfrmRotAttr}><a:off x="${offXEmu}" y="${offYEmu}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>` +
    geometryXml +
    fillXml +
    lnXml +
    `</pic:spPr>` +
    `</pic:pic>`
  );
}

function buildCanvasXml(
  textBox: EditorTextBoxData,
  cx: number,
  cy: number,
  context: DocContext,
  styles: Record<string, EditorNamedStyle> | undefined,
  serializeBlocksXml: SerializeBlocksXml,
  runId?: string,
): string {
  const group = textBox.group!;
  const canvas = group.canvas;
  const canvasRunId = runId ? `${runId}:canvas` : undefined;

  const rotValue = textBox.rotation
    ? Math.round(textBox.rotation * OOXML_ROTATION_UNITS)
    : 0;

  // wpc:bg — always present (<a:noFill/> when no fill).
  const bgFillXml = serializeCanvasFillXml(canvas, context, canvasRunId);
  const bgXml = `<wpc:bg>${bgFillXml || "<a:noFill/>"}</wpc:bg>`;

  // wpc:whole/a:ln — always present (<a:noFill/> when no stroke).
  const strokeColor = canvas?.stroke;
  const strokeWidthPt = canvas?.strokeWidthPt;
  const hasOutline = Boolean(strokeColor) || strokeWidthPt !== undefined;
  let lnXml = "";
  if (hasOutline) {
    const colorXml = strokeColor
      ? `<a:solidFill><a:srgbClr val="${escapeXml(strokeColor.replace(/^#/, ""))}"/></a:solidFill>`
      : "";
    const widthAttr =
      strokeWidthPt !== undefined
        ? ` w="${Math.round(strokeWidthPt * EMU_PER_PT)}"`
        : "";
    lnXml = `<a:ln${widthAttr}>${colorXml}</a:ln>`;
  }
  const wholeXml = `<wpc:whole>${lnXml || "<a:noFill/>"}</wpc:whole>`;

  // Members: nested groups → wpg:grpSp, pictures → pic:pic, else → wps:wsp.
  const memberXml = group.children
    .map((child, index): string => {
      const childCx = Math.round(child.data.width * EMU_PER_PX);
      const childCy = Math.round(child.data.height * EMU_PER_PX);
      const childOffX = Math.round(child.offsetX * EMU_PER_PX);
      const childOffY = Math.round(child.offsetY * EMU_PER_PX);
      const childRunId = runId ? `${runId}:${index}` : undefined;
      if (child.data.group) {
        return buildGroupElementXml(
          child.data,
          childCx,
          childCy,
          childOffX,
          childOffY,
          context,
          styles,
          serializeBlocksXml,
          childRunId,
          "grpSp",
        );
      }
      if (
        !child.data.blocks.length &&
        (child.data.shape?.fillStyle?.type === "picture" ||
          child.data.name !== undefined ||
          child.data.alt !== undefined)
      ) {
        return buildPicXml(
          child.data,
          childCx,
          childCy,
          childOffX,
          childOffY,
          context,
          childRunId,
        );
      }
      return buildWspXml(
        child.data,
        childCx,
        childCy,
        context,
        styles,
        serializeBlocksXml,
        childRunId,
        childOffX,
        childOffY,
      );
    })
    .join("");

  // wpc:extLst — only when rotation/flip differs from identity.
  let extLstXml = "";
  if (rotValue !== 0 || group.flipH || group.flipV) {
    extLstXml =
      `<wpc:extLst><a:ext uri="${CANVAS_XFRM_URI}"><a:xfrm` +
      (rotValue !== 0 ? ` rot="${rotValue}"` : "") +
      (group.flipH ? ' flipH="1"' : "") +
      (group.flipV ? ' flipV="1"' : "") +
      `/></a:ext></wpc:extLst>`;
  }

  return `<wpc:wpc>${bgXml}${wholeXml}${memberXml}${extLstXml}</wpc:wpc>`;
}

function buildTextBoxGraphicXml(
  textBox: EditorTextBoxData,
  cx: number,
  cy: number,
  context: DocContext,
  styles: Record<string, EditorNamedStyle> | undefined,
  serializeBlocksXml: SerializeBlocksXml,
  runId?: string,
): string {
  const graphicOpen =
    '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">';
  if (textBox.group?.canvas) {
    return (
      graphicOpen +
      `<a:graphicData uri="${CANVAS_URI}">` +
      buildCanvasXml(
        textBox,
        cx,
        cy,
        context,
        styles,
        serializeBlocksXml,
        runId,
      ) +
      "</a:graphicData></a:graphic>"
    );
  }
  if (textBox.group) {
    return (
      graphicOpen +
      '<a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingGroup">' +
      buildGroupElementXml(
        textBox,
        cx,
        cy,
        0,
        0,
        context,
        styles,
        serializeBlocksXml,
        runId,
        "wgp",
      ) +
      "</a:graphicData></a:graphic>"
    );
  }
  return (
    graphicOpen +
    '<a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape">' +
    buildWspXml(textBox, cx, cy, context, styles, serializeBlocksXml, runId) +
    "</a:graphicData></a:graphic>"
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
    (textBox.group?.canvas
      ? `Canvas ${docPrId}`
      : ink
        ? inkShapeName(ink.tool, docPrId, ink.order)
        : "Text Box");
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
    run.id,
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
