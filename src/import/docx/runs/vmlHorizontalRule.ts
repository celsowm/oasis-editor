import type { Element as XmlElement } from "@xmldom/xmldom";
import type { EditorHorizontalRuleRunData } from "@/core/model.js";
import { PX_PER_INCH, PX_PER_POINT } from "@/core/units.js";
import {
  findVmlHorizontalRuleRect,
  vmlOfficeAttribute,
} from "@/ooxml/word/vmlHorizontalRule.js";
import { findElementDeep } from "../xmlHelpers.js";
import { vmlShapeFill, vmlShapeStroke } from "./vmlStyle.js";

function isVmlTrue(value: string | null | undefined): boolean {
  const normalized = value?.trim().toLowerCase();
  return normalized === "t" || normalized === "true" || normalized === "1";
}

function parseVmlLengthPx(value: string | undefined): number | undefined {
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
  return amount * factor;
}

function parseStyleLength(
  style: string | null | undefined,
  property: "width" | "height",
): number | undefined {
  if (!style) return undefined;
  for (const declaration of style.split(";")) {
    const colon = declaration.indexOf(":");
    if (colon < 0) continue;
    if (declaration.slice(0, colon).trim().toLowerCase() !== property) {
      continue;
    }
    return parseVmlLengthPx(
      declaration
        .slice(colon + 1)
        .trim()
        .replace(/!important$/i, ""),
    );
  }
  return undefined;
}

/** Parse a `w:pict` VML horizontal rule (`o:hr`) into editable run data. */
export function parseVmlHorizontalRule(
  pictElement: XmlElement,
): EditorHorizontalRuleRunData | undefined {
  const shape = findVmlHorizontalRuleRect(pictElement);
  if (!shape) return undefined;

  const style = shape.getAttribute("style");
  const ownWidth = Math.max(0, parseStyleLength(style, "width") ?? 0);
  const height = Math.max(1, parseStyleLength(style, "height") ?? 2);
  const rawPercent = vmlOfficeAttribute(shape, "hrpct");
  const tenths = rawPercent === null ? Number.NaN : Number(rawPercent);
  const widthPercent =
    Number.isFinite(tenths) && tenths > 0
      ? Math.min(100, tenths / 10)
      : ownWidth > 0
        ? 0
        : 100;
  const alignRaw = vmlOfficeAttribute(shape, "hralign")?.trim().toLowerCase();
  const align =
    alignRaw === "center" ? "center" : alignRaw === "right" ? "right" : "left";
  const standard = isVmlTrue(vmlOfficeAttribute(shape, "hrstd"));
  const noShade = isVmlTrue(vmlOfficeAttribute(shape, "hrnoshade"));

  const filled = shape.getAttribute("filled")?.trim().toLowerCase();
  const color = vmlShapeFill(shape) ?? (filled === "f" ? undefined : "#000000");
  const stroke = vmlShapeStroke(shape);
  const fillElement = findElementDeep(shape, "fill");
  const rawOpacity = fillElement?.getAttribute("opacity");
  const parsedOpacity =
    rawOpacity === null || rawOpacity === undefined
      ? Number.NaN
      : Number(rawOpacity);
  const opacity = Number.isFinite(parsedOpacity)
    ? Math.max(0, Math.min(1, parsedOpacity))
    : undefined;

  return {
    width: ownWidth,
    height,
    widthPercent,
    align,
    ...(standard ? { standard: true } : {}),
    ...(noShade ? { noShade: true } : {}),
    ...(color ? { color } : {}),
    ...(opacity !== undefined ? { opacity } : {}),
    ...(stroke?.color ? { strokeColor: stroke.color } : {}),
    ...(stroke?.widthPt !== undefined ? { strokeWidth: stroke.widthPt } : {}),
  };
}
