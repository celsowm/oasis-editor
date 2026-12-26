import JSZip from "jszip";
import type { EditorDocxSourcePackage } from "@/core/model.js";
import type { SmartArtSourceTextPlan } from "@/ooxml/word/nativeSmartArtTextEdit.js";

/** The caller first audits the unchanged source overlay, then verifies the
 * final output against the exact derived source projection. No XML supplied
 * by an intent, relationship edits, or partial patch on failure. */
export async function applySourceSmartArtText(
  buffer: ArrayBuffer,
  original: EditorDocxSourcePackage,
  output: EditorDocxSourcePackage,
  plan: SmartArtSourceTextPlan,
): Promise<ArrayBuffer> {
  const zip = await JSZip.loadAsync(buffer);
  for (const [path, xml] of [
    [plan.dataPath, plan.dataXml],
    [plan.drawingPath, plan.drawingXml],
  ] as const) {
    const before = original.parts[path],
      after = output.parts[path],
      entry = zip.file(path);
    if (
      !before ||
      !after ||
      before.kind !== "xml" ||
      after.kind !== "xml" ||
      before.data !== after.data ||
      before.contentType !== after.contentType ||
      !entry ||
      (await entry.async("string")) !== before.data
    )
      throw Error("SmartArt source part changed before apply");
    zip.file(path, xml);
  }
  return zip.generateAsync({ type: "arraybuffer" });
}
