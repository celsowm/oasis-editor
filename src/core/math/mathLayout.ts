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
import { PX_PER_POINT } from "@/core/units.js";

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

const MATH_BINARY_OPERATORS = new Set([
  "+",
  "-",
  "−",
  "=",
  "<",
  ">",
  "≤",
  "≥",
  "≠",
  "≈",
  "×",
  "÷",
  "±",
  "∓",
  "⋅",
  "∗",
  "·",
]);

function mathOperatorToken(node: EditorMathNode): string | undefined {
  if (node.kind !== "text") return undefined;
  const trimmed = node.value.trim();
  return MATH_BINARY_OPERATORS.has(trimmed) ? trimmed : undefined;
}

function splitMathWrapSegments(
  nodes: readonly EditorMathNode[],
  settings: NonNullable<MathLayoutOptions["mathSettings"]>,
): EditorMathNode[][] {
  const mode = settings.brkBin ?? "before";
  const segments: EditorMathNode[][] = [];
  let current: EditorMathNode[] = [];
  const flush = (): void => {
    if (current.length > 0) {
      segments.push(current);
      current = [];
    }
  };
  for (const node of nodes) {
    const operator = mathOperatorToken(node);
    if (operator && mode === "before" && current.length > 0) {
      flush();
      current.push(node);
      continue;
    }
    current.push(node);
    if (operator && mode === "after") {
      flush();
      continue;
    }
    if (operator && mode === "repeat") {
      flush();
      const pair =
        operator === "-" || operator === "−"
          ? (settings.brkBinSub ?? "--")
          : operator + operator;
      const start = pair[1] ?? operator;
      if (node.kind === "text") {
        current.push({ ...node, value: start });
      }
    }
  }
  flush();
  return segments;
}

function layoutWrappedMathNodes(
  nodes: readonly EditorMathNode[],
  options: MathLayoutOptions,
  maxWidth: number,
): MathLayoutBox | undefined {
  const settings = options.mathSettings ?? {};
  const segments = splitMathWrapSegments(nodes, settings);
  if (segments.length < 2) return undefined;
  const boxes = segments.map((segment) => layoutMathNodes(segment, options));
  const totalWidth = boxes.reduce((sum, item) => sum + item.width, 0);
  if (totalWidth <= maxWidth) return undefined;

  const wrapIndentPx = (settings.wrapIndent ?? 72) * PX_PER_POINT;
  const wrapRight = settings.wrapRight === true;
  const lines: Array<{ boxes: MathLayoutBox[]; width: number }> = [];
  let currentLine: MathLayoutBox[] = [];
  let currentWidth = 0;
  let currentLimit = maxWidth;
  for (const item of boxes) {
    if (
      currentLine.length > 0 &&
      currentWidth + item.width > currentLimit + 0.01
    ) {
      lines.push({ boxes: currentLine, width: currentWidth });
      currentLine = [];
      currentWidth = 0;
      currentLimit = wrapRight
        ? maxWidth
        : Math.max(1, maxWidth - wrapIndentPx);
    }
    currentLine.push(item);
    currentWidth += item.width;
  }
  if (currentLine.length > 0) {
    lines.push({ boxes: currentLine, width: currentWidth });
  }
  if (lines.length < 2) return undefined;
  const lineAdvance = Math.max(options.fontSize * 1.2, options.fontSize);
  const ops: MathLayoutOp[] = [];
  let baseline = 0;
  let maxExtent = 0;
  let lastLineHeight = lineAdvance;
  for (const [lineIndex, line] of lines.entries()) {
    const lineHeight = Math.max(
      lineAdvance,
      ...line.boxes.map((item) => item.height),
    );
    const offsetX =
      lineIndex === 0
        ? 0
        : wrapRight
          ? Math.max(0, maxWidth - line.width)
          : wrapIndentPx;
    let x = offsetX;
    for (const item of line.boxes) {
      ops.push(...place(item, x, baseline));
      x += item.width;
    }
    maxExtent = Math.max(maxExtent, x);
    lastLineHeight = lineHeight;
    if (lineIndex < lines.length - 1) {
      baseline += lineHeight;
    }
  }
  const height = baseline + lastLineHeight;
  const width = wrapRight ? Math.max(maxWidth, maxExtent) : maxExtent;
  return box(width, height, height * 0.8, ops);
}

export function layoutMathExpression(
  expression: EditorMathExpression,
  options: MathLayoutOptions,
): MathLayoutBox {
  if (expression.equations && expression.equations.length > 1) {
    const rows = expression.equations.map((equation) =>
      layoutMathNodes(equation, options),
    );
    const gap = options.fontSize * 0.25;
    const width = Math.max(...rows.map((row) => row.width), 0);
    let y = 0;
    const ops: MathLayoutOp[] = [];
    for (const row of rows) {
      ops.push(...place(row, 0, y));
      y += row.height + gap;
    }
    const height = Math.max(0, y - gap);
    return box(width, height, height / 2, ops);
  }
  if (
    expression.display &&
    options.maxWidth !== undefined &&
    Number.isFinite(options.maxWidth) &&
    options.maxWidth > 0
  ) {
    const wrapped = layoutWrappedMathNodes(
      expression.children,
      options,
      options.maxWidth,
    );
    if (wrapped) return wrapped;
  }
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
