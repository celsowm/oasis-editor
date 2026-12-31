import type { EditorMathExpression, EditorMathNode } from "@/core/model.js";

const text = (value: string): EditorMathNode => ({ kind: "text", value });

function readGroup(
  input: string,
  start: number,
): { value: string; next: number } {
  if (input[start] !== "{")
    return { value: input[start] ?? "", next: start + 1 };
  let depth = 0;
  for (let index = start; index < input.length; index += 1) {
    if (input[index] === "{") depth += 1;
    if (input[index] === "}") depth -= 1;
    if (depth === 0)
      return { value: input.slice(start + 1, index), next: index + 1 };
  }
  return { value: input.slice(start + 1), next: input.length };
}

function readDelimited(
  input: string,
  start: number,
  open: string,
  close: string,
): { value: string; next: number } {
  if (input[start] !== open)
    return { value: input[start] ?? "", next: start + 1 };
  let depth = 0;
  for (let index = start; index < input.length; index += 1) {
    if (input[index] === open) depth += 1;
    if (input[index] === close) depth -= 1;
    if (depth === 0)
      return { value: input.slice(start + 1, index), next: index + 1 };
  }
  return { value: input.slice(start + 1), next: input.length };
}

export function parseLinearMath(linear: string): EditorMathExpression {
  const source = linear.trim();
  const nodes: EditorMathNode[] = [];
  let index = 0;
  while (index < source.length) {
    if (source.startsWith("\\frac", index)) {
      const numerator = readGroup(source, index + 5);
      const denominator = readGroup(source, numerator.next);
      nodes.push({
        kind: "fraction",
        numerator: parseLinearMath(numerator.value).children,
        denominator: parseLinearMath(denominator.value).children,
      });
      index = denominator.next;
      continue;
    }
    if (source.startsWith("\\sqrt", index)) {
      const radicand = readGroup(source, index + 5);
      nodes.push({
        kind: "radical",
        radicand: parseLinearMath(radicand.value).children,
      });
      index = radicand.next;
      continue;
    }
    if (
      source.startsWith("\\overline", index) ||
      source.startsWith("\\bar", index)
    ) {
      const length = source.startsWith("\\overline", index) ? 9 : 4;
      const group = readGroup(source, index + length);
      nodes.push({
        kind: "bar",
        children: parseLinearMath(group.value).children,
        position: "top",
      });
      index = group.next;
      continue;
    }
    if (source.startsWith("\\underline", index)) {
      const group = readGroup(source, index + 10);
      nodes.push({
        kind: "bar",
        children: parseLinearMath(group.value).children,
        position: "bottom",
      });
      index = group.next;
      continue;
    }
    if (source.startsWith("\\matrix", index)) {
      const group = readGroup(source, index + 7);
      nodes.push({
        kind: "matrix",
        rows: group.value
          .split(" \\ ")
          .map((row) =>
            row.split(" & ").map((cell) => parseLinearMath(cell).children),
          ),
      });
      index = group.next;
      continue;
    }
    if (source.startsWith("█(", index)) {
      const group = readDelimited(source, index + 1, "(", ")");
      const rawRows = group.value.split("@");
      const rows: EditorMathNode[][] = [];
      const columnStarts: number[][] = [];
      let numbered = false;
      rawRows.forEach((rawRow, rowIndex) => {
        const isLast = rowIndex === rawRows.length - 1;
        const trimmed = rawRow.trimEnd();
        const row =
          isLast && trimmed.endsWith("#") ? trimmed.slice(0, -1) : rawRow;
        if (isLast && row !== rawRow) numbered = true;
        const segments = row.split("&");
        const flat: EditorMathNode[] = [];
        const starts: number[] = [];
        segments.forEach((segment, segmentIndex) => {
          if (segmentIndex > 0) starts.push(flat.length);
          flat.push(...parseLinearMath(segment).children);
        });
        rows.push(flat);
        columnStarts.push(starts);
      });
      nodes.push({ kind: "equationArray", rows, columnStarts, numbered });
      index = group.next;
      continue;
    }
    const character = source[index]!;
    if (character === "^" || character === "_") {
      const group = readGroup(source, index + 1);
      const previous = nodes.pop() ?? text("");
      const script: Extract<EditorMathNode, { kind: "script" }> =
        previous.kind === "script"
          ? previous
          : { kind: "script", base: [previous] };
      const next = parseLinearMath(group.value).children;
      if (script.kind === "script") {
        if (character === "^") script.superscript = next;
        else script.subscript = next;
      }
      nodes.push(script);
      index = group.next;
      continue;
    }
    if (character === "▒") {
      const previous = nodes.pop();
      const group = readGroup(source, index + 1);
      const base = group.value ? parseLinearMath(group.value).children : [];
      if (previous?.kind === "script") {
        nodes.push({
          kind: "script",
          base,
          ...(previous.subscript ? { preSubscript: previous.subscript } : {}),
          ...(previous.superscript
            ? { preSuperscript: previous.superscript }
            : {}),
        });
      } else {
        nodes.push(...base);
      }
      index = group.next;
      continue;
    }
    nodes.push(text(character));
    index += 1;
  }
  return { version: 1, children: nodes };
}

