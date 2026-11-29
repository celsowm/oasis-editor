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
import {
  DEFAULT_MATH_CONSTANTS,
  resolveMathConstants,
  type MathConstants,
} from "./mathConstants.js";
import { mathConstantsFromTable, type MathTable } from "./mathTable.js";
import { applyMathVariant, variantForStyle } from "./mathVariants.js";
import {
  assembleVerticalDelimiter,
  stretchedDelimiterGlyph,
} from "./delimiterAssembly.js";

export interface MathLayoutOptions {
  fontSize: number;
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

export type MathLayoutOp = MathGlyphOp | MathRuleOp;

export interface MathLayoutBox {
  width: number;
  height: number;
  ascent: number;
  descent: number;
  ops: MathLayoutOp[];
}

const defaultAdvance = (text: string, fontSize: number): number =>
  Math.max(fontSize * 0.35, [...text].length * fontSize * 0.55);

function advance(text: string, options: MathLayoutOptions): number {
  return (options.advanceWidth ?? defaultAdvance)(text, options.fontSize);
}

/** Font constants win when a MATH table is supplied; explicit overrides win last. */
function constantsFor(options: MathLayoutOptions): MathConstants {
  const fromFont = options.mathTable
    ? mathConstantsFromTable(options.mathTable)
    : resolveMathConstants(options.constants);
  return options.constants ? { ...fromFont, ...options.constants } : fromFont;
}

/** Pick a real size variant from the font when one is wide enough. */
function fontVariantScale(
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
function italicCorrection(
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
function fontAssembly(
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

function glyph(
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

function rule(
  x1: number,
  x2: number,
  y: number,
  thickness: number,
): MathRuleOp {
  return { kind: "rule", x1, x2, y, thickness };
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

function place(
  target: MathLayoutBox,
  x: number,
  baseline: number,
): MathLayoutOp[] {
  return shift(target, x, baseline).ops;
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

function fractionLayout(
  node: Extract<EditorMathNode, { kind: "fraction" }>,
  options: MathLayoutOptions,
  constants: MathConstants,
): MathLayoutBox {
  const fontSize = options.fontSize;
  const childOptions = {
    ...options,
    fontSize: fontSize * constants.scriptScale,
  };
  const numerator = layoutMathNodes(node.numerator, childOptions);
  const denominator = layoutMathNodes(node.denominator, childOptions);
  const gap = fontSize * constants.fractionGap;
  const width = Math.max(numerator.width, denominator.width) + gap;
  const hasBar =
    node.bar !== false &&
    node.fractionType !== "noBar" &&
    node.fractionType !== "skew" &&
    node.fractionType !== "linear";
  const thickness = Math.max(1, fontSize * constants.fractionBarThickness);
  const height = numerator.height + denominator.height + gap + thickness;
  const ops: MathLayoutOp[] = place(
    numerator,
    (width - numerator.width) / 2,
    -gap / 2 - thickness,
  );
  if (hasBar) {
    ops.push(rule(0, width, -fontSize * constants.axisHeight, thickness));
  }
  ops.push(
    ...place(
      denominator,
      (width - denominator.width) / 2,
      gap / 2 + denominator.ascent,
    ),
  );
  return box(width, height, gap / 2 + thickness + numerator.ascent, ops);
}

function radicalLayout(
  node: Extract<EditorMathNode, { kind: "radical" }>,
  options: MathLayoutOptions,
  constants: MathConstants,
): MathLayoutBox {
  const fontSize = options.fontSize;
  const radicand = layoutMathNodes(node.radicand, options);
  const degree = node.hideDegree
    ? undefined
    : node.degree
      ? layoutMathNodes(node.degree, {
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

function scriptLayout(
  node: Extract<EditorMathNode, { kind: "script" }>,
  options: MathLayoutOptions,
  constants: MathConstants,
): MathLayoutBox {
  const fontSize = options.fontSize;
  const base = layoutMathNodes(node.base, options);
  const childOptions = {
    ...options,
    fontSize: fontSize * constants.scriptScale,
  };
  const sub = node.subscript
    ? layoutMathNodes(node.subscript, childOptions)
    : undefined;
  const sup = node.superscript
    ? layoutMathNodes(node.superscript, childOptions)
    : undefined;
  const preSub = node.preSubscript
    ? layoutMathNodes(node.preSubscript, childOptions)
    : undefined;
  const preSup = node.preSuperscript
    ? layoutMathNodes(node.preSuperscript, childOptions)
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

function delimiterLayout(
  node: Extract<EditorMathNode, { kind: "delimiter" }>,
  options: MathLayoutOptions,
  constants: MathConstants,
): MathLayoutBox {
  const fontSize = options.fontSize;
  const parts = node.children.map((part) => layoutMathNodes(part, options));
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
  const targetHeight = contentHeight + fontSize * constants.delimiterGap * 2;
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
    ...shift(left, 0, 0).ops,
    ...contentOps.map((op): MathLayoutOp =>
      op.kind === "glyph"
        ? { ...op, x: op.x + left.width }
        : { ...op, x1: op.x1 + left.width, x2: op.x2 + left.width },
    ),
    ...shift(right, left.width + contentWidth, 0).ops,
  ]);
}

function accentLayout(
  node: Extract<EditorMathNode, { kind: "accent" }>,
  options: MathLayoutOptions,
  constants: MathConstants,
): MathLayoutBox {
  const fontSize = options.fontSize;
  const inner = layoutMathNodes(node.children, options);
  const accent = node.accent || "¯";
  const gap = fontSize * constants.accentGap;
  const thickness = Math.max(1, fontSize * constants.fractionBarThickness);
  const below = node.position === "bottom";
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

function barLayout(
  node: Extract<EditorMathNode, { kind: "bar" }>,
  options: MathLayoutOptions,
  constants: MathConstants,
): MathLayoutBox {
  const inner = layoutMathNodes(node.children, options);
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

function naryLayout(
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
      ? layoutMathNodes(node.subscript, childOptions)
      : undefined;
  const sup = node.hideSuperscript
    ? undefined
    : node.superscript
      ? layoutMathNodes(node.superscript, childOptions)
      : undefined;
  const inner = layoutMathNodes(node.children, options);
  const side = node.limitLocation === "subSup" || node.grow === false;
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

function limitLayout(
  node: Extract<EditorMathNode, { kind: "limit" }>,
  options: MathLayoutOptions,
  constants: MathConstants,
): MathLayoutBox {
  const fontSize = options.fontSize;
  const base = layoutMathNodes(node.base, options);
  const limit = layoutMathNodes(node.limit, {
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

/** Shared grid geometry for matrices and equation arrays. */
function stackedGridLayout(
  rows: readonly (readonly (readonly EditorMathNode[])[])[],
  options: MathLayoutOptions,
  constants: MathConstants,
  columnGap: number,
  rowGap: number,
  alignment: "left" | "center" | "right",
): MathLayoutBox {
  const cells = rows.map((row) =>
    row.map((cell) => layoutMathNodes(cell, options)),
  );
  const columns = Math.max(1, ...cells.map((row) => row.length));
  const columnWidths = Array.from({ length: columns }, (_, column) =>
    Math.max(0, ...cells.map((row) => row[column]?.width ?? 0)),
  );
  const rowHeights = cells.map((row) =>
    Math.max(options.fontSize, ...row.map((cell) => cell.height)),
  );
  const width =
    columnWidths.reduce((sum, value) => sum + value, 0) +
    columnGap * (columns - 1);
  const height =
    rowHeights.reduce((sum, value) => sum + value, 0) +
    rowGap * Math.max(0, rows.length - 1);
  const ascent = height / 2;
  const ops: MathLayoutOp[] = [];
  let rowTop = 0;
  cells.forEach((row, rowIndex) => {
    let columnLeft = 0;
    row.forEach((cell, columnIndex) => {
      const cellWidth = columnWidths[columnIndex] ?? 0;
      const x =
        alignment === "right"
          ? columnLeft + cellWidth - cell.width
          : alignment === "left"
            ? columnLeft
            : columnLeft + (cellWidth - cell.width) / 2;
      const baseline =
        rowTop -
        ascent +
        (rowHeights[rowIndex]! - cell.height) / 2 +
        cell.ascent;
      ops.push(...place(cell, x, baseline));
      columnLeft += cellWidth + columnGap;
    });
    rowTop += rowHeights[rowIndex]! + rowGap;
  });
  return box(width, height, ascent, ops);
}

function equationArrayLayout(
  node: Extract<EditorMathNode, { kind: "equationArray" }>,
  options: MathLayoutOptions,
  constants: MathConstants,
): MathLayoutBox {
  const fontSize = options.fontSize;
  const segments = node.rows.map((row, rowIndex): EditorMathNode[][] => {
    const starts = node.columnStarts?.[rowIndex] ?? [];
    if (starts.length === 0) return [row];
    const result: EditorMathNode[][] = [];
    let from = 0;
    for (const start of [...starts, row.length].sort((a, b) => a - b)) {
      if (start < from) continue;
      result.push(row.slice(from, start));
      from = start;
    }
    return result;
  });
  const cells = segments.map((row) =>
    row.map((segment) => layoutMathNodes(segment, options)),
  );
  const multiColumn = cells.filter((row) => row.length > 1);
  const columns = Math.max(0, ...multiColumn.map((row) => row.length));
  const columnGap = fontSize * constants.columnGap;
  const columnWidths = Array.from({ length: columns }, (_, column) =>
    Math.max(0, ...multiColumn.map((row) => row[column]?.width ?? 0)),
  );
  const gridWidth =
    columnWidths.reduce((sum, value) => sum + value, 0) +
    columnGap * Math.max(0, columns - 1);
  const numberFontSize = fontSize * constants.scriptScale;
  const numberText = "(1)";
  const numberWidth = node.numbered
    ? advance(numberText, { ...options, fontSize: numberFontSize })
    : 0;
  const width = gridWidth + (node.numbered ? numberWidth + fontSize : 0);
  const rowHeights = cells.map((row) =>
    Math.max(fontSize, ...row.map((cell) => cell.height)),
  );
  const rowGap = Math.min(
    node.maxDistance ?? Number.POSITIVE_INFINITY,
    Math.max(
      node.minDistance ?? fontSize * constants.stackGap,
      fontSize * constants.stackGap,
    ),
  );
  const height =
    rowHeights.reduce((sum, value) => sum + value, 0) +
    rowGap * Math.max(0, cells.length - 1);
  const ascent = height / 2;
  const ops: MathLayoutOp[] = [];
  let rowTop = 0;
  cells.forEach((row, rowIndex) => {
    if (row.length === 1) {
      const cell = row[0]!;
      ops.push(
        ...place(
          cell,
          (width - numberWidth - cell.width) / 2,
          rowTop - ascent + cell.ascent,
        ),
      );
    } else {
      let columnLeft = 0;
      row.forEach((cell, columnIndex) => {
        const columnWidth = columnWidths[columnIndex] ?? 0;
        const alignment = node.columnJustification?.[columnIndex] ?? "left";
        const x =
          alignment === "right"
            ? columnLeft + columnWidth - cell.width
            : alignment === "center"
              ? columnLeft + (columnWidth - cell.width) / 2
              : columnLeft;
        ops.push(
          ...place(
            cell,
            x,
            rowTop -
              ascent +
              (rowHeights[rowIndex]! - cell.height) / 2 +
              cell.ascent,
          ),
        );
        columnLeft += columnWidth + columnGap;
      });
    }
    rowTop += rowHeights[rowIndex]! + rowGap;
  });
  if (node.numbered) {
    const numberBox = box(numberWidth, numberFontSize, numberFontSize * 0.8, [
      glyph(numberText, 0, 0, numberFontSize),
    ]);
    ops.push(...place(numberBox, gridWidth + fontSize, -numberFontSize * 0.35));
  }
  if (node.justify && gridWidth > fontSize) {
    return box(width, height, ascent, ops);
  }
  return box(width, height, ascent, ops);
}

function boxLayout(
  node: Extract<EditorMathNode, { kind: "box" }>,
  options: MathLayoutOptions,
  constants: MathConstants,
): MathLayoutBox {
  const inner = layoutMathNodes(node.children, options);
  const hidden = node.hidden && node.showPhantom !== true;
  const thickness = Math.max(
    1,
    options.fontSize * constants.fractionBarThickness,
  );
  const ops: MathLayoutOp[] = hidden ? [] : place(inner, 0, 0);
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
  }
  return box(inner.width, inner.height, inner.ascent, ops);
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
      return boxLayout(node, options, constants);
    case "fraction":
      return fractionLayout(node, options, constants);
    case "radical":
      return radicalLayout(node, options, constants);
    case "script":
      return scriptLayout(node, options, constants);
    case "delimiter":
      return delimiterLayout(node, options, constants);
    case "accent":
      return accentLayout(node, options, constants);
    case "bar":
      return barLayout(node, options, constants);
    case "nary":
      return naryLayout(node, options, constants);
    case "limit":
      return limitLayout(node, options, constants);
    case "matrix":
      return stackedGridLayout(
        node.rows,
        options,
        constants,
        node.columnGap ?? fontSize * constants.columnGap,
        node.rowGap ?? fontSize * constants.stackGap,
        node.alignment ?? "center",
      );
    case "equationArray":
      return equationArrayLayout(node, options, constants);
  }
}

export function layoutMathExpression(
  expression: EditorMathExpression,
  options: MathLayoutOptions,
): MathLayoutBox {
  return layoutMathNodes(expression.children, options);
}

export { DEFAULT_MATH_CONSTANTS, resolveMathConstants };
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
