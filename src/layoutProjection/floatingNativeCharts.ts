import type {
  EditorDocxSourcePackage,
  EditorOpaqueRunData,
} from "@/core/model.js";
import type { NativeChartModel } from "@/ooxml/word/nativeChartModel.js";
import type { NativeChartAnchorPlacement } from "@/ooxml/word/nativeChartAnchor.js";
import { readNativeChartAnchor } from "@/ooxml/word/nativeChartAnchor.js";
import { resolveNativeChart } from "@/ooxml/word/nativeChartSource.js";
import type { FloatingExclusionRect } from "./floatingObjects.js";
import type { PlacedObject } from "./objectScene.js";
import { buildPlacedObject } from "./objectScene.js";

export interface FloatingNativeChart {
  chart: NativeChartModel;
  placement: NativeChartAnchorPlacement;
  width: number;
  height: number;
  chartPath: string;
  ownerPath: string;
  ordinal: number;
}

/**
 * Resolve an imported anchor without reinterpreting it as an image. The
 * relationship owner must be unique and in the main story. A pending
 * inline-to-anchor mutation is deliberately not consumed here: the caller
 * must first validate that intent against the document and its original run.
 */
export function projectFloatingNativeChart(
  source: EditorDocxSourcePackage | undefined,
  run: EditorOpaqueRunData,
): FloatingNativeChart | undefined {
  if (!source || run.objectKind !== "chart" || run.placement !== "anchor")
    return undefined;
  const matches = (source.opaqueObjects ?? []).filter(
    (object) =>
      object.kind === "chart" &&
      object.signature === run.signature &&
      object.fragmentXml === run.fragmentXml,
  );
  if (matches.length !== 1) return undefined;
  const object = matches[0]!;
  if (
    object.ownerPath !== source.mainDocumentPart ||
    object.geometry?.placement !== "anchor" ||
    !Number.isFinite(run.width) ||
    !Number.isFinite(run.height) ||
    run.width <= 0 ||
    run.height <= 0 ||
    run.width > 4096 ||
    run.height > 4096
  ) return undefined;
  const placement = readNativeChartAnchor(run);
  if (!placement) return undefined;
  const resolved = resolveNativeChart(source, object);
  if (resolved.kind !== "projected") return undefined;
  return {
    chart: resolved.object.chart,
    placement,
    width: run.width,
    height: run.height,
    chartPath: resolved.object.chartPath,
    ownerPath: object.ownerPath,
    ordinal: object.ordinal,
  };
}

/** All origins are in the same logical CSS-pixel coordinate space. */
export interface ChartReferenceOrigins {
  pageLeft: number;
  pageTop: number;
  marginLeft: number;
  marginTop: number;
  columnLeft: number;
  paragraphTop: number;
}

export interface ChartOccurrence {
  paragraphId: string;
  sourceRunId: string;
  startOffset: number;
  pageIndex: number;
  columnIndex?: number;
}

export interface FloatingChartSceneEntry {
  object: PlacedObject;
  chart: FloatingNativeChart;
  sourceRunId: string;
}

/**
 * Resolve placement once, for both painters and the hit-test scene.
 * Margin and column are intentionally distinct reference spaces.
 * No collision solving, page clamping or transform invented by this layer.
 */
export function placeFloatingNativeChart(
  chart: FloatingNativeChart,
  origins: ChartReferenceOrigins,
  occurrence: ChartOccurrence,
): FloatingChartSceneEntry | undefined {
  const p = chart.placement;
  if (
    !Object.values(origins).every(Number.isFinite) ||
    !Number.isFinite(p.x) ||
    !Number.isFinite(p.y) ||
    !Number.isFinite(chart.width) ||
    !Number.isFinite(chart.height) ||
    chart.width <= 0 ||
    chart.height <= 0 ||
    !Number.isSafeInteger(occurrence.startOffset) ||
    occurrence.startOffset < 0 ||
    !Number.isSafeInteger(occurrence.pageIndex) ||
    occurrence.pageIndex < 0
  ) return undefined;
  const xBase =
    p.horizontal === "page" ? origins.pageLeft :
      p.horizontal === "margin" ? origins.marginLeft : origins.columnLeft;
  const yBase =
    p.vertical === "page" ? origins.pageTop :
      p.vertical === "margin" ? origins.marginTop : origins.paragraphTop;
  return {
    chart,
    sourceRunId: occurrence.sourceRunId,
    object: buildPlacedObject({
      kind: "chart",
      floating: true,
      paragraphId: occurrence.paragraphId,
      startOffset: occurrence.startOffset,
      endOffset: occurrence.startOffset + 1,
      zone: "main",
      pageIndex: occurrence.pageIndex,
      columnIndex: occurrence.columnIndex,
      left: xBase + p.x,
      top: yBase + p.y,
      width: chart.width,
      height: chart.height,
      behindDoc: p.wrap === "behind",
    }),
  };
}

/** Stable layer ordering; equal relativeHeight uses source/story order. */
export function orderFloatingChartLayer(
  entries: readonly FloatingChartSceneEntry[],
  behindText: boolean,
): FloatingChartSceneEntry[] {
  return entries
    .filter((entry) => entry.object.behindDoc === behindText)
    .slice()
    .sort((a, b) =>
      a.chart.placement.relativeHeight - b.chart.placement.relativeHeight ||
      a.chart.ordinal - b.chart.ordinal ||
      a.object.instanceId.localeCompare(b.object.instanceId),
    );
}

/**
 * Convert page-space bounds to the paragraph composer's local coordinate
 * space. Only the matching page/column consumes exclusions. Front/behind
 * charts never affect line flow. A full-width square exclusion is treated
 * as top-and-bottom to avoid the generic line composer's empty-gap fallback.
 */
export function floatingChartExclusions(
  entries: readonly FloatingChartSceneEntry[],
  context: {
    pageIndex: number;
    columnIndex?: number;
    left: number;
    top: number;
    contentWidth: number;
  },
): FloatingExclusionRect[] {
  if (
    !Number.isFinite(context.left) ||
    !Number.isFinite(context.top) ||
    !Number.isFinite(context.contentWidth) ||
    context.contentWidth <= 0
  ) return [];
  const exclusions: FloatingExclusionRect[] = [];
  for (const entry of entries) {
    const { object, chart, sourceRunId } = entry;
    const p = chart.placement;
    if (
      object.pageIndex !== context.pageIndex ||
      object.columnIndex !== context.columnIndex ||
      (p.wrap !== "square" && p.wrap !== "topAndBottom")
    ) continue;
    const d = p.distances;
    if (!Object.values(d).every((v) => Number.isFinite(v) && v >= 0))
      continue;
    const b = object.bounds;
    const x = b.left - d.left - context.left;
    const y = b.top - d.top - context.top;
    const width = b.width + d.left + d.right;
    const height = b.height + d.top + d.bottom;
    if (![x, y, width, height].every(Number.isFinite)) continue;
    if (p.wrap === "square" && (x >= context.contentWidth || x + width <= 0))
      continue;
    exclusions.push({
      x,
      y,
      width,
      height,
      wrap: p.wrap === "topAndBottom" || (x <= 0 && x + width >= context.contentWidth)
        ? "topAndBottom" : "square",
      sourceRunId,
    });
  }
  return exclusions;
}
