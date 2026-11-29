import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import type { EditorParagraphNode } from "@/core/model.js";
import { paragraphOffsetToPosition } from "@/core/model.js";
import { insertContentControl } from "@/core/commands/contentControlInsertion.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { getDocumentParagraphs } from "../import/docxTestHelpers.js";

const firstParagraph = (state: ReturnType<typeof createEditorStateFromDocument>) =>
  state.document.sections![0]!.blocks[0] as EditorParagraphNode;

describe("content control insertion", () => {
  it("inserts a typed inline control at the caret with a stable group id", () => {
    const paragraph = createEditorParagraph("ab");
    const base = createEditorStateFromDocument(createEditorDocument([paragraph]));
    const selected = {
      ...base,
      selection: {
        anchor: paragraphOffsetToPosition(paragraph, 1),
        focus: paragraphOffsetToPosition(paragraph, 1),
      },
    };
    const next = insertContentControl(selected, {
      kind: "text",
      alias: "Answer",
      text: "___",
    });
    const runs = firstParagraph(next).runs;
    expect(runs.map((run) => run.text)).toEqual(["a", "___", "b"]);
    expect(runs[1]!.sdtWrappers?.[0]).toMatchObject({
      sdtPr: {
        alias: "Answer",
        showingPlcHdr: true,
        subtype: { kind: "text" },
      },
    });
    expect(runs[1]!.sdtWrappers![0]!.groupId).toMatch(/^sdt:/);
    expect(next.selection.focus.offset).toBe(3);
  });

  it("replaces a non-collapsed selection with the control", () => {
    const paragraph = createEditorParagraph("old");
    const base = createEditorStateFromDocument(createEditorDocument([paragraph]));
    const selected = {
      ...base,
      selection: {
        anchor: paragraphOffsetToPosition(paragraph, 0),
        focus: paragraphOffsetToPosition(paragraph, 3),
      },
    };
    const next = insertContentControl(selected, { kind: "checkbox" });
    const runs = firstParagraph(next).runs;
    expect(runs).toHaveLength(1);
    expect(runs[0]!.sdtWrappers?.[0]!.sdtPr.subtype).toMatchObject({
      kind: "checkbox",
      checked: false,
    });
  });

  it("builds list and date widgets with their typed metadata", () => {
    const paragraph = createEditorParagraph("");
    const base = createEditorStateFromDocument(createEditorDocument([paragraph]));
    const dropdown = insertContentControl(base, {
      kind: "dropDownList",
      listItems: ["One", "Two"],
    });
    expect(
      firstParagraph(dropdown).runs[0]!.sdtWrappers![0]!.sdtPr.subtype,
    ).toMatchObject({
      kind: "dropDownList",
      listItems: [
        { value: "One", displayText: "One" },
        { value: "Two", displayText: "Two" },
      ],
    });
    const date = insertContentControl(base, { kind: "date" });
    expect(
      firstParagraph(date).runs[0]!.sdtWrappers![0]!.sdtPr.subtype,
    ).toEqual({ kind: "date" });
  });

  it("refuses to insert inside a locked content control", () => {
    const paragraph = createEditorParagraph("locked");
    paragraph.runs[0]!.sdtWrappers = [
      {
        groupId: "sdt:locked",
        sdtPr: { lock: "sdtLocked", subtype: { kind: "text" } },
      },
    ];
    const base = createEditorStateFromDocument(createEditorDocument([paragraph]));
    const selected = {
      ...base,
      selection: {
        anchor: paragraphOffsetToPosition(paragraph, 2),
        focus: paragraphOffsetToPosition(paragraph, 2),
      },
    };
    expect(insertContentControl(selected, { text: "x" })).toBe(selected);
  });

  it("round-trips an inserted control through DOCX export and import", async () => {
    const paragraph = createEditorParagraph("");
    const base = createEditorStateFromDocument(createEditorDocument([paragraph]));
    const inserted = insertContentControl(base, {
      kind: "text",
      alias: "Imported",
      tag: "answer",
      text: "value",
    });
    const bytes = await exportEditorDocumentToDocx(inserted.document);
    const zip = await JSZip.loadAsync(bytes);
    expect(await zip.file("word/document.xml")?.async("string")).toContain(
      "<w:sdt>",
    );
    const reopened = await importDocxToEditorDocument(
      await zip.generateAsync({ type: "arraybuffer" }),
    );
    const run = getDocumentParagraphs(reopened)[0]!.runs[0]!;
    expect(run.sdtWrappers?.[0]!.sdtPr).toMatchObject({
      alias: "Imported",
      tag: "answer",
      subtype: { kind: "text" },
    });
  });
});
