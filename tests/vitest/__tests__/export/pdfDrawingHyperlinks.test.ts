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
  for (let i = 0; i < bytes.length; i += 1) {
    raw += String.fromCharCode(bytes[i]!);
  }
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
    for (let i = 0; i < compressed.length; i += 1) {
      compressed[i] = raw.charCodeAt(dataStart + i) & 0xff;
    }
    try {
      out +=
        raw.slice(copiedTo, dataStart) +
        new TextDecoder().decode(unzlibSync(compressed));
      copiedTo = dataEnd;
    } catch {
      // Not a real inflate match; leave bytes untouched.
    }
    cursor = dataEnd + 1;
  }
  return out + raw.slice(copiedTo);
}

function createLinkedDrawingDocument(): EditorDocument {
  const paragraph = createEditorParagraphFromRuns([
    {
      text: "\uFFFC",
      image: {
        src: "asset:tiny",
        width: 32,
        height: 24,
        hyperlink: "https://example.com/pic",
      },
    },
    {
      text: "\uFFFC",
      textBox: {
        width: 80,
        height: 40,
        blocks: [],
        hyperlink: "#Target",
      },
    },
  ]);
  const document = createEditorDocument([paragraph]);
  document.assets = {
    tiny: { id: "tiny", url: "data:image/jpeg;base64,/9j/2Q==" },
  };
  return document;
}

describe("PDF export: drawing hyperlinks", () => {
  it("adds URI and internal GoTo annotations over picture and text box bounds", async () => {
    const pdf = decodePdf(
      await (await exportEditorDocumentToPdfBlob(createLinkedDrawingDocument()))
        .arrayBuffer(),
    );
    expect(pdf).toContain("/Subtype /Link");
    expect(pdf).toContain(
      "/A << /Type /Action /S /URI /URI (https://example.com/pic) >>",
    );
    expect(pdf).toContain(
      "/A << /Type /Action /S /GoTo /D (Target) >>",
    );
    const rects = Array.from(
      pdf.matchAll(/\/Rect \[([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)\]/g),
    ).map((match) => match.slice(1).map(Number));
    // 32x24 px image → 24x18 pt and 80x40 px text box → 60x30 pt.
    const sizes = rects.map(([x1, y1, x2, y2]) => [
      Number(((x2 ?? 0) - (x1 ?? 0)).toFixed(3)),
      Number(((y2 ?? 0) - (y1 ?? 0)).toFixed(3)),
    ]);
    expect(sizes).toContainEqual([24, 18]);
    expect(sizes).toContainEqual([60, 30]);
  });
});
