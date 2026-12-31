import { type Element as XmlElement } from "@xmldom/xmldom";
import type {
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
import { parseInkShapeName } from "@/core/geometry/freeformGeometry.js";
import type {
  EditorDrawingRelativeSize,
  EditorShapeEffects,
  EditorTextWarp,
} from "@/core/model.js";
import type { DocxImportTheme } from "../theme.js";
import { DRAWINGML_NS } from "../xmlHelpers.js";
import { roundTo } from "@/utils/round.js";
import {
  parseVmlStyle,
  vmlFloatingLayout,
  vmlShapeFill,
  vmlShapeStroke,
} from "./vmlStyle.js";

const EMU_DEFAULT_TEXTBOX_SIZE_PX = 300;

function parseShapeEffectColor(
  container: XmlElement,
  theme?: DocxImportTheme,
): { color: string; alpha?: number } | undefined {
  const srgb = findElementDeep(container, "srgbClr");
  let color: string | null | undefined;
  let colorElement: XmlElement | undefined;
  if (srgb) {
    color = normalizeHexColor(srgb.getAttribute("val"));
    colorElement = srgb;
  } else {
    const scheme = findElementDeep(container, "schemeClr");
    if (scheme) {
      const token = scheme.getAttribute("val") ?? "";
      const slot =
        (
          { tx1: "dk1", bg1: "lt1", tx2: "dk2", bg2: "lt2" } as Record<
            string,
            string
          >
        )[token] ?? token;
      color = theme?.colors[slot as keyof typeof theme.colors];
      colorElement = scheme;
    }
  }
  if (!color) return undefined;
  let alpha: number | undefined;
  if (colorElement) {
    for (let i = 0; i < colorElement.childNodes.length; i += 1) {
      const node = colorElement.childNodes[i];
      if (node?.nodeType !== node.ELEMENT_NODE) continue;
      const child = node as XmlElement;
      if (child.namespaceURI === DRAWINGML_NS && child.localName === "alpha") {
        const raw = Number(child.getAttribute("val"));
        if (Number.isFinite(raw)) {
          alpha = Math.max(0, Math.min(1, raw / 100000));
        }
      }
    }
  }
  return { color, ...(alpha !== undefined ? { alpha } : {}) };
}

function parseShapeEffects(
  effectLst: XmlElement,
  theme?: DocxImportTheme,
): EditorShapeEffects | undefined {
  const effects: EditorShapeEffects = {};
  for (let i = 0; i < effectLst.childNodes.length; i += 1) {
    const node = effectLst.childNodes[i];
    if (node?.nodeType !== node.ELEMENT_NODE) continue;
    const el = node as XmlElement;
    if (el.namespaceURI !== DRAWINGML_NS) continue;
    if (el.localName === "outerShdw") {
      const color = parseShapeEffectColor(el, theme);
      if (!color) continue;
      const blur = parseOptionalInt(el.getAttribute("blurRad"));
      const dist = parseOptionalInt(el.getAttribute("dist"));
      const dir = parseOptionalInt(el.getAttribute("dir"));
      effects.outerShadow = {
        ...color,
        blurPt: blur !== undefined ? blur / EMU_PER_PT : 0,
        distPt: dist !== undefined ? dist / EMU_PER_PT : 0,
        dirDeg: dir !== undefined ? dir / OOXML_ROTATION_UNITS : 0,
      };
    } else if (el.localName === "glow") {
      const color = parseShapeEffectColor(el, theme);
      if (!color) continue;
      const rad = parseOptionalInt(el.getAttribute("rad"));
      effects.glow = {
        ...color,
        radiusPt: rad !== undefined ? rad / EMU_PER_PT : 0,
      };
    } else if (el.localName === "softEdge") {
      const rad = parseOptionalInt(el.getAttribute("rad"));
      if (rad !== undefined) effects.softEdge = { radiusPt: rad / EMU_PER_PT };
    }
  }
  return Object.keys(effects).length > 0 ? effects : undefined;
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
    } else if (el.localName === "effectLst") {
      const effects = parseShapeEffects(el, theme);
      if (effects) shape.effects = effects;
    } else if (el.localName === "custGeom") {
      const freeform = parseCustomGeometry(el, widthPx, heightPx);
      if (freeform) shape.freeform = freeform;
    }
  }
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

export async function parseTextBox(
  drawing: XmlElement,
  parseNestedBlocks: ParseNestedBlocks | undefined,
  relsMap: Map<string, string> = new Map(),
  theme?: DocxImportTheme,
): Promise<EditorTextBoxData | undefined> {
  const wsp = findElementDeep(drawing, "wsp");
  if (!wsp) {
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

  const txbxContent = findElementDeep(wsp, "txbxContent");
  const blocks =
    txbxContent && parseNestedBlocks
      ? await parseNestedBlocks(txbxContent)
      : [];
  const shape = parseTextBoxShape(wsp, theme, width, height);
  if (shape?.freeform && name) {
    const ink = parseInkShapeName(name);
    if (ink) shape.freeform = { ...shape.freeform, ink };
  }
  const body = parseTextBoxBody(wsp);
  const rotation = parseTextBoxRotation(wsp);
  const textWarp = parseTextBoxWarp(wsp);

  return {
    width,
    height,
    blocks,
    ...(floating ? { floating } : {}),
    ...(rotation !== undefined ? { rotation } : {}),
    ...(name ? { name } : {}),
    ...(alt ? { alt } : {}),
    ...(title ? { title } : {}),
    ...(shape ? { shape } : {}),
    ...(body ? { body } : {}),
    ...(textWarp ? { textWarp } : {}),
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
