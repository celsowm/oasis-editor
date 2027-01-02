import {
  DOMParser,
  XMLSerializer,
  type Element as XmlElement,
} from "@xmldom/xmldom";
import type {
  EditorBlockNode,
  EditorShapeCanvasStyle,
  EditorShapeFill,
  EditorShapeGroup,
  EditorTextBoxBody,
  EditorTextBoxData,
  EditorTextBoxShape,
} from "@/core/model.js";
import {
  getAttributeValue,
  findElementDeep,
  WORD_NS,
  WORD14_NS,
} from "@/import/docx/xmlHelpers.js";
import type { ParseNestedBlocks } from "./types.js";
import {
  EMU_PER_PT,
  EMU_PER_PX,
  OOXML_PERCENT_DENOMINATOR,
  OOXML_ROTATION_UNITS,
  emuToPx,
  parseOptionalInt,
  normalizeHexColor,
} from "./units.js";
import {
  findDrawingContainer,
  parseFloatingLayout,
} from "./drawingAnchorLayout.js";
import { parseDrawingMetadata, parseTextWarp } from "./drawingMetadata.js";
import { parseOutlineLineStyle } from "../outlineLine.js";
import { parseCustomGeometry } from "./freeform.js";
import { parseShapeEffectColor, parseShapeEffects } from "../shapeEffects.js";
import { DRAWINGML_NS } from "../xmlHelpers.js";
import { readColorSpec, resolveThemeColorSpec } from "../themeStyles.js";
import { parseInkShapeName } from "@/core/geometry/freeformGeometry.js";
import type {
  EditorDrawingRelativeSize,
  EditorTextWarp,
} from "@/core/model.js";
import type { DocxImportTheme } from "../theme.js";
import { roundTo } from "@/utils/round.js";
import {
  parseVmlStyle,
  vmlFloatingLayout,
  vmlShapeFill,
  vmlShapeStroke,
} from "./vmlStyle.js";

const EMU_DEFAULT_TEXTBOX_SIZE_PX = 300;

const WPG_NS =
  "http://schemas.microsoft.com/office/word/2010/wordprocessingGroup";
const WPS_NS =
  "http://schemas.microsoft.com/office/word/2010/wordprocessingShape";
const PIC_NS = "http://schemas.openxmlformats.org/drawingml/2006/picture";
const CANVAS_XFRM_URI = "urn:wordcraft:canvas-xfrm";
const MAX_LOCKED_CANVAS_NEST = 8;
const DEFAULT_SZ_HUNDREDTHS_PT = 1800;

function parseShapeStyleRefs(
  wsp: XmlElement,
  shape: EditorTextBoxShape,
  theme: DocxImportTheme | undefined,
): void {
  let styleElement: XmlElement | undefined;
  for (let index = 0; index < wsp.childNodes.length; index += 1) {
    const node = wsp.childNodes[index];
    if (
      node?.nodeType === node.ELEMENT_NODE &&
      (node as XmlElement).localName === "style"
    ) {
      styleElement = node as XmlElement;
      break;
    }
  }
  if (!styleElement) return;
  shape.styleXml = new XMLSerializer().serializeToString(styleElement);
  const refs = new Map<string, XmlElement>();
  for (let index = 0; index < styleElement.childNodes.length; index += 1) {
    const node = styleElement.childNodes[index];
    if (node?.nodeType !== node.ELEMENT_NODE) continue;
    const el = node as XmlElement;
    if (el.localName) refs.set(el.localName, el);
  }
  const colors = theme?.colors ?? {};
  const refColor = (element: XmlElement): string | undefined =>
    resolveThemeColorSpec(readColorSpec(element), colors);
  const fillRef = refs.get("fillRef");
  if (fillRef && !shape.fill) {
    const idx = parseOptionalInt(fillRef.getAttribute("idx"));
    const fill = idx && idx > 0 ? theme?.styles?.fills[idx - 1] : undefined;
    if (fill && fill.kind !== "none") {
      const color = resolveThemeColorSpec(
        fill.colors[0],
        colors,
        refColor(fillRef),
      );
      if (color) shape.fill = color;
    }
  }
  const lnRef = refs.get("lnRef");
  if (lnRef) {
    const idx = parseOptionalInt(lnRef.getAttribute("idx"));
    const line = idx && idx > 0 ? theme?.styles?.lines[idx - 1] : undefined;
    if (line) {
      const color = resolveThemeColorSpec(
        line.colors[0],
        colors,
        refColor(lnRef),
      );
      if (color && !shape.borderColor) shape.borderColor = color;
      if (line.widthPt !== undefined && shape.borderWidthPt === undefined) {
        shape.borderWidthPt = roundTo(line.widthPt, 2);
      }
      if (line.cap && !shape.borderCap) shape.borderCap = line.cap;
      if (line.join && !shape.borderJoin) shape.borderJoin = line.join;
      if (
        line.miterLimit !== undefined &&
        shape.borderMiterLimit === undefined
      ) {
        shape.borderMiterLimit = line.miterLimit;
      }
      if (line.dash && !shape.borderDash) shape.borderDash = line.dash;
      if (line.customDash && !shape.borderCustomDash) {
        shape.borderCustomDash = line.customDash;
      }
    }
  }
  const effectRef = refs.get("effectRef");
  if (effectRef && !shape.effects) {
    const idx = parseOptionalInt(effectRef.getAttribute("idx"));
    const style = idx && idx > 0 ? theme?.styles?.effects[idx - 1] : undefined;
    if (style?.effectLst) {
      const effects = parseShapeEffects(
        style.effectLst,
        colors,
        refColor(effectRef),
      );
      if (effects) shape.effects = effects;
    }
  }
}

function shapeDrawingChild(
  parent: XmlElement,
  localName: string,
): XmlElement | undefined {
  for (let index = 0; index < parent.childNodes.length; index += 1) {
    const node = parent.childNodes[index];
    if (
      node?.nodeType === node.ELEMENT_NODE &&
      (node as XmlElement).namespaceURI === DRAWINGML_NS &&
      (node as XmlElement).localName === localName
    ) {
      return node as XmlElement;
    }
  }
  return undefined;
}

function parseShapeGradientFill(
  element: XmlElement,
  theme: DocxImportTheme | undefined,
): EditorShapeFill | undefined {
  const stops: Array<{ position: number; color: string; alpha?: number }> = [];
  for (let index = 0; index < element.childNodes.length; index += 1) {
    const node = element.childNodes[index];
    if (node?.nodeType !== node.ELEMENT_NODE) continue;
    const gs = node as XmlElement;
    if (gs.namespaceURI !== DRAWINGML_NS || gs.localName !== "gsLst") continue;
    for (let stopIndex = 0; stopIndex < gs.childNodes.length; stopIndex += 1) {
      const stopNode = gs.childNodes[stopIndex];
      if (stopNode?.nodeType !== stopNode.ELEMENT_NODE) continue;
      const stop = stopNode as XmlElement;
      if (stop.namespaceURI !== DRAWINGML_NS || stop.localName !== "gs")
        continue;
      const rawPosition = Number(stop.getAttribute("pos"));
      const position = Number.isFinite(rawPosition)
        ? Math.max(0, Math.min(1, rawPosition / OOXML_PERCENT_DENOMINATOR))
        : 0;
      const color = parseShapeEffectColor(stop, theme?.colors);
      if (!color) continue;
      stops.push({
        position,
        color: color.color,
        ...(color.alpha !== undefined ? { alpha: color.alpha } : {}),
      });
    }
  }
  if (stops.length < 2) return undefined;
  stops.sort((a, b) => a.position - b.position);
  const lin = shapeDrawingChild(element, "lin");
  const rawAngle = parseOptionalInt(lin?.getAttribute("ang"));
  return {
    type: "gradient",
    stops,
    ...(rawAngle !== undefined
      ? { angle: rawAngle / OOXML_ROTATION_UNITS }
      : {}),
    ...(lin?.getAttribute("scaled") === "1" ? { scaled: true } : {}),
  };
}

function parseShapePatternFill(
  element: XmlElement,
  theme: DocxImportTheme | undefined,
): EditorShapeFill | undefined {
  const preset = element.getAttribute("prst")?.trim();
  const fg = shapeDrawingChild(element, "fgClr");
  const bg = shapeDrawingChild(element, "bgClr");
  const fgColor = fg ? parseShapeEffectColor(fg, theme?.colors) : undefined;
  const bgColor = bg ? parseShapeEffectColor(bg, theme?.colors) : undefined;
  if (!preset || !fgColor) return undefined;
  return {
    type: "pattern",
    preset,
    fgColor: fgColor.color,
    ...(bgColor ? { bgColor: bgColor.color } : {}),
  };
}

function parseShapeFillRect(element: XmlElement): {
  fillRect?: NonNullable<
    Extract<EditorShapeFill, { type: "picture" }>["fillRect"]
  >;
} {
  const fillRect = shapeDrawingChild(element, "fillRect");
  if (!fillRect) return {};
  const fraction = (name: string): number | undefined => {
    const raw = fillRect.getAttribute(name);
    if (raw === null || raw === "") return undefined;
    const value = parseInt(raw, 10);
    if (!Number.isFinite(value) || value === 0) return undefined;
    return value / OOXML_PERCENT_DENOMINATOR;
  };
  const result = {
    left: fraction("l"),
    top: fraction("t"),
    right: fraction("r"),
    bottom: fraction("b"),
  };
  return result.left !== undefined ||
    result.top !== undefined ||
    result.right !== undefined ||
    result.bottom !== undefined
    ? { fillRect: result }
    : {};
}

