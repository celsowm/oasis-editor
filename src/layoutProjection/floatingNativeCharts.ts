import type {
  EditorDocxSourcePackage,
  EditorDocument,
  EditorLayoutLine,
  EditorLayoutBlock,
  EditorLayoutPage,
  EditorPageSettings,
  EditorOpaqueRunData,
} from "@/core/model.js";
import { getDocumentSections, getPageContentWidth, getPageColumnRects, getPageBodyTop, resolveEffectiveParagraphStyle } from "@/core/model.js";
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
    /** Physical-page projection: intersect all columns, not just the anchor track. */
    crossColumn?: boolean;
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
      (!context.crossColumn && object.columnIndex !== context.columnIndex) ||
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

/** Production subset: body-story non-excluding anchors across columns and
 * single-column local square and bounded top-and-bottom wrap.
 * All other anchor modes retain their existing opaque fallback. Require
 * enough free horizontal space and exclude negative offsets and collisions
 * that need the page-wide placement solver. */
export function collectBodyFloatingCharts(
  document: EditorDocument,
): ReadonlyMap<string, ReadonlyMap<string, FloatingNativeChart>> {
  const result = new Map<string, ReadonlyMap<string, FloatingNativeChart>>();
  if (!hasImportedFloatingCharts(document)) return result;
  const sections = getDocumentSections(document);
  for (const section of sections) {
    const settings = section.pageSettings;
    const multiColumn = (settings.columns?.count ?? 1) > 1;
    const width = getPageContentWidth(settings);
    const minColumnWidth = multiColumn
      ? Math.min(...getPageColumnRects(settings).map((rect) => rect.width))
      : width;
    for (const block of section.blocks) {
      if (block.type !== "paragraph") continue;
      const candidates = block.runs.filter((r) => r.kind === "opaque" && r.opaque.placement === "anchor" && r.opaque.objectKind === "chart");
      if (candidates.length !== 1) continue;
      const run = candidates[0]!;
      if (run.kind !== "opaque" || run.revision || run.sdtWrappers?.length) continue;
      const chart = projectFloatingNativeChart(document.sourcePackage, run.opaque);
      if (!chart) continue;
      const p = chart.placement;
      const excludesText = p.wrap === "square" || p.wrap === "topAndBottom";
      const bodyHeight = settings.height - settings.margins.top - settings.margins.bottom;
      // Cross-column wrapping is initially limited to fixed page/margin
      // square anchors in an isolated, equal-width section. The track
      // driver must qualify its second pass before any such chart paints.
      const crossColumn = multiColumn && isFixedPageSquareChart(chart) &&
        sections.length === 1 && settings.columns?.equalWidth !== false &&
        !document.settings?.mirrorMargins && !document.footnotes && !document.endnotes &&
        ![section.header, section.firstPageHeader, section.evenPageHeader,
          section.footer, section.firstPageFooter, section.evenPageFooter].some((story) => story?.length) &&
        section.blocks.every((b) => b.type === "paragraph");
      if (excludesText && !crossColumn && (
        multiColumn || p.horizontal !== "column" || p.vertical !== "paragraph"
      )) continue;
      const horizontalLimit = p.horizontal === "page" ? settings.width
        : p.horizontal === "margin" ? width : minColumnWidth;
      const verticalLimit = p.vertical === "page" ? settings.height : bodyHeight;
      if (
        !p.allowOverlap ||
        p.x < p.distances.left || p.y < p.distances.top ||
        p.x + chart.width + p.distances.right > horizontalLimit - (p.wrap === "square" ? 24 : 0) ||
        p.y + chart.height + p.distances.bottom > verticalLimit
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
  referenceOrigins?: Pick<ChartReferenceOrigins, "pageLeft" | "pageTop" | "marginLeft" | "marginTop">,
  columnIndex?: number,
): PlacedChartPaint[] {
  const entries: PlacedChartPaint[] = [];
  const seen = new Set<string>();
  for (const line of lines) {
    for (const fragment of line.fragments) {
      const chart = fragment.floatingChart;
      if (!chart || seen.has(fragment.runId)) continue;
      seen.add(fragment.runId);
      const entry = placeFloatingNativeChart(chart, {
        ...(referenceOrigins ?? { pageLeft: 0, pageTop: 0, marginLeft: originX, marginTop: originY }),
        columnLeft: originX, paragraphTop: originY,
      }, {
        paragraphId: fragment.paragraphId, sourceRunId: fragment.runId,
        startOffset: fragment.startOffset, pageIndex, columnIndex,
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
  referenceOrigins?: Pick<ChartReferenceOrigins, "pageLeft" | "pageTop" | "marginLeft" | "marginTop">,
  columnIndex?: number,
): { behind: PlacedChartPaint[]; front: PlacedChartPaint[] } {
  const entries: PlacedChartPaint[] = [];
  let cursorY = originY;
  for (const block of blocks) {
    if (block.sourceBlock.type === "paragraph" && block.layout &&
        block.layout.lines.some((line) => line.fragments.some((f) => f.floatingChart))) {
      const style = resolveEffectiveParagraphStyle(block.sourceBlock.style, document.styles);
      const spacingBefore = block.layout.startOffset === 0 ? (style.spacingBefore ?? 0) : 0;
      const textTop = cursorY + spacingBefore + getParagraphBorderInsets(style).top;
      entries.push(...collectParagraphChartPaint(block.layout.lines, originX, textTop, pageIndex, referenceOrigins, columnIndex));
    }
    cursorY += Math.max(0, block.estimatedHeight);
  }
  return splitChartPaintLayers(entries);
}

function splitChartPaintLayers(entries: readonly PlacedChartPaint[]): { behind: PlacedChartPaint[]; front: PlacedChartPaint[] } {
  const byEntry = new Map(entries.map((paint) => [paint.entry, paint]));
  const placed = entries.map((paint) => paint.entry);
  const layer = (behind: boolean): PlacedChartPaint[] =>
    orderFloatingChartLayer(placed, behind).map((entry) => byEntry.get(entry)!);
  return { behind: layer(true), front: layer(false) };
}

/**
 * Physical-page chart scene. Column tracks restart at bodyTop, while page
 * and margin references remain invariant across those tracks. Call once
 * per physical page, not once per column, so a front chart in column one
 * cannot be overpainted by text in column two.
 */
export function hasImportedFloatingCharts(document: EditorDocument): boolean {
  return document.sourcePackage?.opaqueObjects?.some(
    (object) => object.kind === "chart" && object.geometry?.placement === "anchor",
  ) ?? false;
}

export function collectPageChartPaint(
  page: EditorLayoutPage,
  document: EditorDocument,
): { behind: PlacedChartPaint[]; front: PlacedChartPaint[] } {
  if (!hasImportedFloatingCharts(document)) return { behind: [], front: [] };
  const settings = page.pageSettings;
  const marginLeft = settings.margins.left + settings.margins.gutter;
  const bodyTop = page.bodyTop ?? getPageBodyTop(settings);
  const refs = { pageLeft: 0, pageTop: 0, marginLeft, marginTop: settings.margins.top };
  const entries: PlacedChartPaint[] = [];
  if (page.blocks.some((block) => block.columnIndex !== undefined)) {
    const rects = getPageColumnRects(settings);
    const columns = new Map<number, EditorLayoutBlock[]>();
    for (const block of page.blocks) {
      const column = block.columnIndex ?? 0;
      const bucket = columns.get(column) ?? [];
      bucket.push(block);
      columns.set(column, bucket);
    }
    for (const [column, blocks] of columns) {
      const rect = rects[column] ?? rects[0];
      if (!rect) continue;
      const layers = collectBlockListChartPaint(
        blocks, document, rect.left, bodyTop, page.index, refs, column,
      );
      entries.push(...layers.behind, ...layers.front);
    }
  } else {
    const layers = collectBlockListChartPaint(
      page.blocks, document, marginLeft, bodyTop, page.index, refs,
    );
    entries.push(...layers.behind, ...layers.front);
  }
  return splitChartPaintLayers(entries);
}

/** Fixed reference geometry is independent of the anchor paragraph's reflow. */
export function isFixedPageSquareChart(chart: FloatingNativeChart): boolean {
  const p = chart.placement;
  return p.wrap === "square" && p.horizontal !== "column" && p.vertical !== "paragraph";
}

/**
 * Convert first-pass column tracks on one physical page to per-track seeds.
 * The same page origin is used by the page paint collector. Return undefined
 * for duplicates or malformed placement rather than inventing a mapping.
 */
export function buildCrossColumnChartSeeds(
  tracks: readonly EditorLayoutPage[],
  settings: EditorPageSettings,
): { seeds: Map<number, FloatingExclusionRect[]>; identities: string[] } | undefined {
  const rects = getPageColumnRects(settings);
  if (rects.length < 2 || tracks.length > rects.length) return undefined;
  const entries: FloatingChartSceneEntry[] = [];
  const identities = new Set<string>();
  const bodyTop = getPageBodyTop(settings);
  const marginLeft = settings.margins.left + settings.margins.gutter;
  for (const [columnIndex, track] of tracks.entries()) {
    for (const block of track.blocks) {
      for (const fragment of block.layout?.fragments ?? []) {
        const chart = fragment.floatingChart;
        if (!chart || !isFixedPageSquareChart(chart)) continue;
        const identity = fragment.paragraphId + ":" + fragment.runId;
        if (identities.has(identity)) return undefined;
        identities.add(identity);
        const entry = placeFloatingNativeChart(chart, {
          pageLeft: 0, pageTop: 0, marginLeft,
          marginTop: settings.margins.top, columnLeft: rects[columnIndex]!.left,
          paragraphTop: bodyTop,
        }, {
          paragraphId: fragment.paragraphId,
          sourceRunId: "native-chart:" + fragment.runId,
          startOffset: fragment.startOffset, pageIndex: 0, columnIndex,
        });
        if (!entry) return undefined;
        entries.push(entry);
      }
    }
  }
  if (!identities.size) return undefined;
  const seeds = new Map<number, FloatingExclusionRect[]>();
  for (const [index, rect] of rects.entries()) {
    const exclusions = floatingChartExclusions(entries, {
      pageIndex: 0, columnIndex: index, crossColumn: true,
      left: rect.left, top: bodyTop, contentWidth: rect.width,
    });
    if (exclusions.length) seeds.set(index, exclusions);
  }
  return { seeds, identities: [...identities].sort() };
}
