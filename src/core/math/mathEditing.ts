/**
 * Structured editing primitives for an `EditorMathExpression`.
 *
 * A path is a sequence of array indices and object keys starting at the
 * expression's root `children` array: `[0, "numerator", 1]` is the second node
 * of the first fraction's numerator.  Cursor and selection are expressed over
 * a flattened slot list so keyboard movement, templates, clipboard and an
 * accessible reading all share the same coordinates.
 */
import type { EditorMathExpression, EditorMathNode } from "@/core/model.js";
import { serializeLinearMath } from "./linear.js";

export type MathPath = readonly (number | string)[];

export interface MathCursor {
  /** Index into the flattened slot list. `slots.length` is the end sentinel. */
  slot: number;
  /** Character offset inside a text slot. */
  offset: number;
}

export interface MathRange {
  from: MathCursor;
  to: MathCursor;
}

export interface MathSlot {
  path: MathPath;
  parentPath: MathPath;
  index: number;
  kind: "text" | "structure";
  text: string;
  label: string;
}

export interface MathTemplate {
  id: string;
  label: string;
  create: () => EditorMathNode;
}

export interface MathClipboard {
  nodes: EditorMathNode[];
  linear: string;
  plain: string;
  /** The UI fills this with OMML via the exporter when the platform allows. */
  omml?: string;
}

export interface MathEditResult {
  expression: EditorMathExpression;
  cursor: MathCursor;
}

function valueAt(root: unknown, path: MathPath): unknown {
  let current = root;
  for (const step of path) {
    if (typeof step === "number") {
      current = Array.isArray(current) ? current[step] : undefined;
    } else {
      current =
        current && typeof current === "object"
          ? (current as Record<string, unknown>)[step]
          : undefined;
    }
    if (current === undefined) return undefined;
  }
  return current;
}

function updateAt(
  root: unknown,
  path: MathPath,
  updater: (value: unknown) => unknown,
): unknown {
  if (path.length === 0) return updater(root);
  const [step, ...rest] = path as [number | string, ...(number | string)[]];
  if (typeof step === "number") {
    if (!Array.isArray(root)) return root;
    const next = [...root];
    const existing = next[step];
    if (existing === undefined) return root;
    next[step] = updateAt(existing, rest, updater);
    return next;
  }
  if (!root || typeof root !== "object") return root;
  const object = root as Record<string, unknown>;
  if (!(step in object)) return object;
  return { ...object, [step]: updateAt(object[step], rest, updater) };
}

function nodeAt(
  expression: EditorMathExpression,
  path: MathPath,
): EditorMathNode | undefined {
  const value = valueAt(expression.children, path);
  return value && typeof value === "object" && "kind" in value
    ? (value as EditorMathNode)
    : undefined;
}

function childLists(
  node: EditorMathNode,
): { suffix: MathPath; nodes: EditorMathNode[] }[] {
  switch (node.kind) {
    case "text":
    case "raw":
      return [];
    case "fraction":
      return [
        { suffix: ["numerator"], nodes: node.numerator },
        { suffix: ["denominator"], nodes: node.denominator },
      ];
    case "radical":
      return [
        ...(node.degree
          ? [{ suffix: ["degree"] as MathPath, nodes: node.degree }]
          : []),
        { suffix: ["radicand"], nodes: node.radicand },
      ];
    case "script":
      return [
        ...(node.preSubscript
          ? [{ suffix: ["preSubscript"] as MathPath, nodes: node.preSubscript }]
          : []),
        ...(node.preSuperscript
          ? [
              {
                suffix: ["preSuperscript"] as MathPath,
                nodes: node.preSuperscript,
              },
            ]
          : []),
        { suffix: ["base"], nodes: node.base },
        ...(node.subscript
          ? [{ suffix: ["subscript"] as MathPath, nodes: node.subscript }]
          : []),
        ...(node.superscript
          ? [{ suffix: ["superscript"] as MathPath, nodes: node.superscript }]
          : []),
      ];
    case "delimiter":
      return node.children.map((part, index) => ({
        suffix: ["children", index] as MathPath,
        nodes: part,
      }));
    case "accent":
    case "bar":
    case "box":
    case "group":
      return [{ suffix: ["children"], nodes: node.children }];
    case "function":
      return [
        { suffix: ["name"], nodes: node.name },
        { suffix: ["argument"], nodes: node.argument },
      ];
    case "nary":
      return [
        ...(node.subscript
          ? [{ suffix: ["subscript"] as MathPath, nodes: node.subscript }]
          : []),
        ...(node.superscript
          ? [{ suffix: ["superscript"] as MathPath, nodes: node.superscript }]
          : []),
        { suffix: ["children"], nodes: node.children },
      ];
    case "limit":
      return [
        { suffix: ["base"], nodes: node.base },
        { suffix: ["limit"], nodes: node.limit },
      ];
    case "matrix":
      return node.rows.flatMap((row, rowIndex) =>
        row.map((cell, columnIndex) => ({
          suffix: ["rows", rowIndex, columnIndex] as MathPath,
          nodes: cell,
        })),
      );
    case "equationArray":
      return node.rows.map((row, rowIndex) => ({
        suffix: ["rows", rowIndex] as MathPath,
        nodes: row,
      }));
  }
}

