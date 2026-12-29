import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { importDocxInWorker } from "@/import/docx/importDocxInWorker.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";
import {
  getDocumentParagraphs,
  getParagraphText,
  paragraphOffsetToPosition,
} from "@/core/model.js";
import { createEditorStateFromDocument } from "@/core/editorState.js";
import { setPhoneticGuide } from "@/core/commands/phoneticGuide.js";
import { moveSelectionLeft } from "@/core/commands/selection.js";
import { deleteBackward } from "@/core/commands/textDeletion.js";
import { replaceAllInDocument } from "@/core/commands/findReplace.js";
import { insertTextAtSelection } from "@/core/commands/textEditing.js";
import { setTextStyleValue } from "@/core/commands/textFormatting.js";
import { selectionContainsOpaqueObject } from "@/core/commands/clipboard.js";
import { projectParagraphLayout } from "@/layoutProjection/index.js";
import { exportEditorDocumentToPdf } from "@/export/pdf/exportEditorDocumentToPdf.js";
import { decodePdf } from "./docxTestHelpers.js";
import {
  applyEditorHistoryTransaction,
  createEmptyEditorHistoryState,
  takeEditorRedoStep,
  takeEditorUndoStep,
} from "@/ui/editorHistory.js";

const word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const guide = (base: string, reading: string): string =>
  `<w:ruby><w:rubyPr><w:rubyAlign w:val="center"/><w:hps w:val="12"/><w:hpsRaise w:val="0"/><w:hpsBaseText w:val="24"/><w:lid w:val="ja-JP"/></w:rubyPr><w:rt><w:r><w:t>${reading}</w:t></w:r></w:rt><w:rubyBase><w:r><w:t>${base}</w:t></w:r></w:rubyBase></w:ruby>`;

