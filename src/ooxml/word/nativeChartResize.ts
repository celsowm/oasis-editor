import { DOMParser, type Element as XmlElement } from "@xmldom/xmldom";
import type {
  EditorDocxOpaqueObject,
  EditorDocxSourcePackage,
  EditorOpaqueRunData,
} from "@/core/model.js";
import type { ObjectFrame } from "@/core/geometry/objectTransform.js";
import { EMU_PER_PX } from "@/core/units.js";
import { projectOpaqueRunElement } from "./opaqueObjects.js";
import { resolveNativeChartRun } from "./nativeChartSource.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const WP =
  "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const C = "http://schemas.openxmlformats.org/drawingml/2006/chart";

export interface NativeChartResizePlan {
  original: Pick<EditorDocxOpaqueObject, "ownerPath" | "ordinal" | "signature">;
  originalRun: EditorOpaqueRunData;
  resizedRun: EditorOpaqueRunData;
  extentEmu: { cx: number; cy: number };
  chartPath: string;
  workbookPath?: string;
}

export type NativeChartResizeResult =
  | { kind: "planned"; plan: NativeChartResizePlan }
  | { kind: "unsupported"; reason: string };

function refuse(reason: string): NativeChartResizeResult {
  return { kind: "unsupported", reason };
}

function direct(parent: XmlElement, ns: string, local: string): XmlElement[] {
  return Array.from(parent.childNodes).filter(
    (node): node is XmlElement =>
      node.nodeType === 1 &&
      (node as XmlElement).namespaceURI === ns &&
      (node as XmlElement).localName === local,
  );
}

function parse(fragment: string): XmlElement {
  if (
    fragment.length > 4_000_000 ||
    /<!\s*(?:DOCTYPE|ENTITY)\b/i.test(fragment)
  ) {
    throw Error("unsafe-chart-fragment");
  }
  const root = new DOMParser({
    onError: (): never => {
      throw Error("malformed-chart-fragment");
    },
  }).parseFromString(fragment, "application/xml").documentElement;
  if (!root) throw Error("missing-chart-fragment");
  return root;
}

/**
 * E1: plan an inline chart resize from the canonical Engine 3.x frame.
 * No mutation of the document, source package, chart XML or workbook.
 * Rotation, flipping, anchors and source-edit authorization are deliberately
 * outside this slice. A caller must not commit a plan until the export
 * preservation audit can authorize exactly this extent-only replacement.
 */
export function planNativeChartResize(
  source: EditorDocxSourcePackage | undefined,
  run: EditorOpaqueRunData,
  frame: ObjectFrame,
): NativeChartResizeResult {
  if (
    !Number.isFinite(frame.width) ||
    !Number.isFinite(frame.height) ||
    !Number.isFinite(frame.center.x) ||
    !Number.isFinite(frame.center.y) ||
    frame.width < 24 ||
    frame.height < 24 ||
    frame.width > 4096 ||
    frame.height > 4096 ||
    frame.rotationDeg !== 0 ||
    frame.flipX ||
    frame.flipY
  ) {
    return refuse("unsupported-chart-frame");
  }
  if (!source) return refuse("missing-source");
  const resolved = resolveNativeChartRun(source, run);
  if (resolved.kind !== "projected") return refuse(resolved.reason);
  const identity = resolved.object;
  const originals = (source.opaqueObjects ?? []).filter(
    (object) =>
      object.ownerPath === identity.ownerPath &&
      object.ordinal === identity.ordinal &&
      object.signature === run.signature &&
      object.fragmentXml === run.fragmentXml,
  );
  const original = originals.length === 1 ? originals[0] : undefined;
  if (!original || original.ownerPath !== source.mainDocumentPart) {
    return refuse("unsupported-chart-owner");
  }
  try {
    const root = parse(run.fragmentXml);
    if (root.namespaceURI !== W || root.localName !== "drawing") {
      return refuse("unsupported-chart-wrapper");
    }
    const placements = direct(root, WP, "inline");
    if (placements.length !== 1 || direct(root, WP, "anchor").length !== 0) {
      return refuse("unsupported-chart-placement");
    }
    const inline = placements[0]!;
    const extents = direct(inline, WP, "extent");
    const graphic = direct(inline, A, "graphic");
    const data =
      graphic.length === 1 ? direct(graphic[0]!, A, "graphicData") : [];
    if (
      extents.length !== 1 ||
      data.length !== 1 ||
      direct(data[0]!, C, "chart").length !== 1 ||
      root.getElementsByTagNameNS(WP, "extent").length !== 1
    ) {
      return refuse("ambiguous-chart-geometry");
    }
    // Respect the drawing's explicit aspect lock rather than silently
    // changing proportions on an object that may be protected by Word.
    const locks = Array.from(
      root.getElementsByTagNameNS(A, "graphicFrameLocks"),
    );
    if (
      locks.some((lock) =>
        ["1", "true", "on"].includes(lock.getAttribute("noResize") ?? ""),
      )
    ) {
      return refuse("chart-resize-locked");
    }
    const extent = extents[0]!;
    const oldCx = Number(extent.getAttribute("cx"));
    const oldCy = Number(extent.getAttribute("cy"));
    if (
      !Number.isSafeInteger(oldCx) ||
      !Number.isSafeInteger(oldCy) ||
      oldCx <= 0 ||
      oldCy <= 0
    ) {
      return refuse("invalid-original-extent");
    }
    const cx = Math.round(frame.width * EMU_PER_PX);
    const cy = Math.round(frame.height * EMU_PER_PX);
    if (
      locks.some((lock) =>
        ["1", "true", "on"].includes(lock.getAttribute("noChangeAspect") ?? ""),
      ) &&
      Math.abs(cx / cy - oldCx / oldCy) > 1 / Math.min(cx, cy)
    ) {
      return refuse("chart-aspect-locked");
    }
    extent.setAttribute("cx", String(cx));
    extent.setAttribute("cy", String(cy));
    const resizedRun = projectOpaqueRunElement(root);
    if (!resizedRun || resizedRun.objectKind !== "chart") {
      return refuse("chart-reprojection-failed");
    }
    if (
      JSON.stringify(resizedRun.relationshipIds) !==
      JSON.stringify(run.relationshipIds)
    ) {
      return refuse("chart-relationships-changed");
    }
    // Reverse only the two authorized attributes and reproject. The entire
    // original expanded-name signature must be recoverable.
    extent.setAttribute("cx", String(oldCx));
    extent.setAttribute("cy", String(oldCy));
    if (projectOpaqueRunElement(root)?.signature !== run.signature) {
      return refuse("chart-non-extent-change");
    }
    return {
      kind: "planned",
      plan: {
        original: {
          ownerPath: original.ownerPath,
          ordinal: original.ordinal,
          signature: original.signature,
        },
        originalRun: run,
        resizedRun,
        extentEmu: { cx, cy },
        chartPath: identity.chartPath,
        ...(identity.workbookPath
          ? { workbookPath: identity.workbookPath }
          : {}),
      },
    };
  } catch (error) {
    return refuse(
      error instanceof Error ? error.message : "chart-resize-failed",
    );
  }
}
