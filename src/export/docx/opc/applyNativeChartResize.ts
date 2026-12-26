import JSZip from "jszip";
import { DOMParser, XMLSerializer } from "@xmldom/xmldom";
import type {
  EditorDocument,
  EditorDocxSourcePackage,
  EditorDocxOpaqueObject,
} from "@/core/model.js";
import { getDocumentParagraphs, findParagraphLocation } from "@/core/model.js";
import { EMU_PER_PX } from "@/core/units.js";
import {
  projectOpaqueRunElement,
  auditOpaqueObjectPreservation,
  OpaqueObjectPreservationError,
} from "@/ooxml/word/opaqueObjects.js";
import {
  planNativeChartResize,
  type NativeChartResizePlan,
} from "@/ooxml/word/nativeChartResize.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const WP =
  "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";

/** Re-derive the plan from the original snapshot, never trust stored XML. */
export function validateNativeChartResizeIntent(
  document: EditorDocument,
  source: EditorDocxSourcePackage,
): NativeChartResizePlan | undefined {
  const intent = document.nativeChartResizeIntent;
  if (!intent) return undefined;
  if (
    document.opaqueDeletionIntents?.length ||
    document.opaqueRelocationIntent ||
    document.nativeChartAnchorIntent ||
    document.nativeSmartArtTextIntent ||
    document.nativeChartDataIntent ||
    document.settings?.documentProtection?.enforcement ||
    intent.ownerPath !== source.mainDocumentPart ||
    !Number.isSafeInteger(intent.cx) ||
    !Number.isSafeInteger(intent.cy)
  )
    throw Error("Invalid or conflicting chart resize intent");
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
    findParagraphLocation(document, selected.paragraph.id)?.zone !== "main"
  )
    throw Error("Chart resize target was moved, copied or removed");
  const plan = planNativeChartResize(source, selected.run.opaque, {
    center: { x: 0, y: 0 },
    width: intent.cx / EMU_PER_PX,
    height: intent.cy / EMU_PER_PX,
    rotationDeg: 0,
  });
  if (
    plan.kind !== "planned" ||
    plan.plan.original.ordinal !== intent.ordinal ||
    plan.plan.original.ownerPath !== intent.ownerPath ||
    plan.plan.extentEmu.cx !== intent.cx ||
    plan.plan.extentEmu.cy !== intent.cy ||
    plan.plan.resizedRun.width !== selected.run.opaque.width ||
    plan.plan.resizedRun.height !== selected.run.opaque.height
  )
    throw Error("Stale or invalid chart resize dimensions");
  return plan.plan;
}

export function expectedNativeChartResize(
  source: EditorDocxSourcePackage,
  plan: NativeChartResizePlan,
): {
  original: NativeChartResizePlan["original"];
  expected: EditorDocxOpaqueObject;
} {
  const original = source.opaqueObjects?.find(
    (o) =>
      o.ownerPath === plan.original.ownerPath &&
      o.ordinal === plan.original.ordinal &&
      o.signature === plan.original.signature,
  );
  if (!original || !original.geometry) throw Error("Missing resize source");
  return {
    original: plan.original,
    expected: {
      ...original,
      signature: plan.resizedRun.signature,
      fragmentXml: plan.resizedRun.fragmentXml,
      geometry: {
        ...original.geometry,
        widthEmu: plan.extentEmu.cx,
        heightEmu: plan.extentEmu.cy,
      },
    },
  };
}

/** Patch only after ordinary source overlay and its unmodified-object audit. */
export async function applyNativeChartResize(
  buffer: ArrayBuffer,
  source: EditorDocxSourcePackage,
  outputPackage: EditorDocxSourcePackage,
  plan: NativeChartResizePlan,
): Promise<ArrayBuffer> {
  const diagnostics = auditOpaqueObjectPreservation(source, outputPackage);
  if (diagnostics.length) throw new OpaqueObjectPreservationError(diagnostics);
  const object = outputPackage.opaqueObjects?.find(
    (o) =>
      o.ownerPath === plan.original.ownerPath &&
      o.ordinal === plan.original.ordinal &&
      o.signature === plan.original.signature,
  );
  if (!object) throw Error("Resize target occurrence changed");
  const zip = await JSZip.loadAsync(buffer);
  const path = plan.original.ownerPath;
  const xml = await zip.file(path)?.async("string");
  if (!xml || /<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xml))
    throw Error("Missing or unsafe resize story");
  const doc = new DOMParser({
    onError: (): never => {
      throw Error("Malformed resize story");
    },
  }).parseFromString(xml, "application/xml");
  const drawings = Array.from(doc.getElementsByTagNameNS(W, "drawing"));
  const matches = drawings.filter(
    (el) => projectOpaqueRunElement(el)?.signature === plan.original.signature,
  );
  if (matches.length !== 1) throw Error("Ambiguous resize target");
  const target = matches[0]!;
  const extents = target.getElementsByTagNameNS(WP, "extent");
  if (extents.length !== 1) throw Error("Ambiguous resize extent");
  extents[0]!.setAttribute("cx", String(plan.extentEmu.cx));
  extents[0]!.setAttribute("cy", String(plan.extentEmu.cy));
  if (projectOpaqueRunElement(target)?.signature !== plan.resizedRun.signature)
    throw Error("Unexpected resize fragment");
  zip.file(path, new XMLSerializer().serializeToString(doc));
  return zip.generateAsync({ type: "arraybuffer" });
}
