import type { EditorDocument, EditorOpaqueRunData } from "@/core/model.js";
import type { NativeChartModel } from "@/ooxml/word/nativeChartModel.js";
import { resolveNativeChartRun } from "@/ooxml/word/nativeChartSource.js";
import { parseNativeChartDataDraft } from "./draftParse.js";

/**
 * Preview effective chart data for a source-backed opaque run, overlaying a
 * pending data intent without mutating the source package. Used by canvas and
 * PDF painting so an applied edit is visible before DOCX export.
 */
export function resolveNativeChartPreviewModel(
  document: EditorDocument,
  paragraphId: string,
  run: EditorOpaqueRunData,
): NativeChartModel | undefined {
  const resolved = resolveNativeChartRun(document.sourcePackage, run);
  if (resolved.kind !== "projected") return undefined;
  const intent = document.nativeChartDataIntent;
  if (
    intent &&
    intent.signature === run.signature &&
    intent.ownerPath === resolved.object.ownerPath &&
    intent.paragraphId === paragraphId
  ) {
    const parsed = parseNativeChartDataDraft(
      resolved.object.chart,
      intent.draft,
      { allowSourceFormulas: true, lockShape: true },
    );
    if (parsed.ok) return parsed.model;
  }
  return resolved.object.chart;
}
