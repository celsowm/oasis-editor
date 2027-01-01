import { XMLSerializer, type Element as XmlElement } from "@xmldom/xmldom";
import type {
  EditorBlockNode,
  EditorShapeFill,
  EditorTextBoxBody,
  EditorTextBoxData,
  EditorTextBoxShape,
} from "@/core/model.js";
import {
  getAttributeValue,
  findElementDeep,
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
  return { offsetX: px(off, "x"), offsetY: px(off, "y"), data };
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
  const wgp = findElementDeep(drawing, "wgp");
  const wsp = wgp ? undefined : findElementDeep(drawing, "wsp");
  if (!wgp && !wsp) {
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
