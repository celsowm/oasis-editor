import type { EditorShadingPattern } from "@/core/model.js";

export interface ShadingPatternPrimitives {
  solidFill?: string;
  lines: Array<{ x1: number; y1: number; x2: number; y2: number }>;
  dots: Array<{ x: number; y: number; r: number }>;
  lineWidth: number;
}

const PERCENT_PATTERN = /^pct(\d+)$/;

function lineSegments(
  width: number,
  height: number,
  spacing: number,
  direction: "horizontal" | "vertical" | "diagDown" | "diagUp",
): Array<{ x1: number; y1: number; x2: number; y2: number }> {
  const lines: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  if (direction === "horizontal") {
    for (let y = spacing / 2; y < height; y += spacing) {
      lines.push({ x1: 0, y1: y, x2: width, y2: y });
    }
  } else if (direction === "vertical") {
    for (let x = spacing / 2; x < width; x += spacing) {
      lines.push({ x1: x, y1: 0, x2: x, y2: height });
    }
  } else if (direction === "diagDown") {
    for (let c = -width + spacing / 2; c < height; c += spacing) {
      const x1 = Math.max(0, -c);
      const y1 = x1 + c;
      const x2 = Math.min(width, height - c);
      const y2 = x2 + c;
      if (x2 > x1) lines.push({ x1, y1, x2, y2 });
    }
  } else {
    for (let c = spacing / 2; c < width + height; c += spacing) {
      const x1 = Math.max(0, c - height);
      const y1 = c - x1;
      const x2 = Math.min(width, c);
      const y2 = c - x2;
      if (x2 > x1) lines.push({ x1, y1, x2, y2 });
    }
  }
  return lines;
}

/** Shared geometry for canvas and PDF shading-pattern rendering. */
export function buildShadingPatternPrimitives(
  pattern: EditorShadingPattern | null | undefined,
  width: number,
  height: number,
): ShadingPatternPrimitives | undefined {
  if (!pattern || width <= 0 || height <= 0) return undefined;
  const name = pattern.pattern;
  if (!name || name === "clear" || name === "nil") return undefined;
  const foreground = pattern.foreground ?? "#000000";
  if (name === "solid") {
    return { solidFill: foreground, lines: [], dots: [], lineWidth: 1 };
  }
  const percent = PERCENT_PATTERN.exec(name);
  if (percent) {
    const density = Math.max(1, Math.min(100, Number(percent[1])));
    const spacing = Math.max(3, 12 - Math.round(density / 12));
    const r = Math.max(0.6, Math.min(1.8, spacing * (0.12 + density / 600)));
    const dots: Array<{ x: number; y: number; r: number }> = [];
    for (let y = spacing / 2; y < height; y += spacing) {
      for (let x = spacing / 2; x < width; x += spacing) {
        dots.push({ x, y, r });
      }
    }
    return { lines: [], dots, lineWidth: 1 };
  }
  const thin = name.toLowerCase().includes("thin");
  const spacing = thin ? 4 : 7;
  const lineWidth = thin ? 0.75 : 1;
  const lower = name.toLowerCase();
  if (lower.includes("diagcross")) {
    return {
      lines: [
        ...lineSegments(width, height, spacing, "diagDown"),
        ...lineSegments(width, height, spacing, "diagUp"),
      ],
      dots: [],
      lineWidth,
    };
  }
  if (lower.includes("diag")) {
    return {
      lines: lineSegments(
        width,
        height,
        spacing,
        lower.includes("reverse") || lower.includes("up")
          ? "diagUp"
          : "diagDown",
      ),
      dots: [],
      lineWidth,
    };
  }
  if (lower.includes("cross")) {
    return {
      lines: [
        ...lineSegments(width, height, spacing, "horizontal"),
        ...lineSegments(width, height, spacing, "vertical"),
      ],
      dots: [],
      lineWidth,
    };
  }
  if (lower.includes("vert")) {
    return {
      lines: lineSegments(width, height, spacing, "vertical"),
      dots: [],
      lineWidth,
    };
  }
  if (lower.includes("dot")) {
    const dots: Array<{ x: number; y: number; r: number }> = [];
    for (let y = spacing / 2; y < height; y += spacing) {
      for (let x = spacing / 2; x < width; x += spacing) {
        dots.push({ x, y, r: 1 });
      }
    }
    return { lines: [], dots, lineWidth };
  }
  return {
    lines: lineSegments(width, height, spacing, "horizontal"),
    dots: [],
    lineWidth,
  };
}
