import type { EditorMathNode } from "@/core/model.js";
import type { MathConstants } from "./mathConstants.js";
import {
  type LayoutChildren,
  type MathLayoutBox,
  type MathLayoutOp,
  type MathLayoutOptions,
  box,
  glyph,
  place,
} from "./mathLayoutBox.js";
import { advance, fontVariantScale, fontAssembly } from "./mathFontMetrics.js";
import {
  assembleVerticalDelimiter,
  stretchedDelimiterGlyph,
} from "./delimiterAssembly.js";

/** Tall delimiter geometry: assembled pieces or one scaled fallback glyph. */
function delimiterGlyph(
  char: string,
  targetHeight: number,
  ascent: number,
  options: MathLayoutOptions,
  constants: MathConstants,
): MathLayoutBox {
  const fontSize = options.fontSize;
  const width = Math.max(1, advance(char, options));
  const fontScale = fontVariantScale(char, targetHeight, options);
  if (fontScale !== undefined) {
    const scaledFontSize = options.fontSize * fontScale;
    const baseline = targetHeight / 2 - ascent + scaledFontSize * 0.35;
    return box(width, targetHeight, ascent, [
      glyph(
        char,
        0,
        baseline,
        scaledFontSize,
        undefined,
        options.glyphIdForChar?.(char),
      ),
    ]);
  }
  const fontPieces = fontAssembly(char, targetHeight, ascent, options);
  if (fontPieces) return fontPieces;
  const pieces = assembleVerticalDelimiter(char, {
    height: targetHeight,
    ascent,
    fontSize,
    step: constants.assemblyStep,
  });
  if (pieces) {
    return box(
      width,
      targetHeight,
      ascent,
      pieces.map((piece) =>
        glyph(
          piece.text,
          (width - advance(char, options)) / 2,
          piece.baseline,
          piece.fontSize,
        ),
      ),
    );
  }
  const scaled = stretchedDelimiterGlyph(char, targetHeight, fontSize);
  const baseline = targetHeight / 2 - ascent + scaled.fontSize * 0.35;
  return box(width, targetHeight, ascent, [
    glyph(scaled.text, 0, baseline, scaled.fontSize),
  ]);
}

function plainDelimiterGlyph(
  char: string,
  options: MathLayoutOptions,
): MathLayoutBox {
  const width = Math.max(1, advance(char, options));
  return box(width, options.fontSize, options.fontSize * 0.8, [
    glyph(char, 0, 0, options.fontSize),
  ]);
}

export function delimiterLayout(
  layoutChildren: LayoutChildren,
  node: Extract<EditorMathNode, { kind: "delimiter" }>,
  options: MathLayoutOptions,
  constants: MathConstants,
): MathLayoutBox {
  const fontSize = options.fontSize;
  const parts = node.children.map((part) => layoutChildren(part, options));
  const separator =
    node.separator && parts.length > 1 ? node.separator : undefined;
  const separatorWidth = separator ? advance(separator, options) : 0;
  const contentWidth =
    parts.reduce((sum, part) => sum + part.width, 0) +
    separatorWidth * Math.max(0, parts.length - 1);
  const contentHeight = Math.max(fontSize, ...parts.map((part) => part.height));
  const contentAscent = Math.max(
    fontSize * 0.8,
    ...parts.map((part) => part.ascent),
  );
  const contentOps: MathLayoutOp[] = [];
  let cursor = 0;
  parts.forEach((part, index) => {
    if (separator && index > 0) {
      contentOps.push(glyph(separator, cursor, 0, fontSize));
      cursor += separatorWidth;
    }
    contentOps.push(...place(part, cursor, 0));
    cursor += part.width;
  });

  const begin = node.begin ?? "(";
  const end = node.end ?? ")";
  const grow = node.grow !== false;
  const naturalHeight = contentHeight + fontSize * constants.delimiterGap * 2;
  const targetHeight = Math.max(
    node.minSize && node.minSize > 0 ? node.minSize : 0,
    Math.min(
      node.maxSize && node.maxSize > 0
        ? node.maxSize
        : Number.POSITIVE_INFINITY,
      naturalHeight,
    ),
  );
  const ascent = contentAscent + fontSize * constants.delimiterGap;
  const left = grow
    ? delimiterGlyph(begin, targetHeight, ascent, options, constants)
    : plainDelimiterGlyph(begin, options);
  const right = grow
    ? delimiterGlyph(end, targetHeight, ascent, options, constants)
    : plainDelimiterGlyph(end, options);
  const width = left.width + contentWidth + right.width;
  const height = Math.max(
    targetHeight,
    left.height,
    right.height,
    contentHeight,
  );
  return box(width, height, ascent, [
    ...place(left, 0, 0),
    ...contentOps.map((op): MathLayoutOp =>
      op.kind === "glyph"
        ? { ...op, x: op.x + left.width }
        : { ...op, x1: op.x1 + left.width, x2: op.x2 + left.width },
    ),
    ...place(right, left.width + contentWidth, 0),
  ]);
}
