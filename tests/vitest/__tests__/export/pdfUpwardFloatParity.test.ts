/**
 * OT-05 PDF parity for the bounded two-pass layout: PDF export projects the
 * document through the same `projectDocumentLayout` as the canvas, so a float
 * painting above its anchor paragraph must push the preceding paragraph's
 * first line right in the PDF content stream exactly as on screen.
 */
import { describe, expect, it } from "vitest";
import { unzlibSync } from "fflate";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorParagraphFromRuns,
} from "@/core/editorState.js";
import { EMU_PER_PX } from "@/core/units.js";
import { exportEditorDocumentToPdfBlob } from "@/export/pdf/exportEditorDocumentToPdf.js";

/** Inflates every FlateDecode stream so content operators become searchable. */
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
      // Not a real inflate match; leave the bytes untouched.
    }
    cursor = dataEnd + 1;
  }
  return out + raw.slice(copiedTo);
}

function decodeUtf16Hex(hex: string): string {
  let out = "";
  for (let i = 0; i + 3 < hex.length; i += 4) {
    out += String.fromCharCode(Number.parseInt(hex.slice(i, i + 4), 16));
  }
  return out;
}

/**
 * X coordinate (pt) of the first drawn text fragment starting with `prefix`.
 * Markers carry the whole line fragment, so decode each marker's UTF-16 hex
 * and match on the decoded text.
 */
function findFragmentX(pdf: string, prefix: string): number {
  const pattern =
    /% OasisText ([0-9A-F]+)\nBT\n[^\n]+\n\/[^\n]+\n([-\d.]+) ([-\d.]+) Td/g;
  for (const match of pdf.matchAll(pattern)) {
    if (decodeUtf16Hex(match[1]!).startsWith(prefix)) {
      return Number(match[2]);
    }
  }
  throw new Error(`Unable to find PDF text fragment starting "${prefix}"`);
}

function upwardFloatDocument(upward: boolean) {
  const preceding = createEditorParagraph("Alpha ".repeat(60));
  const anchor = createEditorParagraphFromRuns([
    {
      text: "\uFFFC",
      image: {
        src: "data:image/jpeg;base64,/9j/2Q==",
        width: 200,
        height: 120,
        floating: {
          type: "floating" as const,
          wrap: "square" as const,
          positionH: { relativeFrom: "column" as const, offset: 0 },
          positionV: {
            relativeFrom: "paragraph" as const,
            offset: (upward ? -90 : 0) * EMU_PER_PX,
          },
        },
      },
    },
    { text: "anchor text ".repeat(20) },
  ]);
  return createEditorDocument([preceding, anchor]);
}

describe("PDF parity for upward floating exclusions", () => {
  it("shifts the preceding paragraph right in the PDF when the float paints above its anchor", async () => {
    const baseline = decodePdf(
      await (
        await exportEditorDocumentToPdfBlob(upwardFloatDocument(false))
      ).arrayBuffer(),
    );
    const upward = decodePdf(
      await (
        await exportEditorDocumentToPdfBlob(upwardFloatDocument(true))
      ).arrayBuffer(),
    );

    const baselineX = findFragmentX(baseline, "Alpha");
    const upwardX = findFragmentX(upward, "Alpha");
    // 200px of float width is 150pt; allow slack for margins and rounding.
    expect(upwardX - baselineX).toBeGreaterThanOrEqual(100);
  });
});
