import type {
  EditorDocxSourcePackage,
  EditorDocument,
  EditorLayoutLine,
  EditorLayoutBlock,
  EditorOpaqueRunData,
} from "@/core/model.js";
import { getDocumentSections, getPageContentWidth, resolveEffectiveParagraphStyle } from "@/core/model.js";
import { layoutDecoratedChart } from "@/ooxml/word/nativeChartDecorations.js";
import { measureChartPreviewText } from "@/ooxml/word/nativeChartPreviewStyle.js";
import type { DecoratedChartScene } from "@/ooxml/word/nativeChartDecorations.js";
import type { NativeChartModel } from "@/ooxml/word/nativeChartModel.js";
import type { NativeChartAnchorPlacement } from "@/ooxml/word/nativeChartAnchor.js";
import { readNativeChartAnchor } from "@/ooxml/word/nativeChartAnchor.js";
import { resolveNativeChart } from "@/ooxml/word/nativeChartSource.js";
import type { FloatingExclusionRect } from "./floatingObjects.js";
import type { PlacedObject } from "./objectScene.js";
import { buildPlacedObject } from "./objectScene.js";
import { getParagraphBorderInsets } from "./paragraphBorders.js";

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

/** Production subset: simple single-column, body-story square/front/behind and bounded top-and-bottom wrap.
 * All other anchor modes retain their existing opaque fallback. Require
 * enough free horizontal space and exclude negative offsets and collisions
 * that need the page-wide placement solver. */
export function collectBodyFloatingCharts(
  document: EditorDocument,
): ReadonlyMap<string, ReadonlyMap<string, FloatingNativeChart>> {
  const result = new Map<string, ReadonlyMap<string, FloatingNativeChart>>();
  if (!document.sourcePackage?.opaqueObjects?.length) return result;
  for (const section of getDocumentSections(document)) {
    if ((section.pageSettings.columns?.count ?? 1) !== 1) continue;
    const width = getPageContentWidth(section.pageSettings);
    for (const block of section.blocks) {
      if (block.type !== "paragraph") continue;
      const candidates = block.runs.filter((r) => r.kind === "opaque" && r.opaque.placement === "anchor" && r.opaque.objectKind === "chart");
      if (candidates.length !== 1) continue;
      const run = candidates[0]!;
      if (run.kind !== "opaque" || run.revision || run.sdtWrappers?.length) continue;
      const chart = projectFloatingNativeChart(document.sourcePackage, run.opaque);
      if (!chart) continue;
      const p = chart.placement;
      if (
        p.horizontal !== "column" || p.vertical !== "paragraph" ||
        !["square", "front", "behind", "topAndBottom"].includes(p.wrap) || !p.allowOverlap ||
        p.x < p.distances.left || p.y < p.distances.top ||
        p.x + chart.width + p.distances.right > width - (p.wrap === "square" ? 24 : 0) ||
        p.y + chart.height + p.distances.bottom > section.pageSettings.height -
          section.pageSettings.margins.top - section.pageSettings.margins.bottom
      ) continue;
      // The first top-and-bottom slice is an anchor-only paragraph whose
      // exclusion starts at its top. Keep complex split anchors opaque until
      // page-local recomposition is implemented. Reserve room for its caret.
      if (p.wrap === "topAndBottom" && (
        block.runs.some((r) => r.id !== run.id && r.text.length > 0) ||
        Math.abs(p.y - p.distances.top) > 0.001 ||
        p.y + chart.height + p.distances.bottom + 64 >
          section.pageSettings.height - section.pageSettings.margins.top -
          section.pageSettings.margins.bottom
      )) continue;
      const scene = layoutDecoratedChart(chart.chart, chart.width, chart.height, { measure: measureChartPreviewText });
      if (scene.kind !== "scene") continue;
      result.set(block.id, new Map([[run.id, chart]]));
    }
  }
  return result;
}

export interface PlacedChartPaint {
  entry: FloatingChartSceneEntry;
  scene: DecoratedChartScene;
}

/** Shared render projection for the qualified body paragraph subset. */
export function collectParagraphChartPaint(
  lines: readonly EditorLayoutLine[],
  originX: number,
  originY: number,
  pageIndex: number,
): PlacedChartPaint[] {
  const entries: PlacedChartPaint[] = [];
  const seen = new Set<string>();
  for (const line of lines) {
    for (const fragment of line.fragments) {
      const chart = fragment.floatingChart;
      if (!chart || seen.has(fragment.runId)) continue;
      seen.add(fragment.runId);
      const entry = placeFloatingNativeChart(chart, {
        pageLeft: 0, pageTop: 0, marginLeft: 0, marginTop: 0,
        columnLeft: originX, paragraphTop: originY,
      }, {
        paragraphId: fragment.paragraphId, sourceRunId: fragment.runId,
        startOffset: fragment.startOffset, pageIndex,
      });
      const scene = layoutDecoratedChart(chart.chart, chart.width, chart.height, { measure: measureChartPreviewText });
      if (entry && scene.kind === "scene") entries.push({ entry, scene: scene.scene });
    }
  }
  return entries;
}

/**
 * Collect a block-list's charts before painting any of its text. All chart
 * layers share the same canonical origins and deterministic z-order. In
 * production these lists are single-column body stories; unqualified
 * headers, notes and table cells never carry a floatingChart fragment.
 */
export function collectBlockListChartPaint(
  blocks: readonly EditorLayoutBlock[],
  document: EditorDocument,
  originX: number,
  originY: number,
  pageIndex: number,
): { behind: PlacedChartPaint[]; front: PlacedChartPaint[] } {
  const entries: PlacedChartPaint[] = [];
  let cursorY = originY;
  for (const block of blocks) {
    if (block.sourceBlock.type === "paragraph" && block.layout &&
        block.layout.lines.some((line) => line.fragments.some((f) => f.floatingChart))) {
      const style = resolveEffectiveParagraphStyle(block.sourceBlock.style, document.styles);
      const spacingBefore = block.layout.startOffset === 0 ? (style.spacingBefore ?? 0) : 0;
      const textTop = cursorY + spacingBefore + getParagraphBorderInsets(style).top;
      entries.push(...collectParagraphChartPaint(block.layout.lines, originX, textTop, pageIndex));
    }
    cursorY += Math.max(0, block.estimatedHeight);
  }
  const byEntry = new Map(entries.map((paint) => [paint.entry, paint]));
  const placed = entries.map((paint) => paint.entry);
  const layer = (behind: boolean): PlacedChartPaint[] =>
    orderFloatingChartLayer(placed, behind).map((entry) => byEntry.get(entry)!);
  return { behind: layer(true), front: layer(false) };
}
