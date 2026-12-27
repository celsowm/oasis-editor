/**
 * Pure, backend-independent layout for Office Math expressions.
 *
 * The tree produces glyph runs and rules in a coordinate space whose origin is
 * the expression's left edge on the text baseline. Canvas and PDF consume the
 * same ops, so measurement and painting cannot drift apart. Unknown OMML stays
 * in its `raw` node and is painted through its fallback text; no source XML is
 * rewritten here.
 */
import type { EditorMathExpression, EditorMathNode } from "@/core/model.js";
import { applyMathVariant, variantForStyle } from "./mathVariants.js";
import {
  box,
  glyph,
  place,
  type MathLayoutBox,
  type MathLayoutOp,
  type MathLayoutOptions,
} from "./mathLayoutBox.js";
import { advance, constantsFor } from "./mathFontMetrics.js";
import {
  fractionLayout,
  radicalLayout,
  scriptLayout,
  naryLayout,
  limitLayout,
} from "./mathOperatorLayout.js";
import { accentLayout, barLayout, boxLayout } from "./mathDecorationLayout.js";
import { delimiterLayout } from "./mathDelimiterLayout.js";
import { stackedGridLayout, equationArrayLayout } from "./mathGridLayout.js";

export type {
  MathLayoutBox,
  MathLayoutOp,
  MathLayoutOptions,
  MathGlyphOp,
  MathRuleOp,
} from "./mathLayoutBox.js";

export function layoutMathNodes(
  nodes: readonly EditorMathNode[],
  options: MathLayoutOptions,
): MathLayoutBox {
  const fontSize = options.fontSize;
  let x = 0;
  let height = fontSize;
  const ops: MathLayoutOp[] = [];
  for (const node of nodes) {
    const item = layoutNode(node, options);
    ops.push(...place(item, x, 0));
    x += item.width;
    height = Math.max(height, item.height);
  }
  return box(x, height, height * 0.8, ops);
}

function layoutNode(
  node: EditorMathNode,
  options: MathLayoutOptions,
): MathLayoutBox {
  const fontSize = options.fontSize;
  const constants = constantsFor(options);
  switch (node.kind) {
    case "text":
    case "raw": {
      const rawText =
        node.kind === "text" ? node.value : (node.fallbackText ?? "□");
      const variant =
        node.kind === "text" ? variantForStyle(node.style) : "normal";
      const text = applyMathVariant(rawText, variant);
      return box(advance(text, options), fontSize, fontSize * 0.8, [
        glyph(
          text,
          0,
          0,
          fontSize,
          node.kind === "text" ? node.style : undefined,
        ),
      ]);
    }
    case "group":
      return layoutMathNodes(node.children, options);
    case "box":
      return boxLayout(layoutMathNodes, node, options, constants);
    case "fraction":
      return fractionLayout(layoutMathNodes, node, options, constants);
    case "radical":
      return radicalLayout(layoutMathNodes, node, options, constants);
    case "script":
      return scriptLayout(layoutMathNodes, node, options, constants);
    case "delimiter":
      return delimiterLayout(layoutMathNodes, node, options, constants);
    case "accent":
      return accentLayout(layoutMathNodes, node, options, constants);
    case "bar":
      return barLayout(layoutMathNodes, node, options, constants);
    case "nary":
      return naryLayout(layoutMathNodes, node, options, constants);
    case "limit":
      return limitLayout(layoutMathNodes, node, options, constants);
    case "matrix":
      return stackedGridLayout(
        layoutMathNodes,
        node.rows,
        options,
        node.columnGap ?? fontSize * constants.columnGap,
        node.rowGap ?? fontSize * constants.stackGap,
        node.alignment ?? "center",
      );
    case "equationArray":
      return equationArrayLayout(layoutMathNodes, node, options, constants);
  }
}

export function layoutMathExpression(
  expression: EditorMathExpression,
  options: MathLayoutOptions,
): MathLayoutBox {
  return layoutMathNodes(expression.children, options);
}

export {
  DEFAULT_MATH_CONSTANTS,
  resolveMathConstants,
} from "./mathConstants.js";

export type { MathConstants } from "./mathConstants.js";
export {
  applyMathVariant,
  mathVariantCodePoint,
  variantForStyle,
} from "./mathVariants.js";

export type { MathVariant } from "./mathVariants.js";
export {
  assembleVerticalDelimiter,
  hasDelimiterAssembly,
  stretchedDelimiterGlyph,
} from "./delimiterAssembly.js";
export { parseMathTable, mathConstantsFromTable } from "./mathTable.js";

export type {
  MathTable,
  MathGlyphAssembly,
  MathGlyphPart,
  MathGlyphVariant,
  MathGlyphVariants,
} from "./mathTable.js";
