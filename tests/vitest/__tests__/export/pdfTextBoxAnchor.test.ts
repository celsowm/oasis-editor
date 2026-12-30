import { describe, expect, it, vi } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
} from "@/core/editorState.js";
import { exportEditorDocumentToPdf } from "@/export/pdf/exportEditorDocumentToPdf.js";
import { OasisPdfWriter } from "@/export/pdf/OasisPdfWriter.js";

function documentWithAnchor(anchor: string) {
  const inner = createEditorParagraphFromRuns([{ text: "Anchor" }]);
  const outer = createEditorParagraphFromRuns([
    {
      text: "\uFFFC",
      textBox: {
        width: 200,
        height: 100,
        body: { paddingLeft: 0, paddingTop: 0, paddingRight: 0, paddingBottom: 0, anchor },
        blocks: [inner],
      },
    },
  ]);
  return createEditorDocument([outer]);
}

async function anchorY(anchor: string): Promise<number> {
  const drawText = vi.spyOn(OasisPdfWriter.prototype, "drawText");
  try {
    await exportEditorDocumentToPdf(documentWithAnchor(anchor));
    const call = drawText.mock.calls.find(
      ([, options]) => options.text === "Anchor",
    );
    if (!call) throw new Error("missing text draw");
    return call[1].y;
  } finally {
    drawText.mockRestore();
  }
}

describe("PDF export: text box vertical anchor", () => {
  it("shifts content downward for centered and bottom anchors", async () => {
    const top = await anchorY("t");
    const centre = await anchorY("ctr");
    const bottom = await anchorY("b");
    expect(centre).toBeGreaterThan(top);
    expect(bottom).toBeGreaterThan(centre);
    expect(bottom - centre).toBeCloseTo(centre - top, 3);
  });
});