async function fixture(content: string): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<w:document xmlns:w="${word}"><w:body><w:p>${content}</w:p><w:sectPr/></w:body></w:document>`,
  );
  return zip.generateAsync({ type: "arraybuffer" });
}

describe("DOCX phonetic guide", () => {
  it("round trips multiple guides and text from a single source run", async () => {
    const doc = await importDocxToEditorDocument(
      await fixture(
        `<w:r><w:t>A</w:t>${guide("漢字", "かんじ")}<w:t>B</w:t>${guide("語", "ご")}<w:t>C</w:t></w:r>`,
      ),
    );
    const p = getDocumentParagraphs(doc)[0]!;
    expect(p.runs.map((r) => r.kind)).toEqual([
      "text",
      "ruby",
      "text",
      "ruby",
      "text",
    ]);
    expect(getParagraphText(p)).toBe("A漢字B語C");
    const first = p.runs[1]!;
    expect(first.kind === "ruby" && first.ruby).toMatchObject({
      ruby: "かんじ",
      size: 6,
      raise: 0,
      baseSize: 12,
      lang: "ja-JP",
    });
    const state = createEditorStateFromDocument(doc);
    state.selection = {
      anchor: paragraphOffsetToPosition(p, 1),
      focus: paragraphOffsetToPosition(p, 3),
    };
    const edited = setPhoneticGuide(state, { ruby: "カンジ" });
    expect(edited).not.toBe(state);
    const reopened = await importDocxToEditorDocument(
      await exportEditorDocumentToDocx(edited.document),
    );
    const r = getDocumentParagraphs(reopened)[0]!.runs;
    expect(r.map((run) => run.text).join("")).toBe("A漢字B語C");
    expect(
      r
        .filter((run) => run.kind === "ruby")
        .map((run) => (run.kind === "ruby" ? run.ruby.ruby : "")),
    ).toEqual(["カンジ", "ご"]);
  });

  it("moves across a guide in one step", async () => {
    const doc = await importDocxToEditorDocument(
      await fixture(`<w:r>${guide("漢字", "かんじ")}</w:r>`),
    );
    const p = getDocumentParagraphs(doc)[0]!;
    const state = createEditorStateFromDocument(doc);
    const end = paragraphOffsetToPosition(p, 2);
    state.selection = { anchor: end, focus: end };
    const moved = moveSelectionLeft(state);
    expect(moved.selection.focus.offset).toBe(0);
  });

  it("preserves unsupported reading spans when adjacent text changes", async () => {
    const richGuide = guide("漢字", "かんじ").replace(
      "<w:r><w:t>かんじ</w:t></w:r>",
      '<w:r><w:rPr><w:b/><w:shd w:val="clear"/></w:rPr><w:t>かん</w:t></w:r><w:r><w:t>じ</w:t></w:r>',
    );
    const doc = await importDocxToEditorDocument(
      await fixture(`<w:r><w:t>A</w:t>${richGuide}<w:t>B</w:t></w:r>`),
    );
    const paragraph = getDocumentParagraphs(doc)[0]!;
    const state = createEditorStateFromDocument(doc);
    const existingGuide = paragraph.runs.find((run) => run.kind === "ruby");
    expect(
      existingGuide?.kind === "ruby" && existingGuide.ruby.restricted,
    ).toBe(true);
    state.selection = {
      anchor: paragraphOffsetToPosition(paragraph, 1),
      focus: paragraphOffsetToPosition(paragraph, 3),
    };
    expect(setPhoneticGuide(state, { ruby: "changed" })).toBe(state);
    const end = paragraphOffsetToPosition(paragraph, 4);
    state.selection = { anchor: end, focus: end };
    const edited = insertTextAtSelection(state, "!");
    const exported = await exportEditorDocumentToDocx(edited.document);
    const zip = await JSZip.loadAsync(exported);
    const xml = await zip.file("word/document.xml")!.async("string");
    expect(xml).toContain("<w:b/>");
    expect(xml).toContain("かん");
    expect(xml).toContain("じ");
    const reopened = await importDocxToEditorDocument(exported);
    expect(getParagraphText(getDocumentParagraphs(reopened)[0]!)).toBe(
      "A漢字B!",
    );
  });

  it("keeps a guide with duplicate run properties restricted", async () => {
    const malformed = guide("漢字", "かんじ").replace(
      "<w:r><w:t>かんじ</w:t></w:r>",
      "<w:r><w:rPr><w:b/></w:rPr><w:rPr><w:i/></w:rPr><w:t>かんじ</w:t></w:r>",
    );
    const doc = await importDocxToEditorDocument(
      await fixture(`<w:r>${malformed}</w:r>`),
    );
    const run = getDocumentParagraphs(doc)[0]!.runs[0]!;
    expect(run.kind === "ruby" && run.ruby.restricted).toBe(true);
  });

  it("edits styled reading spans and restores styled base spans when removing the guide", async () => {
    const rich = guide("漢字", "かんじ")
      .replace(
        "<w:r><w:t>かんじ</w:t></w:r>",
        "<w:r><w:rPr><w:b/></w:rPr><w:t>かん</w:t></w:r><w:r><w:rPr><w:i/></w:rPr><w:t>じ</w:t></w:r>",
      )
      .replace(
        "<w:r><w:t>漢字</w:t></w:r>",
        "<w:r><w:rPr><w:b/></w:rPr><w:t>漢</w:t></w:r><w:r><w:rPr><w:i/></w:rPr><w:t>字</w:t></w:r>",
      );
    const doc = await importDocxToEditorDocument(
      await fixture(`<w:r>${rich}</w:r>`),
    );
    const paragraph = getDocumentParagraphs(doc)[0]!;
    expect(
      paragraph.runs[0]?.kind === "ruby" && paragraph.runs[0].ruby.baseRuns,
    ).toHaveLength(2);
    const state = createEditorStateFromDocument(doc);
    state.selection = {
      anchor: paragraphOffsetToPosition(paragraph, 0),
      focus: paragraphOffsetToPosition(paragraph, 2),
    };
    expect(setTextStyleValue(state, "color", "#ff0000")).toBe(state);
    expect(selectionContainsOpaqueObject(state)).toBe(false);
    const changed = setPhoneticGuide(state, { ruby: "かんじよ" });
    expect(changed).not.toBe(state);
    expect(setTextStyleValue(changed, "color", "#ff0000")).toBe(changed);
    const changedRun = getDocumentParagraphs(changed.document)[0]!.runs[0]!;
    expect(changedRun.kind === "ruby" && changedRun.ruby.baseRuns).toHaveLength(
      2,
    );
    const generated = await exportEditorDocumentToDocx(changed.document);
    const zip = await JSZip.loadAsync(generated);
    const xml = await zip.file("word/document.xml")!.async("string");
    expect(xml).toContain("<w:rubyBase><w:r><w:rPr><w:b");
    const reopened = await importDocxToEditorDocument(generated);
    const run = getDocumentParagraphs(reopened)[0]!.runs[0]!;
    expect(run.kind).toBe("ruby");
    if (run.kind !== "ruby") throw new Error("Expected ruby");
    expect(run.ruby, xml).toHaveProperty("baseRuns");
    expect(
      run.ruby.baseRuns?.map((span) => [
        span.text,
        span.styles?.bold,
        span.styles?.italic,
      ]),
    ).toEqual([
      ["漢", true, undefined],
      ["字", undefined, true],
    ]);
    expect(run.ruby.readingRuns?.map((span) => span.text).join("")).toBe(
      "かんじよ",
    );
    expect(run.ruby.readingRuns?.at(0)?.styles?.bold).toBe(true);
    expect(run.ruby.readingRuns?.at(-1)?.styles?.italic).toBe(true);
    const removed = setPhoneticGuide(changed, { ruby: null });
    expect(
      getDocumentParagraphs(removed.document)[0]!.runs.map((span) => [
        span.text,
        span.styles?.bold,
        span.styles?.italic,
      ]),
    ).toEqual([
      ["漢", true, undefined],
      ["字", undefined, true],
    ]);
  });

  it("keeps a long reading with its base when wrapping", async () => {
    const doc = await importDocxToEditorDocument(
      await fixture(
        `<w:r><w:t>A</w:t>${guide("漢字", "ながいながいながいながいよみかた")}<w:t>B</w:t></w:r>`,
      ),
    );
    const paragraph = getDocumentParagraphs(doc)[0]!;
    const layout = projectParagraphLayout(paragraph, 0, 1, undefined, 40);
    const rubyFragments = layout.lines
      .flatMap((line) => line.fragments)
      .filter((fragment) => fragment.ruby);
    expect(rubyFragments).toHaveLength(1);
    expect(rubyFragments[0]!.text).toBe("漢字");
    expect(rubyFragments[0]!.ruby?.ruby).toBe(
      "ながいながいながいながいよみかた",
    );
  });

  it("creates and deletes a guide as one unit and rejects partial replacement", async () => {
    const doc = await importDocxToEditorDocument(
      await fixture("<w:r><w:t>漢字!</w:t></w:r>"),
    );
    const paragraph = getDocumentParagraphs(doc)[0]!;
    const state = createEditorStateFromDocument(doc);
    state.selection = {
      anchor: paragraphOffsetToPosition(paragraph, 0),
      focus: paragraphOffsetToPosition(paragraph, 2),
    };
    const created = setPhoneticGuide(state, { ruby: "かんじ" });
    const p = getDocumentParagraphs(created.document)[0]!;
    expect(p.runs[0]?.kind).toBe("ruby");
    const replacement = replaceAllInDocument(created, "漢", "X");
    expect(
      getParagraphText(getDocumentParagraphs(replacement.document)[0]!),
    ).toBe("漢字!");
    const end = paragraphOffsetToPosition(p, 2);
    created.selection = { anchor: end, focus: end };
    const removed = deleteBackward(created);
    expect(getParagraphText(getDocumentParagraphs(removed.document)[0]!)).toBe(
      "!",
    );
  });

  it("keeps UTF-16 offsets for the run following a supplementary character", async () => {
    const doc = await importDocxToEditorDocument(
      await fixture(`<w:r>${guide("𠀀字", "かんじ")}<w:t>X</w:t></w:r>`),
    );
    const paragraph = getDocumentParagraphs(doc)[0]!;
    const layout = projectParagraphLayout(paragraph, 0, 1, undefined, 400);
    const following = layout.lines
      .flatMap((line) => line.fragments)
      .find((fragment) => fragment.text === "X");
    expect(following?.startOffset).toBe(3);
    expect(layout.lines[0]!.slots.at(-1)?.offset).toBe(4);
  });

  it("accepts compatible runs and refuses mixed formatting", async () => {
    const doc = await importDocxToEditorDocument(
      await fixture("<w:r><w:t>漢</w:t></w:r><w:r><w:t>字</w:t></w:r>"),
    );
    const paragraph = getDocumentParagraphs(doc)[0]!;
    const state = createEditorStateFromDocument(doc);
    state.selection = {
      anchor: paragraphOffsetToPosition(paragraph, 0),
      focus: paragraphOffsetToPosition(paragraph, 2),
    };
    const result = setPhoneticGuide(state, { ruby: "かんじ" });
    const runs = getDocumentParagraphs(result.document)[0]!.runs;
    expect(runs).toHaveLength(1);
    expect(runs[0]?.kind).toBe("ruby");

    const mixedDoc = await importDocxToEditorDocument(
      await fixture(
        "<w:r><w:rPr><w:b/></w:rPr><w:t>漢</w:t></w:r><w:r><w:t>字</w:t></w:r>",
      ),
    );
    const mixed = createEditorStateFromDocument(mixedDoc);
    const mixedParagraph = getDocumentParagraphs(mixedDoc)[0]!;
    mixed.selection = {
      anchor: paragraphOffsetToPosition(mixedParagraph, 0),
      focus: paragraphOffsetToPosition(mixedParagraph, 2),
    };
    expect(setPhoneticGuide(mixed, { ruby: "かんじ" })).toBe(mixed);
  });

  it("emits base and reading once with CJK font fallback in PDF", async () => {
    const doc = await importDocxToEditorDocument(
      await fixture(`<w:r>${guide("漢字", "かんじ")}</w:r>`),
    );
    const pdf = decodePdf(await exportEditorDocumentToPdf(doc));
    for (const hex of ["6F22", "5B57", "304B", "3093", "3058"]) {
      expect(pdf.match(new RegExp(`% OasisText ${hex}`, "g"))).toHaveLength(1);
      expect(pdf).toContain(`<${hex}> Tj`);
    }
  });

  it("updates the guide in a source-backed DOCX without retaining the old reading", async () => {
    const imported = await importDocxToEditorDocument(
      await fixture(
        `<w:r><w:t>A</w:t>${guide("漢字", "かんじ")}<w:t>B</w:t></w:r>`,
      ),
    );
    const original = await exportEditorDocumentToDocx(imported);
    const doc = await importDocxInWorker(original);
    expect(doc.sourcePackage).toBeDefined();
    const paragraph = getDocumentParagraphs(doc)[0]!;
    const state = createEditorStateFromDocument(doc);
    state.selection = {
      anchor: paragraphOffsetToPosition(paragraph, 1),
      focus: paragraphOffsetToPosition(paragraph, 3),
    };
    const edited = setPhoneticGuide(state, { ruby: "カンジ" });
    const exported = await exportEditorDocumentToDocxPreservingSource(
      edited.document,
    );
    const xml = await (
      await JSZip.loadAsync(exported)
    )
      .file("word/document.xml")!
      .async("string");
    expect(xml).not.toContain("かんじ");
    expect(xml.match(/<w:ruby[ >]/g)).toHaveLength(1);
    const reopened = await importDocxToEditorDocument(exported);
    const ruby = getDocumentParagraphs(reopened)[0]!.runs.find(
      (run) => run.kind === "ruby",
    );
    expect(ruby?.kind === "ruby" && ruby.ruby.ruby).toBe("カンジ");
  });

  it("does not flatten a guide inside a complex field", async () => {
    const content = `<w:r><w:fldChar w:fldCharType="begin"/><w:instrText> REF mark </w:instrText><w:fldChar w:fldCharType="separate"/>${guide("漢字", "かんじ")}<w:fldChar w:fldCharType="end"/></w:r>`;
    const doc = await importDocxToEditorDocument(await fixture(content));
    const runs = getDocumentParagraphs(doc)[0]!.runs;
    expect(runs.map((run) => run.kind)).toEqual([
      "fieldChar",
      "fieldInstruction",
      "fieldChar",
      "ruby",
      "fieldChar",
    ]);
    const reopened = await importDocxToEditorDocument(
      await exportEditorDocumentToDocx(doc),
    );
    expect(
      getDocumentParagraphs(reopened)[0]!.runs.some(
        (run) => run.kind === "ruby",
      ),
    ).toBe(true);
  });

  it("restores the reading through a single undo and redo", async () => {
    const doc = await importDocxToEditorDocument(
      await fixture(`<w:r>${guide("漢字", "かんじ")}</w:r>`),
    );
    const paragraph = getDocumentParagraphs(doc)[0]!;
    const before = createEditorStateFromDocument(doc);
    before.selection = {
      anchor: paragraphOffsetToPosition(paragraph, 0),
      focus: paragraphOffsetToPosition(paragraph, 2),
    };
    const after = setPhoneticGuide(before, { ruby: "カンジ" });
    const history = applyEditorHistoryTransaction(
      createEmptyEditorHistoryState(),
      before,
      after,
    );
    const undo = takeEditorUndoStep(history, after)!;
    const oldRuby = getDocumentParagraphs(undo.nextState.document)[0]!.runs[0]!;
    expect(oldRuby.kind === "ruby" && oldRuby.ruby.ruby).toBe("かんじ");
    const redo = takeEditorRedoStep(undo.history, undo.nextState)!;
    const newRuby = getDocumentParagraphs(redo.nextState.document)[0]!.runs[0]!;
    expect(newRuby.kind === "ruby" && newRuby.ruby.ruby).toBe("カンジ");
  });
});
