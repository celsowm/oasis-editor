import { resolveParagraphSpacingBefore } from "@/core/model.js";
import type {
  EditorDocxSourcePackage,
  EditorDocument,
  EditorLayoutLine,
  EditorLayoutBlock,
  EditorLayoutPage,
  EditorNativeChartData,
  EditorPageSettings,
  EditorParagraphNode,
  EditorSection,
  EditorOpaqueRunData,
  FloatingNativeChart,
  NativeChartAnchorPlacement,
} from "@/core/model.js";
import {
  getDocumentSections,
  getPageContentWidth,
  getLayoutSections,
  getPageColumnRects,
  getPageBodyTop,
  resolveEffectiveParagraphStyle,
} from "@/core/model.js";
import { layoutDecoratedChart } from "@/ooxml/word/nativeChartDecorations.js";
import {
  measureChartPreviewText,
  resolveChartStyle,
} from "@/ooxml/word/nativeChartPreviewStyle.js";
import type { DecoratedChartScene } from "@/ooxml/word/nativeChartDecorations.js";
import { readNativeChartAnchor } from "@/ooxml/word/nativeChartAnchor.js";
import { resolveNativeChart } from "@/ooxml/word/nativeChartSource.js";
import { EMU_PER_PX } from "@/core/units.js";
import { normalizeAuthoredChartFloating } from "@/core/nativeChartFloating.js";
import type { FloatingExclusionRect } from "./floatingObjectTypes.js";
import type { PlacedObject } from "./objectScene.js";
import { buildPlacedObject } from "./objectScene.js";
import { getParagraphBorderInsets } from "./paragraphBorders.js";

export type { FloatingNativeChart } from "@/core/model.js";

/**
 * Resolve an imported anchor without reinterpreting it as an image. The
 * relationship owner must be unique and in the main story. A pending
 * inline-to-anchor mutation is deliberately not consumed here: the caller
 * must first validate that intent against the document and its original run.
 *
 * `stagedPlacement` lets a committed source-backed anchor move repaint at its
 * new offsets while the run XML stays immutable (OX-021 E4c3b); the export
 * layer still re-derives the plan from the original package.
 */
export function projectFloatingNativeChart(
  source: EditorDocxSourcePackage | undefined,
  run: EditorOpaqueRunData,
  stagedPlacement?: NativeChartAnchorPlacement,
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
  )
    return undefined;
  const original = readNativeChartAnchor(run);
  if (!original) return undefined;
  const placement = stagedPlacement ?? original;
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

function emuToPx(value: number | undefined): number {
  return value === undefined || !Number.isFinite(value)
    ? 0
    : value / EMU_PER_PX;
}

function clampDistance(value: number | undefined): number {
  return Number.isFinite(value) && value! >= 0 ? value! : 0;
}

function resolveAlignedOffset(
  align: string | undefined,
  containerSize: number,
  boxSize: number,
  pageIndex = 0,
): number | null {
  if (!Number.isFinite(containerSize) || containerSize <= 0) return null;
  switch (align) {
    case "left":
    case "top":
      return 0;
    case "center":
    case "ctr":
      return (containerSize - boxSize) / 2;
    case "right":
    case "bottom":
      return containerSize - boxSize;
    case "inside":
      return pageIndex % 2 === 0 ? 0 : containerSize - boxSize;
    case "outside":
      return pageIndex % 2 === 0 ? containerSize - boxSize : 0;
    default:
      return null;
  }
}

/**
 * Project an authored chart's floating layout into the shared anchor model.
 * Unsupported relative-from values fall back to column/paragraph; tight and
 * through wraps fall back to a rectangular square wrap because authored chart
 * contour wrapping is not advertised.
 */
