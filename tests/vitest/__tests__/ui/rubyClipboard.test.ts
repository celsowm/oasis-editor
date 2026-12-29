import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorStateFromDocument,
  createEditorParagraphFromRuns,
} from "@/core/editorState.js";
import {
  paragraphOffsetToPosition,
  getDocumentParagraphs,
} from "@/core/model.js";
import {
  insertClipboardParagraphsAtSelection,
  serializeEditorSelectionToHtml,
} from "@/core/commands/clipboard.js";
import { parseEditorClipboardHtmlWithDom } from "@/app/clipboard/htmlClipboardParser.js";
import { getSelectedText } from "@/core/commands/selection.js";
import { selectionContainsOpaqueObject } from "@/core/commands/clipboard.js";

describe("ruby clipboard", () => {
  it("round trips independent styled spans and preserves explicit false values", () => {
    const paragraph = createEditorParagraphFromRuns([
      {
        text: "漢字",
        styles: { bold: false },
        ruby: {
          ruby: "かじ",
          align: "center",
          size: 6,
          raise: 10,
          baseSize: 12,
          styles: { italic: true },
          baseRuns: [
            { text: "漢", styles: { bold: true } },
            { text: "字", styles: { bold: false, italic: true } },
          ],
          readingRuns: [
            { text: "か", styles: { bold: true } },
            { text: "じ", styles: { bold: false, italic: true } },
          ],
        },
      },
    ]);
    const state = createEditorStateFromDocument(
      createEditorDocument([paragraph]),
    );
    state.selection = {
      anchor: paragraphOffsetToPosition(paragraph, 0),
      focus: paragraphOffsetToPosition(paragraph, 2),
    };
    expect(selectionContainsOpaqueObject(state)).toBe(false);
    const html = serializeEditorSelectionToHtml(state);
    const parsed = parseEditorClipboardHtmlWithDom(html);
    const data = parsed[0]!.runs[0]!.ruby!;
    expect(parsed[0]!.runs[0]!.styles).toEqual({ bold: false });
    expect(data.styles).toEqual({ italic: true });
    expect(data.baseRuns).toEqual([
      { text: "漢", styles: { bold: true } },
      { text: "字", styles: { bold: false, italic: true } },
    ]);
    expect(data.readingRuns).toEqual([
      { text: "か", styles: { bold: true } },
      { text: "じ", styles: { bold: false, italic: true } },
    ]);
    const target = createEditorParagraphFromRuns([{ text: "" }]);
    const pasted = insertClipboardParagraphsAtSelection(
      createEditorStateFromDocument(createEditorDocument([target])),
      parsed,
    );
    const run = getDocumentParagraphs(pasted.document)[0]!.runs[0]!;
    if (run.kind !== "ruby") throw new Error("Expected ruby");
    expect(run.ruby.baseRuns).toEqual(data.baseRuns);
    expect(run.ruby.baseRuns).not.toBe(data.baseRuns);
    expect(run.ruby.baseRuns![0]).not.toBe(data.baseRuns![0]);
  });

  it("refuses copying spans with properties outside the safe clipboard format", () => {
    const paragraph = createEditorParagraphFromRuns([
      {
        text: "漢",
        ruby: {
          ruby: "かん",
          align: "center",
          size: 6,
          raise: 10,
          baseSize: 12,
          baseRuns: [{ text: "漢", styles: { link: "https://example.com" } }],
        },
      },
    ]);
    const state = createEditorStateFromDocument(
      createEditorDocument([paragraph]),
    );
    state.selection = {
      anchor: paragraphOffsetToPosition(paragraph, 0),
      focus: paragraphOffsetToPosition(paragraph, 1),
    };
    expect(selectionContainsOpaqueObject(state)).toBe(true);
  });

  it("ignores malformed span metadata and retains visible HTML", () => {
    const [paragraph] = parseEditorClipboardHtmlWithDom(
      '<p><ruby data-oasis-spans="{&quot;baseRuns&quot;:[{&quot;text&quot;:&quot;other&quot;}]}\"><rb>漢</rb><rt>かん</rt></ruby></p>',
    );
    expect(paragraph!.runs[0]).toMatchObject({
      text: "漢",
      ruby: { ruby: "かん" },
    });
    expect(paragraph!.runs[0]!.ruby?.baseRuns).toBeUndefined();
  });
  it("imports consecutive HTML ruby pairs and keeps malformed text", () => {
    const [paragraph] = parseEditorClipboardHtmlWithDom(
      "<p><ruby><rb>漢</rb><rp>(</rp><rt>かん</rt><rp>)</rp><rb>字</rb><rt>じ</rt></ruby></p>",
    );
    expect(paragraph!.runs.map((run) => [run.text, run.ruby?.ruby])).toEqual([
      ["漢", "かん"],
      ["字", "じ"],
    ]);
    const [malformed] = parseEditorClipboardHtmlWithDom(
      "<p><ruby>漢<rt>かん</rt><rt>じ</rt></ruby></p>",
    );
    expect(malformed!.runs.map((run) => run.text).join("")).toBe("漢かんじ");
  });

  it("preserves reading and independent ruby data in rich paste", () => {
    const paragraph = createEditorParagraphFromRuns([
      {
        text: "漢字",
        ruby: {
          ruby: "かんじ",
          align: "distributeSpace",
          size: 6,
          raise: 10.5,
          baseSize: 12,
          lang: "ja-JP",
          styles: { bold: true },
        },
      },
    ]);
    const state = createEditorStateFromDocument(
      createEditorDocument([paragraph]),
    );
    state.selection = {
      anchor: paragraphOffsetToPosition(paragraph, 0),
      focus: paragraphOffsetToPosition(paragraph, 2),
    };
    expect(getSelectedText(state)).toBe("漢字");
    const html = serializeEditorSelectionToHtml(state);
    const parsed = parseEditorClipboardHtmlWithDom(html);
    expect(parsed[0]!.runs[0]!.ruby).toMatchObject({
      ruby: "かんじ",
      align: "distributeSpace",
      size: 6,
      raise: 10.5,
      baseSize: 12,
      lang: "ja-JP",
      styles: { bold: true },
    });
    const destination = createEditorParagraphFromRuns([{ text: "" }]);
    const pasted = insertClipboardParagraphsAtSelection(
      createEditorStateFromDocument(createEditorDocument([destination])),
      parsed,
    );
    const run = getDocumentParagraphs(pasted.document)[0]!.runs[0]!;
    expect(run.kind).toBe("ruby");
    if (run.kind === "ruby")
      expect(run.ruby).not.toBe(parsed[0]!.runs[0]!.ruby);
  });
});
