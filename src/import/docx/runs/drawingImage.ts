import JSZip from "jszip";
import { XMLSerializer, type Element as XmlElement } from "@xmldom/xmldom";
import type {
  EditorImageBorder,
  EditorImageCropShape,
  EditorImageRunData,
} from "@/core/model.js";
import { parseOutlineLineStyle } from "../outlineLine.js";
import { roundTo } from "@/utils/round.js";
import {
  getAttributeValue,
  findElementDeep,
} from "@/import/docx/xmlHelpers.js";
import { type AssetRegistry } from "@/import/docx/assetRegistry.js";
import {
  EMU_PER_PT,
  EMU_PER_PX,
  OOXML_PERCENT_DENOMINATOR,
  OOXML_ROTATION_UNITS,
  normalizeHexColor,
  parseOptionalInt,
} from "./units.js";
import {
  isAbsoluteUri,
  parseBlipRels,
  loadEmbeddedImage,
} from "./relationships.js";
import {
  findDrawingContainer,
  parseFloatingLayout,
} from "./drawingAnchorLayout.js";
import { parseDrawingMetadata } from "./drawingMetadata.js";

function parseSrcRect(picPic: XmlElement): EditorImageRunData["crop"] {
  const srcRect = findElementDeep(picPic, "srcRect");
  if (!srcRect) {
    return undefined;
  }
  const toFraction = (name: string): number | undefined => {
    const raw = srcRect.getAttribute(name);
    if (raw === null || raw === "") {
      return undefined;
    }
    const value = parseInt(raw, 10);
    if (!Number.isFinite(value) || value === 0) {
      return undefined;
    }
    return value / OOXML_PERCENT_DENOMINATOR;
  };
  const crop = {
    left: toFraction("l"),
    top: toFraction("t"),
    right: toFraction("r"),
    bottom: toFraction("b"),
  };
  if (
    crop.left === undefined &&
    crop.top === undefined &&
    crop.right === undefined &&
    crop.bottom === undefined
  ) {
    return undefined;
  }
  return crop;
}

/** `a:alphaModFix/@amt` is per-mille (0..100000); converts to transparency 0..1. */
function parseAlphaModFix(picPic: XmlElement): number | undefined {
  const alpha = findElementDeep(picPic, "alphaModFix");
  if (!alpha) {
    return undefined;
  }
  const raw = alpha.getAttribute("amt");
  if (raw === null || raw === "") {
    return undefined;
  }
  const value = parseInt(raw, 10);
  if (!Number.isFinite(value)) {
    return undefined;
  }
  const clamped = Math.max(0, Math.min(OOXML_PERCENT_DENOMINATOR, value));
  return Math.round((1 - clamped / OOXML_PERCENT_DENOMINATOR) * 1000) / 1000;
}

/** OOXML wrap polygons use a 0..21600 normalized coordinate space. */
const WRAP_POLYGON_DENOMINATOR = 21600;

function parseWrapPolygon(
  anchor: XmlElement,
): EditorImageRunData["wrapPolygon"] | undefined {
  const polygon = findElementDeep(anchor, "wrapPolygon");
  if (!polygon) {
    return undefined;
  }
  const points: Array<{ x: number; y: number }> = [];
  for (let index = 0; index < polygon.childNodes.length; index += 1) {
    const node = polygon.childNodes[index];
    if (node?.nodeType !== 1) continue;
    const el = node as XmlElement;
    if (el.localName !== "start" && el.localName !== "lineTo") continue;
    const x = parseOptionalInt(el.getAttribute("x"));
    const y = parseOptionalInt(el.getAttribute("y"));
    if (x === undefined || y === undefined) continue;
    points.push({
      x: x / WRAP_POLYGON_DENOMINATOR,
      y: y / WRAP_POLYGON_DENOMINATOR,
    });
  }
  // OOXML closes the loop by repeating the start point as the final lineTo.
  if (points.length >= 2) {
    const first = points[0]!;
    const last = points[points.length - 1]!;
    if (
      Math.abs(first.x - last.x) < 1e-6 &&
      Math.abs(first.y - last.y) < 1e-6
    ) {
      points.pop();
    }
  }
  return points.length >= 3 ? points : undefined;
}

function parseFillMode(picPic: XmlElement): EditorImageRunData["fillMode"] {
  if (findElementDeep(picPic, "tile")) {
    return "tile";
  }
  return undefined;
}

function parseFillRect(picPic: XmlElement): EditorImageRunData["fillRect"] {
  const fillRect = findElementDeep(picPic, "fillRect");
  if (!fillRect) return undefined;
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
    ? result
    : undefined;
}