export function serializeLinearMathNodes(nodes: EditorMathNode[]): string {
  return nodes
    .map((node): string => {
      switch (node.kind) {
        case "text":
          return node.value;
        case "fraction":
          return `\\frac{${serializeLinearMathNodes(node.numerator)}}{${serializeLinearMathNodes(node.denominator)}}`;
        case "radical":
          return `\\sqrt{${serializeLinearMathNodes(node.radicand)}}`;
        case "script": {
          const pre = `${node.preSubscript ? `_${serializeLinearMathNodes(node.preSubscript)}` : ""}${node.preSuperscript ? `^${serializeLinearMathNodes(node.preSuperscript)}` : ""}`;
          const post = `${node.subscript ? `_{${serializeLinearMathNodes(node.subscript)}}` : ""}${node.superscript ? `^{${serializeLinearMathNodes(node.superscript)}}` : ""}`;
          return pre
            ? `${pre}▒{${serializeLinearMathNodes(node.base)}}${post}`
            : `${serializeLinearMathNodes(node.base)}${post}`;
        }
        case "delimiter":
          return `${node.begin ?? "("}${node.children.map(serializeLinearMathNodes).join(node.separator ?? ",")}${node.end ?? ")"}`;
        case "accent":
          return `${node.accent}{${serializeLinearMathNodes(node.children)}}`;
        case "nary":
          return `${node.operator}${node.subscript ? `_{${serializeLinearMathNodes(node.subscript)}}` : ""}${node.superscript ? `^{${serializeLinearMathNodes(node.superscript)}}` : ""}${serializeLinearMathNodes(node.children)}`;
        case "limit":
          return `${serializeLinearMathNodes(node.base)}_{${serializeLinearMathNodes(node.limit)}}`;
        case "matrix":
          return `\\matrix{${node.rows.map((row) => row.map(serializeLinearMathNodes).join(" & ")).join(" \\ ")}}`;
        case "equationArray":
          return `█(${node.rows
            .map((row, rowIndex): string => {
              const starts = node.columnStarts?.[rowIndex] ?? [];
              const parts: string[] = [];
              row.forEach((child, index): void => {
                if (starts.includes(index)) parts.push("&");
                parts.push(serializeLinearMathNodes([child]));
              });
              if (node.numbered && rowIndex === node.rows.length - 1) {
                parts.push("#");
              }
              return parts.join("");
            })
            .join("@")})`;
        case "bar":
          return node.position === "bottom"
            ? `\\underline{${serializeLinearMathNodes(node.children)}}`
            : `\\bar{${serializeLinearMathNodes(node.children)}}`;
        case "function":
          return `${serializeLinearMathNodes(node.name)}(${serializeLinearMathNodes(node.argument)})`;
        case "box":
        case "group":
          return serializeLinearMathNodes(node.children);
        case "raw":
          return node.fallbackText ?? "";
      }
    })
    .join("");
}

export function serializeLinearMath(expression: EditorMathExpression): string {
  return serializeLinearMathNodes(expression.children);
}
