import type { Element as XmlElement } from "@xmldom/xmldom";
import type {
  EditorImageFloatingLayout,
  EditorLineDash,
} from "@/core/model.js";
import { EMU_PER_PX, PX_PER_INCH, PX_PER_POINT } from "@/core/units.js";
import { OOXML_ROTATION_UNITS } from "./units.js";

function parseSignedLengthPx(value: string | undefined): number | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  const match = /^(-?\d+(?:\.\d+)?)(pt|px|in|cm|mm|pc)?$/i.exec(trimmed);
  if (!match) return undefined;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount)) return undefined;
  const unit = (match[2] ?? "px").toLowerCase();
  const factor =
    unit === "pt"
      ? PX_PER_POINT
      : unit === "in"
        ? PX_PER_INCH
        : unit === "cm"
          ? PX_PER_INCH / 2.54
          : unit === "mm"
            ? PX_PER_INCH / 25.4
            : unit === "pc"
              ? 12 * PX_PER_POINT
              : 1;
  return Math.round(amount * factor);
}

function parseVmlAlign(value: string | undefined): string | undefined {
  if (!value) return undefined;
  if (value === "middle") return "center";
  if (
    value === "left" ||
    value === "center" ||
    value === "right" ||
    value === "inside" ||
    value === "outside" ||
    value === "top" ||
    value === "bottom"
  ) {
    return value;
  }
  return undefined;
}

function mapRelativeFrom(
  value: string | undefined,
  axis: "horizontal" | "vertical",
): string | undefined {
  if (!value) return undefined;
  if (axis === "horizontal") {
    if (value === "text") return "column";
    if (value === "char") return "character";
    if (
      value === "page" ||
      value === "margin" ||
      value === "column" ||
      value === "character"
    ) {
      return value;
    }
    return undefined;
  }
  if (value === "text") return "paragraph";
  if (
    value === "page" ||
    value === "margin" ||
    value === "line" ||
    value === "paragraph"
  ) {
    return value;
  }
  return undefined;
}

export interface ParsedVmlStyle {
  width?: number;
  height?: number;
  positionAbsolute: boolean;
  marginLeftPx?: number;
  marginTopPx?: number;
  rotationDeg?: number;
  zIndex?: number;
  horizontalAlign?: string;
  horizontalRelative?: string;
  verticalAlign?: string;
  verticalRelative?: string;
}

export function parseVmlStyle(
  style: string | null | undefined,
): ParsedVmlStyle {
  const result: ParsedVmlStyle = { positionAbsolute: false };
  if (!style) return result;
  for (const declaration of style.split(";")) {
    const colon = declaration.indexOf(":");
    if (colon < 0) continue;
    const property = declaration.slice(0, colon).trim().toLowerCase();
    const raw = declaration.slice(colon + 1).trim();
    const value = raw.replace(/!important$/i, "").trim();
    if (property === "width") {
      const width = parseSignedLengthPx(value);
      if (width !== undefined && width > 0) result.width = width;
    } else if (property === "height") {
      const height = parseSignedLengthPx(value);
      if (height !== undefined && height > 0) result.height = height;
    } else if (property === "position") {
      result.positionAbsolute = value.toLowerCase() === "absolute";
    } else if (property === "margin-left") {
      result.marginLeftPx = parseSignedLengthPx(value);
    } else if (property === "left") {
      result.marginLeftPx = parseSignedLengthPx(value);
    } else if (property === "margin-top") {
      result.marginTopPx = parseSignedLengthPx(value);
    } else if (property === "top") {
      result.marginTopPx = parseSignedLengthPx(value);
    } else if (property === "rotation") {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) {
        result.rotationDeg = ((parsed % 360) + 360) % 360 || undefined;
      }
    } else if (property === "z-index") {
      const parsed = Number.parseInt(value, 10);
      if (Number.isFinite(parsed)) result.zIndex = parsed;
    } else if (property === "mso-position-horizontal") {
      result.horizontalAlign = parseVmlAlign(value.toLowerCase());
    } else if (property === "mso-position-horizontal-relative") {
      result.horizontalRelative = mapRelativeFrom(
        value.toLowerCase(),
        "horizontal",
      );
    } else if (property === "mso-position-vertical") {
      result.verticalAlign = parseVmlAlign(value.toLowerCase());
    } else if (property === "mso-position-vertical-relative") {
      result.verticalRelative = mapRelativeFrom(
        value.toLowerCase(),
        "vertical",
      );
    }
  }
  return result;
}

export function vmlRotationToOoxml(
  degrees: number | undefined,
): number | undefined {
  return degrees === undefined
    ? undefined
    : Math.round(degrees * OOXML_ROTATION_UNITS);
}