function parseTile(picPic: XmlElement): EditorImageRunData["tile"] {
  const tile = findElementDeep(picPic, "tile");
  if (!tile) return undefined;
  const result: NonNullable<EditorImageRunData["tile"]> = {};
  const tx = parseOptionalInt(tile.getAttribute("tx"));
  const ty = parseOptionalInt(tile.getAttribute("ty"));
  if (tx !== undefined) result.offsetX = tx / EMU_PER_PX;
  if (ty !== undefined) result.offsetY = ty / EMU_PER_PX;
  const sx = parseOptionalInt(tile.getAttribute("sx"));
  const sy = parseOptionalInt(tile.getAttribute("sy"));
  if (sx !== undefined && sx > 0) {
    result.scaleX = sx / OOXML_PERCENT_DENOMINATOR;
  }
  if (sy !== undefined && sy > 0) {
    result.scaleY = sy / OOXML_PERCENT_DENOMINATOR;
  }
  const flip = tile.getAttribute("flip");
  if (flip === "none" || flip === "x" || flip === "y" || flip === "xy") {
    result.flip = flip;
  }
  const algn = tile.getAttribute("algn");
  if (algn) result.alignment = algn;
  return Object.keys(result).length > 0 ? result : undefined;
}

function parseImageCropShape(
  drawing: XmlElement,
): EditorImageRunData["cropShape"] {
  const pic = findElementDeep(drawing, "pic");
  const spPr = pic && findElementDeep(pic, "spPr");
  if (!spPr) return undefined;
  let geometry: XmlElement | null = null;
  for (let index = 0; index < spPr.childNodes.length; index += 1) {
    const node = spPr.childNodes[index];
    if (node?.nodeType !== 1) continue;
    const element = node as XmlElement;
    if (element.localName === "prstGeom") {
      geometry = element;
      break;
    }
  }
  const preset = geometry?.getAttribute("prst");
  if (!geometry || !preset || preset === "rect") return undefined;

  const adjustments: Record<string, number> = {};
  const avLst = Array.from(geometry.childNodes).find(
    (node): boolean =>
      node?.nodeType === 1 && (node as XmlElement).localName === "avLst",
  ) as XmlElement | undefined;
  if (avLst) {
    for (let index = 0; index < avLst.childNodes.length; index += 1) {
      const node = avLst.childNodes[index];
      if (node?.nodeType !== 1 || (node as XmlElement).localName !== "gd") {
        continue;
      }
      const gd = node as XmlElement;
      const name = gd.getAttribute("name");
      const formula = gd.getAttribute("fmla");
      const match = (formula ?? "").match(/(-?\d+(?:\.\d+)?)\s*$/);
      if (name && match) adjustments[name] = Number(match[1]);
    }
  }

  const result: EditorImageCropShape = {
    preset,
    rawXml: new XMLSerializer().serializeToString(geometry),
  };
  if (Object.keys(adjustments).length > 0) result.adjustments = adjustments;
  return result;
}

/**
 * Reads the picture outline from `pic:pic/pic:spPr/a:ln`.
 *
 * Walks direct children of `spPr` rather than searching the whole drawing: an
 * `a:ln` can also appear nested inside effect or style elements, and only the
 * one owned by the shape properties is the picture border. An `a:ln` without a
 * solid colour (e.g. `a:noFill`) is not a border we can render, so it is
 * dropped rather than guessed at.
 */
function parseImageBorder(drawing: XmlElement): EditorImageBorder | undefined {
  const picPic = findElementDeep(drawing, "pic");
  const spPr = picPic && findElementDeep(picPic, "spPr");
  if (!spPr) {
    return undefined;
  }
  for (let index = 0; index < spPr.childNodes.length; index += 1) {
    const node = spPr.childNodes[index];
    if (node?.nodeType !== 1) continue;
    const el = node as XmlElement;
    if (el.localName !== "ln") continue;
    const color = normalizeHexColor(
      findElementDeep(el, "srgbClr")?.getAttribute("val"),
    );
    if (!color) {
      return undefined;
    }
    const border: EditorImageBorder = { color };
    const width = parseOptionalInt(el.getAttribute("w"));
    if (width !== undefined) {
      border.widthPt = roundTo(width / EMU_PER_PT, 2);
    }
    const lineStyle = parseOutlineLineStyle(el);
    if (lineStyle.cap) border.cap = lineStyle.cap;
    if (lineStyle.join) border.join = lineStyle.join;
    if (lineStyle.miterLimit !== undefined) {
      border.miterLimit = lineStyle.miterLimit;
    }
    if (lineStyle.dash) border.dash = lineStyle.dash;
    if (lineStyle.customDash) border.customDash = lineStyle.customDash;
    return border;
  }
  return undefined;
}

