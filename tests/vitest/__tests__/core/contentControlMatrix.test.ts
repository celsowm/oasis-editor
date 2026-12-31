import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { createEditorStateFromDocument } from "@/core/editorState.js";
import type { EditorParagraphNode } from "@/core/model.js";
import { getDocumentParagraphs, getParagraphText } from "@/core/model.js";
import { setContentControlValue } from "@/core/document/contentControlTransactions.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const W14 = "http://schemas.microsoft.com/office/word/2010/wordml";

async function importBody(body: string) {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<w:document xmlns:w="${W}" xmlns:w14="${W14}"><w:body>${body}<w:sectPr/></w:body></w:document>`,
  );
  return importDocxToEditorDocument(
    await zip.generateAsync({ type: "arraybuffer" }),
  );
}

async function exportXml(document: Awaited<ReturnType<typeof importBody>>) {
  const zip = await JSZip.loadAsync(await exportEditorDocumentToDocx(document));
  return (await zip.file("word/document.xml")?.async("string")) ?? "";
}

describe("content control matrix coverage", () => {
  it("round-trips richText and multiline plain-text controls with run formatting", async () => {
    const document = await importBody(`
      <w:sdt><w:sdtPr><w:tag w:val="rich"/><w:rPr><w:b/></w:rPr><w:richText/></w:sdtPr>
        <w:sdtContent><w:p><w:r><w:rPr><w:i/></w:rPr><w:t>Rich body</w:t></w:r></w:p></w:sdtContent></w:sdt>
      <w:sdt><w:sdtPr><w:tag w:val="multi"/><w:text w:multiLine="1"/></w:sdtPr>
        <w:sdtContent><w:p><w:r><w:t>Line one</w:t><w:br/><w:t>Line two</w:t></w:r></w:p></w:sdtContent></w:sdt>`);
    const paragraphs = getDocumentParagraphs(document);
    expect(paragraphs[0]!.sdtWrappers![0]!.sdtPr.subtype).toEqual({
      kind: "richText",
    });
    expect(paragraphs[0]!.sdtWrappers![0]!.sdtPr.unknownXml).toContain(
      "<w:rPr",
    );
    expect(paragraphs[1]!.sdtWrappers![0]!.sdtPr.subtype).toEqual({
      kind: "text",
      multiline: true,
    });
    expect(paragraphs[0]!.runs[0]!.styles?.italic).toBe(true);

    const xml = await exportXml(document);
    expect(xml).toContain("<w:richText/>");
    expect(xml).toContain('<w:text w:multiLine="1"/>');
    expect(xml).toMatch(/<w:rPr\b[^>]*>.*?<w:b\/>/);
    expect(xml).toContain("<w:i/>");
  });

  it("selects combo-box and checkbox values and preserves custom checkbox glyphs", async () => {
    const document = await importBody(`
      <w:sdt><w:sdtPr><w:tag w:val="combo"/><w:comboBox>
        <w:listItem w:displayText="Alpha" w:value="a"/>
        <w:listItem w:displayText="Beta" w:value="b"/>
      </w:comboBox></w:sdtPr><w:sdtContent><w:p><w:r><w:t>Alpha</w:t></w:r></w:p></w:sdtContent></w:sdt>
      <w:sdt><w:sdtPr><w14:checkbox><w14:checked w14:val="0"/><w14:checkedState w14:font="MS Gothic" w14:char="2611"/><w14:uncheckedState w14:font="MS Gothic" w14:char="2610"/></w14:checkbox></w:sdtPr><w:sdtContent><w:p><w:r><w:t>☐</w:t></w:r></w:p></w:sdtContent></w:sdt>`);
    const paragraphs = getDocumentParagraphs(document);
    const comboId = paragraphs[0]!.sdtWrappers![0]!.groupId;
    const checkId = paragraphs[1]!.sdtWrappers![0]!.groupId;
    let state = createEditorStateFromDocument(document);
    state = setContentControlValue(state, comboId, "b");
    state = setContentControlValue(state, checkId, "1");
    const updated = getDocumentParagraphs(state.document);
    expect(getParagraphText(updated[0]!)).toBe("Beta");
    expect(updated[0]!.sdtWrappers![0]!.sdtPr.subtype).toMatchObject({
      kind: "comboBox",
      lastSelectedValue: "b",
    });
    expect(getParagraphText(updated[1]!)).toBe("☑");
    expect(updated[1]!.sdtWrappers![0]!.sdtPr.subtype).toMatchObject({
      kind: "checkbox",
      checked: true,
    });
  });

  it("rejects edits that remove a locked wrapper or change contentLocked content", async () => {
    const document = await importBody(`
      <w:sdt><w:sdtPr><w:lock w:val="sdtContentLocked"/><w:text/></w:sdtPr><w:sdtContent><w:p><w:r><w:t>Locked</w:t></w:r></w:p></w:sdtContent></w:sdt>`);
    const paragraph = getDocumentParagraphs(document)[0] as EditorParagraphNode;
    const wrapper = paragraph.sdtWrappers![0]!;
    const state = createEditorStateFromDocument(document);
    const proposed = {
      ...state,
      document: {
        ...state.document,
        sections: state.document.sections?.map((section) => ({
          ...section,
          blocks: section.blocks.map((block) =>
            block.id === paragraph.id
              ? {
                  ...(block as EditorParagraphNode),
                  runs: [{ ...(block as EditorParagraphNode).runs[0]!, text: "Changed" }],
                }
              : block,
          ),
        })),
      },
    };
    const { applyContentControlTransaction } = await import(
      "@/core/document/contentControlTransactions.js"
    );
    expect(applyContentControlTransaction(state, proposed, () => {})).toBe(
      state,
    );
    expect(wrapper.sdtPr.lock).toBe("sdtContentLocked");
  });
});
