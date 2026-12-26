import JSZip from "jszip";
import { DOMParser, XMLSerializer } from "@xmldom/xmldom";
import type {
  EditorDocument,
  EditorDocxSourcePackage,
  EditorDocxOpaqueObject,
} from "@/core/model.js";
import { getDocumentParagraphs, findParagraphLocation } from "@/core/model.js";
import {
  auditOpaqueObjectPreservation,
  OpaqueObjectPreservationError,
  projectOpaqueRunElement,
} from "@/ooxml/word/opaqueObjects.js";
import type { NativeChartAnchorPlan } from "@/ooxml/word/nativeChartAnchor.js";
import { planNativeChartAnchorEdit } from "@/ooxml/word/nativeChartAnchor.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

export function validateNativeChartAnchorIntent(
  document: EditorDocument,
  source: EditorDocxSourcePackage,
): NativeChartAnchorPlan | undefined {
  const intent = document.nativeChartAnchorIntent;
  if (!intent) return undefined;
  if (
    document.nativeChartResizeIntent ||
    document.nativeSmartArtTextIntent ||
    document.nativeChartDataIntent ||
    document.opaqueDeletionIntents?.length ||
    document.opaqueRelocationIntent ||
    document.settings?.documentProtection?.enforcement ||
    intent.ownerPath !== source.mainDocumentPart
  )
    throw Error("Invalid or conflicting chart anchor intent");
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
    throw Error("Chart anchor target was moved, copied or removed");
  const result = planNativeChartAnchorEdit(
    source,
    selected.run.opaque,
    intent.placement,
  );
  if (
    result.kind !== "planned" ||
    result.plan.original.ownerPath !== intent.ownerPath ||
    result.plan.original.ordinal !== intent.ordinal
  )
    throw Error("Invalid chart anchor placement");
  return result.plan;
}

/** The audit authorizes exactly one re-derived same-story chart replacement. */
export function expectedNativeChartAnchor(
  source: EditorDocxSourcePackage,
  plan: NativeChartAnchorPlan,
): {
  original: NativeChartAnchorPlan["original"];
  expected: EditorDocxOpaqueObject;
} {
  const original = source.opaqueObjects?.find(
    (o) =>
      o.ownerPath === plan.original.ownerPath &&
      o.ordinal === plan.original.ordinal &&
      o.signature === plan.original.signature,
  );
  if (!original?.geometry) throw Error("Missing anchor source");
  const wrap = plan.placement.wrap;
  return {
    original: plan.original,
    expected: {
      ...original,
      fragmentXml: plan.anchoredRun.fragmentXml,
      signature: plan.anchoredRun.signature,
      geometry: {
        ...original.geometry,
        placement: "anchor",
        wrap:
          wrap === "square"
            ? "wrapSquare"
            : wrap === "topAndBottom"
              ? "wrapTopAndBottom"
              : "wrapNone",
        relativeHeight: String(plan.placement.relativeHeight),
      },
    },
  };
}

/** Apply only after the ordinary source overlay has preserved all originals. */
export async function applyNativeChartAnchor(
  buffer: ArrayBuffer,
  source: EditorDocxSourcePackage,
  outputPackage: EditorDocxSourcePackage,
  plan: NativeChartAnchorPlan,
): Promise<ArrayBuffer> {
  const diagnostics = auditOpaqueObjectPreservation(source, outputPackage);
  if (diagnostics.length) throw new OpaqueObjectPreservationError(diagnostics);
  const original = outputPackage.opaqueObjects?.find(
    (o) =>
      o.ownerPath === plan.original.ownerPath &&
      o.ordinal === plan.original.ordinal &&
      o.signature === plan.original.signature,
  );
  if (!original) throw Error("Anchor target occurrence changed");
  const zip = await JSZip.loadAsync(buffer);
  const path = plan.original.ownerPath;
  const xml = await zip.file(path)?.async("string");
  if (!xml || /<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xml))
    throw Error("Missing or unsafe anchor story");
  const parser = new DOMParser({
    onError: (): never => {
      throw Error("Malformed anchor XML");
    },
  });
  const doc = parser.parseFromString(xml, "application/xml");
  const matches = Array.from(doc.getElementsByTagNameNS(W, "drawing")).filter(
    (el) => projectOpaqueRunElement(el)?.signature === plan.original.signature,
  );
  if (matches.length !== 1) throw Error("Ambiguous anchor target");
  const target = matches[0]!;
  const replacement = parser.parseFromString(
    plan.anchoredRun.fragmentXml,
    "application/xml",
  ).documentElement;
  if (
    !replacement ||
    projectOpaqueRunElement(replacement)?.signature !==
      plan.anchoredRun.signature
  )
    throw Error("Unexpected anchored fragment");
  const imported = doc.importNode(replacement, true);
  if (!target.parentNode) throw Error("Missing anchor parent");
  target.parentNode.replaceChild(imported, target);
  zip.file(path, new XMLSerializer().serializeToString(doc));
  return zip.generateAsync({ type: "arraybuffer" });
}