function parseShapeTile(
  element: XmlElement,
):
  | NonNullable<Extract<EditorShapeFill, { type: "picture" }>["tile"]>
  | undefined {
  const tile = shapeDrawingChild(element, "tile");
  if (!tile) return undefined;
  const result: NonNullable<
    Extract<EditorShapeFill, { type: "picture" }>["tile"]
  > = {};
  const tx = parseOptionalInt(tile.getAttribute("tx"));
  const ty = parseOptionalInt(tile.getAttribute("ty"));
  if (tx !== undefined) result.offsetX = tx / EMU_PER_PX;
  if (ty !== undefined) result.offsetY = ty / EMU_PER_PX;
  const sx = parseOptionalInt(tile.getAttribute("sx"));
  const sy = parseOptionalInt(tile.getAttribute("sy"));
  if (sx !== undefined && sx > 0)
    result.scaleX = sx / OOXML_PERCENT_DENOMINATOR;
  if (sy !== undefined && sy > 0)
    result.scaleY = sy / OOXML_PERCENT_DENOMINATOR;
  const flip = tile.getAttribute("flip");
  if (flip === "none" || flip === "x" || flip === "y" || flip === "xy") {
    result.flip = flip;
  }
  const algn = tile.getAttribute("algn");
  if (algn) result.alignment = algn;
  return Object.keys(result).length > 0 ? result : undefined;
}

const ARROWHEAD_TYPES = new Set([
  "none",
  "triangle",
  "stealth",
  "diamond",
  "oval",
  "arrow",
  "openArrow",
]);

function parseArrowhead(
  element: XmlElement,
): NonNullable<EditorTextBoxShape["headEnd"]> | undefined {
  const type = element.getAttribute("type")?.trim();
  if (!type || !ARROWHEAD_TYPES.has(type)) return undefined;
  const width = element.getAttribute("w")?.trim();
  const length = element.getAttribute("len")?.trim();
  return {
    type: type as NonNullable<EditorTextBoxShape["headEnd"]>["type"],
    ...(width === "sm" || width === "med" || width === "lg" ? { width } : {}),
    ...(length === "sm" || length === "med" || length === "lg"
      ? { length }
      : {}),
  };
}

function parseConnectorRefs(wsp: XmlElement, shape: EditorTextBoxShape): void {
  let cNvCnPr: XmlElement | undefined;
  for (let index = 0; index < wsp.childNodes.length; index += 1) {
    const node = wsp.childNodes[index];
    if (
      node?.nodeType === node.ELEMENT_NODE &&
      (node as XmlElement).localName === "cNvCnPr"
    ) {
      cNvCnPr = node as XmlElement;
      break;
    }
  }
  if (!cNvCnPr) return;
  const connector: NonNullable<EditorTextBoxShape["connector"]> = {};
  for (let index = 0; index < cNvCnPr.childNodes.length; index += 1) {
    const node = cNvCnPr.childNodes[index];
    if (node?.nodeType !== node.ELEMENT_NODE) continue;
    const el = node as XmlElement;
    if (el.localName !== "stCxn" && el.localName !== "endCxn") continue;
    const id = el.getAttribute("id")?.trim();
    const idx = parseOptionalInt(el.getAttribute("idx"));
    if (!id || idx === undefined || idx < 0) continue;
    const endpoint = { shapeId: id, siteIndex: idx };
    if (el.localName === "stCxn") connector.start = endpoint;
    else connector.end = endpoint;
  }
  shape.connector = connector;
}

function parseTextBoxShape(
  wsp: XmlElement,
  theme: DocxImportTheme | undefined,
  widthPx: number,
  heightPx: number,
): EditorTextBoxShape | undefined {
  const spPr = findElementDeep(wsp, "spPr");
  if (!spPr) {
    return undefined;
  }
  const shape: EditorTextBoxShape = {};
  const prstGeom = findElementDeep(spPr, "prstGeom");
  const preset = prstGeom?.getAttribute("prst");
  if (preset) {
    shape.preset = preset;
    const adjustments: Record<string, number> = {};
    if (prstGeom) {
      for (let index = 0; index < prstGeom.childNodes.length; index += 1) {
        const child = prstGeom.childNodes[index];
        if (
          child?.nodeType !== child.ELEMENT_NODE ||
          (child as XmlElement).localName !== "avLst"
        ) {
          continue;
        }
        const avLst = child as XmlElement;
        for (let gdIndex = 0; gdIndex < avLst.childNodes.length; gdIndex += 1) {
          const gdNode = avLst.childNodes[gdIndex];
          if (
            gdNode?.nodeType !== gdNode.ELEMENT_NODE ||
            (gdNode as XmlElement).localName !== "gd"
          ) {
            continue;
          }
          const gd = gdNode as XmlElement;
          const name = gd.getAttribute("name");
          const formula = gd.getAttribute("fmla") ?? "";
          const match = /^val\s+(-?\d+(?:\.\d+)?)\s*$/i.exec(formula.trim());
          if (!name || !match) continue;
          const value = Number(match[1]);
          if (Number.isFinite(value)) adjustments[name] = value;
        }
      }
    }
    if (Object.keys(adjustments).length > 0) shape.adjustments = adjustments;
  }
  for (let i = 0; i < spPr.childNodes.length; i += 1) {
    const child = spPr.childNodes[i];
    if (child?.nodeType !== child.ELEMENT_NODE) continue;
    const el = child as XmlElement;
    if (el.localName === "solidFill") {
      const fill = normalizeHexColor(
        findElementDeep(el, "srgbClr")?.getAttribute("val"),
      );
      if (fill) shape.fill = fill;
    } else if (el.localName === "gradFill") {
      const fill = parseShapeGradientFill(el, theme);
      if (fill) shape.fillStyle = fill;
    } else if (el.localName === "pattFill") {
      const fill = parseShapePatternFill(el, theme);
      if (fill) shape.fillStyle = fill;
    } else if (el.localName === "ln") {
      const width = parseOptionalInt(el.getAttribute("w"));
      if (width !== undefined) {
        shape.borderWidthPt = roundTo(width / EMU_PER_PT, 2);
      }
      const color = normalizeHexColor(
        findElementDeep(el, "srgbClr")?.getAttribute("val"),
      );
      if (color) shape.borderColor = color;
      const lineStyle = parseOutlineLineStyle(el);
      if (lineStyle.cap) shape.borderCap = lineStyle.cap;
      if (lineStyle.join) shape.borderJoin = lineStyle.join;
      if (lineStyle.miterLimit !== undefined) {
        shape.borderMiterLimit = lineStyle.miterLimit;
      }
      if (lineStyle.dash) shape.borderDash = lineStyle.dash;
      if (lineStyle.customDash) {
        shape.borderCustomDash = lineStyle.customDash;
      }
      const headEnd = shapeDrawingChild(el, "headEnd");
      if (headEnd) {
        const arrow = parseArrowhead(headEnd);
        if (arrow) shape.headEnd = arrow;
      }
      const tailEnd = shapeDrawingChild(el, "tailEnd");
      if (tailEnd) {
        const arrow = parseArrowhead(tailEnd);
        if (arrow) shape.tailEnd = arrow;
      }
    } else if (el.localName === "effectLst") {
      const effects = parseShapeEffects(el, theme?.colors);
      if (effects) shape.effects = effects;
    } else if (el.localName === "custGeom") {
      const freeform = parseCustomGeometry(el, widthPx, heightPx);
      if (freeform) shape.freeform = freeform;
    }
  }
  parseShapeStyleRefs(wsp, shape, theme);
  parseConnectorRefs(wsp, shape);
  return Object.keys(shape).length > 0 ? shape : undefined;
}

/** Read shape rotation from `wps:spPr/a:xfrm/@rot` (1/60000°), in degrees. */
function parseTextBoxRotation(wsp: XmlElement): number | undefined {
  const spPr = findElementDeep(wsp, "spPr");
  if (!spPr) {
    return undefined;
  }
  const xfrm = findElementDeep(spPr, "xfrm");
  const rot = parseOptionalInt(xfrm?.getAttribute("rot"));
  if (rot === undefined || rot === 0) {
    return undefined;
  }
  return (
    ((Math.round(rot / OOXML_ROTATION_UNITS) % 360) + 360) % 360 || undefined
  );
}

