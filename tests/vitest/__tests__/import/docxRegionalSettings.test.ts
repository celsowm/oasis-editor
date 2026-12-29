import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { parseSettings } from "@/import/docx/settings.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { attachDocxSourcePackage } from "@/import/docx/opc/sourcePackage.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorStateFromDocument,
  createEditorTable,
  createEditorTableCell,
  createEditorTableRow,
} from "@/core/editorState.js";
import { getDocumentSections } from "@/core/model.js";
import { evaluateFormula } from "@/core/document/formulaFields.js";
import { parseVariableFieldInstruction } from "@/core/document/variableFields.js";
import { evaluateVariableInstruction } from "@/core/document/variableFields.js";
import { refreshVariableFieldCaches } from "@/core/document/variableFields.js";
import { compareOperands } from "@/core/document/fieldComparison.js";
import { evaluateActiveTableFormula } from "@/core/commands/table.js";
import type { EditorParagraphNode, EditorTableNode } from "@/core/model.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

function settingsXml(inner: string): string {
  return `<w:settings xmlns:w="${W}">${inner}</w:settings>`;
}

async function buildDocx(settings: string): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>
</Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
  );
  zip.file(
    "word/_rels/document.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdSettings" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>
</Relationships>`,
  );
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="${W}">
  <w:body>
    <w:p><w:r><w:t>Regional body</w:t></w:r></w:p>
    <w:sectPr/>
  </w:body>
</w:document>`,
  );
  zip.file("word/settings.xml", settings);
  return zip.generateAsync({ type: "arraybuffer" });
}

function fieldParagraph(id: string, raw: string, result = ""): EditorParagraphNode {
  const p = createEditorParagraph("");
  p.id = id;
  p.runs = [
    {
      id: id + "b",
      kind: "fieldChar",
      text: "",
      fieldChar: { kind: "begin", fieldLock: false },
    },
    { id: id + "i", kind: "fieldInstruction", text: "", fieldInstruction: raw },
    {
      id: id + "s",
      kind: "fieldChar",
      text: "",
      fieldChar: { kind: "separate", fieldLock: false },
    },
    { id: id + "r", kind: "text", text: result },
    {
      id: id + "e",
      kind: "fieldChar",
      text: "",
      fieldChar: { kind: "end", fieldLock: false },
    },
  ];
  return p;
}

function resultTexts(state: ReturnType<typeof createEditorStateFromDocument>): string[] {
  return getDocumentSections(state.document)[0]!.blocks.map((block) =>
    block.type === "paragraph"
      ? block.runs.map((run) => run.text).join("")
      : "",
  );
}

function text(paragraph: EditorParagraphNode): string {
  return paragraph.runs.map((run) => run.text).join("");
}

