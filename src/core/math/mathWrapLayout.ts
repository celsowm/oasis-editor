import type { EditorMathNode } from "@/core/model.js";
import { PX_PER_POINT } from "@/core/units.js";
import {
  box,
  place,
  type LayoutChildren,
  type MathLayoutBox,
  type MathLayoutOp,
  type MathLayoutOptions,
} from "./mathLayoutBox.js";

const operatorPattern = /([+\-−=<>≤≥≠≈×÷±∓⋅∗·])/u;

interface Atom {
  box: MathLayoutBox;
  operator?: boolean;
  breakAt?: number;
  repeat?: MathLayoutBox;
  lineEnd?: MathLayoutBox;
}

interface Row {
  atoms: Atom[];
  width: number;
  alignAt?: number;
}

// An OMML run can contain several operators. Split only the layout copy,
// retaining the run's style and attaching its break to the first piece.
function measureAtoms(
  layout: LayoutChildren,
  nodes: readonly EditorMathNode[],
  options: MathLayoutOptions,
): Atom[] {
  const atoms: Atom[] = [];
  for (const node of nodes) {
    if (node.kind !== "text") {
      atoms.push({ box: layout([node], options) });
      continue;
    }
    const parts = node.value.split(operatorPattern).filter(Boolean);
    if (!parts.length) parts.push("");
    for (const [index, value] of parts.entries()) {
      const measure = (text: string): MathLayoutBox =>
        layout([{ ...node, value: text }], options);
      const atom: Atom = { box: measure(value) };
      if (index === 0 && node.style?.breakBefore) {
        atom.breakAt = node.style.alignAt ?? 0;
      }
      if (operatorPattern.test(value)) {
        atom.operator = true;
        if (options.mathSettings?.brkBin === "repeat") {
          const pair =
            value === "-" || value === "−"
              ? (options.mathSettings.brkBinSub ?? "--")
              : value + value;
          atom.repeat = measure(pair[1]!);
          if (pair[0] !== value) atom.lineEnd = measure(pair[0]!);
        }
      }
      atoms.push(atom);
    }
  }
  return atoms;
}

export function layoutWrappedMathNodes(
  layout: LayoutChildren,
  nodes: readonly EditorMathNode[],
  options: MathLayoutOptions,
): MathLayoutBox | undefined {
  const settings = options.mathSettings ?? {};
  const mode = settings.brkBin ?? "before";
  const limit =
    options.maxWidth && options.maxWidth > 0 ? options.maxWidth : Infinity;
  const indent = Math.min(
    Math.max(0, (settings.wrapIndent ?? 72) * PX_PER_POINT),
    limit / 2,
  );
  const atoms = measureAtoms(layout, nodes, options);
  const rows: Row[] = [{ atoms: [], width: 0 }];
  let row = rows[0]!;
  let automatic = false;
  // A boundary belongs to the operator on the side selected by brkBin.
  const boundaries = new Map<number, Atom>();
  for (let i = 1; i < atoms.length; i++) {
    const atom = atoms[i]!;
    if (!atom.operator && atom.breakAt === undefined) continue;
    const at = atom.operator && mode !== "before" ? i + 1 : i;
    if (at >= atoms.length) continue;
    const previous = boundaries.get(at);
    if (previous && !atom.operator) {
      if (atom.breakAt !== undefined) previous.breakAt = atom.breakAt;
    } else {
      boundaries.set(at, atom);
    }
  }
  if (!boundaries.size) return undefined;

  let start = 0;
  for (const end of [...boundaries.keys(), atoms.length]) {
    const segment = atoms.slice(start, end);
    const width = segment.reduce((sum, atom) => sum + atom.box.width, 0);
    const available =
      rows.length === 1 || settings.wrapRight ? limit : limit - indent;
    const boundary = boundaries.get(start);
    const alignAt = boundary?.breakAt;
    if (
      boundary &&
      (alignAt !== undefined || row.width + width > available + 0.01)
    ) {
      if (alignAt === undefined) automatic = true;
      if (boundary.lineEnd) {
        row.width += boundary.lineEnd.width - boundary.box.width;
        row.atoms[row.atoms.length - 1] = {
          ...boundary,
          box: boundary.lineEnd,
        };
      }
      row = { atoms: [], width: 0, alignAt };
      rows.push(row);
      if (boundary.repeat) {
        row.atoms.push({ box: boundary.repeat });
        row.width = boundary.repeat.width;
      }
    }
    row.atoms.push(...segment);
    row.width += width;
    start = end;
  }
  if (rows.length < 2) return undefined;

  const operators: number[] = [];
  let operatorX = 0;
  for (const atom of rows[0]!.atoms) {
    if (atom.operator) operators.push(operatorX);
    operatorX += atom.box.width;
  }
  const widest = Math.max(...rows.map((line) => line.width));
  const right = automatic ? Math.max(widest, limit) : widest;
  const ops: MathLayoutOp[] = [];
  let width = 0;
  let baseline = 0;
  let firstLineAscent = 0;
  let descent = 0;
  for (const [index, line] of rows.entries()) {
    const ascent = Math.max(...line.atoms.map((atom) => atom.box.ascent));
    if (index === 0) firstLineAscent = ascent;
    else {
      baseline += Math.max(
        options.fontSize * 1.25,
        descent + options.fontSize * 0.2 + ascent,
      );
    }
    descent = Math.max(...line.atoms.map((atom) => atom.box.descent));
    const anchor = operators[(line.alignAt ?? 0) - 1];
    let x =
      index === 0
        ? 0
        : (anchor ?? (settings.wrapRight ? right - line.width : indent));
    for (const atom of line.atoms) {
      ops.push(...place(atom.box, x, baseline));
      x += atom.box.width;
    }
    width = Math.max(width, x);
  }
  const height = firstLineAscent + baseline + descent;
  return { ...box(width, height, firstLineAscent, ops), multiline: true };
}
