import { DOMParser } from "@xmldom/xmldom";
import type { EditorOpaqueRunData } from "@/core/model/types/nodes.js";
import type {
  EditorDocxOpaqueObject,
  EditorDocxSourcePackage,
  EditorOpcPart,
} from "@/core/model/types/docxSourcePackage.js";
import { parseNativeChart, type NativeChartModel } from "./nativeChartModel.js";
import { parseNativeChartEx } from "./nativeChartExModel.js";

const C = "http://schemas.openxmlformats.org/drawingml/2006/chart";
const CX = "http://schemas.microsoft.com/office/drawing/2014/chartex";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const CHART_TYPE =
  "application/vnd.openxmlformats-officedocument.drawingml.chart+xml";
const CHART_EX_REL =
  "http://schemas.microsoft.com/office/2014/relationships/chartEx";
const CHART_EX_TYPE = "application/vnd.ms-office.chartex+xml";
const XLSX_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export interface ResolvedNativeChart {
  ownerPath: string;
  ordinal: number;
  relationshipId: string;
  chartPath: string;
  chart: NativeChartModel;
  workbookPath?: string;
}

export type NativeChartResolution =
  | { kind: "projected"; object: ResolvedNativeChart }
  | { kind: "opaque"; reason: string };

function ownedPart(
  source: EditorDocxSourcePackage,
  path: string,
): EditorOpcPart | undefined {
  return Object.hasOwn(source.parts, path) ? source.parts[path] : undefined;
}

function resolveInternal(
  source: EditorDocxSourcePackage,
  ownerPath: string,
  id: string,
  relationshipType: string,
): EditorOpcPart {
  const matches = (ownedPart(source, ownerPath)?.relationships ?? []).filter(
    (rel) => rel.id === id,
  );
  if (matches.length !== 1)
    throw new Error("missing-or-ambiguous-relationship");
  const rel = matches[0]!;
  if (rel.type !== relationshipType) throw new Error("wrong-relationship-type");
  if (rel.targetMode === "External") throw new Error("external-relationship");
  const part = rel.resolvedTarget && ownedPart(source, rel.resolvedTarget);
  if (!part) throw new Error("missing-or-unsafe-target");
  return part;
}

/**
 * On-demand typed view of one opaque chart in the captured OPC inventory.
 * The original fragment, source parts and workbook remain immutable.
 * Never use story-wide first-chart lookup: relationship IDs are owner-local.
 */
export function resolveNativeChart(
  source: EditorDocxSourcePackage,
  object: EditorDocxOpaqueObject,
): NativeChartResolution {
  try {
    if (object.kind !== "chart" || object.issues.length) {
      throw new Error("not-safe-chart-object");
    }
    if (
      object.fragmentXml.length > 4_000_000 ||
      /<!\s*(?:DOCTYPE|ENTITY)\b/i.test(object.fragmentXml)
    ) {
      throw new Error("unsafe-chart-fragment");
    }
    const document = new DOMParser().parseFromString(
      object.fragmentXml,
      "application/xml",
    );
    const classicRefs = document.getElementsByTagNameNS(C, "chart");
    const chartExRefs = document.getElementsByTagNameNS(CX, "chart");
    if (classicRefs.length + chartExRefs.length !== 1) {
      throw new Error("ambiguous-chart-reference");
    }
    const isChartEx = chartExRefs.length === 1;
    const reference = isChartEx ? chartExRefs[0]! : classicRefs[0]!;
    const relationshipId = reference.getAttributeNS(R, "id");
    if (!relationshipId || !object.relationshipIds.includes(relationshipId)) {
      throw new Error("missing-chart-reference");
    }
    const chartPart = resolveInternal(
      source,
      object.ownerPath,
      relationshipId,
      isChartEx ? CHART_EX_REL : R + "/chart",
    );
    if (
      chartPart.kind !== "xml" ||
      chartPart.encoding !== "utf8" ||
      chartPart.contentType !== (isChartEx ? CHART_EX_TYPE : CHART_TYPE) ||
      !object.partPaths.includes(chartPart.path)
    ) {
      throw new Error("unsupported-chart-part");
    }
    const projected = isChartEx
      ? parseNativeChartEx(chartPart.data)
      : parseNativeChart(chartPart.data);
    if (projected.kind === "opaque") return projected;
    const chart = projected.chart;
    let workbookPath: string | undefined;
    if (chart.externalDataRelationshipId) {
      const workbook = resolveInternal(
        source,
        chartPart.path,
        chart.externalDataRelationshipId,
        R + "/package",
      );
      if (
        workbook.kind !== "binary" ||
        workbook.encoding !== "base64" ||
        workbook.contentType !== XLSX_TYPE ||
        !object.partPaths.includes(workbook.path)
      ) {
        throw new Error("unsupported-workbook-part");
      }
      workbookPath = workbook.path;
    }
    return {
      kind: "projected",
      object: {
        ownerPath: object.ownerPath,
        ordinal: object.ordinal,
        relationshipId,
        chartPath: chartPart.path,
        chart,
        ...(workbookPath ? { workbookPath } : {}),
      },
    };
  } catch (error) {
    return {
      kind: "opaque",
      reason: error instanceof Error ? error.message : "invalid-chart-source",
    };
  }
}

/** Read-only projection of the imported inventory; no duplicate model state. */
export function resolveNativeCharts(
  source: EditorDocxSourcePackage,
): NativeChartResolution[] {
  return (source.opaqueObjects ?? [])
    .filter((object) => object.kind === "chart")
    .map((object) => resolveNativeChart(source, object));
}

/**
 * Conservative bridge for render fragments which do not carry story identity.
 * Never guess an owner when identical XML occurs in multiple stories.
 */
export function resolveNativeChartRun(
  source: EditorDocxSourcePackage | undefined,
  run: EditorOpaqueRunData,
): NativeChartResolution {
  if (!source || run.objectKind !== "chart" || run.placement !== "inline") {
    return { kind: "opaque", reason: "unsupported-chart-run" };
  }
  const matches = (source.opaqueObjects ?? []).filter(
    (object) =>
      object.kind === "chart" &&
      object.signature === run.signature &&
      object.fragmentXml === run.fragmentXml,
  );
  if (matches.length !== 1) {
    return { kind: "opaque", reason: "ambiguous-or-missing-chart-owner" };
  }
  return resolveNativeChart(source, matches[0]!);
}