export function vmlFloatingLayout(
  style: ParsedVmlStyle,
): EditorImageFloatingLayout | undefined {
  if (!style.positionAbsolute) return undefined;
  const behindDoc = style.zIndex !== undefined && style.zIndex < 0;
  const positionH = {
    relativeFrom: style.horizontalRelative ?? "column",
    ...(style.horizontalAlign ? { align: style.horizontalAlign } : {}),
    ...(style.marginLeftPx !== undefined
      ? { offset: Math.round(style.marginLeftPx * EMU_PER_PX) }
      : {}),
  };
  const positionV = {
    relativeFrom: style.verticalRelative ?? "paragraph",
    ...(style.verticalAlign ? { align: style.verticalAlign } : {}),
    ...(style.marginTopPx !== undefined
      ? { offset: Math.round(style.marginTopPx * EMU_PER_PX) }
      : {}),
  };
  return {
    type: "floating",
    ...(style.zIndex !== undefined
      ? { relativeHeight: Math.max(0, style.zIndex) }
      : {}),
    behindDoc,
    wrap: behindDoc ? "none" : "square",
    positionH,
    positionV,
  };
}

function directVmlChild(
  shape: XmlElement,
  localName: string,
): XmlElement | undefined {
  for (let index = 0; index < shape.childNodes.length; index += 1) {
    const node = shape.childNodes[index];
    if (
      node?.nodeType === node.ELEMENT_NODE &&
      (node as XmlElement).localName === localName
    ) {
      return node as XmlElement;
    }
  }
  return undefined;
}

function parseVmlColor(raw: string | undefined): string | undefined {
  const value = raw?.trim();
  if (!value || value.toLowerCase() === "none") return undefined;
  return /^#[0-9a-f]{3,8}$/i.test(value)
    ? value
    : /^[0-9a-f]{6}$/i.test(value)
      ? `#${value}`
      : undefined;
}

function isVmlFalse(value: string | null | undefined): boolean {
  const normalized = value?.trim().toLowerCase();
  return normalized === "f" || normalized === "false" || normalized === "0";
}

function parseVmlDashStyle(
  value: string | null | undefined,
): EditorLineDash | undefined {
  switch (value?.trim().toLowerCase()) {
    case "solid":
      return "solid";
    case "dash":
      return "dash";
    case "dot":
      return "dot";
    case "dashdot":
      return "dashDot";
    case "dashdotdot":
      return "lgDashDotDot";
    case "shortdash":
      return "sysDash";
    case "shortdot":
      return "sysDot";
    case "shortdashdot":
      return "dashDot";
    case "shortdashdotdot":
      return "lgDashDotDot";
    case "longdash":
      return "lgDash";
    case "longdashdot":
      return "lgDashDot";
    case "longdashdotdot":
      return "lgDashDotDot";
    default:
      return undefined;
  }
}

export function vmlShapeFill(shape: XmlElement): string | undefined {
  if (isVmlFalse(shape.getAttribute("filled"))) return undefined;
  const fillChild = directVmlChild(shape, "fill");
  const fillType = fillChild?.getAttribute("type")?.trim().toLowerCase();
  const childColor =
    !fillType || fillType === "solid"
      ? parseVmlColor(fillChild?.getAttribute("color") ?? undefined)
      : undefined;
  return (
    childColor ?? parseVmlColor(shape.getAttribute("fillcolor") ?? undefined)
  );
}

export function vmlShapeStroke(
  shape: XmlElement,
): { color?: string; widthPt?: number; dash?: EditorLineDash } | undefined {
  if (isVmlFalse(shape.getAttribute("stroked"))) return undefined;
  const strokeChild = directVmlChild(shape, "stroke");
  const color =
    parseVmlColor(strokeChild?.getAttribute("color") ?? undefined) ??
    parseVmlColor(shape.getAttribute("strokecolor") ?? undefined);
  const weight =
    strokeChild?.getAttribute("weight")?.trim() ||
    shape.getAttribute("strokeweight")?.trim();
  let widthPt: number | undefined;
  if (weight) {
    const match = /^(\d+(?:\.\d+)?)(pt|px|in|cm|mm)?$/i.exec(weight);
    if (match) {
      const amount = Number(match[1]);
      const unit = (match[2] ?? "pt").toLowerCase();
      const px =
        unit === "pt"
          ? amount * PX_PER_POINT
          : unit === "px"
            ? amount
            : unit === "in"
              ? amount * PX_PER_INCH
              : unit === "cm"
                ? (amount / 2.54) * PX_PER_INCH
                : unit === "mm"
                  ? (amount / 25.4) * PX_PER_INCH
                  : amount;
      widthPt = px / PX_PER_POINT;
    }
  }
  const dash = parseVmlDashStyle(
    strokeChild?.getAttribute("dashstyle") ?? shape.getAttribute("dashstyle"),
  );
  if (!color && widthPt === undefined && !dash) return undefined;
  return {
    ...(color ? { color } : {}),
    ...(widthPt !== undefined ? { widthPt } : {}),
    ...(dash ? { dash } : {}),
  };
}
