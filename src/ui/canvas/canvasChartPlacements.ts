import type {
  EditorDocxSourcePackage,
  EditorOpaqueRunData,
} from "@/core/model.js";
import type { PlacedObjectPlacement } from "@/layoutProjection/objectScene.js";
import { resolveNativeChartRun } from "@/ooxml/word/nativeChartSource.js";
import { resolveInlineObjectRect } from "./canvasInlineReaders.js";

interface ChartLine {
  top: number;
  height: number;
  slots: readonly { offset: number; left: number }[];
  fragments: readonly {
    startOffset: number;
    endOffset: number;
    opaque?: EditorOpaqueRunData;
  }[];
}

interface CollectChartPlacementsOptions {
  source: EditorDocxSourcePackage | undefined;
  lines: readonly ChartLine[];
  paragraphId: string;
  pageIndex: number;
  columnIndex?: number;
  zone: string;
  originLeft: number;
  originTop: number;
}

/**
 * Register only unambiguous inline chart occurrences in the main story.
 * Coordinates use the same bottom-aligned rectangle as the chart painter.
 * Table-cell, transformed and anchored occurrences are not admitted by the
 * caller in E3a. This does not authorize a resize or a drag.
 */
export function collectInlineChartPlacements(
  options: CollectChartPlacementsOptions,
): PlacedObjectPlacement[] {
  if (options.zone !== "main" || !options.source) return [];
  const placements: PlacedObjectPlacement[] = [];
  for (const line of options.lines) {
    for (const fragment of line.fragments) {
      const run = fragment.opaque;
      if (
        run?.objectKind !== "chart" ||
        run.placement !== "inline" ||
        fragment.endOffset !== fragment.startOffset + 1 ||
        !Number.isFinite(run.width) ||
        !Number.isFinite(run.height) ||
        run.width <= 0 ||
        run.height <= 0
      ) continue;
      const slot = line.slots.find((s) => s.offset === fragment.startOffset);
      if (!slot) continue;
      const resolved = resolveNativeChartRun(options.source, run);
      if (
        resolved.kind !== "projected" ||
        resolved.object.ownerPath !== options.source.mainDocumentPart
      ) continue;
      const rect = resolveInlineObjectRect({
        originLeft: options.originLeft,
        originTop: options.originTop,
        lineTop: line.top,
        lineHeight: line.height,
        slotLeft: slot.left,
        objectWidth: run.width,
        objectHeight: run.height,
      });
      if (!Object.values(rect).every(Number.isFinite)) continue;
      placements.push({
        kind: "chart",
        floating: false,
        paragraphId: options.paragraphId,
        startOffset: fragment.startOffset,
        endOffset: fragment.endOffset,
        zone: options.zone,
        pageIndex: options.pageIndex,
        columnIndex: options.columnIndex,
        ...rect,
      });
    }
  }
  return placements;
}
