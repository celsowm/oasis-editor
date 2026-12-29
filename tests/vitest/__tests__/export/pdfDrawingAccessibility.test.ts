import { describe, expect, it } from "vitest";
import { unzlibSync } from "fflate";
import { exportEditorDocumentToPdfBlob } from "@/export/pdf/exportEditorDocumentToPdf.js";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
} from "@/core/editorState.js";
import type { EditorDocument } from "@/core/model.js";

function decodePdf(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let raw = "";
  for (let i = 0; i < bytes.length; i += 1) raw += String.fromCharCode(bytes[i]!);
  let out = "";
  let copiedTo = 0;
  let cursor = 0;
  for (;;) {
    const at = raw.indexOf("/FlateDecode", cursor);
    if (at === -1) break;
    const streamStart = raw.indexOf("stream\n", at);
    if (streamStart === -1) break;
    const dataStart = streamStart + "stream\n".length;
    const dataEnd = raw.indexOf("\nendstream", dataStart);
    if (dataEnd === -1) break;
    const compressed = new Uint8Array(dataEnd - dataStart);
    for (let i = 0; i < compressed.length; i += 1)
      compressed[i] = raw.charCodeAt(dataStart + i) & 0xff;
    try {
      out +=
        raw.slice(copiedTo, dataStart) +
        new TextDecoder().decode(unzlibSync(compressed));
      copiedTo = dataEnd;
    } catch {
      // ignore non-inflate matches
    }
    cursor = dataEnd + 1;
  }
  return out + raw.slice(copiedTo);
}

function document(): EditorDocument {
  const paragraph = createEditorParagraphFromRuns([
    {
      text: "\uFFFC",
      image: {
        src: "asset:tiny",
        width: 32,
        height: 24,
        alt: "Diagram",
      },
    },
    {
      text: "\uFFFC",
      image: {
        src: "asset:tiny",
        width: 24,
        height: 24,
        alt: "Ignored decoration",
        decorative: true,
      },
    },
    {
      text: "\uFFFC",
      textBox: {
        width: 60,
        height: 30,
        blocks: [],
        alt: "Callout",
      },
    },
    {
      text: "\uFFFC",
      textBox: {
        width: 40,
        height: 30,
        blocks: [],
        alt: "Ignored shape",
        decorative: true,
      },
    },
  ]);
  const doc = createEditorDocument([paragraph]);
  doc.assets = {
    tiny: { id: "tiny", url: "data:image/jpeg;base64,/9j/2Q==" },
  };
  return doc;
}

describe("PDF export: drawing accessibility", () => {
  it("tags informative drawings as Figures with Alt and decorative ones as Artifacts", async () => {
    const pdf = decodePdf(
      await (await exportEditorDocumentToPdfBlob(document())).arrayBuffer(),
    );
    expect(pdf).toContain("/Figure <</Alt (Diagram)>> BDC");
    expect(pdf).toContain("/Figure <</Alt (Callout)>> BDC");
    expect((pdf.match(/\/Artifact BMC/g) ?? []).length).toBe(2);
    expect(pdf).not.toContain("Ignored decoration");
    expect(pdf).not.toContain("Ignored shape");
    expect((pdf.match(/EMC/g) ?? []).length).toBe(4);
  });
});
