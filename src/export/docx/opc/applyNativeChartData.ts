import JSZip from "jszip";
import type {
  EditorDocument,
  EditorDocxOpaqueObject,
  EditorDocxSourcePackage,
} from "@/core/model.js";
import { getDocumentParagraphs, findParagraphLocation } from "@/core/model.js";
import {
  auditOpaqueObjectPreservation,
  OpaqueObjectPreservationError,
} from "@/ooxml/word/opaqueObjects.js";
import {
  planNativeChartDataEdit,
  type NativeChartDataEditPlan,
} from "@/ooxml/word/nativeChartDataEdit.js";
import { patchNativeWorkbookEntries } from "@/ooxml/word/nativeChartWorkbook.js";
import { resolveNativeChartRun } from "@/ooxml/word/nativeChartSource.js";
import { parseNativeChartDataDraft } from "@/core/commands/nativeChartData.js";

/** Re-derive the chart/workbook plan from the immutable source snapshot. */
export function validateNativeChartDataIntent(
  document: EditorDocument,
  source: EditorDocxSourcePackage,
): NativeChartDataEditPlan | undefined {
  const intent = document.nativeChartDataIntent;
  if (!intent) return undefined;
  if (
    document.nativeSmartArtTextIntent ||
    document.opaqueDeletionIntents?.length ||
    document.opaqueRelocationIntent ||
    document.nativeChartResizeIntent ||
    document.nativeChartAnchorIntent ||
    document.settings?.documentProtection?.enforcement ||
    intent.ownerPath !== source.mainDocumentPart
  ) {
    throw Error("Invalid or conflicting chart data intent");
  }
  const matches = getDocumentParagraphs(document).flatMap((p) =>
    p.runs.flatMap((r) =>
      r.kind === "opaque" && r.opaque.signature === intent.signature
        ? [{ paragraph: p, run: r }]
        : [],
    ),
  );
  const selected = matches.length === 1 ? matches[0] : undefined;
  if (
    !selected ||
    selected.paragraph.id !== intent.paragraphId ||
    selected.run.id !== intent.runId ||
    selected.run.revision ||
    selected.run.sdtWrappers?.length ||
    selected.run.opaque.placement !== "inline" ||
    findParagraphLocation(document, selected.paragraph.id)?.zone !== "main"
  ) {
    throw Error("Chart data target was moved, copied or removed");
  }
  const resolved = resolveNativeChartRun(source, selected.run.opaque);
  if (resolved.kind !== "projected") {
    throw Error("Chart data target is not a supported source chart");
  }
  const parsed = parseNativeChartDataDraft(
    resolved.object.chart,
    intent.draft,
    { allowSourceFormulas: true, lockShape: true },
  );
  if (!parsed.ok) throw Error("Invalid chart data draft");
  const result = planNativeChartDataEdit(
    source,
    selected.run.opaque,
    parsed.model,
  );
  if (
    result.kind === "unchanged" ||
    result.kind !== "planned" ||
    result.plan.original.ownerPath !== intent.ownerPath ||
    result.plan.original.ordinal !== intent.ordinal ||
    result.plan.original.signature !== intent.signature
  ) {
    throw Error("Stale or unsupported chart data intent");
  }
  return result.plan;
}

export function expectedNativeChartData(plan: NativeChartDataEditPlan): {
  original: NativeChartDataEditPlan["original"];
  chartPath: string;
  workbookPath?: string;
} {
  return {
    original: plan.original,
    chartPath: plan.chartPath,
    ...(plan.workbookPath ? { workbookPath: plan.workbookPath } : {}),
  };
}

function findChartObject(
  packageSnapshot: EditorDocxSourcePackage,
  original: NativeChartDataEditPlan["original"],
): EditorDocxOpaqueObject | undefined {
  const matches = (packageSnapshot.opaqueObjects ?? []).filter(
    (object) =>
      object.ownerPath === original.ownerPath &&
      object.ordinal === original.ordinal &&
      object.signature === original.signature,
  );
  return matches.length === 1 ? matches[0] : undefined;
}

/** Patch only after ordinary source overlay and its unmodified-object audit. */
export async function applyNativeChartData(
  buffer: ArrayBuffer,
  source: EditorDocxSourcePackage,
  outputPackage: EditorDocxSourcePackage,
  plan: NativeChartDataEditPlan,
): Promise<ArrayBuffer> {
  const diagnostics = auditOpaqueObjectPreservation(source, outputPackage);
  if (diagnostics.length) throw new OpaqueObjectPreservationError(diagnostics);
  if (!findChartObject(outputPackage, plan.original)) {
    throw Error("Chart data target occurrence changed");
  }
  const sourceChart = source.parts[plan.chartPath];
  const outputChart = outputPackage.parts[plan.chartPath];
  if (
    !sourceChart ||
    !outputChart ||
    sourceChart.kind !== "xml" ||
    outputChart.kind !== "xml" ||
    outputChart.data !== sourceChart.data
  ) {
    throw Error("Chart data target part changed before apply");
  }
  const zip = await JSZip.loadAsync(buffer);
  if (!zip.file(plan.chartPath)) {
    throw Error("Missing chart part in export package");
  }
  zip.file(plan.chartPath, plan.chartXml);

  if (plan.workbookPath && plan.sheetUpdates.length > 0) {
    const workbookPart = outputPackage.parts[plan.workbookPath];
    const sourceWorkbook = source.parts[plan.workbookPath];
    if (
      !workbookPart ||
      !sourceWorkbook ||
      workbookPart.kind !== "binary" ||
      workbookPart.encoding !== "base64" ||
      workbookPart.data !== sourceWorkbook.data
    ) {
      throw Error("Chart workbook changed before apply");
    }
    if (!zip.file(plan.workbookPath)) {
      throw Error("Missing chart workbook in export package");
    }
    const patched = patchNativeWorkbookEntries(
      workbookPart.data,
      plan.sheetUpdates,
    );
    if (patched.kind !== "ok") {
      throw Error("Chart workbook patch failed: " + patched.reason);
    }
    zip.file(plan.workbookPath, patched.workbookBase64, { base64: true });
  }
  return zip.generateAsync({ type: "arraybuffer" });
}
