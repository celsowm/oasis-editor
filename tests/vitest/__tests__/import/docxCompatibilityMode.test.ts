import { describe, expect, it } from "vitest";
import { parseSettings } from "@/import/docx/settings.js";
import {
  createEditorDocument,
  createEditorParagraph,
} from "@/core/editorState.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { projectDocumentLayout } from "@/layoutProjection/index.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

const settingsXml = (compat: string): string =>
  `<w:settings xmlns:w="${W}"><w:compat>${compat}</w:compat></w:settings>`;

describe("docx compatibilityMode", () => {
  it.each([true, false])(
    "honors doNotExpandShiftReturn=%s after reopening",
    async (suppress) => {
      const paragraph = createEditorParagraph("alpha beta\ngamma");
      paragraph.style = { align: "justify" };
      const doc = createEditorDocument([paragraph]);
      doc.settings = { ...doc.settings, doNotExpandShiftReturn: suppress };
      const reopened = await importDocxToEditorDocument(
        await exportEditorDocumentToDocx(doc),
      );
      expect(reopened.settings?.doNotExpandShiftReturn).toBe(suppress);
      for (const current of [doc, reopened]) {
        const layout =
          projectDocumentLayout(current).pages[0]!.blocks[0]!.layout!;
        expect(layout.lines[0]!.slots.at(-1)!.left > 300).toBe(!suppress);
        expect(layout.lines[1]!.slots.at(-1)!.left).toBeLessThan(300);
      }
    },
  );
  it("retains the mode that controls spacing at automatic page breaks", async () => {
    const doc = createEditorDocument([createEditorParagraph("Page")]);
    doc.settings = { ...doc.settings, compatibilityMode: 15 };
    const reopened = await importDocxToEditorDocument(
      await exportEditorDocumentToDocx(doc),
    );
    expect(reopened.settings?.compatibilityMode).toBe(15);
  });
  it("reads the Word compatibility mode from w:compatSetting", () => {
    const settings = parseSettings(
      settingsXml(
        '<w:compatSetting w:name="overrideTableStyleFontSizeAndJustification" w:uri="http://schemas.microsoft.com/office/word" w:val="1"/>' +
          '<w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/>',
      ),
    );
    expect(settings.compatibilityMode).toBe(15);
  });

  it("leaves it unset when the file does not say (legacy layout)", () => {
    expect(parseSettings(settingsXml("")).compatibilityMode).toBeUndefined();
    expect(parseSettings(null).compatibilityMode).toBeUndefined();
  });
});