function parseTextBoxBody(wsp: XmlElement): EditorTextBoxBody | undefined {
  const bodyPr = findElementDeep(wsp, "bodyPr");
  if (!bodyPr) {
    return undefined;
  }
  const body: EditorTextBoxBody = {};
  const left = emuToPx(bodyPr.getAttribute("lIns"));
  const top = emuToPx(bodyPr.getAttribute("tIns"));
  const right = emuToPx(bodyPr.getAttribute("rIns"));
  const bottom = emuToPx(bodyPr.getAttribute("bIns"));
  if (left !== undefined) body.paddingLeft = left;
  if (top !== undefined) body.paddingTop = top;
  if (right !== undefined) body.paddingRight = right;
  if (bottom !== undefined) body.paddingBottom = bottom;
  const anchor = bodyPr.getAttribute("anchor");
  if (anchor) body.anchor = anchor;
  const wrap = bodyPr.getAttribute("wrap");
  if (wrap) body.wrap = wrap;
  const vert = bodyPr.getAttribute("vert");
  if (vert === "vert" || vert === "vert270" || vert === "wordArtVert") {
    body.vert = vert;
  }
  if (findElementDeep(bodyPr, "spAutoFit")) body.autoFit = true;
  return Object.keys(body).length > 0 ? body : undefined;
}

function parseTextBoxWarp(wsp: XmlElement): EditorTextWarp | undefined {
  const bodyPr = findElementDeep(wsp, "bodyPr");
  return bodyPr ? parseTextWarp(bodyPr) : undefined;
}

function applyShapeFontRef(
  blocks: EditorBlockNode[],
  wsp: XmlElement,
  theme: DocxImportTheme | undefined,
): void {
  let styleElement: XmlElement | undefined;
  for (let index = 0; index < wsp.childNodes.length; index += 1) {
    const node = wsp.childNodes[index];
    if (
      node?.nodeType === node.ELEMENT_NODE &&
      (node as XmlElement).localName === "style"
    ) {
      styleElement = node as XmlElement;
      break;
    }
  }
  if (!styleElement) return;
  let fontRef: XmlElement | undefined;
  for (let index = 0; index < styleElement.childNodes.length; index += 1) {
    const node = styleElement.childNodes[index];
    if (
      node?.nodeType === node.ELEMENT_NODE &&
      (node as XmlElement).localName === "fontRef"
    ) {
      fontRef = node as XmlElement;
      break;
    }
  }
  if (!fontRef) return;
  const idx = fontRef.getAttribute("idx");
  const fontFamily =
    idx === "major"
      ? (theme?.fonts.majorHAnsi ?? theme?.fonts.majorEastAsia)
      : idx === "minor"
        ? (theme?.fonts.minorHAnsi ?? theme?.fonts.minorEastAsia)
        : undefined;
  const color = resolveThemeColorSpec(
    readColorSpec(fontRef),
    theme?.colors ?? {},
  );
  if (!fontFamily && !color) return;
  const walk = (items: EditorBlockNode[]): void => {
    for (const block of items) {
      if (block.type === "table") {
        for (const row of block.rows) {
          for (const cell of row.cells) walk(cell.blocks);
        }
        continue;
      }
      for (const run of block.runs) {
        if (run.kind === "textBox") walk(run.textBox.blocks);
        if (run.styles?.fontFamily && run.styles?.color) continue;
        const styles = { ...(run.styles ?? {}) };
        if (fontFamily && !styles.fontFamily) styles.fontFamily = fontFamily;
        if (color && !styles.color) styles.color = color;
        run.styles = styles;
      }
    }
  };
  walk(blocks);
}

async function parseWspTextBoxData(
  wsp: XmlElement,
  width: number,
  height: number,
  parseNestedBlocks: ParseNestedBlocks | undefined,
  relsMap: Map<string, string>,
  theme: DocxImportTheme | undefined,
  resolveImage:
    | ((
        relationshipId: string,
        linked: boolean,
      ) => Promise<{ src?: string; linkedSrc?: string } | undefined>)
    | undefined,
): Promise<Partial<EditorTextBoxData>> {
  const head = directElement(wsp, "txbx");
  const continuation = head ? undefined : directElement(wsp, "linkedTxbx");
  const id = (head ?? continuation)?.getAttribute("id")?.trim();
  const sequence = continuation
    ? continuation.getAttribute("seq")?.trim()
    : "0";
  const link =
    id &&
    /^\d+$/.test(id) &&
    Number(id) <= 0xffffffff &&
    sequence &&
    /^\d+$/.test(sequence) &&
    Number(sequence) <= 0xffff &&
    (!continuation || Number(sequence) > 0)
      ? { id: Number(id), sequence: Number(sequence) }
      : undefined;
  const txbxContent = head && directElement(head, "txbxContent");
  const blocks =
    txbxContent && parseNestedBlocks
      ? await parseNestedBlocks(txbxContent)
      : [];
  const shape = parseTextBoxShape(wsp, theme, width, height);
  applyShapeFontRef(blocks, wsp, theme);
  const spPr = findElementDeep(wsp, "spPr");
  const blipFill = spPr ? shapeDrawingChild(spPr, "blipFill") : undefined;
  if (blipFill && shape) {
    const blip = findElementDeep(blipFill, "blip");
    let embedId: string | undefined;
    let linkId: string | undefined;
    if (blip) {
      for (let index = 0; index < blip.attributes.length; index += 1) {
        const attribute = blip.attributes.item(index);
        if (!attribute) continue;
        if (attribute.localName === "embed" || attribute.name === "r:embed") {
          embedId = attribute.value;
        } else if (
          attribute.localName === "link" ||
          attribute.name === "r:link"
        ) {
          linkId = attribute.value;
        }
      }
    }
    const relationshipId = embedId ?? linkId;
    const linked = embedId === undefined && linkId !== undefined;
    if (relationshipId) {
      const resolved = resolveImage
        ? await resolveImage(relationshipId, linked)
        : linked
          ? { linkedSrc: relsMap.get(relationshipId) }
          : undefined;
      const fillRect = parseShapeFillRect(blipFill);
      const tile = parseShapeTile(blipFill);
      const fillMode = tile ? "tile" : undefined;
      if (resolved?.src || resolved?.linkedSrc) {
        shape.fillStyle = {
          type: "picture",
          src: resolved.src ?? "",
          ...(resolved.linkedSrc ? { linkedSrc: resolved.linkedSrc } : {}),
          ...(fillMode ? { fillMode } : {}),
          ...fillRect,
          ...(tile ? { tile } : {}),
        };
      }
    }
  }
  const body = parseTextBoxBody(wsp);
  const rotation = parseTextBoxRotation(wsp);
  const textWarp = parseTextBoxWarp(wsp);
  return {
    blocks,
    ...(link ? { link } : {}),
    ...(shape ? { shape } : {}),
    ...(body ? { body } : {}),
    ...(rotation !== undefined ? { rotation } : {}),
    ...(textWarp ? { textWarp } : {}),
  };
}

function directElement(
  parent: XmlElement,
  localName: string,
): XmlElement | undefined {
  for (let index = 0; index < parent.childNodes.length; index += 1) {
    const node = parent.childNodes[index];
    if (
      node?.nodeType === node.ELEMENT_NODE &&
      (node as XmlElement).localName === localName
    ) {
      return node as XmlElement;
    }
  }
  return undefined;
}

interface ParsedGroupFrame {
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
  childOffsetX: number;
  childOffsetY: number;
  childExtentX: number;
  childExtentY: number;
  rotation?: number;
  flipH?: boolean;
  flipV?: boolean;
}

function parseGroupFrame(groupElement: XmlElement): ParsedGroupFrame {
  const grpSpPr = directElement(groupElement, "grpSpPr");
  const xfrm = grpSpPr ? directElement(grpSpPr, "xfrm") : undefined;
  const off = xfrm ? directElement(xfrm, "off") : undefined;
  const ext = xfrm ? directElement(xfrm, "ext") : undefined;
  const chOff = xfrm ? directElement(xfrm, "chOff") : undefined;
  const chExt = xfrm ? directElement(xfrm, "chExt") : undefined;
  const toPx = (element: XmlElement | undefined, name: string): number => {
    const value = parseOptionalInt(element?.getAttribute(name));
    return value === undefined ? 0 : value / EMU_PER_PX;
  };
  const width = toPx(ext, "cx");
  const height = toPx(ext, "cy");
  const rawRot = parseOptionalInt(xfrm?.getAttribute("rot"));
  const rotation =
    rawRot === undefined || rawRot === 0
      ? undefined
      : ((Math.round(rawRot / OOXML_ROTATION_UNITS) % 360) + 360) % 360 ||
        undefined;
  const flip =
    xfrm?.getAttribute("flipH") === "1" ||
    xfrm?.getAttribute("flipH") === "true";
  const flipV =
    xfrm?.getAttribute("flipV") === "1" ||
    xfrm?.getAttribute("flipV") === "true";
  return {
    offsetX: toPx(off, "x"),
    offsetY: toPx(off, "y"),
    width: width > 0 ? width : EMU_DEFAULT_TEXTBOX_SIZE_PX,
    height: height > 0 ? height : EMU_DEFAULT_TEXTBOX_SIZE_PX,
    childOffsetX: toPx(chOff, "x"),
    childOffsetY: toPx(chOff, "y"),
    childExtentX: toPx(chExt, "cx") || width || EMU_DEFAULT_TEXTBOX_SIZE_PX,
    childExtentY: toPx(chExt, "cy") || height || EMU_DEFAULT_TEXTBOX_SIZE_PX,
    ...(rotation !== undefined ? { rotation } : {}),
    ...(flip ? { flipH: true } : {}),
    ...(flipV ? { flipV: true } : {}),
  };
}

