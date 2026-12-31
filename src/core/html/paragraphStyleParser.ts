import type { EditorParagraphStyle } from "@/core/model.js";
import { absoluteCssLengthToPx } from "./absoluteCssLength.js";
import { parseHtmlTabStops } from "./htmlTabStops.js";

function cssLength(value: string | undefined): number | undefined {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return undefined;
  if (trimmed === "0") return 0;
  return absoluteCssLengthToPx(trimmed);
}

export function parseParagraphStyle(
  element: Element,
): EditorParagraphStyle | undefined {
  const style = (element as HTMLElement).style;
  const result: EditorParagraphStyle = {};
  const tabs = parseHtmlTabStops(element.getAttribute("data-oasis-tab-stops"));
  if (tabs !== undefined) result.tabs = tabs;

  const align = (style.textAlign ?? "").trim();
  if (
    align === "left" ||
    align === "center" ||
    align === "right" ||
    align === "justify"
  ) {
    result.align = align;
  } else if (align === "start") {
    result.align = "left";
  } else if (align === "end") {
    result.align = "right";
  }

  const lineHeight = (style.lineHeight ?? "").trim();
  if (lineHeight) {
    if (lineHeight.endsWith("%")) {
      const parsed = Number.parseFloat(lineHeight);
      if (Number.isFinite(parsed) && parsed > 0) {
        result.lineHeight = parsed / 100;
      }
    } else {
      const absolute = absoluteCssLengthToPx(lineHeight);
      if (absolute !== undefined) {
        result.lineHeight = absolute;
        result.lineRule = "exact";
      } else {
        const parsed = Number.parseFloat(lineHeight);
        if (Number.isFinite(parsed) && parsed > 0) {
          result.lineHeight = parsed;
        }
      }
    }
  }

  const spacingBefore =
    cssLength(style.paddingTop) ?? cssLength(style.marginTop);
  if (spacingBefore !== undefined) {
    result.spacingBefore = spacingBefore;
  }

  const spacingAfter =
    cssLength(style.paddingBottom) ?? cssLength(style.marginBottom);
  if (spacingAfter !== undefined) {
    result.spacingAfter = spacingAfter;
  }

  const indentLeft =
    cssLength(style.paddingLeft) ?? cssLength(style.marginLeft);
  if (indentLeft !== undefined) {
    result.indentLeft = indentLeft;
  }

  const indentRight =
    cssLength(style.paddingRight) ?? cssLength(style.marginRight);
  if (indentRight !== undefined) {
    result.indentRight = indentRight;
  }

  const textIndent = cssLength(style.textIndent);
  if (textIndent !== undefined) {
    result.indentFirstLine = textIndent;
  }

  if (
    style.breakBefore === "page" ||
    (element as HTMLElement).dataset.oasisPageBreakBefore === "true"
  ) {
    result.pageBreakBefore = true;
  }

  if ((element as HTMLElement).dataset.oasisKeepWithNext === "true") {
    result.keepWithNext = true;
  }

  return Object.keys(result).length > 0 ? result : undefined;
}