export function mathAccessibleLabel(node: EditorMathNode): string {
  switch (node.kind) {
    case "text":
      return node.value;
    case "raw":
      return node.fallbackText ?? "unknown math";
    case "fraction":
      return `fraction ${mathAccessibleText({ version: 1, children: node.numerator })} over ${mathAccessibleText({ version: 1, children: node.denominator })}`;
    case "radical":
      return node.degree
        ? `${mathAccessibleText({ version: 1, children: node.degree })}th root of ${mathAccessibleText({ version: 1, children: node.radicand })}`
        : `square root of ${mathAccessibleText({ version: 1, children: node.radicand })}`;
    case "script": {
      const base = mathAccessibleText({ version: 1, children: node.base });
      const pre = `${node.preSubscript ? `presubscript ${mathAccessibleText({ version: 1, children: node.preSubscript })} ` : ""}${node.preSuperscript ? `presuperscript ${mathAccessibleText({ version: 1, children: node.preSuperscript })} ` : ""}`;
      const post =
        `${node.subscript ? `subscript ${mathAccessibleText({ version: 1, children: node.subscript })} ` : ""}${node.superscript ? `superscript ${mathAccessibleText({ version: 1, children: node.superscript })}` : ""}`.trim();
      return `${pre}${base}${post ? ` ${post}` : ""}`.trim();
    }
    case "delimiter":
      return `${node.begin ?? "("} ${mathAccessibleText({ version: 1, children: node.children.flat() })} ${node.end ?? ")"}`;
    case "accent":
      return `${mathAccessibleText({ version: 1, children: node.children })} with accent ${node.accent}`;
    case "bar":
      return `${node.position === "bottom" ? "underbar" : "overline"} ${mathAccessibleText({ version: 1, children: node.children })}`;
    case "nary": {
      const name =
        node.operator === "∑"
          ? "sum"
          : node.operator === "∏"
            ? "product"
            : node.operator === "∫"
              ? "integral"
              : `operator ${node.operator}`;
      const limits = `${node.subscript ? ` from ${mathAccessibleText({ version: 1, children: node.subscript })}` : ""}${node.superscript ? ` to ${mathAccessibleText({ version: 1, children: node.superscript })}` : ""}`;
      return `${name}${limits} of ${mathAccessibleText({ version: 1, children: node.children })}`;
    }
    case "limit":
      return `${mathAccessibleText({ version: 1, children: node.base })} with ${node.operator === "upper" ? "upper" : "lower"} limit ${mathAccessibleText({ version: 1, children: node.limit })}`;
    case "matrix":
      return `matrix with ${node.rows.length} rows, ${mathAccessibleText({ version: 1, children: node.rows.flat().flat() })}`;
    case "equationArray":
      return `equation array with ${node.rows.length} rows, ${mathAccessibleText({ version: 1, children: node.rows.flat() })}`;
    case "box":
      return node.hidden
        ? "hidden space"
        : mathAccessibleText({ version: 1, children: node.children });
    case "function":
      return `function ${mathAccessibleText({ version: 1, children: node.name })} of ${mathAccessibleText({ version: 1, children: node.argument })}`;
    case "group":
      return mathAccessibleText({ version: 1, children: node.children });
  }
}

export function mathAccessibleText(expression: EditorMathExpression): string {
  return expression.children
    .map((node) => mathAccessibleLabel(node))
    .filter((part) => part.length > 0)
    .join(" ");
}