async function parsePictureGroupChild(
  pic: XmlElement,
  parseNestedBlocks: ParseNestedBlocks | undefined,
  relsMap: Map<string, string>,
  theme: DocxImportTheme | undefined,
  resolveImage:
    | ((
        relationshipId: string,
        linked: boolean,
      ) => Promise<{ src?: string; linkedSrc?: string } | undefined>)
    | undefined,
): Promise<{ offsetX: number; offsetY: number; data: EditorTextBoxData }> {
  const spPr = directElement(pic, "spPr");
  const xfrm = spPr ? directElement(spPr, "xfrm") : undefined;
  const off = xfrm ? directElement(xfrm, "off") : undefined;
  const ext = xfrm ? directElement(xfrm, "ext") : undefined;
  const px = (
    element: XmlElement | undefined,
    name: string,
    fallback = 0,
  ): number => {
    const value = parseOptionalInt(element?.getAttribute(name));
    return value === undefined ? fallback : value / EMU_PER_PX;
  };
  const width = px(ext, "cx", EMU_DEFAULT_TEXTBOX_SIZE_PX);
  const height = px(ext, "cy", EMU_DEFAULT_TEXTBOX_SIZE_PX);
  const blip = findElementDeep(pic, "blip");
  let embedId: string | undefined;
  let linkId: string | undefined;
  if (blip) {
    for (let index = 0; index < blip.attributes.length; index += 1) {
      const attribute = blip.attributes.item(index);
      if (!attribute) continue;
      if (attribute.localName === "embed" || attribute.name === "r:embed") {
        embedId = attribute.value;
      } else if (
        attribute.localName === "link" ||
        attribute.name === "r:link"
      ) {
        linkId = attribute.value;
      }
    }
  }
  const relationshipId = embedId ?? linkId;
  const linked = embedId === undefined && linkId !== undefined;
  const resolved = relationshipId
    ? resolveImage
      ? await resolveImage(relationshipId, linked)
      : linked
        ? { linkedSrc: relsMap.get(relationshipId) }
        : undefined
    : undefined;
  const shape: EditorTextBoxShape = {
    preset: "rect",
    ...(resolved?.src || resolved?.linkedSrc
      ? {
          fillStyle: {
            type: "picture" as const,
            src: resolved.src ?? "",
            ...(resolved.linkedSrc ? { linkedSrc: resolved.linkedSrc } : {}),
          },
        }
      : {}),
  };
  const data: EditorTextBoxData = {
    width,
    height,
    blocks: [],
    shape,
  };
  // Capture picture name/alt from pic:nvPicPr/pic:cNvPr.
  const nvPicPr = directElement(pic, "nvPicPr");
  if (nvPicPr) {
    const cNvPr = directElement(nvPicPr, "cNvPr");
    if (cNvPr) {
      const cName = cNvPr.getAttribute("name")?.trim() ?? undefined;
      const cDescr = cNvPr.getAttribute("descr")?.trim() ?? undefined;
      if (cName) data.name = cName;
      if (cDescr) data.alt = cDescr;
    }
  }
  return { offsetX: px(off, "x"), offsetY: px(off, "y"), data };
}

async function parseGroupChildren(
  groupElement: XmlElement,
  parseNestedBlocks: ParseNestedBlocks | undefined,
  relsMap: Map<string, string>,
  theme: DocxImportTheme | undefined,
  resolveImage:
    | ((
        relationshipId: string,
        linked: boolean,
      ) => Promise<{ src?: string; linkedSrc?: string } | undefined>)
    | undefined,
): Promise<NonNullable<EditorTextBoxData["group"]>["children"]> {
  const children: NonNullable<EditorTextBoxData["group"]>["children"] = [];
  for (let index = 0; index < groupElement.childNodes.length; index += 1) {
    const node = groupElement.childNodes[index];
    if (node?.nodeType !== node.ELEMENT_NODE) continue;
    const child = node as XmlElement;
    const local = child.localName;
    if (local === "wsp") {
      const spPr = directElement(child, "spPr");
      const xfrm = spPr ? directElement(spPr, "xfrm") : undefined;
      const off = xfrm ? directElement(xfrm, "off") : undefined;
      const ext = xfrm ? directElement(xfrm, "ext") : undefined;
      const px = (
        element: XmlElement | undefined,
        name: string,
        fallback = 0,
      ): number => {
        const value = parseOptionalInt(element?.getAttribute(name));
        return value === undefined ? fallback : value / EMU_PER_PX;
      };
      const width = px(ext, "cx", 100);
      const height = px(ext, "cy", 100);
      const data = await parseWspTextBoxData(
        child,
        width,
        height,
        parseNestedBlocks,
        relsMap,
        theme,
        resolveImage,
      );
      children.push({
        offsetX: px(off, "x"),
        offsetY: px(off, "y"),
        data: { width, height, blocks: data.blocks ?? [], ...data },
      });
    } else if (local === "wgp" || local === "grpSp") {
      const nested = await parseShapeGroupElement(
        child,
        parseNestedBlocks,
        relsMap,
        theme,
        resolveImage,
      );
      children.push(nested);
    } else if (local === "pic") {
      children.push(
        await parsePictureGroupChild(
          child,
          parseNestedBlocks,
          relsMap,
          theme,
          resolveImage,
        ),
      );
    }
  }
  return children;
}

async function parseShapeGroupElement(
  groupElement: XmlElement,
  parseNestedBlocks: ParseNestedBlocks | undefined,
  relsMap: Map<string, string>,
  theme: DocxImportTheme | undefined,
  resolveImage:
    | ((
        relationshipId: string,
        linked: boolean,
      ) => Promise<{ src?: string; linkedSrc?: string } | undefined>)
    | undefined,
): Promise<{ offsetX: number; offsetY: number; data: EditorTextBoxData }> {
  const frame = parseGroupFrame(groupElement);
  const children = await parseGroupChildren(
    groupElement,
    parseNestedBlocks,
    relsMap,
    theme,
    resolveImage,
  );
  const data: EditorTextBoxData = {
    width: frame.width,
    height: frame.height,
    blocks: [],
    group: {
      childOffsetX: frame.childOffsetX,
      childOffsetY: frame.childOffsetY,
      childExtentX: frame.childExtentX,
      childExtentY: frame.childExtentY,
      ...(frame.flipH ? { flipH: true } : {}),
      ...(frame.flipV ? { flipV: true } : {}),
      children,
    },
    ...(frame.rotation !== undefined ? { rotation: frame.rotation } : {}),
  };
  return { offsetX: frame.offsetX, offsetY: frame.offsetY, data };
}

/** Parse a canvas background fill (`wpc:bg`) into canvas style fields. */
async function parseCanvasFill(
  bg: XmlElement,
  theme: DocxImportTheme | undefined,
  relsMap: Map<string, string>,
  resolveImage:
    | ((
        relationshipId: string,
        linked: boolean,
      ) => Promise<{ src?: string; linkedSrc?: string } | undefined>)
    | undefined,
): Promise<EditorShapeCanvasStyle> {
  const result: EditorShapeCanvasStyle = {};
  if (directElement(bg, "noFill")) return result;
  const solidFill = directElement(bg, "solidFill");
  if (solidFill) {
    const color = normalizeHexColor(
      findElementDeep(solidFill, "srgbClr")?.getAttribute("val"),
    );
    if (color) result.fill = color;
    return result;
  }
  const gradFill = directElement(bg, "gradFill");
  if (gradFill) {
    const fill = parseShapeGradientFill(gradFill, theme);
    if (fill) result.fillStyle = fill;
    return result;
  }
  const pattFill = directElement(bg, "pattFill");
  if (pattFill) {
    const fill = parseShapePatternFill(pattFill, theme);
    if (fill) result.fillStyle = fill;
    return result;
  }
  const blipFill = directElement(bg, "blipFill");
  if (blipFill) {
    const blip = findElementDeep(blipFill, "blip");
    let embedId: string | undefined;
    let linkId: string | undefined;
    if (blip) {
      for (let index = 0; index < blip.attributes.length; index += 1) {
        const attribute = blip.attributes.item(index);
        if (!attribute) continue;
        if (attribute.localName === "embed" || attribute.name === "r:embed") {
          embedId = attribute.value;
        } else if (
          attribute.localName === "link" ||
          attribute.name === "r:link"
        ) {
          linkId = attribute.value;
        }
      }
    }
    const relationshipId = embedId ?? linkId;
    const linked = embedId === undefined && linkId !== undefined;
    const resolved = relationshipId
      ? resolveImage
        ? await resolveImage(relationshipId, linked)
        : linked
          ? { linkedSrc: relsMap.get(relationshipId) }
          : undefined
      : undefined;
    if (resolved?.src || resolved?.linkedSrc) {
      const fillRect = parseShapeFillRect(blipFill);
      const tile = parseShapeTile(blipFill);
      result.fillStyle = {
        type: "picture",
        src: resolved.src ?? "",
        ...(resolved.linkedSrc ? { linkedSrc: resolved.linkedSrc } : {}),
        ...fillRect,
        ...(tile ? { tile, fillMode: "tile" } : {}),
      };
    }
    return result;
  }
  return result;
}

