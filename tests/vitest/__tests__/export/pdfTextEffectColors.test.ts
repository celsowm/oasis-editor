import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
} from "@/core/editorState.js";
import { exportEditorDocumentToPdfBlob } from "@/export/pdf/exportEditorDocumentToPdf.js";
import { decodePdf } from "../import/docxTestHelpers.js";

describe("PDF text-effect color transforms and opacity", () => {
  it("emits an opacity graphics state for translucent solid textFill", async () => {
    const paragraph = createEditorParagraphFromRuns([
      {
        text: "Fade",
        styles: {
          textFill: {
            type: "solid",
            color: "#800000",
            alpha: 0.5,
            baseColor: "#FF0000",
            transforms: [{ type: "lumMod", value: 0.5 }],
          },
        },
      },
    ]);
    const blob = await exportEditorDocumentToPdfBlob(
      createEditorDocument([paragraph]),
    );
    const content = decodePdf(await blob.arrayBuffer());
    expect(content).toContain("/GSOpacity50 gs");
  });
});
