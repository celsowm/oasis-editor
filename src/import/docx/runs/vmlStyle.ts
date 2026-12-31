import type { EditorImageFloatingLayout } from "@/core/model.js";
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
    if (value === "page" || value === "margin" || value === "column" || value === "character") {
      return value;
    }
    return undefined;
  }
  if (value === "text") return "paragraph";
  if (value === "page" || value === "margin" || value === "line" || value === "paragraph") {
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

export function parseVmlStyle(style: string | null | undefined): ParsedVmlStyle {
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
    } else if (property === "margin-top") {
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
      result.horizontalRelative = mapRelativeFrom(value.toLowerCase(), "horizontal");
    } else if (property === "mso-position-vertical") {
      result.verticalAlign = parseVmlAlign(value.toLowerCase());
    } else if (property === "mso-position-vertical-relative") {
      result.verticalRelative = mapRelativeFrom(value.toLowerCase(), "vertical");
    }
  }
  return result;
}

export function vmlRotationToOoxml(degrees: number | undefined): number | undefined {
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

export function vmlShapeFill(
  shape: { getAttribute(name: string): string | null },
): string | undefined {
  const fill = shape.getAttribute("fillcolor")?.trim();
  if (!fill || fill.toLowerCase() === "none") return undefined;
  const color = /^#[0-9a-f]{3,8}$/i.test(fill)
    ? fill
    : /^[0-9a-f]{6}$/i.test(fill)
      ? `#${fill}`
      : undefined;
  return color;
}

export function vmlShapeStroke(
  shape: { getAttribute(name: string): string | null },
): { color?: string; widthPt?: number } | undefined {
  if (shape.getAttribute("stroked")?.toLowerCase() === "f") return undefined;
  const raw = shape.getAttribute("strokecolor")?.trim();
  const color =
    raw && raw.toLowerCase() !== "none"
      ? /^#[0-9a-f]{3,8}$/i.test(raw)
        ? raw
        : /^[0-9a-f]{6}$/i.test(raw)
          ? `#${raw}`
          : undefined
      : undefined;
  const weight = shape.getAttribute("strokeweight")?.trim();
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
  if (!color && widthPt === undefined) return undefined;
  return { ...(color ? { color } : {}), ...(widthPt !== undefined ? { widthPt } : {}) };
}
