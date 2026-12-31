import type {
  EditorPageBorder,
  EditorPageBorderEdge,
  EditorPageSettings,
} from "@/core/model.js";

export type PageBorderSide = "top" | "right" | "bottom" | "left";

export interface PageBorderLine {
  side: PageBorderSide;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  width: number;
  style: "solid" | "dashed" | "dotted";
}

export function pageBorderVisible(
  border: EditorPageBorder,
  pageIndex: number,
): boolean {
  switch (border.display) {
    case "firstPage":
      return pageIndex === 0;
    case "notFirstPage":
      return pageIndex > 0;
    case "oddPage":
      return pageIndex % 2 === 0;
    case "evenPage":
      return pageIndex % 2 === 1;
    default:
      return true;
  }
}

export function resolvePageBorderEdge(
  border: EditorPageBorder,
  side: PageBorderSide,
): EditorPageBorderEdge {
  return border.edges?.[side] ?? border;
}

/** Resolves visible page-border edge lines (including double inner lines). */
export function resolvePageBorderLines(
  border: EditorPageBorder,
  pageSettings: EditorPageSettings,
  pageIndex: number,
  width = pageSettings.width,
  height = pageSettings.height,
): PageBorderLine[] {
  if (!pageBorderVisible(border, pageIndex)) return [];
  const fromText = border.offsetFrom === "text";
  const margins = pageSettings.margins;
  const lines: PageBorderLine[] = [];
  for (const side of ["top", "right", "bottom", "left"] as const) {
    const edge = resolvePageBorderEdge(border, side);
    if (edge.width <= 0) continue;
    const distance = edge.distance ?? border.distance ?? 12;
    const gap = Math.max(1, edge.width) * 2;
    const style: PageBorderLine["style"] =
      edge.style === "double" || edge.style === "single" ? "solid" : edge.style;
    const add = (offset: number): void => {
      if (side === "top") {
        const y = fromText ? margins.top - distance : distance;
        lines.push({
          side,
          x1: fromText ? margins.left : 0,
          x2: fromText ? width - margins.right : width,
          y1: y + offset,
          y2: y + offset,
          color: edge.color,
          width: edge.width,
          style,
        });
      } else if (side === "bottom") {
        const y = fromText
          ? height - margins.bottom + distance
          : height - distance;
        lines.push({
          side,
          x1: fromText ? margins.left : 0,
          x2: fromText ? width - margins.right : width,
          y1: y - offset,
          y2: y - offset,
          color: edge.color,
          width: edge.width,
          style,
        });
      } else if (side === "left") {
        const x = fromText ? margins.left - distance : distance;
        lines.push({
          side,
          x1: x + offset,
          x2: x + offset,
          y1: fromText ? margins.top : 0,
          y2: fromText ? height - margins.bottom : height,
          color: edge.color,
          width: edge.width,
          style,
        });
      } else {
        const x = fromText
          ? width - margins.right + distance
          : width - distance;
        lines.push({
          side,
          x1: x - offset,
          x2: x - offset,
          y1: fromText ? margins.top : 0,
          y2: fromText ? height - margins.bottom : height,
          color: edge.color,
          width: edge.width,
          style,
        });
      }
    };
    add(0);
    if (edge.style === "double") add(gap);
  }
  return lines;
}
