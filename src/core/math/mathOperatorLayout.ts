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
  rule,
} from "./mathLayoutBox.js";
import { advance, italicCorrection } from "./mathFontMetrics.js";

export function fractionLayout(
  layoutChildren: LayoutChildren,
  node: Extract<EditorMathNode, { kind: "fraction" }>,
  options: MathLayoutOptions,
  constants: MathConstants,
): MathLayoutBox {
  const fontSize = options.fontSize;
  const childOptions = {
    ...options,
    fontSize: fontSize * constants.scriptScale,
  };
  const numerator = layoutChildren(node.numerator, childOptions);
  const denominator = layoutChildren(node.denominator, childOptions);
  const gap = fontSize * constants.fractionGap;
  const width = Math.max(numerator.width, denominator.width) + gap;
  const hasBar =
    node.bar !== false &&
    node.fractionType !== "noBar" &&
    node.fractionType !== "skew" &&
    node.fractionType !== "linear";
  const thickness = hasBar
    ? Math.max(1, fontSize * constants.fractionBarThickness)
    : 0;
  const axis = -fontSize * constants.axisHeight;
  const clearance = (gap + thickness) / 2;
  const numeratorY = axis - clearance - numerator.descent;
  const denominatorY = axis + clearance + denominator.ascent;
  const ops: MathLayoutOp[] = place(
    numerator,
    (width - numerator.width) / 2,
    numeratorY,
  );
  if (hasBar) {
    ops.push(rule(0, width, axis, thickness));
  }
  ops.push(
    ...place(denominator, (width - denominator.width) / 2, denominatorY),
  );
  const ascent = numerator.ascent - numeratorY;
  return box(width, ascent + denominatorY + denominator.descent, ascent, ops);
}

export function radicalLayout(
  layoutChildren: LayoutChildren,
  node: Extract<EditorMathNode, { kind: "radical" }>,
  options: MathLayoutOptions,
  constants: MathConstants,
): MathLayoutBox {
  const fontSize = options.fontSize;
  const radicand = layoutChildren(node.radicand, options);
  const degree = node.hideDegree
    ? undefined
    : node.degree
      ? layoutChildren(node.degree, {
          ...options,
          fontSize: fontSize * constants.scriptScale,
        })
      : undefined;
  const signWidth = advance("√", options);
  const degreeWidth = degree?.width ?? 0;
  const width = degreeWidth + signWidth + radicand.width;
  const ascent = Math.max(radicand.ascent, fontSize);
  const height = ascent + Math.max(radicand.descent, fontSize * 0.2);
  const thickness = Math.max(1, fontSize * constants.fractionBarThickness);
  const ops: MathLayoutOp[] = [
    ...(degree
      ? place(
          degree,
          0,
          -ascent + fontSize * constants.radicalDegreeRaise + degree.ascent,
        )
      : []),
    glyph(
      "√",
      degreeWidth,
      radicand.height / 2 - radicand.ascent + fontSize * 0.35,
      fontSize,
    ),
    rule(
      degreeWidth + signWidth,
      width,
      -ascent +
        fontSize * constants.axisHeight +
        fontSize * constants.radicalGap,
      thickness,
    ),
    ...place(radicand, degreeWidth + signWidth, 0),
  ];
  return box(width, height, ascent, ops);
}

export function scriptLayout(
  layoutChildren: LayoutChildren,
  node: Extract<EditorMathNode, { kind: "script" }>,
  options: MathLayoutOptions,
  constants: MathConstants,
): MathLayoutBox {
  const fontSize = options.fontSize;
  const base = layoutChildren(node.base, options);
  const childOptions = {
    ...options,
    fontSize: fontSize * constants.scriptScale,
  };
  const sub = node.subscript
    ? layoutChildren(node.subscript, childOptions)
    : undefined;
  const sup = node.superscript
    ? layoutChildren(node.superscript, childOptions)
    : undefined;
  const preSub = node.preSubscript
    ? layoutChildren(node.preSubscript, childOptions)
    : undefined;
  const preSup = node.preSuperscript
    ? layoutChildren(node.preSuperscript, childOptions)
    : undefined;
  const preWidth = Math.max(preSub?.width ?? 0, preSup?.width ?? 0);
  const scriptWidth = Math.max(sub?.width ?? 0, sup?.width ?? 0);
  const ops: MathLayoutOp[] = [];
  if (preSub)
    ops.push(...place(preSub, 0, fontSize * constants.scriptScale * 0.6));
  if (preSup)
    ops.push(...place(preSup, 0, -fontSize * constants.scriptScale * 0.8));
  ops.push(...place(base, preWidth, 0));
  const italic = italicCorrection(node.base, options);
  if (sup)
    ops.push(...place(sup, preWidth + base.width + italic, -fontSize * 0.55));
  if (sub) ops.push(...place(sub, preWidth + base.width, fontSize * 0.45));
  const height =
    base.height + (sub?.height ?? 0) * 0.5 + (preSub?.height ?? 0) * 0.5;
  return box(
    preWidth + base.width + scriptWidth,
    Math.max(height, fontSize),
    base.ascent,
    ops,
  );
}

