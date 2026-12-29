import { describe, expect, it } from "vitest";
import { unzlibSync } from "fflate";
import { exportEditorDocumentToPdfBlob } from "@/export/pdf/exportEditorDocumentToPdf.js";
import {
  createEditorDocument,
  createEditorParagraph,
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

async function labelX(suffix: "space" | "nothing" | "tab"): Promise<number> {
  const paragraph = createEditorParagraph("Item");
  paragraph.style = { indentLeft: 64, indentHanging: 32 };
  paragraph.list = {
    kind: "ordered",
    level: 0,
    instanceId: "pdf-suffix",
    format: "decimal",
    levelText: "10.",
    alignment: "right",
    suffix,
  };
  const document: EditorDocument = {
    id: "pdf-list-suffix",
    sections: [
      {
        id: "section-1",
        pageSettings: {
          width: 816,
          height: 1056,
          orientation: "portrait",
          margins: {
            top: 96,
            right: 96,
            bottom: 96,
            left: 96,
            header: 48,
            footer: 48,
            gutter: 0,
          },
        },
        blocks: [paragraph],
      },
    ],
  };
  const pdf = decodePdf(
    await (await exportEditorDocumentToPdfBlob(document)).arrayBuffer(),
  );
  const match = /([-\d.]+) [-\d.]+ Td/.exec(pdf);
  if (!match) throw new Error("missing text position");
  return Number(match[1]);
}

describe("PDF export: list suffix and alignment", () => {
  it("shifts right-aligned labels left by a space only for the space suffix", async () => {
    const space = await labelX("space");
    const nothing = await labelX("nothing");
    const tab = await labelX("tab");
    expect(space).toBeLessThan(nothing);
    expect(nothing).toBeCloseTo(tab, 4);
  });
});