describe("DOCX regional settings", () => {
  it("parses decimalSymbol and listSeparator and ignores empty values", () => {
    const parsed = parseSettings(
      settingsXml(
        '<w:decimalSymbol w:val=","/><w:listSeparator w:val=";"/>',
      ),
    );
    expect(parsed.decimalSymbol).toBe(",");
    expect(parsed.listSeparator).toBe(";");
    expect(
      parseSettings(settingsXml('<w:decimalSymbol w:val=""/>')).decimalSymbol,
    ).toBeUndefined();
    expect(parseSettings(settingsXml("")).listSeparator).toBeUndefined();
  });

  it("imports the symbols and applies them to formula fields and comparisons", async () => {
    const imported = await importDocxToEditorDocument(
      await buildDocx(
        settingsXml(
          '<w:decimalSymbol w:val=","/><w:listSeparator w:val=";"/>',
        ),
      ),
    );
    expect(imported.settings?.decimalSymbol).toBe(",");
    expect(imported.settings?.listSeparator).toBe(";");

    const baseSection = imported.sections?.[0];
    if (!baseSection) throw new Error("Expected an imported section.");
    const state = createEditorStateFromDocument({
      ...imported,
      sections: [
        {
          ...baseSection,
          blocks: [
            fieldParagraph("calc", " = SUM(1,5;2,5) "),
            fieldParagraph("pic", ' = 5/2 \\# "0.00" '),
            fieldParagraph("cmp", " COMPARE 1,5 > 1 "),
          ],
        },
      ],
    });
    const result = refreshVariableFieldCaches(state);
    expect(resultTexts(result.state)).toEqual(["4", "2,50", "1"]);
  });

  it("formats and compares numbers using the configured symbols", () => {
    const instruction = parseVariableFieldInstruction(' = 5/2 \\# "0.00" ')!;
    expect(
      evaluateVariableInstruction(
        instruction,
        { decimalSymbol: ",", listSeparator: ";" },
        {},
        "",
      ).text,
    ).toBe("2,50");
    expect(
      evaluateFormula("SUM(1,5;2,5)", {
        decimalSymbol: ",",
        listSeparator: ";",
      }),
    ).toBe(4);
    expect(
      evaluateFormula("SUM(1.5,2.5)", {
        decimalSymbol: ".",
        listSeparator: ",",
      }),
    ).toBe(4);
    expect(compareOperands("1,5", "1,25", ">", { decimalSymbol: "," })).toBe(true);
    expect(compareOperands("10", "2", "<")).toBe(false);
  });

  it("reads and writes table formula values with the configured decimal symbol", () => {
    const active = createEditorParagraph("");
    const table = createEditorTable(
      [
        createEditorTableRow([
          createEditorTableCell([createEditorParagraph("total")]),
          createEditorTableCell([createEditorParagraph("1,5")]),
        ]),
        createEditorTableRow([
          createEditorTableCell([createEditorParagraph("")]),
          createEditorTableCell([createEditorParagraph("2,25")]),
        ]),
        createEditorTableRow([
          createEditorTableCell([createEditorParagraph("")]),
          createEditorTableCell([active]),
        ]),
      ],
      [120, 120],
    );
    const document = createEditorDocument([table]);
    document.settings = { decimalSymbol: ",", listSeparator: ";" };
    const state = {
      ...createEditorStateFromDocument(document),
      selection: {
        anchor: { paragraphId: active.id, runId: "", offset: 0 },
        focus: { paragraphId: active.id, runId: "", offset: 0 },
      },
    };
    const next = evaluateActiveTableFormula(state, "=SUM(ABOVE)");
    const nextTable = getDocumentSections(next.document)[0]!
      .blocks[0] as EditorTableNode;
    expect(
      text(nextTable.rows[2]!.cells[1]!.blocks[0] as EditorParagraphNode),
    ).toBe("3,75");
  });

  it("round-trips the settings through fresh export", async () => {
    const base = createEditorDocument([createEditorParagraph("One")]);
    const exported = await exportEditorDocumentToDocx({
      ...base,
      settings: { decimalSymbol: ",", listSeparator: ";" },
    });
    const zip = await JSZip.loadAsync(exported);
    const xml = await zip.file("word/settings.xml")?.async("string");
    expect(xml).toContain('<w:decimalSymbol w:val=","/>');
    expect(xml).toContain('<w:listSeparator w:val=";"/>');
    const reopened = await importDocxToEditorDocument(exported);
    expect(reopened.settings?.decimalSymbol).toBe(",");
    expect(reopened.settings?.listSeparator).toBe(";");
  });

  it("updates source-backed regional settings without losing sibling settings", async () => {
    const buffer = await buildDocx(
      settingsXml(
        '<w:decimalSymbol w:val=","/><w:listSeparator w:val=";"/><w:defaultTabStop w:val="720"/><w15:opaque xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml" w15:val="keep"/>',
      ),
    );
    const imported = await importDocxToEditorDocument(buffer);
    await attachDocxSourcePackage(imported, buffer);
    imported.settings = {
      ...imported.settings,
      decimalSymbol: ".",
      listSeparator: ",",
    };
    const output = await exportEditorDocumentToDocxPreservingSource(imported);
    const zip = await JSZip.loadAsync(output);
    const xml = await zip.file("word/settings.xml")?.async("string");
    expect(xml).toContain('<w:decimalSymbol w:val="."/>');
    expect(xml).toContain('<w:listSeparator w:val=","/>');
    expect(xml).toContain("w15:opaque");
    expect(xml).toContain('w15:val="keep"');
    expect(xml).not.toContain('<w:decimalSymbol w:val=","/>');
  });
});
