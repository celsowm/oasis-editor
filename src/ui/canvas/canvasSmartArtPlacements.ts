import type {
  EditorDocxSourcePackage,
  EditorLayoutLine,
} from "@/core/model.js";
import type { PlacedObjectPlacement } from "@/layoutProjection/objectScene.js";
import {
  resolveNativeSmartArtRun,
  resolveSmartArtCachedScene,
} from "@/ooxml/word/nativeSmartArtSource.js";
import { resolveInlineObjectRect } from "./canvasInlineReaders.js";

interface Options {
  source?: EditorDocxSourcePackage;
  lines: readonly EditorLayoutLine[];
  paragraphId: string;
  pageIndex: number;
  columnIndex?: number;
  tableCellKey?: string;
  zone: string;
  originLeft: number;
  originTop: number;
}

/** Inline object selection uses exactly the same rectangle as the painter.
 * No chart identity, chart drag adapters or floating SmartArt is implied. */
export function collectInlineSmartArtPlacements(
  options: Options,
): PlacedObjectPlacement[] {
  if (options.zone !== "main") return [];
  const placements: PlacedObjectPlacement[] = [];
  for (const line of options.lines) {
    for (const fragment of line.fragments) {
      const diagram =
        fragment.nativeSmartArt ??
        (fragment.opaque &&
          (resolveNativeSmartArtRun(options.source, fragment.opaque) ??
            resolveSmartArtCachedScene(options.source, fragment.opaque)));
      if (!diagram || fragment.endOffset !== fragment.startOffset + 1) continue;
      const slot = line.slots.find((s) => s.offset === fragment.startOffset);
      if (!slot) continue;
      const rect = resolveInlineObjectRect({
        originLeft: options.originLeft,
        originTop: options.originTop,
        lineTop: line.top,
        lineHeight: line.height,
        slotLeft: slot.left,
        objectWidth: diagram.width,
        objectHeight: diagram.height,
      });
      if (
        !Object.values(rect).every(Number.isFinite) ||
        rect.width <= 0 ||
        rect.height <= 0
      )
        continue;
      placements.push({
        kind: "smartArt",
        floating: false,
        paragraphId: options.paragraphId,
        startOffset: fragment.startOffset,
        endOffset: fragment.endOffset,
        zone: options.zone,
        pageIndex: options.pageIndex,
        columnIndex: options.columnIndex,
        tableCellKey: options.tableCellKey,
        ...rect,
      });
    }
  }
  return placements;
}