/** Parse a canvas outline (`wpc:whole/a:ln`) into stroke fields. */
function parseCanvasWhole(whole: XmlElement): Partial<EditorShapeCanvasStyle> {
  const ln = directElement(whole, "ln");
  if (!ln || directElement(ln, "noFill")) return {};
  const result: Partial<EditorShapeCanvasStyle> = {};
  const width = parseOptionalInt(ln.getAttribute("w"));
  if (width !== undefined) {
    result.strokeWidthPt = Math.max(
      0,
      Math.min(100, roundTo(width / EMU_PER_PT, 2)),
    );
  }
  const color = normalizeHexColor(
    findElementDeep(ln, "srgbClr")?.getAttribute("val"),
  );
  if (color) result.stroke = color;
  return result;
}

/** Parse the canvas transform extension (`urn:wordcraft:canvas-xfrm`). */
function parseCanvasXfrm(wpc: XmlElement): {
  rotation?: number;
  flipH?: boolean;
  flipV?: boolean;
} {
  const extLst = directElement(wpc, "extLst");
  if (!extLst) return {};
  for (let index = 0; index < extLst.childNodes.length; index += 1) {
    const node = extLst.childNodes[index];
    if (node?.nodeType !== node.ELEMENT_NODE) continue;
    const ext = node as XmlElement;
    if (ext.localName !== "ext") continue;
    if (ext.getAttribute("uri") !== CANVAS_XFRM_URI) continue;
    const xfrm = directElement(ext, "xfrm");
    if (!xfrm) return {};
    const result: { rotation?: number; flipH?: boolean; flipV?: boolean } = {};
    const rot = parseOptionalInt(xfrm.getAttribute("rot"));
    if (rot !== undefined && rot !== 0) {
      result.rotation =
        ((Math.round(rot / OOXML_ROTATION_UNITS) % 360) + 360) % 360 ||
        undefined;
    }
    if (
      xfrm.getAttribute("flipH") === "1" ||
      xfrm.getAttribute("flipH") === "true"
    ) {
      result.flipH = true;
    }
    if (
      xfrm.getAttribute("flipV") === "1" ||
      xfrm.getAttribute("flipV") === "true"
    ) {
      result.flipV = true;
    }
    return result;
  }
  return {};
}

/** Resolve a DrawingML color (`a:solidFill`/`a:srgbClr`, theme-aware) to `#RRGGBB`. */
function resolveDrawingColor(
  element: XmlElement | null | undefined,
  theme: DocxImportTheme | undefined,
): string | undefined {
  if (!element) return undefined;
  const solid = findElementDeep(element, "srgbClr");
  if (solid) {
    const color = normalizeHexColor(solid.getAttribute("val"));
    if (color) return color;
  }
  const scheme = findElementDeep(element, "schemeClr");
  if (scheme) {
    const spec = readColorSpec(element);
    const colors = theme?.colors ?? {};
    return resolveThemeColorSpec(spec, colors);
  }
  return undefined;
}

/*──────────────────────────────────────────────────────────────────────*
 * Locked canvas (`lc:lockedCanvas`) → `wpg:wgp` DOM conversion
 *──────────────────────────────────────────────────────────────────────*/

type ConvertContext = {
  parseNestedBlocks: ParseNestedBlocks | undefined;
  relsMap: Map<string, string>;
  theme: DocxImportTheme | undefined;
  resolveImage:
    | ((
        relationshipId: string,
        linked: boolean,
      ) => Promise<{ src?: string; linkedSrc?: string } | undefined>)
    | undefined;
};

/** Build a `wpg:wgp` element from a `lc:lockedCanvas`, converting its direct
 * children per WordCraft's `members` rules (max depth 8). */
async function convertLockedCanvas(
  lc: XmlElement,
  ctx: ConvertContext,
): Promise<XmlElement | undefined> {
  const doc =
    lc.ownerDocument ??
    new DOMParser().parseFromString("<root/>", "application/xml");
  const wgp = doc.createElementNS(WPG_NS, "wpg:wgp");

  // Root group properties: direct `a:grpSpPr` renamed to `wpg:grpSpPr`.
  const grpSpPr = directElement(lc, "grpSpPr");
  if (grpSpPr) {
    const converted = convertElementNS(grpSpPr, WPG_NS, "grpSpPr", doc);
    wgp.appendChild(converted);
  }

  const children = await convertLockedCanvasMembers(lc, 0, ctx);
  for (const child of children) wgp.appendChild(child);
  return wgp;
}

async function convertLockedCanvasMembers(
  group: XmlElement,
  depth: number,
  ctx: ConvertContext,
): Promise<XmlElement[]> {
  const result: XmlElement[] = [];
  for (let index = 0; index < group.childNodes.length; index += 1) {
    const node = group.childNodes[index];
    if (node?.nodeType !== node.ELEMENT_NODE) continue;
    const el = node as XmlElement;
    const local = el.localName;
    if (local === "grpSpPr") {
      if (depth === 0) continue; // root handled separately
      const converted = convertElementNS(
        el,
        WPG_NS,
        "grpSpPr",
        el.ownerDocument ??
          new DOMParser().parseFromString("<root/>", "application/xml"),
      );
      result.push(converted);
    } else if (local === "grpSp") {
      if (depth >= MAX_LOCKED_CANVAS_NEST) continue;
      const doc =
        el.ownerDocument ??
        new DOMParser().parseFromString("<root/>", "application/xml");
      const wrapped = doc.createElementNS(WPG_NS, "grpSp");
      const inner = await convertLockedCanvasMembers(el, depth + 1, ctx);
      for (const child of inner) wrapped.appendChild(child);
      result.push(wrapped);
    } else if (local === "sp") {
      result.push(await convertSp(el, ctx));
    } else if (local === "txSp") {
      result.push(await convertTxSp(el, ctx));
    } else if (local === "cxnSp") {
      result.push(convertCxnSp(el));
    } else if (local === "pic") {
      result.push(convertPic(el));
    }
    // a:graphicFrame and anything else: ignored.
  }
  return result;
}

function convertElementNS(
  el: XmlElement,
  ns: string,
  localName: string,
  doc: XmlDocument,
): XmlElement {
  const converted = doc.createElementNS(ns, localName);
  for (let index = 0; index < el.attributes.length; index += 1) {
    const attr = el.attributes.item(index);
    if (!attr) continue;
    if (attr.namespaceURI === "http://www.w3.org/2000/xmlns/") continue;
    if (attr.prefix === "xmlns") continue;
    if (attr.namespaceURI) {
      converted.setAttributeNS(attr.namespaceURI, attr.name, attr.value);
    } else {
      converted.setAttribute(attr.name, attr.value);
    }
  }
  for (let index = 0; index < el.childNodes.length; index += 1) {
    const child = el.childNodes[index];
    if (child?.nodeType !== child.ELEMENT_NODE) continue;
    converted.appendChild(
      convertElementNS(
        child as XmlElement,
        child.namespaceURI ?? "",
        child.localName ?? "",
        doc,
      ),
    );
  }
  const text = el.textContent?.trim();
  if (text && el.childNodes.length === 0) converted.textContent = text;
  return converted;
}

/*──────────────────────────────────────────────────────────────────────*
 * Member conversions (WordCraft shape/connector/picture/text_shape)
 *──────────────────────────────────────────────────────────────────────*/

async function convertSp(
  sp: XmlElement,
  ctx: ConvertContext,
): Promise<XmlElement> {
  const doc =
    sp.ownerDocument ??
    new DOMParser().parseFromString("<root/>", "application/xml");
  const wsp = doc.createElementNS(WPS_NS, "wsp");

  const nv = directElement(sp, "nvSpPr");
  if (nv) {
    const cNvPr = directElement(nv, "cNvPr");
    if (cNvPr) {
      wsp.appendChild(convertElementNS(cNvPr, WPS_NS, "cNvPr", doc));
    }
    const cNvSpPr = directElement(nv, "cNvSpPr");
    if (cNvSpPr) {
      wsp.appendChild(convertElementNS(cNvSpPr, WPS_NS, "cNvSpPr", doc));
    }
  }
  const spPr = directElement(sp, "spPr");
  if (spPr) {
    wsp.appendChild(convertElementNS(spPr, WPS_NS, "spPr", doc));
  }
  const style = directElement(sp, "style");
  if (style) {
    wsp.appendChild(convertElementNS(style, WPS_NS, "style", doc));
  }

  // Text box from direct `a:txSp/a:txBody`.
  const txSp = directElement(sp, "txSp");
  const txBody = txSp ? directElement(txSp, "txBody") : undefined;
  if (txBody) {
    for (const part of await convertTxBox(txBody, ctx)) {
      wsp.appendChild(part);
    }
  }
  return wsp;
}

