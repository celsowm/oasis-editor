import { describe, expect, it } from "vitest";
import { applyProofingCorrection } from "@/core/proofing/index.js";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import { toggleTrackChanges } from "@/core/commands/history.js";
import {
  getParagraphById,
  getParagraphText,
  getParagraphs,
  type EditorParagraphNode,
  type EditorState,
} from "@/core/model.js";

function buildState(blocks: EditorParagraphNode[]): EditorState {
  return createEditorStateFromDocument(createEditorDocument(blocks));
}

function onlyParagraph(state: EditorState): EditorParagraphNode {
  return getParagraphs(state)[0]!;
}

function correct(state: EditorState, overrides: Partial<Parameters<typeof applyProofingCorrection>[1]> = {}) {
  const paragraph = onlyParagraph(state);
  const text = getParagraphText(paragraph);
  return applyProofingCorrection(state, {
    paragraphKey: paragraph.id,
    start: 0,
    end: 4,
    replacement: "novo",
    expectedText: text,
    ...overrides,
  });
}

describe("applyProofingCorrection", () => {
  it("replaces the issue range in one state transition", () => {
    const state = buildState([
      createEditorParagraphFromRuns([{ text: "O autor apresentou a contestaçao." }]),
    ]);
    const paragraph = onlyParagraph(state);
    const text = getParagraphText(paragraph);
    const start = text.indexOf("contestaçao");
    const result = applyProofingCorrection(state, {
      paragraphKey: paragraph.id,
      start,
      end: start + "contestaçao".length,
      replacement: "contestação",
      expectedText: text,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.text).toBe("O autor apresentou a contestação.");
    const edited = getParagraphById(result.value.state.document, paragraph.id);
    expect(getParagraphText(edited!)).toBe("O autor apresentou a contestação.");
    // The original state is untouched (immutable transition for history).
    expect(getParagraphText(onlyParagraph(state))).toBe(text);
  });

  it("preserves the formatting of the run being corrected", () => {
    const state = buildState([
      createEditorParagraphFromRuns([
        { text: "O autor " },
        { text: "apresentou", styles: { bold: true } },
        { text: " a contestaçao." },
      ]),
    ]);
    const paragraph = onlyParagraph(state);
    const text = getParagraphText(paragraph);
    const start = text.indexOf("apresentou");
    const result = applyProofingCorrection(state, {
      paragraphKey: paragraph.id,
      start,
      end: start + "apresentou".length,
      replacement: "apresentará",
      expectedText: text,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.text).toBe("O autor apresentará a contestaçao.");
    const edited = getParagraphById(result.value.state.document, paragraph.id)!;
    expect(
      edited.runs.some((run) => run.text === "apresentará" && run.styles?.bold === true),
    ).toBe(true);
  });

  it("deletes the range when the replacement is empty", () => {
    const state = buildState([
      createEditorParagraphFromRuns([{ text: "Ele ele apresentou o pedido." }]),
    ]);
    const paragraph = onlyParagraph(state);
    const text = getParagraphText(paragraph);
    const result = applyProofingCorrection(state, {
      paragraphKey: paragraph.id,
      start: 4,
      end: 8, // the repeated "ele "
      replacement: "",
      expectedText: text,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.text).toBe("Ele apresentou o pedido.");
  });

  it("refuses when the paragraph changed since the check (stale_text)", () => {
    const state = buildState([createEditorParagraphFromRuns([{ text: "texto atual" }])]);
    const result = correct(state, { expectedText: "texto antigo" });
    expect(result).toMatchObject({ ok: false, error: { code: "stale_text" } });
    // Nothing changed.
    expect(getParagraphText(onlyParagraph(state))).toBe("texto atual");
  });

  it("refuses missing paragraphs", () => {
    const state = buildState([createEditorParagraphFromRuns([{ text: "texto" }])]);
    const result = correct(state, { paragraphKey: "ghost" });
    expect(result).toMatchObject({ ok: false, error: { code: "paragraph_not_found" } });
  });

  it("refuses invalid ranges, including surrogate splits", () => {
    const state = buildState([createEditorParagraphFromRuns([{ text: "a😀b texto" }])]);
    // Out of bounds.
    expect(correct(state, { start: 0, end: 999 })).toMatchObject({
      ok: false, error: { code: "invalid_range" },
    });
    // Reversed/empty.
    expect(correct(state, { start: 4, end: 4 })).toMatchObject({
      ok: false, error: { code: "invalid_range" },
    });
    // Between the two halves of the emoji's surrogate pair.
    expect(correct(state, { start: 1, end: 2 })).toMatchObject({
      ok: false, error: { code: "invalid_range" },
    });
    // The full emoji is a valid range.
    const valid = correct(state, { start: 1, end: 3, replacement: "x" });
    expect(valid.ok).toBe(true);
  });

  it("refuses replacements containing lone surrogates", () => {
    const state = buildState([createEditorParagraphFromRuns([{ text: "texto" }])]);
    expect(correct(state, { replacement: "\uD800" })).toMatchObject({
      ok: false, error: { code: "invalid_replacement" },
    });
  });

  it("surfaces the editor's document-lock refusal as protected_range", () => {
    const base = buildState([createEditorParagraphFromRuns([{ text: "texto" }])]);
    const state: EditorState = {
      ...base,
      document: {
        ...base.document,
        settings: {
          documentProtection: { edit: "readOnly", enforcement: true, sourceXml: "" },
        },
      },
    };
    const result = correct(state);
    expect(result).toMatchObject({ ok: false, error: { code: "protected_range" } });
    expect(getParagraphText(onlyParagraph(state))).toBe("texto");
  });

  it("honors tracked changes: insert/delete revisions instead of physical removal", () => {
    const base = buildState([
      createEditorParagraphFromRuns([{ text: "O autor apresentou a contestaçao." }]),
    ]);
    const state = toggleTrackChanges(base);
    const paragraph = onlyParagraph(state);
    const text = getParagraphText(paragraph);
    const start = text.indexOf("contestaçao");
    const result = applyProofingCorrection(state, {
      paragraphKey: paragraph.id,
      start,
      end: start + "contestaçao".length,
      replacement: "contestação",
      expectedText: text,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const edited = getParagraphById(result.value.state.document, paragraph.id)!;
    expect(
      edited.runs.some((run) => run.revision?.type === "insert" && run.text === "contestação"),
    ).toBe(true);
    expect(
      edited.runs.some(
        (run) => run.revision?.type === "delete" && run.text.includes("contestaçao"),
      ),
    ).toBe(true);
  });
});
