import JSZip from "jszip";
import { createDefaultSmartArtData } from "@/core/commands/nativeSmartArt.js";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
} from "@/core/editorState.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";

export const GROUPED_SMARTART_CACHE_PATH = "word/diagrams/drawing1.xml";
const E = 9525;
/** Construct a schema-native group without copying protected diagrams. */
export function grouping(
  id: number,
  off: [number, number],
  ext: [number, number],
  childOff: [number, number],
  childExt: [number, number],
  children: string,
): string {
  return `<dsp:grpSp><dsp:nvGrpSpPr><dsp:cNvPr id="${id}" name="Group ${id}"/><dsp:cNvGrpSpPr/></dsp:nvGrpSpPr><dsp:grpSpPr><a:xfrm><a:off x="${off[0] * E}" y="${off[1] * E}"/><a:ext cx="${ext[0] * E}" cy="${ext[1] * E}"/><a:chOff x="${childOff[0] * E}" y="${childOff[1] * E}"/><a:chExt cx="${childExt[0] * E}" cy="${childExt[1] * E}"/></a:xfrm></dsp:grpSpPr>${children}</dsp:grpSp>`;
}

export async function buildGroupedSmartArtFixture() {
  const doc = createEditorDocument([
    createEditorParagraphFromRuns([
      {
        text: "\uFFFC",
        nativeSmartArt: createDefaultSmartArtData({ width: 320, height: 180 }),
      },
    ]),
  ]);
  const original = await exportEditorDocumentToDocx(doc);
  const zip = await JSZip.loadAsync(original);
  const xml = await zip.file(GROUPED_SMARTART_CACHE_PATH)!.async("string");
  const shapes = xml.match(/<dsp:sp modelId="[^"]+">[\s\S]*?<\/dsp:sp>/g)!;
  if (shapes.length !== 7) throw Error("Unexpected authored cache shape count");
  // The first connector is in the outer group; the next two connectors and
  // the first two label shapes are nested, with the final two labels outside.
  const inner = grouping(
    102,
    [20, 10],
    [240, 135],
    [8, 4],
    [160, 90],
    shapes.slice(1, 5).join(""),
  );
  const outer = grouping(
    101,
    [30, 20],
    [160, 90],
    [10, 6],
    [320, 180],
    shapes[0]! + inner,
  );
  const grouped = xml.replace(
    shapes.join(""),
    outer + shapes.slice(5).join(""),
  );
  if (grouped === xml) throw Error("No shapes were grouped");
  zip.file(GROUPED_SMARTART_CACHE_PATH, grouped);
  const input = await zip.generateAsync({ type: "arraybuffer" });
  return {
    original,
    grouped,
    input,
    firstShape: shapes[0]!,
    outer,
  };
}