async function convertTxSp(
  tx: XmlElement,
  ctx: ConvertContext,
): Promise<XmlElement> {
  const doc =
    tx.ownerDocument ??
    new DOMParser().parseFromString("<root/>", "application/xml");
  const wsp = doc.createElementNS(WPS_NS, "wsp");

  wsp.appendChild(doc.createElementNS(WPS_NS, "cNvSpPr"));
  (wsp.firstChild as XmlElement).setAttribute("txBox", "1");

  const spPr = doc.createElementNS(WPS_NS, "spPr");
  const xfrm = directElement(tx, "xfrm");
  if (xfrm) spPr.appendChild(convertElementNS(xfrm, DRAWINGML_NS, "xfrm", doc));
  spPr.appendChild(doc.createElementNS(DRAWINGML_NS, "prstGeom"));
  (spPr.childNodes[spPr.childNodes.length - 1] as XmlElement).setAttribute(
    "prst",
    "rect",
  );
  spPr.appendChild(doc.createElementNS(DRAWINGML_NS, "avLst"));
  spPr.appendChild(doc.createElementNS(DRAWINGML_NS, "noFill"));
  const ln = doc.createElementNS(DRAWINGML_NS, "ln");
  ln.appendChild(doc.createElementNS(DRAWINGML_NS, "noFill"));
  spPr.appendChild(ln);
  wsp.appendChild(spPr);

  const txBody = directElement(tx, "txBody");
  if (txBody) {
    for (const part of await convertTxBox(txBody, ctx)) {
      wsp.appendChild(part);
    }
  }
  return wsp;
}

function convertCxnSp(cx: XmlElement): XmlElement {
  const doc =
    cx.ownerDocument ??
    new DOMParser().parseFromString("<root/>", "application/xml");
  const wsp = doc.createElementNS(WPS_NS, "wsp");

  const nv = directElement(cx, "nvCxnSpPr");
  if (nv) {
    const cNvPr = directElement(nv, "cNvPr");
    if (cNvPr) {
      wsp.appendChild(convertElementNS(cNvPr, WPS_NS, "cNvPr", doc));
    }
  }
  const spPr = directElement(cx, "spPr");
  if (spPr) {
    wsp.appendChild(convertElementNS(spPr, WPS_NS, "spPr", doc));
  }
  const style = directElement(cx, "style");
  if (style) {
    wsp.appendChild(convertElementNS(style, WPS_NS, "style", doc));
  }
  return wsp;
}

function convertPic(pic: XmlElement): XmlElement {
  const doc =
    pic.ownerDocument ??
    new DOMParser().parseFromString("<root/>", "application/xml");
  const picEl = doc.createElementNS(PIC_NS, "pic");

  const nv = directElement(pic, "nvPicPr");
  if (nv) {
    const cNvPr = directElement(nv, "cNvPr");
    if (cNvPr) {
      const nvPicPr = doc.createElementNS(PIC_NS, "nvPicPr");
      nvPicPr.appendChild(convertElementNS(cNvPr, PIC_NS, "cNvPr", doc));
      picEl.appendChild(nvPicPr);
    }
  }
  const blipFill = directElement(pic, "blipFill");
  if (blipFill) {
    picEl.appendChild(convertElementNS(blipFill, PIC_NS, "blipFill", doc));
  }
  const spPr = directElement(pic, "spPr");
  if (spPr) {
    picEl.appendChild(convertElementNS(spPr, PIC_NS, "spPr", doc));
  }
  return picEl;
}

/*──────────────────────────────────────────────────────────────────────*
 * Text box content: DrawingML `a:txBody` → `w:txbxContent` + `wps:bodyPr`
 *──────────────────────────────────────────────────────────────────────*/

async function convertTxBox(
  txBody: XmlElement,
  ctx: ConvertContext,
): Promise<XmlElement[]> {
  const doc =
    txBody.ownerDocument ??
    new DOMParser().parseFromString("<root/>", "application/xml");
  const parts: XmlElement[] = [];

  const txbx = doc.createElementNS(WPS_NS, "txbx");
  const txbxContent = doc.createElementNS(WORD_NS, "txbxContent");
  const paragraphs = txBody.childNodes;
  for (let index = 0; index < paragraphs.length; index += 1) {
    const node = paragraphs[index];
    if (node?.nodeType !== node.ELEMENT_NODE) continue;
    const p = node as XmlElement;
    if (p.namespaceURI !== DRAWINGML_NS || p.localName !== "p") continue;
    txbxContent.appendChild(await convertParagraph(p, ctx));
  }
  txbx.appendChild(txbxContent);
  parts.push(txbx);

  const bodyPr = directElement(txBody, "bodyPr");
  if (bodyPr) {
    parts.push(convertElementNS(bodyPr, WPS_NS, "bodyPr", doc));
  }
  return parts;
}

async function convertParagraph(
  p: XmlElement,
  ctx: ConvertContext,
): Promise<XmlElement> {
  const doc =
    p.ownerDocument ??
    new DOMParser().parseFromString("<root/>", "application/xml");
  const wP = doc.createElementNS(WORD_NS, "p");

  const pPr = doc.createElementNS(WORD_NS, "pPr");
  // Always: spacing before=0 after=0 line=240 lineRule=auto.
  const spacing = doc.createElementNS(WORD_NS, "spacing");
  spacing.setAttribute("w:before", "0");
  spacing.setAttribute("w:after", "0");
  spacing.setAttribute("w:line", "240");
  spacing.setAttribute("w:lineRule", "auto");
  pPr.appendChild(spacing);

  // Paragraph properties fallback: direct a:pPr → lstStyle lvl{level+1}pPr → lstStyle defPPr.
  const directPPr = directElement(p, "pPr");
  const levelRaw = directPPr
    ? (directPPr.getAttribute("lvl") ?? undefined)
    : undefined;
  const level = parseLevel(levelRaw);
  const lstStyle = directElement(p.parentElement as XmlElement, "lstStyle");
  const fallbackPPrs: XmlElement[] = [];
  if (directPPr) fallbackPPrs.push(directPPr);
  if (lstStyle) {
    const lvlPPr = directElement(lstStyle, `lvl${level + 1}pPr`);
    if (lvlPPr) fallbackPPrs.push(lvlPPr);
    const defPPr = directElement(lstStyle, "defPPr");
    if (defPPr) fallbackPPrs.push(defPPr);
  }

  // Alignment from first property that sets `algn`.
  const alignMap: Record<string, string> = {
    l: "left",
    ctr: "center",
    r: "right",
    just: "both",
    dist: "distribute",
  };
  for (const pp of fallbackPPrs) {
    const algn = pp.getAttribute("algn") ?? undefined;
    if (algn && alignMap[algn] !== undefined) {
      const jc = doc.createElementNS(WORD_NS, "jc");
      jc.setAttribute("w:val", alignMap[algn]!);
      pPr.appendChild(jc);
      break;
    }
  }

  // Paragraph mark run props from a:endParaRPr (same run-props generator).
  const endParaRPr = directElement(p, "endParaRPr");
  const defaults = fallbackPPrs
    .map((pp) => directElement(pp, "defRPr"))
    .filter(Boolean);
  pPr.appendChild(await convertRunProps(endParaRPr, defaults, ctx.theme, ctx));

  wP.appendChild(pPr);

  // Runs: each direct a:r/a:fld → w:r, each a:br → w:r/w:br.
  for (let index = 0; index < p.childNodes.length; index += 1) {
    const node = p.childNodes[index];
    if (node?.nodeType !== node.ELEMENT_NODE) continue;
    const r = node as XmlElement;
    const local = r.localName;
    if (local === "r" || local === "fld") {
      const wR = doc.createElementNS(WORD_NS, "r");
      const rPr = directElement(r, "rPr");
      wR.appendChild(await convertRunProps(rPr, defaults, ctx.theme, ctx));
      const t = directElement(r, "t");
      const wT = doc.createElementNS(WORD_NS, "t");
      wT.setAttribute("xml:space", "preserve");
      wT.textContent = t ? (t.textContent ?? "") : "";
      wR.appendChild(wT);
      wP.appendChild(wR);
    } else if (local === "br") {
      const wR = doc.createElementNS(WORD_NS, "r");
      const rPr = directElement(r, "rPr");
      wR.appendChild(await convertRunProps(rPr, defaults, ctx.theme, ctx));
      wR.appendChild(doc.createElementNS(WORD_NS, "br"));
      wP.appendChild(wR);
    }
  }
  return wP;
}

function parseLevel(raw: string | undefined): number {
  if (!raw) return 0;
  const trimmed = raw.trim();
  const value = parseInt(trimmed, 10);
  if (!Number.isFinite(value) || value < 0 || value > 8) return 0;
  return value;
}