export function flattenMathNodes(
  nodes: readonly EditorMathNode[],
  prefix: MathPath = [],
): MathSlot[] {
  const slots: MathSlot[] = [];
  nodes.forEach((node, index) => {
    const path = [...prefix, index];
    if (node.kind === "text" || node.kind === "raw") {
      const text =
        node.kind === "text" ? node.value : (node.fallbackText ?? "");
      slots.push({
        path,
        parentPath: prefix,
        index,
        kind: "text",
        text,
        label: mathAccessibleLabel(node),
      });
      return;
    }
    slots.push({
      path,
      parentPath: prefix,
      index,
      kind: "structure",
      text: serializeLinearMath({ version: 1, children: [node] }),
      label: mathAccessibleLabel(node),
    });
    for (const child of childLists(node)) {
      slots.push(...flattenMathNodes(child.nodes, [...path, ...child.suffix]));
    }
  });
  return slots;
}

/**
 * Maps a linear-input caret to the nearest editable text slot.  Structure
 * slots are skipped: they are selected from the structure list instead, and
 * the linear grammar's braces/`\frac` tokens are not editable characters.
 */
export function cursorFromLinearOffset(
  expression: EditorMathExpression,
  offset: number,
): MathCursor {
  let remaining = Math.max(0, offset);
  const slots = flattenMathNodes(expression.children);
  for (let index = 0; index < slots.length; index += 1) {
    const slot = slots[index]!;
    if (slot.kind !== "text") continue;
    const length = slot.text.length;
    if (remaining <= length) return { slot: index, offset: remaining };
    remaining -= length;
  }
  return { slot: slots.length, offset: 0 };
}

export function linearOffsetFromCursor(
  expression: EditorMathExpression,
  cursor: MathCursor,
): number {
  const slots = flattenMathNodes(expression.children);
  let offset = 0;
  for (let index = 0; index < Math.min(cursor.slot, slots.length); index += 1) {
    const slot = slots[index]!;
    if (slot.kind === "text") offset += slot.text.length;
  }
  return offset + (slots[cursor.slot]?.kind === "text" ? cursor.offset : 0);
}

export function moveCursor(
  expression: EditorMathExpression,
  cursor: MathCursor,
  direction: "left" | "right" | "up" | "down",
): MathCursor {
  const slots = flattenMathNodes(expression.children);
  if (direction === "left" || direction === "right") {
    if (direction === "right") {
      const current = slots[cursor.slot];
      if (current && cursor.offset < current.text.length) {
        return { slot: cursor.slot, offset: cursor.offset + 1 };
      }
      return { slot: Math.min(slots.length, cursor.slot + 1), offset: 0 };
    }
    if (cursor.offset > 0) {
      return { slot: cursor.slot, offset: cursor.offset - 1 };
    }
    const previous = Math.max(0, cursor.slot - 1);
    return {
      slot: previous,
      offset: slots[previous]?.text.length ?? 0,
    };
  }
  const delta = direction === "up" ? -1 : 1;
  const next = Math.max(0, Math.min(slots.length, cursor.slot + delta));
  const slot = slots[next];
  return {
    slot: next,
    offset: slot ? Math.min(cursor.offset, slot.text.length) : 0,
  };
}

function spliceList(
  expression: EditorMathExpression,
  parentPath: MathPath,
  index: number,
  deleteCount: number,
  ...inserted: EditorMathNode[]
): EditorMathExpression {
  const next = updateAt(expression.children, parentPath, (value): unknown => {
    if (!Array.isArray(value)) return value;
    const result = [...(value as EditorMathNode[])];
    result.splice(index, deleteCount, ...inserted);
    return result;
  });
  return { ...expression, children: next as EditorMathNode[] };
}

function insertNodesAtCursor(
  expression: EditorMathExpression,
  cursor: MathCursor,
  nodes: readonly EditorMathNode[],
): MathEditResult {
  if (nodes.length === 0) return { expression, cursor };
  const slots = flattenMathNodes(expression.children);
  const slot = slots[cursor.slot];
  if (!slot) {
    const next = spliceList(
      expression,
      [],
      expression.children.length,
      0,
      ...nodes,
    );
    return {
      expression: next,
      cursor: { slot: slots.length, offset: 0 },
    };
  }
  if (slot.kind === "text") {
    const node = nodeAt(expression, slot.path);
    if (node?.kind === "text") {
      const before = node.value.slice(0, cursor.offset);
      const after = node.value.slice(cursor.offset);
      const parts: EditorMathNode[] = [];
      if (before) parts.push({ kind: "text", value: before });
      parts.push(...nodes);
      if (after) parts.push({ kind: "text", value: after });
      const next = spliceList(
        expression,
        slot.parentPath,
        slot.index,
        1,
        ...parts,
      );
      const insertedPath = [...slot.parentPath, slot.index + (before ? 1 : 0)];
      return {
        expression: next,
        cursor: cursorForPath(next, insertedPath),
      };
    }
  }
  const next = spliceList(expression, slot.parentPath, slot.index, 0, ...nodes);
  return {
    expression: next,
    cursor: cursorForPath(next, [...slot.parentPath, slot.index]),
  };
}

