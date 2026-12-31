import type { EditorMathNode } from "@/core/model.js";
import type { MathConstants } from "./mathConstants.js";
import {
  type LayoutChildren,
  type MathLayoutBox,
  type MathLayoutOp,
  type MathLayoutOptions,
  box,
  glyph,
  line,
  place,
  rule,
} from "./mathLayoutBox.js";
import { advance } from "./mathFontMetrics.js";

export function accentLayout(
  layoutChildren: LayoutChildren,
  node: Extract<EditorMathNode, { kind: "accent" }>,
  options: MathLayoutOptions,
  constants: MathConstants,
): MathLayoutBox {
  const fontSize = options.fontSize;
  const inner = layoutChildren(node.children, options);
  const accent = node.accent || "¯";
  const gap = fontSize * constants.accentGap;
  const thickness = Math.max(1, fontSize * constants.fractionBarThickness);
  const below = node.position === "bottom" || node.position === "bot";
  const isBar = ["¯", "‾", "—", "−", "‾", "overline"].includes(accent);
  const ops: MathLayoutOp[] = [...place(inner, 0, 0)];
  if (isBar) {
    const y = below ? inner.height - inner.ascent + gap : -inner.ascent - gap;
    ops.push(rule(0, inner.width, y, thickness));
  } else {
    const accentFontSize = fontSize * 0.9;
    const accentWidth = advance(accent, {
      ...options,
      fontSize: accentFontSize,
    });
    const baseline = below
      ? inner.height - inner.ascent + gap + accentFontSize * 0.75
      : -inner.ascent - gap - accentFontSize * 0.1;
    const accentGlyphId = options.glyphIdForChar?.(accent);
    const table = options.mathTable;
    const attachment =
      accentGlyphId === undefined || !table
        ? undefined
        : table.topAccent.get(accentGlyphId);
    const attachmentPx =
      attachment === undefined || !table
        ? 0
        : (attachment / table.unitsPerEm) * accentFontSize;
    ops.push(
      glyph(
        accent,
        Math.max(0, (inner.width - accentWidth) / 2) - attachmentPx,
        baseline,
        accentFontSize,
        undefined,
        accentGlyphId,
      ),
    );
  }
  const extra = gap + (isBar ? thickness : fontSize * 0.9);
  return box(inner.width, inner.height + extra, inner.ascent + extra, ops);
}

export function barLayout(
  layoutChildren: LayoutChildren,
  node: Extract<EditorMathNode, { kind: "bar" }>,
  options: MathLayoutOptions,
  constants: MathConstants,
): MathLayoutBox {
  const inner = layoutChildren(node.children, options);
  const gap = options.fontSize * constants.accentGap;
  const thickness = Math.max(
    1,
    options.fontSize * constants.fractionBarThickness,
  );
  const y =
    node.position === "bottom"
      ? inner.height - inner.ascent + gap
      : -inner.ascent - gap;
  return box(
    inner.width,
    inner.height + gap * 2 + thickness,
    inner.ascent + gap * 2,
    [...place(inner, 0, 0), rule(0, inner.width, y, thickness)],
  );
}

export function boxLayout(
  layoutChildren: LayoutChildren,
  node: Extract<EditorMathNode, { kind: "box" }>,
  options: MathLayoutOptions,
  constants: MathConstants,
): MathLayoutBox {
  const inner = layoutChildren(node.children, options);
  const hidden = node.hidden && node.showPhantom !== true;
  const thickness = Math.max(
    1,
    options.fontSize * constants.fractionBarThickness,
  );
  const ops: MathLayoutOp[] = hidden ? [] : place(inner, 0, 0);
  if (node.hidden) {
    const zeroWidth = node.phantomZero?.width === true;
    const zeroAsc = node.phantomZero?.ascent === true;
    const zeroDesc = node.phantomZero?.descent === true;
    const descent = inner.height - inner.ascent;
    const ascent = zeroAsc ? 0 : inner.ascent;
    const nextDescent = zeroDesc ? 0 : descent;
    return box(zeroWidth ? 0 : inner.width, ascent + nextDescent, ascent, ops);
  }
  if (node.border) {
    const sides = node.borderSides;
    const top = sides?.top !== false;
    const bottom = sides?.bottom !== false;
    const left = sides?.left !== false;
    const right = sides?.right !== false;
    if (top) ops.push(rule(0, inner.width, -inner.ascent, thickness));
    if (bottom)
      ops.push(rule(0, inner.width, inner.height - inner.ascent, thickness));
    if (left) ops.push(rule(0, 0, -inner.ascent, thickness));
    if (right)
      ops.push(rule(inner.width, inner.width, -inner.ascent, thickness));
  }
  if (node.borderStrike) {
    const yTop = -inner.ascent;
    const yBottom = inner.height - inner.ascent;
    if (node.borderStrike.horizontal) {
      ops.push(rule(0, inner.width, (yTop + yBottom) / 2, thickness));
    }
    if (node.borderStrike.vertical) {
      const yMid = (yTop + yBottom) / 2;
      ops.push(rule(inner.width / 2, inner.width / 2, yTop, yMid - yTop));
      ops.push(rule(inner.width / 2, inner.width / 2, yMid, yBottom - yMid));
    }
    if (node.borderStrike.diagonalUp) {
      ops.push(line(0, yBottom, inner.width, yTop, thickness));
    }
    if (node.borderStrike.diagonalDown) {
      ops.push(line(0, yTop, inner.width, yBottom, thickness));
    }
  }
  return box(inner.width, inner.height, inner.ascent, ops);
}
