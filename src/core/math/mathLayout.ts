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
import { layoutWrappedMathNodes } from "./mathWrapLayout.js";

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
  let ascent = fontSize * 0.8;
  let descent = fontSize * 0.2;
  const ops: MathLayoutOp[] = [];
  for (const node of nodes) {
    const item = layoutNode(node, options);
    ops.push(...place(item, x, 0));
    x += item.width;
    ascent = Math.max(ascent, item.ascent);
    descent = Math.max(descent, item.descent);
  }
  return box(x, ascent + descent, ascent, ops);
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
      const runSize =
        node.kind === "text" && node.style?.fontSize
          ? node.style.fontSize
          : fontSize;
      const baseStyle = node.kind === "text" ? node.style : undefined;
      const mathFont = options.mathSettings?.mathFont;
      const glyphStyle =
        mathFont && !baseStyle?.fontFamily
          ? { ...(baseStyle ?? {}), fontFamily: mathFont }
          : baseStyle;
      return box(
        advance(text, { ...options, fontSize: runSize }),
        runSize,
        runSize * 0.8,
        [glyph(text, 0, 0, runSize, glyphStyle)],
      );
    }
    case "group":
      return layoutMathNodes(node.children, options);
    case "function": {
      const name = layoutMathNodes(node.name, options);
      const argument = layoutMathNodes(node.argument, options);
      const gap = fontSize * 0.12;
      const height = Math.max(name.height, argument.height, fontSize);
      const ascent = Math.max(name.ascent, argument.ascent, fontSize * 0.8);
      return box(name.width + gap + argument.width, height, ascent, [
        ...place(name, 0, 0),
        ...place(argument, name.width + gap, 0),
      ]);
    }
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
        node.columnJustifications,
        node.baseJustification,
      );
    case "equationArray":
      return equationArrayLayout(layoutMathNodes, node, options, constants);
  }
}

export function layoutMathExpression(
  expression: EditorMathExpression,
  options: MathLayoutOptions,
): MathLayoutBox {
  const layoutRow = (nodes: EditorMathNode[]): MathLayoutBox => {
    const row = layoutMathNodes(nodes, options);
    if (!expression.display) return row;
    const hasBreak = nodes.some(
      (node) => node.kind === "text" && node.style?.breakBefore,
    );
    if (!hasBreak && row.width <= (options.maxWidth ?? Infinity)) return row;
    return layoutWrappedMathNodes(layoutMathNodes, nodes, options) ?? row;
  };
  if (expression.equations && expression.equations.length > 1) {
    const rows = expression.equations.map((equation) => layoutRow(equation));
    const gap = options.fontSize * 0.25;
    const width = Math.max(...rows.map((row) => row.width), 0);
    const firstLineAscent = rows[0]!.ascent;
    let y = -firstLineAscent;
    const ops: MathLayoutOp[] = [];
    for (const row of rows) {
      ops.push(...place(row, 0, y + row.ascent));
      y += row.height + gap;
    }
    const height = y + firstLineAscent - gap;
    return { ...box(width, height, firstLineAscent, ops), multiline: true };
  }
  return layoutRow(expression.children);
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
