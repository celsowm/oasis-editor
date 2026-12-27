import type { EditorMathNode } from "@/core/model.js";
import { resolveMathConstants, type MathConstants } from "./mathConstants.js";
import { mathConstantsFromTable } from "./mathTable.js";
import {
  box,
  glyph,
  type MathLayoutBox,
  type MathLayoutOp,
  type MathLayoutOptions,
} from "./mathLayoutBox.js";

const defaultAdvance = (text: string, fontSize: number): number =>
  Math.max(fontSize * 0.35, [...text].length * fontSize * 0.55);

export function advance(text: string, options: MathLayoutOptions): number {
  return (options.advanceWidth ?? defaultAdvance)(text, options.fontSize);
}

/** Font constants win when a MATH table is supplied; explicit overrides win last. */
export function constantsFor(options: MathLayoutOptions): MathConstants {
  const fromFont = options.mathTable
    ? mathConstantsFromTable(options.mathTable)
    : resolveMathConstants(options.constants);
  return options.constants ? { ...fromFont, ...options.constants } : fromFont;
}

/** Pick a real size variant from the font when one is wide enough. */
export function fontVariantScale(
  char: string,
  targetHeight: number,
  options: MathLayoutOptions,
): number | undefined {
  const table = options.mathTable;
  const glyphId = options.glyphIdForChar?.(char);
  if (!table || glyphId === undefined) return undefined;
  const variants = table.variants.get(glyphId);
  if (!variants || variants.variants.length === 0) return undefined;
  const needed = (targetHeight / options.fontSize) * table.unitsPerEm;
  const chosen = [...variants.variants]
    .sort((a, b) => a.advance - b.advance)
    .find((variant) => variant.advance >= needed);
  return chosen ? chosen.advance / table.unitsPerEm : undefined;
}

/** Italic correction of the last glyph of a base, in layout pixels. */
export function italicCorrection(
  nodes: readonly EditorMathNode[],
  options: MathLayoutOptions,
): number {
  const table = options.mathTable;
  if (!table || !options.glyphIdForChar) return 0;
  for (let index = nodes.length - 1; index >= 0; index -= 1) {
    const node = nodes[index]!;
    if (node.kind !== "text" || node.value.length === 0) continue;
    const char = [...node.value].at(-1)!;
    const glyphId = options.glyphIdForChar(char);
    const value =
      glyphId === undefined ? undefined : table.italics.get(glyphId);
    return value === undefined
      ? 0
      : (value / table.unitsPerEm) * options.fontSize;
  }
  return 0;
}

/**
 * Vertical delimiter assembly from the font's `MathVariants`. Parts are
 * painted through their glyph ids (with a reverse-cmap text fallback), so the
 * geometry is real even while Canvas/PDF still draw text rather than outlines.
 */
export function fontAssembly(
  char: string,
  targetHeight: number,
  ascent: number,
  options: MathLayoutOptions,
): MathLayoutBox | undefined {
  const table = options.mathTable;
  const glyphId = options.glyphIdForChar?.(char);
  if (!table || glyphId === undefined) return undefined;
  const assembly = table.variants.get(glyphId)?.assembly;
  if (!assembly || assembly.parts.length === 0) return undefined;
  const scale = options.fontSize / table.unitsPerEm;
  const overlap = table.minConnectorOverlap * scale;
  const fixed = assembly.parts.filter((part) => !part.extender);
  const extender = assembly.parts.find((part) => part.extender);
  const fixedHeight =
    fixed.reduce((total, part) => total + part.fullAdvance * scale, 0) -
    overlap * Math.max(0, fixed.length - 1);
  const extStep = extender
    ? Math.max(1, extender.fullAdvance * scale - overlap)
    : options.fontSize * 0.62;
  const repeats = Math.max(
    0,
    Math.ceil((targetHeight - fixedHeight) / extStep),
  );
  const sequence = assembly.parts.flatMap((part) =>
    part.extender ? Array.from({ length: repeats + 1 }, () => part) : [part],
  );
  const ops: MathLayoutOp[] = [];
  let cursor = 0;
  let width = 1;
  for (const part of sequence) {
    const advancePx = part.fullAdvance * scale;
    width = Math.max(width, advancePx);
    const text = options.charForGlyphId?.(part.glyphId) ?? char;
    ops.push(
      glyph(
        text,
        -width / 2,
        -ascent + cursor + advancePx * 0.35,
        options.fontSize,
        undefined,
        part.glyphId,
      ),
    );
    cursor += Math.max(1, advancePx - overlap);
  }
  return box(width, targetHeight, ascent, ops);
}