function cursorForPath(
  expression: EditorMathExpression,
  path: MathPath,
): MathCursor {
  const slots = flattenMathNodes(expression.children);
  const index = slots.findIndex(
    (slot) =>
      slot.path.length === path.length &&
      slot.path.every((part, at) => part === path[at]),
  );
  return index < 0
    ? { slot: slots.length, offset: 0 }
    : { slot: index, offset: 0 };
}

export function insertText(
  expression: EditorMathExpression,
  cursor: MathCursor,
  text: string,
): MathEditResult {
  return insertNodesAtCursor(expression, cursor, [
    { kind: "text", value: text },
  ]);
}

export function insertTemplate(
  expression: EditorMathExpression,
  cursor: MathCursor,
  template: MathTemplate,
): MathEditResult {
  return insertNodesAtCursor(expression, cursor, [template.create()]);
}

export function normalizedRange(range: MathRange): MathRange {
  const first =
    range.from.slot < range.to.slot ||
    (range.from.slot === range.to.slot && range.from.offset <= range.to.offset);
  return first ? range : { from: range.to, to: range.from };
}

export function copyRange(
  expression: EditorMathExpression,
  range: MathRange,
): MathClipboard {
  const slots = flattenMathNodes(expression.children);
  const { from, to } = normalizedRange(range);
  const nodes: EditorMathNode[] = [];
  for (
    let index = from.slot;
    index <= to.slot && index < slots.length;
    index += 1
  ) {
    const slot = slots[index]!;
    const node = nodeAt(expression, slot.path);
    if (!node) continue;
    if (slot.kind === "text" && index === from.slot && index === to.slot) {
      nodes.push({
        kind: "text",
        value:
          node.kind === "text" || node.kind === "raw"
            ? slot.text.slice(from.offset, to.offset)
            : slot.text,
      });
      continue;
    }
    let selected = node;
    if (slot.kind === "text" && index === from.slot) {
      const value = slot.text.slice(from.offset);
      selected = { kind: "text", value };
    } else if (slot.kind === "text" && index === to.slot) {
      const value = slot.text.slice(0, to.offset);
      selected = { kind: "text", value };
    }
    nodes.push(selected);
  }
  const selected: EditorMathExpression = { version: 1, children: nodes };
  return {
    nodes,
    linear: serializeLinearMath(selected),
    plain: mathAccessibleText(selected),
  };
}

export function pasteClipboard(
  expression: EditorMathExpression,
  cursor: MathCursor,
  clipboard: MathClipboard,
): MathEditResult {
  return insertNodesAtCursor(expression, cursor, clipboard.nodes);
}

export function deleteRange(
  expression: EditorMathExpression,
  range: MathRange,
): MathEditResult {
  const slots = flattenMathNodes(expression.children);
  const { from, to } = normalizedRange(range);
  let next = expression;
  for (
    let index = Math.min(to.slot, slots.length - 1);
    index >= from.slot;
    index -= 1
  ) {
    const slot = slots[index]!;
    const node = nodeAt(next, slot.path);
    if (!node) continue;
    if (slot.kind === "text" && index === from.slot && index === to.slot) {
      const value =
        slot.text.slice(0, from.offset) + slot.text.slice(to.offset);
      next = value
        ? replaceNode(next, slot.path, { kind: "text", value })
        : removeNode(next, slot.path);
      continue;
    }
    if (slot.kind === "text" && index === from.slot) {
      const value = slot.text.slice(0, from.offset);
      next = value
        ? replaceNode(next, slot.path, { kind: "text", value })
        : removeNode(next, slot.path);
      continue;
    }
    if (slot.kind === "text" && index === to.slot) {
      const value = slot.text.slice(to.offset);
      next = value
        ? replaceNode(next, slot.path, { kind: "text", value })
        : removeNode(next, slot.path);
      continue;
    }
    next = removeNode(next, slot.path);
  }
  return { expression: next, cursor: { slot: from.slot, offset: from.offset } };
}