export function projectAuthoredFloatingNativeChart(
  runId: string,
  chart: EditorNativeChartData,
  ordinal: number,
  ownerPath = "word/document.xml",
): FloatingNativeChart | undefined {
  const floating = normalizeAuthoredChartFloating(chart.floating);
  if (!floating) return undefined;
  if (
    !Number.isFinite(chart.width) ||
    !Number.isFinite(chart.height) ||
    chart.width <= 0 ||
    chart.height <= 0 ||
    chart.width > 4096 ||
    chart.height > 4096
  )
    return undefined;
  const rawH = floating.positionH?.relativeFrom;
  const horizontal: NativeChartAnchorPlacement["horizontal"] =
    rawH === "page" ? "page" : rawH === "margin" ? "margin" : "column";
  const rawV = floating.positionV?.relativeFrom;
  const vertical: NativeChartAnchorPlacement["vertical"] =
    rawV === "page" ? "page" : rawV === "margin" ? "margin" : "paragraph";
  const wrap =
    floating.behindDoc === true
      ? "behind"
      : floating.wrap === "none"
        ? "front"
        : floating.wrap === "topAndBottom"
          ? "topAndBottom"
          : "square";
  const alignH = floating.positionH?.align;
  const alignV = floating.positionV?.align;
  const placement: NativeChartAnchorPlacement = {
    horizontal,
    vertical,
    x: alignH ? 0 : Math.round(emuToPx(floating.positionH?.offset)),
    y: alignV ? 0 : Math.round(emuToPx(floating.positionV?.offset)),
    wrap,
    relativeHeight:
      Number.isFinite(floating.relativeHeight) && floating.relativeHeight! >= 0
        ? Math.round(floating.relativeHeight!)
        : 0,
    distances: {
      top: clampDistance(emuToPx(floating.distT)),
      right: clampDistance(emuToPx(floating.distR)),
      bottom: clampDistance(emuToPx(floating.distB)),
      left: clampDistance(emuToPx(floating.distL)),
    },
    locked: floating.locked === true,
    allowOverlap: floating.allowOverlap !== false,
    ...(alignH ? { alignH } : {}),
    ...(alignV ? { alignV } : {}),
  };
  return {
    chart: chart.model,
    placement,
    width: chart.width,
    height: chart.height,
    chartPath: `authored-chart:${runId}`,
    ownerPath,
    ordinal,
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
  /** Optional container dimensions used to resolve authored alignment. */
  pageWidth?: number;
  pageHeight?: number;
  contentWidth?: number;
}

/** Optional reference container dimensions for alignment resolution. */
export interface ChartReferenceSize {
  contentWidth?: number;
  pageWidth?: number;
  pageHeight?: number;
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
  )
    return undefined;
  const xBase =
    p.horizontal === "page"
      ? origins.pageLeft
      : p.horizontal === "margin"
        ? origins.marginLeft
        : origins.columnLeft;
  const yBase =
    p.vertical === "page"
      ? origins.pageTop
      : p.vertical === "margin"
        ? origins.marginTop
        : origins.paragraphTop;
  const pageHeight = origins.pageHeight ?? 0;
  const hContainer =
    p.horizontal === "page"
      ? (origins.pageWidth ?? 0)
      : (origins.contentWidth ?? 0);
  const vContainer =
    p.vertical === "page"
      ? pageHeight
      : p.vertical === "margin"
        ? Math.max(1, pageHeight - origins.marginTop)
        : Math.max(1, pageHeight - origins.paragraphTop);
  const alignedX = p.alignH
    ? resolveAlignedOffset(
        p.alignH,
        hContainer,
        chart.width,
        occurrence.pageIndex,
      )
    : null;
  const alignedY = p.alignV
    ? resolveAlignedOffset(
        p.alignV,
        vContainer,
        chart.height,
        occurrence.pageIndex,
      )
    : null;
  const x = xBase + (alignedX ?? p.x);
  const y = yBase + (alignedY ?? p.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return undefined;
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
      left: x,
      top: y,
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
    .sort(
      (a, b) =>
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
  )
    return [];
  const exclusions: FloatingExclusionRect[] = [];
  for (const entry of entries) {
    const { object, chart, sourceRunId } = entry;
    const p = chart.placement;
    if (
      object.pageIndex !== context.pageIndex ||
      (!context.crossColumn && object.columnIndex !== context.columnIndex) ||
      (p.wrap !== "square" && p.wrap !== "topAndBottom")
    )
      continue;
    const d = p.distances;
    if (!Object.values(d).every((v) => Number.isFinite(v) && v >= 0)) continue;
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
      wrap:
        p.wrap === "topAndBottom" ||
        (x <= 0 && x + width >= context.contentWidth)
          ? "topAndBottom"
          : "square",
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
function qualifySourceFloatingChart(options: {
  document: EditorDocument;
  sections: EditorSection[];
  section: EditorSection;
  block: EditorParagraphNode;
  multiColumn: boolean;
  width: number;
  minColumnWidth: number;
}): FloatingNativeChart | undefined {
  const {
    document,
    sections,
    section,
    block,
    multiColumn,
    width,
    minColumnWidth,
  } = options;
  const candidates = block.runs.filter(
    (r) =>
      r.kind === "opaque" &&
      r.opaque.placement === "anchor" &&
      r.opaque.objectKind === "chart",
  );
  if (candidates.length !== 1) return undefined;
  const run = candidates[0]!;
  if (run.kind !== "opaque" || run.revision || run.sdtWrappers?.length)
    return undefined;
  // A committed source-backed move repaints at its staged offsets; the
  // original run XML and the export-time plan stay immutable.
  const intent = document.nativeChartAnchorIntent;
  const staged =
    intent &&
    intent.signature === run.opaque.signature &&
    intent.runId === run.id &&
    intent.paragraphId === block.id
      ? intent.placement
      : undefined;
  const chart = projectFloatingNativeChart(
    document.sourcePackage,
    run.opaque,
    staged,
  );
  if (!chart) return undefined;
  const settings = section.pageSettings;
  const p = chart.placement;
  const excludesText = p.wrap === "square" || p.wrap === "topAndBottom";
  const bodyHeight =
    settings.height - settings.margins.top - settings.margins.bottom;
  // Cross-column wrapping is initially limited to fixed page/margin
  // square anchors in an isolated, equal-width section. The track
  // driver must qualify its second pass before any such chart paints.
  const crossColumn =
    multiColumn &&
    isFixedPageSquareChart(chart) &&
    sections.length === 1 &&
    settings.columns?.equalWidth !== false &&
    !document.settings?.mirrorMargins &&
    !document.footnotes &&
    !document.endnotes &&
    ![
      section.header,
      section.firstPageHeader,
      section.evenPageHeader,
      section.footer,
      section.firstPageFooter,
      section.evenPageFooter,
    ].some((story) => story?.length) &&
    section.blocks.every((b) => b.type === "paragraph");
  if (
    excludesText &&
    !crossColumn &&
    (multiColumn || p.horizontal !== "column" || p.vertical !== "paragraph")
  )
    return undefined;
  const horizontalLimit =
    p.horizontal === "page"
      ? settings.width
      : p.horizontal === "margin"
        ? width
        : minColumnWidth;
  const verticalLimit = p.vertical === "page" ? settings.height : bodyHeight;
  if (
    !p.allowOverlap ||
    p.x < p.distances.left ||
    p.y < p.distances.top ||
    p.x + chart.width + p.distances.right >
      horizontalLimit - (p.wrap === "square" ? 24 : 0) ||
    p.y + chart.height + p.distances.bottom > verticalLimit
  )
    return undefined;
  // The first top-and-bottom slice is an anchor-only paragraph whose
  // exclusion starts at its top. Keep complex split anchors opaque until
  // page-local recomposition is implemented. Reserve room for its caret.
  if (
    p.wrap === "topAndBottom" &&
    (block.runs.some((r) => r.id !== run.id && r.text.length > 0) ||
      Math.abs(p.y - p.distances.top) > 0.001 ||
      p.y + chart.height + p.distances.bottom + 64 >
        settings.height - settings.margins.top - settings.margins.bottom)
  )
    return undefined;
  const theme = document.design?.themeData;
  const style = resolveChartStyle(theme, chart.chart);
  const scene = layoutDecoratedChart(chart.chart, chart.width, chart.height, {
    measure: (text, role) => measureChartPreviewText(text, role, style),
    style,
  });
  if (scene.kind !== "scene") return undefined;
  return chart;
}

export function collectBodyFloatingCharts(
  document: EditorDocument,
): ReadonlyMap<string, ReadonlyMap<string, FloatingNativeChart>> {
  const result = new Map<string, ReadonlyMap<string, FloatingNativeChart>>();
  if (!hasFloatingNativeCharts(document)) return result;
  const sections = getLayoutSections(document);
  let authoredOrdinal = 1_000_000;
  for (const section of sections) {
    const settings = section.pageSettings;
    const multiColumn = (settings.columns?.count ?? 1) > 1;
    const width = getPageContentWidth(settings);
    const minColumnWidth = multiColumn
      ? Math.min(...getPageColumnRects(settings).map((rect) => rect.width))
      : width;
    for (const block of section.blocks) {
      if (block.type !== "paragraph") continue;
      const charts = new Map<string, FloatingNativeChart>();
      const sourceChart = qualifySourceFloatingChart({
        document,
        sections,
        section,
        block,
        multiColumn,
        width,
        minColumnWidth,
      });
      if (sourceChart) {
        const sourceRun = block.runs.find(
          (r) =>
            r.kind === "opaque" &&
            r.opaque.placement === "anchor" &&
            r.opaque.objectKind === "chart",
        );
        if (sourceRun) charts.set(sourceRun.id, sourceChart);
      }
      const theme = document.design?.themeData;
      for (const run of block.runs) {
        if (run.kind !== "nativeChart") continue;
        const chart = projectAuthoredFloatingNativeChart(
          run.id,
          run.nativeChart,
          authoredOrdinal++,
          document.sourcePackage?.mainDocumentPart ?? "word/document.xml",
        );
        if (!chart) continue;
        const style = resolveChartStyle(theme, chart.chart);
        const scene = layoutDecoratedChart(
          chart.chart,
          chart.width,
          chart.height,
          {
            measure: (text, role) => measureChartPreviewText(text, role, style),
            style,
          },
        );
        if (scene.kind !== "scene") continue;
        charts.set(run.id, chart);
      }
      if (charts.size > 0) result.set(block.id, charts);
    }
  }
  return result;
}

export interface PlacedChartPaint {
  entry: FloatingChartSceneEntry;
  scene: DecoratedChartScene;
}

/** Transient drag-preview identity: the previewed run and its page-space delta. */
export interface ChartPaintPreviewDelta {
  paragraphId: string;
  startOffset: number;
  dx: number;
  dy: number;
}

/**
 * Shift one placed chart paint's bounds by a transient preview delta. Pure:
 * painters reuse this so Canvas and the snapshot patch stay in one space.
 */
export function offsetPlacedChartPaint(
  paint: PlacedChartPaint,
  dx: number,
  dy: number,
): PlacedChartPaint {
  if (dx === 0 && dy === 0) return paint;
  const bounds = paint.entry.object.bounds;
  return {
    ...paint,
    entry: {
      ...paint.entry,
      object: {
        ...paint.entry.object,
        bounds: { ...bounds, left: bounds.left + dx, top: bounds.top + dy },
      },
    },
  };
}

/**
 * Apply one gesture's preview to the matching placed chart paints. Entries
 * other than the dragged run pass through untouched, so chart-to-chart
 * ordering and unrelated layers are preserved during a move.
 */
export function applyChartPaintPreview(
  paints: readonly PlacedChartPaint[],
  preview: ChartPaintPreviewDelta | null,
): PlacedChartPaint[] {
  if (!preview || (preview.dx === 0 && preview.dy === 0)) return paints.slice();
  return paints.map((paint) =>
    paint.entry.object.paragraphId === preview.paragraphId &&
    paint.entry.object.startOffset === preview.startOffset
      ? offsetPlacedChartPaint(paint, preview.dx, preview.dy)
      : paint,
  );
}

/** Shared render projection for the qualified body paragraph subset. */
export function collectParagraphChartPaint(
  lines: readonly EditorLayoutLine[],
  originX: number,
  originY: number,
  pageIndex: number,
  document: EditorDocument,
  referenceOrigins?: Pick<
    ChartReferenceOrigins,
    "pageLeft" | "pageTop" | "marginLeft" | "marginTop"
  >,
  columnIndex?: number,
  size?: ChartReferenceSize,
): PlacedChartPaint[] {
  const theme = document.design?.themeData;
  const entries: PlacedChartPaint[] = [];
  const seen = new Set<string>();
  for (const line of lines) {
    for (const fragment of line.fragments) {
      const chart = fragment.floatingChart;
      if (!chart || seen.has(fragment.runId)) continue;
      seen.add(fragment.runId);
      const entry = placeFloatingNativeChart(
        chart,
        {
          ...(referenceOrigins ?? {
            pageLeft: 0,
            pageTop: 0,
            marginLeft: originX,
            marginTop: originY,
          }),
          ...(size?.contentWidth === undefined
            ? {}
            : { contentWidth: size.contentWidth }),
          ...(size?.pageWidth === undefined
            ? {}
            : { pageWidth: size.pageWidth }),
          ...(size?.pageHeight === undefined
            ? {}
            : { pageHeight: size.pageHeight }),
          columnLeft: originX,
          paragraphTop: originY,
        },
        {
          paragraphId: fragment.paragraphId,
          sourceRunId: fragment.runId,
          startOffset: fragment.startOffset,
          pageIndex,
          columnIndex,
        },
      );
      const style = resolveChartStyle(theme, chart.chart);
      const scene = layoutDecoratedChart(
        chart.chart,
        chart.width,
        chart.height,
        {
          measure: (text, role) => measureChartPreviewText(text, role, style),
          style,
        },
      );
      if (entry && scene.kind === "scene")
        entries.push({ entry, scene: scene.scene });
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
  referenceOrigins?: Pick<
    ChartReferenceOrigins,
    "pageLeft" | "pageTop" | "marginLeft" | "marginTop"
  >,
  columnIndex?: number,
  size?: ChartReferenceSize,
): { behind: PlacedChartPaint[]; front: PlacedChartPaint[] } {
  const entries: PlacedChartPaint[] = [];
  let cursorY = originY;
  for (const block of blocks) {
    if (
      block.sourceBlock.type === "paragraph" &&
      block.layout &&
      block.layout.lines.some((line) =>
        line.fragments.some((f) => f.floatingChart),
      )
    ) {
      const style = resolveEffectiveParagraphStyle(
        block.sourceBlock.style,
        document.styles,
      );
      const spacingBefore =
        block.appliedSpacingBefore ??
        (block.layout.startOffset === 0
          ? resolveParagraphSpacingBefore(style)
          : 0);
      const textTop =
        cursorY + spacingBefore + getParagraphBorderInsets(style).top;
      entries.push(
        ...collectParagraphChartPaint(
          block.layout.lines,
          originX,
          textTop,
          pageIndex,
          document,
          referenceOrigins,
          columnIndex,
          size,
        ),
      );
    }
    cursorY += Math.max(0, block.estimatedHeight);
  }
  return splitChartPaintLayers(entries);
}

function splitChartPaintLayers(entries: readonly PlacedChartPaint[]): {
  behind: PlacedChartPaint[];
  front: PlacedChartPaint[];
} {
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
  return (
    document.sourcePackage?.opaqueObjects?.some(
      (object) =>
        object.kind === "chart" && object.geometry?.placement === "anchor",
    ) ?? false
  );
}

/** True when the body contains any authored chart with floating placement. */
export function hasAuthoredFloatingCharts(document: EditorDocument): boolean {
  return getDocumentSections(document).some((section) =>
    section.blocks.some(
      (block) =>
        block.type === "paragraph" &&
        block.runs.some(
          (run) =>
            run.kind === "nativeChart" && Boolean(run.nativeChart.floating),
        ),
    ),
  );
}

/** True when any native chart (authored or source-backed) floats. */
export function hasFloatingNativeCharts(document: EditorDocument): boolean {
  return (
    hasImportedFloatingCharts(document) || hasAuthoredFloatingCharts(document)
  );
}

export function collectPageChartPaint(
  page: EditorLayoutPage,
  document: EditorDocument,
): { behind: PlacedChartPaint[]; front: PlacedChartPaint[] } {
  if (!hasFloatingNativeCharts(document)) return { behind: [], front: [] };
  const settings = page.bodyFlow?.pageSettings ?? page.pageSettings;
  const marginLeft = settings.margins.left + settings.margins.gutter;
  const bodyTop =
    page.bodyFlow?.top ?? page.bodyTop ?? getPageBodyTop(settings);
  const refs = {
    pageLeft: 0,
    pageTop: 0,
    marginLeft,
    marginTop: settings.margins.top,
  };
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
        blocks,
        document,
        rect.left,
        bodyTop,
        page.index,
        refs,
        column,
        {
          contentWidth: rect.width,
          pageWidth: settings.width,
          pageHeight: settings.height,
        },
      );
      entries.push(...layers.behind, ...layers.front);
    }
  } else {
    const layers = collectBlockListChartPaint(
      page.blocks,
      document,
      marginLeft,
      bodyTop,
      page.index,
      refs,
      undefined,
      {
        contentWidth: getPageContentWidth(settings),
        pageWidth: settings.width,
        pageHeight: settings.height,
      },
    );
    entries.push(...layers.behind, ...layers.front);
  }
  return splitChartPaintLayers(entries);
}

/** Fixed reference geometry is independent of the anchor paragraph's reflow. */
export function isFixedPageSquareChart(chart: FloatingNativeChart): boolean {
  const p = chart.placement;
  return (
    p.wrap === "square" &&
    p.horizontal !== "column" &&
    p.vertical !== "paragraph"
  );
}

/**
 * Convert first-pass column tracks on one physical page to per-track seeds.
 * The same page origin is used by the page paint collector. Return undefined
 * for duplicates or malformed placement rather than inventing a mapping.
 */
export function buildCrossColumnChartSeeds(
  tracks: readonly EditorLayoutPage[],
  settings: EditorPageSettings,
):
  | { seeds: Map<number, FloatingExclusionRect[]>; identities: string[] }
  | undefined {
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
        const entry = placeFloatingNativeChart(
          chart,
          {
            pageLeft: 0,
            pageTop: 0,
            marginLeft,
            marginTop: settings.margins.top,
            columnLeft: rects[columnIndex]!.left,
            paragraphTop: bodyTop,
            contentWidth: rects[columnIndex]!.width,
            pageWidth: settings.width,
            pageHeight: settings.height,
          },
          {
            paragraphId: fragment.paragraphId,
            sourceRunId: "native-chart:" + fragment.runId,
            startOffset: fragment.startOffset,
            pageIndex: 0,
            columnIndex,
          },
        );
        if (!entry) return undefined;
        entries.push(entry);
      }
    }
  }
  if (!identities.size) return undefined;
  const seeds = new Map<number, FloatingExclusionRect[]>();
  for (const [index, rect] of rects.entries()) {
    const exclusions = floatingChartExclusions(entries, {
      pageIndex: 0,
      columnIndex: index,
      crossColumn: true,
      left: rect.left,
      top: bodyTop,
      contentWidth: rect.width,
    });
    if (exclusions.length) seeds.set(index, exclusions);
  }
  return { seeds, identities: [...identities].sort() };
}