function parseXfrm(picPic: XmlElement): {
  rotation?: number;
  flipH?: boolean;
  flipV?: boolean;
} {
  const xfrm = findElementDeep(picPic, "xfrm");
  if (!xfrm) {
    return {};
  }
  const result: { rotation?: number; flipH?: boolean; flipV?: boolean } = {};
  const rot = xfrm.getAttribute("rot");
  if (rot) {
    const value = parseInt(rot, 10);
    if (Number.isFinite(value) && value !== 0) {
      result.rotation = value / OOXML_ROTATION_UNITS;
    }
  }
  const flipH = xfrm.getAttribute("flipH");
  if (flipH === "1" || flipH === "true") {
    result.flipH = true;
  }
  const flipV = xfrm.getAttribute("flipV");
  if (flipV === "1" || flipV === "true") {
    result.flipV = true;
  }
  return result;
}

export async function parseDrawingImage(
  drawing: XmlElement,
  zip: JSZip,
  relsMap: Map<string, string>,
  assets: AssetRegistry,
): Promise<
  | { image: EditorImageRunData; text: string }
  | { image: undefined; text: string; textBox?: undefined }
> {
  // A `wpg:wgp`/`wpg:grpSp` owns its nested pictures as group children; it
  // must not be flattened into a standalone picture run. A drawing canvas
  // (`wpc:wpc`) or locked canvas (`lc:lockedCanvas`) likewise owns its content.
  // A `wpg:wgp`/`wpg:grpSp` owns its nested pictures as group children; it
  // must not be flattened into a standalone picture run. A drawing canvas
  // (`wpc:wpc`) or locked canvas (`lc:lockedCanvas`) likewise owns its content.
  if (
    findElementDeep(drawing, "wgp") ||
    findElementDeep(drawing, "grpSp") ||
    findElementDeep(drawing, "wpc") ||
    findElementDeep(drawing, "lockedCanvas")
  ) {
    return { text: "", image: undefined };
  }
  const pic = findElementDeep(drawing, "pic");
  const blip = pic ? findElementDeep(pic, "blip") : undefined;
  if (!blip) {
    return { text: "", image: undefined };
  }

  const { embed, link } = parseBlipRels(blip);
  const container = findDrawingContainer(drawing);
  const drawingBox = container?.element ?? drawing;
  const metadata = parseDrawingMetadata(drawingBox, relsMap);
  const extent = findElementDeep(drawingBox, "extent");
  const docPr = findElementDeep(drawingBox, "docPr");

  let width = 300;
  let height = 300;
  if (extent) {
    const cx = extent.getAttribute("cx");
    const cy = extent.getAttribute("cy");
    if (cx) width = Math.round(parseInt(cx, 10) / EMU_PER_PX);
    if (cy) height = Math.round(parseInt(cy, 10) / EMU_PER_PX);
  }

  const description = docPr ? getAttributeValue(docPr, "descr") : null;
  const title = docPr ? getAttributeValue(docPr, "title") : null;
  const alt = description ?? title;

  const crop = parseSrcRect(drawing);
  const cropShape = parseImageCropShape(drawing);
  const fillMode = parseFillMode(drawing);
  const fillRect = parseFillRect(drawing);
  const tile = parseTile(drawing);
  const border = parseImageBorder(drawing);
  const transparency = parseAlphaModFix(drawing);
  const xfrm = parseXfrm(drawing);
  const floating =
    container?.kind === "anchor"
      ? parseFloatingLayout(container.element)
      : undefined;
  const wrapPolygon =
    container?.kind === "anchor"
      ? parseWrapPolygon(container.element)
      : undefined;

  const common = {
    width,
    height,
    ...(alt !== null ? { alt } : {}),
    ...(title ? { title } : {}),
    ...(crop ? { crop } : {}),
    ...(cropShape ? { cropShape, cropFit: "fill" as const } : {}),
    ...(fillMode ? { fillMode } : {}),
    ...(fillRect ? { fillRect } : {}),
    ...(tile ? { tile } : {}),
    ...(border ? { border } : {}),
    ...(transparency !== undefined ? { transparency } : {}),
    ...(xfrm.rotation !== undefined ? { rotation: xfrm.rotation } : {}),
    ...(xfrm.flipH ? { flipH: true } : {}),
    ...(xfrm.flipV ? { flipV: true } : {}),
    ...(floating ? { floating } : {}),
    ...(wrapPolygon ? { wrapPolygon } : {}),
    ...metadata,
  };

  const embedTarget = embed ? relsMap.get(embed) : undefined;
  const linkTarget = link ? relsMap.get(link) : undefined;

  if (linkTarget && isAbsoluteUri(linkTarget)) {
    return {
      text: "\uFFFC",
      image: { src: "", linkedSrc: linkTarget, ...common },
    };
  }

  const target = embedTarget ?? linkTarget;
  if (target) {
    const assetSrc = await loadEmbeddedImage(zip, assets, target);
    if (assetSrc) {
      return {
        text: "\uFFFC",
        image: { src: assetSrc, ...common },
      };
    }
  }

  // Keep a deterministic placeholder for a picture whose relationship target
  // is missing, unreadable or not an embedded package asset.
  return {
    text: "\uFFFC",
    image: { src: "", missing: true, ...common },
  };
}