function replaceNode(
  expression: EditorMathExpression,
  path: MathPath,
  replacement: EditorMathNode,
): EditorMathExpression {
  const children = updateAt(expression.children, path, () => replacement);
  return { ...expression, children: children as EditorMathNode[] };
}

function removeNode(
  expression: EditorMathExpression,
  path: MathPath,
): EditorMathExpression {
  if (path.length === 0) return expression;
  const index = path[path.length - 1]!;
  const parentPath = path.slice(0, -1);
  if (typeof index !== "number") return expression;
  return spliceList(expression, parentPath, index, 1);
}

export const MATH_TEMPLATES: readonly MathTemplate[] = [
  {
    id: "fraction",
    label: "a/b",
    create: () => ({
      kind: "fraction",
      numerator: [{ kind: "text", value: "a" }],
      denominator: [{ kind: "text", value: "b" }],
    }),
  },
  {
    id: "radical",
    label: "√x",
    create: () => ({
      kind: "radical",
      radicand: [{ kind: "text", value: "x" }],
    }),
  },
  {
    id: "superscript",
    label: "x²",
    create: () => ({
      kind: "script",
      base: [{ kind: "text", value: "x" }],
      superscript: [{ kind: "text", value: "2" }],
    }),
  },
  {
    id: "subscript",
    label: "xᵢ",
    create: () => ({
      kind: "script",
      base: [{ kind: "text", value: "x" }],
      subscript: [{ kind: "text", value: "i" }],
    }),
  },
  {
    id: "sum",
    label: "∑",
    create: () => ({
      kind: "nary",
      operator: "∑",
      subscript: [{ kind: "text", value: "i=1" }],
      superscript: [{ kind: "text", value: "n" }],
      children: [{ kind: "text", value: "i" }],
    }),
  },
  {
    id: "integral",
    label: "∫",
    create: () => ({
      kind: "nary",
      operator: "∫",
      limitLocation: "subSup",
      subscript: [{ kind: "text", value: "0" }],
      superscript: [{ kind: "text", value: "1" }],
      children: [{ kind: "text", value: "f" }],
    }),
  },
  {
    id: "delimiter",
    label: "( )",
    create: () => ({
      kind: "delimiter",
      begin: "(",
      end: ")",
      children: [[{ kind: "text", value: "x" }]],
    }),
  },
  {
    id: "matrix",
    label: "2×2",
    create: () => ({
      kind: "matrix",
      rows: [
        [[{ kind: "text", value: "a" }], [{ kind: "text", value: "b" }]],
        [[{ kind: "text", value: "c" }], [{ kind: "text", value: "d" }]],
      ],
    }),
  },
  {
    id: "equationArray",
    label: "eqArr",
    create: () => ({
      kind: "equationArray",
      alignment: "left",
      rows: [[{ kind: "text", value: "a" }], [{ kind: "text", value: "b" }]],
    }),
  },
  {
    id: "bar",
    label: "x̄",
    create: () => ({
      kind: "bar",
      children: [{ kind: "text", value: "x" }],
      position: "top",
    }),
  },
  {
    id: "accent",
    label: "x̂",
    create: () => ({
      kind: "accent",
      accent: "^",
      children: [{ kind: "text", value: "x" }],
    }),
  },
  {
    id: "box",
    label: "□",
    create: () => ({
      kind: "box",
      children: [{ kind: "text", value: "x" }],
      border: true,
    }),
  },
];

export function findTemplate(id: string): MathTemplate | undefined {
  return MATH_TEMPLATES.find((template) => template.id === id);
}

export interface MathEditHistory {
  past: readonly EditorMathExpression[];
  present: EditorMathExpression;
  future: readonly EditorMathExpression[];
}

export function createMathEditHistory(
  initial: EditorMathExpression,
): MathEditHistory {
  return { past: [], present: initial, future: [] };
}

export function historyCommit(
  history: MathEditHistory,
  next: EditorMathExpression,
): MathEditHistory {
  if (next === history.present) return history;
  return {
    past: [...history.past, history.present].slice(-64),
    present: next,
    future: [],
  };
}

export function historyUndo(history: MathEditHistory): MathEditHistory {
  const previous = history.past[history.past.length - 1];
  if (!previous) return history;
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
  };
}

export function historyRedo(history: MathEditHistory): MathEditHistory {
  const next = history.future[0];
  if (!next) return history;
  return {
    past: [...history.past, history.present],
    present: next,
    future: history.future.slice(1),
  };
}
