import type { EditorOutlineLineStyle } from "@/core/model.js";
import { lineCapToDocx } from "@/core/lineDash.js";
import { escapeXml } from "@/export/docx/xmlUtils.js";
import { EMU_PER_PT } from "./constants.js";

function dashXml(style: EditorOutlineLineStyle): string {
  const custom = style.customDash;
  if (custom && custom.length > 0) {
    const stops = custom
      .filter(
        (stop) => Number.isFinite(stop.dash) && Number.isFinite(stop.space),
      )
      .map((stop) => {
        const d = Math.max(0, Math.round(stop.dash * 100000));
        const sp = Math.max(0, Math.round(stop.space * 100000));
        return `<a:ds d="${d}" sp="${sp}"/>`;
      })
      .join("");
    if (stops) return `<a:custDash>${stops}</a:custDash>`;
  }
  return style.dash ? `<a:prstDash val="${escapeXml(style.dash)}"/>` : "";
}

function joinXml(
  style: EditorOutlineLineStyle,
  defaultMiterJoin: boolean,
): string {
  if (style.join === "round") return "<a:round/>";
  if (style.join === "bevel") return "<a:bevel/>";
  if (style.join === "miter") {
    const limit =
      style.miterLimit !== undefined && Number.isFinite(style.miterLimit)
        ? ` lim="${Math.max(0, Math.round(style.miterLimit * 100000))}"`
        : "";
    return `<a:miter${limit}/>`;
  }
  return defaultMiterJoin ? '<a:miter lim="800000"/>' : "";
}

/**
 * Serializes a DrawingML `a:ln` in CT_LineProperties child order: fill, dash,
 * join, then any later extensions (not handled here).
 */
export function buildOutlineLineXml(options: {
  widthPt?: number;
  fillXml?: string;
  style: EditorOutlineLineStyle;
  defaultMiterJoin?: boolean;
}): string {
  const { widthPt, fillXml = "", style, defaultMiterJoin = false } = options;
  const widthAttr =
    widthPt !== undefined ? ` w="${Math.round(widthPt * EMU_PER_PT)}"` : "";
  const cap = lineCapToDocx(style.cap);
  const capAttr = cap ? ` cap="${cap}"` : "";
  return (
    `<a:ln${widthAttr}${capAttr}>` +
    fillXml +
    dashXml(style) +
    joinXml(style, defaultMiterJoin) +
    "</a:ln>"
  );
}
