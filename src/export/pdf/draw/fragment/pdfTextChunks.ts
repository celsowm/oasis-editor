import type { EditorTextStyle } from "@/core/model.js";
import type { PdfFontRegistry } from "@/export/pdf/fonts/PdfFontRegistry.js";
import { OasisPdfWriter } from "@/export/pdf/OasisPdfWriter.js";
import { pxToPt } from "@/export/pdf/units.js";
import { PX_PER_POINT } from "@/layoutProjection/constants.js";
import type { FragmentSlot } from "../fragmentGeometry.js";

export interface TextChunkCtx {
  writer: OasisPdfWriter;
  fontRegistry: PdfFontRegistry;
  pageIndex: number;
  baselineY: number;
  fontSizePt: number;
  mainColor: string;
  gradientShadingName: string | undefined;
  styles: Required<EditorTextStyle>;
  baseTextOptions: {
    fontSize: number;
    bold: boolean | undefined;
    italic: boolean | undefined;
    fontResourceName: string;
    eastAsianLanguage?: string;
    characterSpacing: number;
    horizontalScale: number;
    fontFeatures: string[];
    rtl?: boolean;
  };
}

// Paints all per-chunk glyph-level effects for a single text run chunk.
export function emitTextChunk(
  ctx: TextChunkCtx,
  leftPx: number,
  text: string,
): void {
  const {
    writer,
    pageIndex,
    baselineY,
    fontSizePt,
    mainColor,
    gradientShadingName,
    styles,
    baseTextOptions,
  } = ctx;
  const offsetPt = pxToPt(1);

  if (styles.emboss || styles.imprint) {
    const dir = styles.imprint ? 1 : -1;
    writer.drawText(pageIndex, {
      ...baseTextOptions,
      x: pxToPt(leftPx) + offsetPt * dir,
      y: pxToPt(baselineY) + offsetPt * dir,
      text,
      color: "#BFBFBF",
    });
  }

  if (styles.glow) {
    const gl = styles.glow;
    const r = pxToPt(gl.radiusPt * PX_PER_POINT) * 0.5;
    const glowColor = gl.color;
    const glowOpacity = gl.alpha ?? 0.7;
    const dirs: [number, number][] = [
      [r, 0],
      [-r, 0],
      [0, r],
      [0, -r],
      [r * 0.7, r * 0.7],
      [-r * 0.7, r * 0.7],
      [r * 0.7, -r * 0.7],
      [-r * 0.7, -r * 0.7],
    ];
    for (const [dx, dy] of dirs) {
      writer.drawText(pageIndex, {
        ...baseTextOptions,
        x: pxToPt(leftPx) + dx,
        y: pxToPt(baselineY) + dy,
        text,
        color: glowColor,
        opacity: glowOpacity,
      });
    }
  }

  if (styles.textShadow) {
    const ts = styles.textShadow;
    const dirRad = (ts.dirDeg * Math.PI) / 180;
    const shadowOffsetPt = pxToPt(ts.distPt * PX_PER_POINT);
    writer.drawText(pageIndex, {
      ...baseTextOptions,
      x: pxToPt(leftPx) + Math.cos(dirRad) * shadowOffsetPt,
      y: pxToPt(baselineY) + Math.sin(dirRad) * shadowOffsetPt,
      text,
      color: ts.color,
      opacity: ts.alpha,
    });
  } else if (styles.shadow) {
    writer.drawText(pageIndex, {
      ...baseTextOptions,
      x: pxToPt(leftPx) + offsetPt,
      y: pxToPt(baselineY) + offsetPt,
      text,
      color: "#808080",
    });
  }

  if (styles.reflection) {
    const ref = styles.reflection;
    const avgAlpha = (ref.startAlpha + ref.endAlpha) / 2;
    writer.drawText(pageIndex, {
      ...baseTextOptions,
      x: pxToPt(leftPx),
      y: pxToPt(baselineY) + pxToPt(ref.distPt * PX_PER_POINT) + fontSizePt,
      text,
      color: mainColor,
      opacity: avgAlpha,
    });
  }

  const textOutline = styles.textOutline;
  const outlineFill = textOutline?.fill;
  const outlineColor = outlineFill
    ? outlineFill.type === "solid"
      ? outlineFill.color
      : outlineFill.stops[0]?.color
    : textOutline?.color;
  const fillOpacity =
    styles.textFill?.type === "solid" ? styles.textFill.alpha : undefined;
  const outlineOpacity =
    outlineFill?.type === "solid" ? outlineFill.alpha : undefined;
  writer.drawText(pageIndex, {
    ...baseTextOptions,
    x: pxToPt(leftPx),
    y: pxToPt(baselineY),
    text,
    color: mainColor,
    ...(gradientShadingName
      ? { gradientShadingName, opacity: fillOpacity }
      : textOutline
        ? {
            renderMode: 2,
            strokeColor: outlineColor ?? mainColor,
            strokeWidth: textOutline.widthPt,
            opacity: outlineOpacity ?? fillOpacity,
          }
        : {
            renderMode: styles.outline ? 1 : 0,
            opacity: fillOpacity,
          }),
  });
}

export function groupSlotChunksByBidiLevel(
  chars: FragmentSlot[],
): FragmentSlot[][] {
  const chunks: FragmentSlot[][] = [];
  let current: FragmentSlot[] = [];
  for (const char of chars) {
    const previous = current[current.length - 1];
    if (
      previous &&
      (previous.bidiLevel !== char.bidiLevel ||
        char.offset !== previous.offset + previous.char.length)
    ) {
      chunks.push(current);
      current = [];
    }
    current.push(char);
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

export function groupSlotChunksByWhitespace(
  chars: FragmentSlot[],
): FragmentSlot[][] {
  const chunks: FragmentSlot[][] = [];
  let current: FragmentSlot[] = [];
  for (const char of chars) {
    const prev = current[current.length - 1];
    if (prev && char.offset > prev.offset + 1) {
      chunks.push(current);
      current = [];
    }
    if (char.char === " ") {
      if (current.length > 0) {
        chunks.push(current);
        current = [];
      }
      continue;
    }
    current.push(char);
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

export function groupSlotChunksByOffsetGaps(
  chars: FragmentSlot[],
): FragmentSlot[][] {
  const chunks: FragmentSlot[][] = [];
  let current: FragmentSlot[] = [];
  for (const char of chars) {
    const previous = current[current.length - 1];
    if (previous && char.offset > previous.offset + 1) {
      chunks.push(current);
      current = [];
    }
    current.push(char);
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}
