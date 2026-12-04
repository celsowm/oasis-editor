import { describe, expect, it, vi } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
} from "@/core/editorState.js";
import { getDocumentSections } from "@/core/model.js";
import { exportEditorDocumentToPdfBlob } from "@/export/pdf/exportEditorDocumentToPdf.js";
import { OasisPdfWriter } from "@/export/pdf/OasisPdfWriter.js";

async function drawnTexts(withNumbers: boolean): Promise<string[]> {
  const document = createEditorDocument([
    createEditorParagraphFromRuns([{ text: "alpha" }]),
    createEditorParagraphFromRuns([{ text: "beta" }]),
  ]);
  if (withNumbers) {
    const [section] = getDocumentSections(document);
    document.sections = [
      {
        ...section!,
        lineNumbering: { countBy: 1, start: 0, restart: "continuous" },
      },
    ];
  }
  const spy = vi.spyOn(OasisPdfWriter.prototype, "drawText");
  try {
    await exportEditorDocumentToPdfBlob(document);
    return spy.mock.calls.map((call) => String(call[1].text));
  } finally {
    spy.mockRestore();
  }
}

describe("PDF line numbers", () => {
  it("draws one label per numbered line", async () => {
    const texts = await drawnTexts(true);
    expect(texts).toContain("1");
    expect(texts).toContain("2");
  });

  it("draws no labels without w:lnNumType", async () => {
    const texts = await drawnTexts(false);
    expect(texts).not.toContain("1");
  });
});
