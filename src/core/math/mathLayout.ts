/**
 * Pure, backend-independent layout for Office Math expressions.
 *
 * The tree produces glyph runs and rules in a coordinate space whose origin is
 * the expression's left edge on the text baseline. Canvas and PDF consume the
 * same ops, so measurement and painting cannot drift apart. Unknown OMML stays
 * in its `raw` node and is painted through its fallback text; no source XML is
 * rewritten here.
 */
import type {
  EditorMathExpression,
  EditorMathNode,
  EditorMathStyle,
} from "@/core/model.js";
import { serializeLinearMath } from "./linear.js";

export interface MathLayoutOptions {
  fontSize: number;
  /** Overridable deterministic advance; the default matches existing math metrics. */
  advanceWidth?: (text: string, fontSize: number) => number;
}

export interface MathGlyphOp {
  kind: "glyph";
  text: string;
  x: number;
  /** Positive values are below the baseline. */
  baseline: number;
  fontSize: number;
  style?: EditorMathStyle;
}

export interface MathRuleOp {
  kind: "rule";
  x1: number;
  x2: number;
  /** Vertical offset from the baseline; positive is below. */
  y: number;
  thickness: number;
}

export type MathLayoutOp = MathGlyphOp | MathRuleOp;

export interface MathLayoutBox {
  width: number;
  height: number;
  ascent: number;
  descent: number;
  ops: MathLayoutOp[];
}

const defaultAdvance = (text: string, fontSize: number): number =>
  Math.max(fontSize * 0.35, text.length * fontSize * 0.55);

function advance(text: string, options: MathLayoutOptions): number {
  return (options.advanceWidth ?? defaultAdvance)(text, options.fontSize);
}

function box(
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

function shift(target: MathLayoutBox, dx: number, dy: number): MathLayoutBox {
  return {
    ...target,
    ops: target.ops.map((op): MathLayoutOp =>
      op.kind === "glyph"
        ? { ...op, x: op.x + dx, baseline: op.baseline + dy }
        : { ...op, x1: op.x1 + dx, x2: op.x2 + dx, y: op.y + dy },
    ),
  };
}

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
    ops.push(...shift(item, x, 0).ops);
    x += item.width;
    height = Math.max(height, item.height);
  }
  return box(x, height, height * 0.8, ops);
}

function fallbackGlyph(
  node: EditorMathNode,
  width: number,
  height: number,
  options: MathLayoutOptions,
): MathLayoutBox {
  return box(width, height, height * 0.8, [
    {
      kind: "glyph",
      text: serializeLinearMath({
        version: 1,
        children: [node as EditorMathNode],
      }),
      x: 0,
      baseline: 0,
      fontSize: options.fontSize,
    },
  ]);
}

function layoutNode(
  node: EditorMathNode,
  options: MathLayoutOptions,
): MathLayoutBox {
  const fontSize = options.fontSize;
  switch (node.kind) {
    case "text":
    case "raw": {
      const text =
        node.kind === "text" ? node.value : (node.fallbackText ?? "□");
      return box(advance(text, options), fontSize, fontSize * 0.8, [
        {
          kind: "glyph",
          text,
          x: 0,
          baseline: 0,
          fontSize,
          ...(node.kind === "text" && node.style ? { style: node.style } : {}),
        },
      ]);
    }
    case "group":
    case "box":
      return layoutMathNodes(node.children, options);
    case "fraction": {
      const childFontSize = fontSize * 0.82;
      const childOptions = { ...options, fontSize: childFontSize };
      const numerator = layoutMathNodes(node.numerator, childOptions);
      const denominator = layoutMathNodes(node.denominator, childOptions);
      const width = Math.max(numerator.width, denominator.width) + 8;
      const height = numerator.height + denominator.height + 8;
      const ops: MathLayoutOp[] = [
        ...shift(numerator, (width - numerator.width) / 2, -fontSize * 0.55)
          .ops,
      ];
      if (node.bar !== false) {
        ops.push({
          kind: "rule",
          x1: 2,
          x2: width - 2,
          y: -fontSize * 0.3,
          thickness: 1,
        });
      }
      ops.push(
        ...shift(denominator, (width - denominator.width) / 2, fontSize * 0.7)
          .ops,
      );
      return box(width, height, fontSize * 0.55 + numerator.ascent, ops);
    }
    case "radical": {
      const radicand = layoutMathNodes(node.radicand, options);
      const width = radicand.width + fontSize * 0.7;
      const height = radicand.height + 4;
      const ops: MathLayoutOp[] = [
        { kind: "glyph", text: "√", x: 0, baseline: 0, fontSize },
        {
          kind: "rule",
          x1: fontSize * 0.65,
          x2: fontSize * 0.65 + radicand.width,
          y: -fontSize,
          thickness: 1,
        },
        ...shift(radicand, fontSize * 0.7, 0).ops,
      ];
      return box(width, height, fontSize, ops);
    }
    case "script": {
      const base = layoutMathNodes(node.base, options);
      const childOptions = { ...options, fontSize: fontSize * 0.65 };
      const subscript = node.subscript
        ? layoutMathNodes(node.subscript, childOptions)
        : undefined;
      const superscript = node.superscript
        ? layoutMathNodes(node.superscript, childOptions)
        : undefined;
      const scriptWidth = Math.max(
        subscript?.width ?? 0,
        superscript?.width ?? 0,
      );
      const height =
        base.height +
        (subscript?.height ?? 0) +
        (superscript?.height ?? 0) * 0.35;
      const ops: MathLayoutOp[] = [...base.ops];
      if (superscript) {
        ops.push(...shift(superscript, base.width, -fontSize * 0.55).ops);
      }
      if (subscript) {
        ops.push(...shift(subscript, base.width, fontSize * 0.45).ops);
      }
      return box(base.width + scriptWidth, height, base.ascent, ops);
    }
    case "delimiter": {
      const inner = node.children.reduce(
        (sum, part) => sum + layoutMathNodes(part, options).width,
        0,
      );
      return fallbackGlyph(
        node,
        inner + fontSize * 0.8,
        fontSize * 1.3,
        options,
      );
    }
    case "accent": {
      const inner = layoutMathNodes(node.children, options);
      return fallbackGlyph(node, inner.width, fontSize * 1.35, options);
    }
    case "nary": {
      const inner = layoutMathNodes(node.children, options);
      return fallbackGlyph(
        node,
        fontSize * 0.9 + inner.width,
        fontSize * 1.5,
        options,
      );
    }
    case "limit": {
      const base = layoutMathNodes(node.base, options);
      const limit = layoutMathNodes(node.limit, {
        ...options,
        fontSize: fontSize * 0.65,
      });
      return fallbackGlyph(
        node,
        Math.max(base.width, limit.width),
        fontSize * 1.5,
        options,
      );
    }
    case "matrix": {
      const width = Math.max(
        1,
        ...node.rows.map((row) =>
          row.reduce(
            (sum, cell) => sum + layoutMathNodes(cell, options).width + 10,
            0,
          ),
        ),
      );
      return fallbackGlyph(
        node,
        width,
        Math.max(fontSize, node.rows.length * fontSize * 1.35),
        options,
      );
    }
  }
}

export function layoutMathExpression(
  expression: EditorMathExpression,
  options: MathLayoutOptions,
): MathLayoutBox {
  return layoutMathNodes(expression.children, options);
}
