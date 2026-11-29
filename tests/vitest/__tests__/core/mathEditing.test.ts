import { describe, expect, it } from "vitest";
import type { EditorMathExpression } from "@/core/model.js";
import {
  MATH_TEMPLATES,
  copyRange,
  createMathEditHistory,
  cursorFromLinearOffset,
  deleteRange,
  findTemplate,
  flattenMathNodes,
  historyCommit,
  historyRedo,
  historyUndo,
  insertTemplate,
  insertText,
  linearOffsetFromCursor,
  mathAccessibleText,
  moveCursor,
  pasteClipboard,
} from "@/core/math/mathEditing.js";

const expression = (
  children: EditorMathExpression["children"],
): EditorMathExpression => ({ version: 1, children });

const text = (value: string) => ({ kind: "text" as const, value });

describe("structured math editing", () => {
  it("describes constructs in accessible language", () => {
    expect(
      mathAccessibleText(
        expression([
          {
            kind: "fraction",
            numerator: [text("a")],
            denominator: [text("b")],
          },
          {
            kind: "nary",
            operator: "∑",
            subscript: [text("i=1")],
            superscript: [text("n")],
            children: [text("i")],
          },
        ]),
      ),
    ).toBe("fraction a over b sum from i=1 to n of i");
  });

  it("flattens nested text and structure slots with stable paths", () => {
    const flat = flattenMathNodes(
      expression([
        {
          kind: "fraction",
          numerator: [text("a")],
          denominator: [text("b")],
        },
      ]).children,
    );
    expect(flat.map((slot) => slot.kind)).toEqual([
      "structure",
      "text",
      "text",
    ]);
    expect(flat[1]!.path).toEqual([0, "numerator", 0]);
    expect(flat[2]!.path).toEqual([0, "denominator", 0]);
  });

  it("round-trips a linear caret through text slots", () => {
    const expr = expression([text("ab"), text("cd")]);
    const cursor = cursorFromLinearOffset(expr, 3);
    expect(cursor).toEqual({ slot: 1, offset: 1 });
    expect(linearOffsetFromCursor(expr, cursor)).toBe(3);
  });

  it("moves across characters and slots", () => {
    const expr = expression([text("a"), text("bc")]);
    expect(moveCursor(expr, { slot: 0, offset: 1 }, "right")).toEqual({
      slot: 1,
      offset: 0,
    });
    expect(moveCursor(expr, { slot: 1, offset: 0 }, "left")).toEqual({
      slot: 0,
      offset: 1,
    });
    expect(moveCursor(expr, { slot: 0, offset: 0 }, "down")).toEqual({
      slot: 1,
      offset: 0,
    });
    expect(moveCursor(expr, { slot: 1, offset: 2 }, "up")).toEqual({
      slot: 0,
      offset: 1,
    });
  });

  it("inserts typed text at an offset without losing neighbours", () => {
    const result = insertText(expression([text("ac")]), { slot: 0, offset: 1 }, "b");
    expect(result.expression.children.map((node) => node.kind)).toEqual([
      "text",
      "text",
      "text",
    ]);
    expect(
      result.expression.children.map((node) =>
        node.kind === "text" ? node.value : "",
      ),
    ).toEqual(["a", "b", "c"]);
  });

  it("inserts a structured template at the caret", () => {
    const template = findTemplate("fraction")!;
    const result = insertTemplate(expression([text("x")]), { slot: 0, offset: 1 }, template);
    expect(result.expression.children.map((node) => node.kind)).toEqual([
      "text",
      "fraction",
    ]);
    expect(flattenMathNodes(result.expression.children)[1]!.label).toBe(
      "fraction a over b",
    );
  });

  it("inserts a template inside a nested numerator", () => {
    const nested = expression([
      { kind: "fraction", numerator: [text("a")], denominator: [text("b")] },
    ]);
    const numeratorSlot = flattenMathNodes(nested.children)[1]!;
    const result = insertTemplate(
      nested,
      { slot: 1, offset: 1 },
      findTemplate("radical")!,
    );
    expect(result.expression.children[0]).toMatchObject({
      kind: "fraction",
      numerator: [{ kind: "text", value: "a" }, { kind: "radical" }],
    });
    expect(numeratorSlot.path).toEqual([0, "numerator", 0]);
  });

  it("copies and pastes math as structured nodes, linear and plain text", () => {
    const expr = expression([
      {
        kind: "fraction",
        numerator: [text("a")],
        denominator: [text("b")],
      },
      text("c"),
    ]);
    const clipboard = copyRange(expr, {
      from: { slot: 0, offset: 0 },
      to: { slot: 0, offset: 0 },
    });
    expect(clipboard.linear).toBe("\\frac{a}{b}");
    expect(clipboard.plain).toBe("fraction a over b");
    const pasted = pasteClipboard(expression([text("z")]), { slot: 0, offset: 1 }, clipboard);
    expect(pasted.expression.children.map((node) => node.kind)).toEqual([
      "text",
      "fraction",
    ]);
    expect(pasted.expression.children[0]).toMatchObject({ kind: "text", value: "z" });
  });

  it("deletes text inside a slot and whole structures across slots", () => {
    const within = deleteRange(expression([text("abc")]), {
      from: { slot: 0, offset: 1 },
      to: { slot: 0, offset: 2 },
    });
    expect(within.expression.children).toEqual([{ kind: "text", value: "ac" }]);

    const across = deleteRange(expression([text("a"), text("b"), text("c")]), {
      from: { slot: 0, offset: 1 },
      to: { slot: 2, offset: 1 },
    });
    expect(across.expression.children).toEqual([{ kind: "text", value: "a" }]);
  });

  it("provides a complete set of insertion templates", () => {
    expect(MATH_TEMPLATES.length).toBeGreaterThanOrEqual(10);
    for (const template of MATH_TEMPLATES) {
      expect(template.create().kind).toBeTruthy();
    }
  });

  it("tracks undo and redo of expression commits", () => {
    const first = expression([text("a")]);
    const second = expression([text("b")]);
    const history = historyCommit(createMathEditHistory(first), second);
    expect(historyUndo(history).present).toEqual(first);
    expect(historyRedo(historyUndo(history)).present).toEqual(second);
  });
});