export function naryLayout(
  layoutChildren: LayoutChildren,
  node: Extract<EditorMathNode, { kind: "nary" }>,
  options: MathLayoutOptions,
  constants: MathConstants,
): MathLayoutBox {
  const fontSize = options.fontSize;
  const operator = node.operator || "∑";
  const opFontSize =
    fontSize * (node.grow === false ? 1 : constants.displayOperatorScale);
  const opBox = box(
    advance(operator, { ...options, fontSize: opFontSize }),
    opFontSize * 1.2,
    opFontSize * 0.8,
    [glyph(operator, 0, opFontSize * 0.35, opFontSize)],
  );
  const childOptions = {
    ...options,
    fontSize: fontSize * constants.scriptScale,
  };
  const sub = node.hideSubscript
    ? undefined
    : node.subscript
      ? layoutChildren(node.subscript, childOptions)
      : undefined;
  const sup = node.hideSuperscript
    ? undefined
    : node.superscript
      ? layoutChildren(node.superscript, childOptions)
      : undefined;
  const inner = layoutChildren(node.children, options);
  const defaultSide = /[∫∬∭∮∯∰]/u.test(operator);
  const side =
    node.limitLocation === "subSup" ||
    (node.limitLocation === undefined && defaultSide) ||
    node.grow === false;
  const gap = fontSize * constants.naryLimitGap;

  if (side) {
    const limitWidth = Math.max(sub?.width ?? 0, sup?.width ?? 0);
    const ops = [
      ...place(opBox, 0, 0),
      ...(sup ? place(sup, opBox.width, -fontSize * 0.55) : []),
      ...(sub ? place(sub, opBox.width, fontSize * 0.45) : []),
      ...place(inner, opBox.width + limitWidth, 0),
    ];
    const height = Math.max(
      opBox.height,
      inner.height + (sup?.height ?? 0) * 0.5 + (sub?.height ?? 0) * 0.5,
      fontSize,
    );
    return box(
      opBox.width + limitWidth + inner.width,
      height,
      opBox.ascent,
      ops,
    );
  }

  const top = Math.max(inner.ascent, opBox.ascent);
  const bottom = Math.max(
    inner.height - inner.ascent,
    opBox.height - opBox.ascent,
  );
  const width = Math.max(
    opBox.width,
    inner.width,
    sub?.width ?? 0,
    sup?.width ?? 0,
  );
  const ops: MathLayoutOp[] = [
    ...place(opBox, (width - opBox.width) / 2, 0),
    ...place(inner, (width - inner.width) / 2, 0),
  ];
  if (sup) {
    ops.push(
      ...place(
        sup,
        (width - sup.width) / 2,
        -top - gap - (sup.height - sup.ascent),
      ),
    );
  }
  if (sub) {
    ops.push(...place(sub, (width - sub.width) / 2, bottom + gap + sub.ascent));
  }
  const above = sup ? sup.height + gap : 0;
  const below = sub ? sub.height + gap : 0;
  return box(width, top + bottom + above + below, top + above, ops);
}

export function limitLayout(
  layoutChildren: LayoutChildren,
  node: Extract<EditorMathNode, { kind: "limit" }>,
  options: MathLayoutOptions,
  constants: MathConstants,
): MathLayoutBox {
  const fontSize = options.fontSize;
  const base = layoutChildren(node.base, options);
  const limit = layoutChildren(node.limit, {
    ...options,
    fontSize: fontSize * constants.scriptScale,
  });
  const gap = fontSize * constants.limitGap;
  const width = Math.max(base.width, limit.width);
  const above = node.operator === "upper";
  const limitBaseline = above
    ? -base.ascent - gap - (limit.height - limit.ascent)
    : base.height - base.ascent + gap + limit.ascent;
  return box(
    width,
    base.height + gap + limit.height,
    base.ascent + (above ? gap + limit.height : 0),
    [
      ...place(base, (width - base.width) / 2, 0),
      ...place(limit, (width - limit.width) / 2, limitBaseline),
    ],
  );
}
