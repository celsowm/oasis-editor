import type {
  EditorMathNode,
  EditorMathSettings,
  EditorMathStyle,
} from "@/core/model.js";
import { TEXT_BASELINE_RATIO } from "@/core/layoutConstants.js";
import type { MathConstants } from "./mathConstants.js";
import type { MathTable } from "./mathTable.js";

export interface MathLayoutOptions {
  fontSize: number;
  /** Document-wide `m:mathPr` options for display-equation wrapping. */
  mathSettings?: EditorMathSettings;
  /** Available line width in px; display equations wrap at binary operators. */
  maxWidth?: number;
  /** Overridable deterministic advance; the default matches existing math metrics. */
  advanceWidth?: (text: string, fontSize: number) => number;
  /** Overrides for the deterministic MATH constants. */
  constants?: Partial<MathConstants>;
  /** Optional parsed OpenType MATH table from a bundled font. */
  mathTable?: MathTable;
  /** Maps a character to the font glyph id for variant/italic lookups. */
  glyphIdForChar?: (char: string) => number | undefined;
  /** Reverse cmap used to keep a paintable fallback `text` for glyph-id ops. */
  charForGlyphId?: (glyphId: number) => string | undefined;
}

export interface MathGlyphOp {
  kind: "glyph";
  text: string;
  x: number;
  /** Positive values are below the baseline. */
  baseline: number;
  fontSize: number;
  style?: EditorMathStyle;
  /** Glyph id from the bundled font's MATH table, when one was resolved. */
  glyphId?: number;
}

export interface MathRuleOp {
  kind: "rule";
  x1: number;
  x2: number;
  /** Vertical offset from the baseline; positive is below. */
  y: number;
  thickness: number;
}

export interface MathLineOp {
  kind: "line";
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  thickness: number;
}

export type MathLayoutOp = MathGlyphOp | MathRuleOp | MathLineOp;

export interface MathLayoutBox {
  width: number;
  height: number;
  ascent: number;
  descent: number;
  multiline?: boolean;
  ops: MathLayoutOp[];
}

/** Paragraph baselines are relative to the whole line. A multiline equation
 * starts on its first baseline, with the remaining rows below it. */
export function mathBaselineOffset(
  layout: MathLayoutBox,
  lineHeight?: number,
): number {
  return layout.multiline
    ? layout.ascent - (lineHeight ?? layout.height) * TEXT_BASELINE_RATIO
    : 0;
}

export type LayoutChildren = (
  nodes: readonly EditorMathNode[],
  options: MathLayoutOptions,
) => MathLayoutBox;

export function box(
  width: number,
  height: number,
  ascent: number,
  ops: MathLayoutOp[],
): MathLayoutBox {
  return {
    width,
    height,
    ascent,
    descent: Math.max(0, height - ascent),
    ops,
  };
}

export function glyph(
  text: string,
  x: number,
  baseline: number,
  fontSize: number,
  style?: EditorMathStyle,
  glyphId?: number,
): MathGlyphOp {
  return {
    kind: "glyph",
    text,
    x,
    baseline,
    fontSize,
    ...(style ? { style } : {}),
    ...(glyphId === undefined ? {} : { glyphId }),
  };
}

export function rule(
  x1: number,
  x2: number,
  y: number,
  thickness: number,
): MathRuleOp {
  return { kind: "rule", x1, x2, y, thickness };
}

export function line(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  thickness: number,
): MathLineOp {
  return { kind: "line", x1, y1, x2, y2, thickness };
}

export function place(
  target: MathLayoutBox,
  dx: number,
  dy: number,
): MathLayoutOp[] {
  return target.ops.map((op): MathLayoutOp => {
    if (op.kind === "glyph")
      return { ...op, x: op.x + dx, baseline: op.baseline + dy };
    if (op.kind === "line")
      return {
        ...op,
        x1: op.x1 + dx,
        y1: op.y1 + dy,
        x2: op.x2 + dx,
        y2: op.y2 + dy,
      };
    return { ...op, x1: op.x1 + dx, x2: op.x2 + dx, y: op.y + dy };
  });
}