async function convertRunProps(
  rPr: XmlElement | undefined,
  defaults: (XmlElement | undefined)[],
  theme: DocxImportTheme | undefined,
  _ctx: ConvertContext,
): Promise<XmlElement> {
  const doc =
    rPr?.ownerDocument ??
    new DOMParser().parseFromString("<root/>", "application/xml");
  const wRPr = doc.createElementNS(WORD_NS, "rPr");

  const get = (name: string): string | undefined => {
    if (rPr) {
      const v = rPr.getAttribute(name);
      if (v !== null && v !== undefined) return v;
    }
    for (const d of defaults) {
      if (!d) continue;
      const v = d.getAttribute(name);
      if (v !== null && v !== undefined) return v;
    }
    return undefined;
  };
  const getChild = (name: string): XmlElement | undefined => {
    if (rPr) {
      const direct = directElement(rPr, name);
      if (direct) return direct;
    }
    for (const d of defaults) {
      if (!d) continue;
      const found = directElement(d, name);
      if (found) return found;
    }
    return undefined;
  };

  // Fonts from direct a:latin/a:ea/a:cs typeface.
  const fonts: Array<[string, string]> = [];
  const latinFace = getFace("a:latin", rPr, defaults);
  if (latinFace) fonts.push(["w:ascii", latinFace], ["w:hAnsi", latinFace]);
  const eaFace = getFace("a:ea", rPr, defaults);
  if (eaFace) fonts.push(["w:eastAsia", eaFace]);
  const csFace = getFace("a:cs", rPr, defaults);
  if (csFace) fonts.push(["w:cs", csFace]);
  if (fonts.length > 0) {
    const rFonts = doc.createElementNS(WORD_NS, "rFonts");
    for (const [name, val] of fonts) {
      rFonts.setAttribute(name, val);
    }
    wRPr.appendChild(rFonts);
  }

  // b / i: "1"|"true" → empty, "0"|"false" → w:val="0".
  for (const [dml, word] of [
    ["b", "w:b"],
    ["i", "w:i"],
  ] as const) {
    const val = get(dml);
    if (val === "1" || val === "true") {
      wRPr.appendChild(doc.createElementNS(WORD_NS, word));
    } else if (val === "0" || val === "false") {
      const el = doc.createElementNS(WORD_NS, word);
      el.setAttribute("w:val", "0");
      wRPr.appendChild(el);
    }
  }

  // cap: "all" → w:caps, "small" → w:smallCaps.
  const cap = get("cap");
  if (cap === "all") {
    wRPr.appendChild(doc.createElementNS(WORD_NS, "caps"));
  } else if (cap === "small") {
    wRPr.appendChild(doc.createElementNS(WORD_NS, "smallCaps"));
  }

  // strike: "sngStrike" → w:strike, "dblStrike" → w:dstrike.
  const strike = get("strike");
  if (strike === "sngStrike") {
    wRPr.appendChild(doc.createElementNS(WORD_NS, "strike"));
  } else if (strike === "dblStrike") {
    wRPr.appendChild(doc.createElementNS(WORD_NS, "dstrike"));
  }

  // u: none/unset ignored, dbl → double, else single.
  const u = get("u");
  if (u !== undefined && u !== "none") {
    const el = doc.createElementNS(WORD_NS, "u");
    el.setAttribute("w:val", u === "dbl" ? "double" : "single");
    wRPr.appendChild(el);
  }

  // baseline: int >0 superscript, <0 subscript.
  const baselineRaw = get("baseline");
  if (baselineRaw !== undefined) {
    const baseline = parseInt(baselineRaw.trim(), 10);
    if (Number.isFinite(baseline)) {
      if (baseline > 0) {
        const el = doc.createElementNS(WORD_NS, "vertAlign");
        el.setAttribute("w:val", "superscript");
        wRPr.appendChild(el);
      } else if (baseline < 0) {
        const el = doc.createElementNS(WORD_NS, "vertAlign");
        el.setAttribute("w:val", "subscript");
        wRPr.appendChild(el);
      }
    }
  }

  // Color from direct a:solidFill, theme-resolved.
  const solidFill = getChild("a:solidFill");
  if (solidFill) {
    const color = resolveDrawingColor(solidFill, theme);
    if (color) {
      const el = doc.createElementNS(WORD_NS, "color");
      el.setAttribute("w:val", color.replace(/^#/, ""));
      wRPr.appendChild(el);
    }
  }

  // Size: default 1800 (18pt), clamp 100–163800, /50 → half-points.
  const szRaw = get("sz");
  const sz =
    szRaw !== undefined ? parseInt(szRaw.trim(), 10) : DEFAULT_SZ_HUNDREDTHS_PT;
  const clamped = Math.max(
    100,
    Math.min(163800, Number.isFinite(sz) ? sz : DEFAULT_SZ_HUNDREDTHS_PT),
  );
  const halfPoints = Math.trunc(clamped / 50);
  for (const tag of ["w:sz", "w:szCs"]) {
    const el = doc.createElementNS(WORD_NS, tag);
    el.setAttribute("w:val", String(halfPoints));
    wRPr.appendChild(el);
  }

  // Text effects: outline (a:ln), shadow/glow/reflection (a:effectLst).
  const ln = getChild("a:ln");
  const effectLst = getChild("a:effectLst");
  for (const effect of convertTextEffects(ln, effectLst, theme, doc)) {
    wRPr.appendChild(effect);
  }

  return wRPr;
}

function getFace(
  name: string,
  rPr: XmlElement | undefined,
  defaults: (XmlElement | undefined)[],
): string | undefined {
  const face = rPr
    ? directElement(rPr, name)?.getAttribute("typeface")
    : undefined;
  if (face && face.trim() && !face.startsWith("+")) return face.trim();
  for (const d of defaults) {
    if (!d) continue;
    const f = directElement(d, name)?.getAttribute("typeface");
    if (f && f.trim() && !f.startsWith("+")) return f.trim();
  }
  return undefined;
}

function convertTextEffects(
  ln: XmlElement | undefined,
  effectLst: XmlElement | undefined,
  theme: DocxImportTheme | undefined,
  doc: XmlDocument,
): XmlElement[] {
  const out: XmlElement[] = [];

  // a:ln with a:solidFill → w14:textOutline wrapping w14:solidFill > w14:srgbClr.
  if (ln) {
    const solidFill = findElementDeep(ln, "solidFill");
    if (solidFill) {
      const color = resolveDrawingColor(solidFill, theme);
      if (color) {
        const lineWidth = ln.getAttribute("w");
        const textOutline = doc.createElementNS(WORD14_NS, "textOutline");
        if (lineWidth) textOutline.setAttribute("w14:w", lineWidth);
        const solidFillW14 = doc.createElementNS(WORD14_NS, "solidFill");
        const srgbClr = doc.createElementNS(WORD14_NS, "srgbClr");
        srgbClr.setAttribute("w14:val", color.replace(/^#/, ""));
        solidFillW14.appendChild(srgbClr);
        textOutline.appendChild(solidFillW14);
        out.push(textOutline);
      }
    }
  }

  if (effectLst) {
    for (let index = 0; index < effectLst.childNodes.length; index += 1) {
      const node = effectLst.childNodes[index];
      if (node?.nodeType !== node.ELEMENT_NODE) continue;
      const e = node as XmlElement;
      const local = e.localName;
      const color = resolveDrawingColor(e, theme);
      if (local === "outerShdw") {
        const shadow = doc.createElementNS(WORD14_NS, "shadow");
        for (const attr of ["blurRad", "dist", "dir"]) {
          const v = e.getAttribute(attr);
          if (v !== null && v !== "") shadow.setAttribute(`w14:${attr}`, v);
        }
        if (color) {
          const srgbClr = doc.createElementNS(WORD14_NS, "srgbClr");
          srgbClr.setAttribute("w14:val", color.replace(/^#/, ""));
          shadow.appendChild(srgbClr);
        }
        out.push(shadow);
      } else if (local === "glow") {
        const glow = doc.createElementNS(WORD14_NS, "glow");
        const rad = e.getAttribute("rad");
        if (rad !== null && rad !== "") glow.setAttribute("w14:rad", rad);
        if (color) {
          const srgbClr = doc.createElementNS(WORD14_NS, "srgbClr");
          srgbClr.setAttribute("w14:val", color.replace(/^#/, ""));
          glow.appendChild(srgbClr);
        }
        out.push(glow);
      } else if (local === "reflection") {
        const reflection = doc.createElementNS(WORD14_NS, "reflection");
        for (const attr of ["blurRad", "stA", "endPos", "dist"]) {
          const v = e.getAttribute(attr);
          if (v !== null && v !== "") reflection.setAttribute(`w14:${attr}`, v);
        }
        out.push(reflection);
      }
    }
  }

  return out;
}

interface XmlDocument {
  createElementNS(namespaceURI: string, qualifiedName: string): XmlElement;
}

/*──────────────────────────────────────────────────────────────────────*
 * parseTextBox: canvas / lockedCanvas detection
 *──────────────────────────────────────────────────────────────────────*/

export async function parseTextBox(
  drawing: XmlElement,
  parseNestedBlocks: ParseNestedBlocks | undefined,
  relsMap: Map<string, string> = new Map(),
  theme?: DocxImportTheme,
  resolveImage?: (
    relationshipId: string,
    linked: boolean,
  ) => Promise<{ src?: string; linkedSrc?: string } | undefined>,
): Promise<EditorTextBoxData | undefined> {
  // Canvas / locked canvas take precedence so `findElementDeep("wsp")` can't
  // pick up a nested `wps:wsp` inside a canvas member first.
  const wpc = findElementDeep(drawing, "wpc");
  const lockedCanvas = findElementDeep(drawing, "lockedCanvas");
  const wgp = wpc || lockedCanvas ? undefined : findElementDeep(drawing, "wgp");
  const wsp = wgp ? undefined : findElementDeep(drawing, "wsp");
  if (!wpc && !lockedCanvas && !wgp && !wsp) {
    return undefined;
  }

  const container = findDrawingContainer(drawing);
  const drawingBox = container?.element ?? drawing;
  const metadata = parseDrawingMetadata(drawingBox, relsMap) as {
    hidden?: boolean;
    decorative?: boolean;
    hyperlink?: string;
    relativeWidth?: EditorDrawingRelativeSize;
    relativeHeight?: EditorDrawingRelativeSize;
  };
  const extent = findElementDeep(drawingBox, "extent");
  const width =
    emuToPx(extent?.getAttribute("cx")) ?? EMU_DEFAULT_TEXTBOX_SIZE_PX;
  const height =
    emuToPx(extent?.getAttribute("cy")) ?? EMU_DEFAULT_TEXTBOX_SIZE_PX;

  const docPr = findElementDeep(drawingBox, "docPr");
  const name = docPr ? getAttributeValue(docPr, "name") : null;
  const description = docPr ? getAttributeValue(docPr, "descr") : null;
  const title = docPr ? getAttributeValue(docPr, "title") : null;
  const alt = description ?? title;

  const floating =
    container?.kind === "anchor"
      ? parseFloatingLayout(container.element)
      : undefined;

  if (wpc) {
    const bg = directElement(wpc, "bg");
    const whole = directElement(wpc, "whole");
    const canvasStyle: EditorShapeCanvasStyle = {};
    if (bg) {
      const fill = await parseCanvasFill(bg, theme, relsMap, resolveImage);
      if (fill.fill !== undefined) canvasStyle.fill = fill.fill;
      if (fill.fillStyle) canvasStyle.fillStyle = fill.fillStyle;
    }
    if (whole) {
      const stroke = parseCanvasWhole(whole);
      if (stroke.stroke !== undefined) canvasStyle.stroke = stroke.stroke;
      if (stroke.strokeWidthPt !== undefined)
        canvasStyle.strokeWidthPt = stroke.strokeWidthPt;
    }
    const xfrm = parseCanvasXfrm(wpc);
    const children = await parseGroupChildren(
      wpc,
      parseNestedBlocks,
      relsMap,
      theme,
      resolveImage,
    );
    const group: EditorShapeGroup = {
      childOffsetX: 0,
      childOffsetY: 0,
      childExtentX: width,
      childExtentY: height,
      ...(xfrm.flipH ? { flipH: true } : {}),
      ...(xfrm.flipV ? { flipV: true } : {}),
      canvas: canvasStyle,
      children,
    };
    return {
      width,
      height,
      blocks: [],
      group,
      ...(xfrm.rotation !== undefined ? { rotation: xfrm.rotation } : {}),
      ...(floating ? { floating } : {}),
      ...(name ? { name } : {}),
      ...(alt ? { alt } : {}),
      ...(title ? { title } : {}),
      ...metadata,
    };
  }

  if (lockedCanvas) {
    const wpgWgp = await convertLockedCanvas(lockedCanvas, {
      parseNestedBlocks,
      relsMap,
      theme,
      resolveImage,
    });
    if (!wpgWgp) return undefined;
    const group = await parseShapeGroupElement(
      wpgWgp,
      parseNestedBlocks,
      relsMap,
      theme,
      resolveImage,
    );
    return {
      ...group.data,
      width,
      height,
      ...(floating ? { floating } : {}),
      ...(name ? { name } : {}),
      ...(alt ? { alt } : {}),
      ...(title ? { title } : {}),
      ...metadata,
    };
  }

  if (wgp) {
    const group = await parseShapeGroupElement(
      wgp,
      parseNestedBlocks,
      relsMap,
      theme,
      resolveImage,
    );
    return {
      ...group.data,
      width,
      height,
      ...(floating ? { floating } : {}),
      ...(name ? { name } : {}),
      ...(alt ? { alt } : {}),
      ...(title ? { title } : {}),
      ...metadata,
    };
  }

  const data = await parseWspTextBoxData(
    wsp!,
    width,
    height,
    parseNestedBlocks,
    relsMap,
    theme,
    resolveImage,
  );
  const shape = data.shape;
  if (shape?.freeform && name) {
    const ink = parseInkShapeName(name);
    if (ink) shape.freeform = { ...shape.freeform, ink };
  }
  return {
    ...data,
    width,
    height,
    blocks: data.blocks ?? [],
    ...(floating ? { floating } : {}),
    ...(name ? { name } : {}),
    ...(alt ? { alt } : {}),
    ...(title ? { title } : {}),
    ...metadata,
  };
}

export function resolveAlternateContentDrawing(
  alternateContent: XmlElement,
): XmlElement | undefined {
  let firstChoiceDrawing: XmlElement | undefined;
  for (let i = 0; i < alternateContent.childNodes.length; i += 1) {
    const node = alternateContent.childNodes[i];
    if (node?.nodeType !== node.ELEMENT_NODE) continue;
    const el = node as XmlElement;
    if (el.localName !== "Choice") continue;
    const drawing = findElementDeep(el, "drawing");
    if (!drawing) continue;
    if (firstChoiceDrawing === undefined) {
      firstChoiceDrawing = drawing;
    }
    const requires = el.getAttribute("Requires") ?? "";
    if (/\bwps\b/.test(requires)) {
      return drawing;
    }
  }
  return firstChoiceDrawing;
}

/** Parse an independent legacy VML text box (`w:pict` > `v:shape`/`v:rect`
 * with `v:textbox` > `w:txbxContent`), converting it into the shared editable
 * text-box model so canonical export can serialize DrawingML. */
export async function parseVmlTextBox(
  pictElement: XmlElement,
  parseNestedBlocks: ParseNestedBlocks | undefined,
): Promise<EditorTextBoxData | undefined> {
  const txbxContent = findElementDeep(pictElement, "txbxContent");
  if (!txbxContent) return undefined;
  const shape =
    findElementDeep(pictElement, "shape") ??
    findElementDeep(pictElement, "rect") ??
    findElementDeep(pictElement, "roundrect");
  const style = parseVmlStyle(shape?.getAttribute("style"));
  const blocks = parseNestedBlocks ? await parseNestedBlocks(txbxContent) : [];
  const floating = vmlFloatingLayout(style);
  const name =
    shape?.getAttribute("id") ?? shape?.getAttribute("o:spid") ?? undefined;
  const alt = shape?.getAttribute("alt") ?? undefined;
  const shapeStyle: EditorTextBoxShape = {};
  if (shape) {
    const fill = vmlShapeFill(shape);
    if (fill) shapeStyle.fill = fill;
    const stroke = vmlShapeStroke(shape);
    if (stroke) {
      if (stroke.color) shapeStyle.borderColor = stroke.color;
      if (stroke.widthPt !== undefined)
        shapeStyle.borderWidthPt = stroke.widthPt;
      if (stroke.dash && stroke.dash !== "solid")
        shapeStyle.borderDash = stroke.dash;
    }
    const preset = shape.getAttribute("type")?.includes("_t202")
      ? "rect"
      : shape.localName === "roundrect"
        ? "roundRect"
        : "rect";
    shapeStyle.preset = preset;
  }
  const textbox = findElementDeep(pictElement, "textbox");
  const textboxStyle = textbox?.getAttribute("style") ?? "";
  const body: EditorTextBoxBody = {};
  if (/mso-fit-shape-to-text\s*:\s*t/i.test(textboxStyle)) {
    body.autoFit = true;
  }
  const inset = textbox?.getAttribute("inset");
  if (inset) {
    const parts = inset
      .split(/[,\s]+/)
      .map((part) => parseCssLength(part))
      .filter((value): value is number => value !== undefined);
    if (parts.length === 1) {
      body.paddingLeft =
        body.paddingTop =
        body.paddingRight =
        body.paddingBottom =
          parts[0]!;
    } else if (parts.length === 2) {
      body.paddingTop = body.paddingBottom = parts[0]!;
      body.paddingLeft = body.paddingRight = parts[1]!;
    } else if (parts.length === 3) {
      body.paddingTop = parts[0]!;
      body.paddingLeft = body.paddingRight = parts[1]!;
      body.paddingBottom = parts[2]!;
    } else if (parts.length >= 4) {
      body.paddingTop = parts[0]!;
      body.paddingRight = parts[1]!;
      body.paddingBottom = parts[2]!;
      body.paddingLeft = parts[3]!;
    }
  }
  return {
    width: style.width ?? EMU_DEFAULT_TEXTBOX_SIZE_PX,
    height: style.height ?? EMU_DEFAULT_TEXTBOX_SIZE_PX,
    blocks,
    ...(floating ? { floating } : {}),
    ...(style.rotationDeg !== undefined ? { rotation: style.rotationDeg } : {}),
    ...(name ? { name } : {}),
    ...(alt ? { alt } : {}),
    ...(Object.keys(shapeStyle).length > 0 ? { shape: shapeStyle } : {}),
    ...(Object.keys(body).length > 0 ? { body } : {}),
  };
}

function parseCssLength(value: string): number | undefined {
  const match = /^(-?\d+(?:\.\d+)?)(pt|px|in|cm|mm|pc)?$/i.exec(value.trim());
  if (!match) return undefined;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount)) return undefined;
  const unit = (match[2] ?? "px").toLowerCase();
  const factor =
    unit === "pt"
      ? 96 / 72
      : unit === "in"
        ? 96
        : unit === "cm"
          ? 96 / 2.54
          : unit === "mm"
            ? 96 / 25.4
            : unit === "pc"
              ? 16
              : 1;
  return Math.round(amount * factor);
}
