import type {
  EditorDrawingRelativeSize,
  EditorEditingZone,
  EditorPageSettings,
  EditorTextBoxData,
} from "@/core/model.js";
import { EMU_PER_PX } from "@/core/units.js";
import { resolveDrawingDimensions } from "@/layoutProjection/drawingGeometry.js";
import {
  resolveImageAccessibleName,
  resolveTextBoxAccessibleName,
} from "@/core/accessibility/drawingAccessibility.js";
import type {
  CanvasSnapshotFloatingImage,
  CanvasSnapshotFloatingTextBox,
  ResolveTextBoxRenderHeight,
} from "./canvasSnapshotTypes.js";
import {
  findSlotForOffset,
  resolveInclusiveEndOffset,
} from "./canvasLineSlotLookup.js";

// Readers that recover floating image / text-box geometry from the painted
// canvas lines, mirroring the painter's floating-object positioning. Extracted
// from CanvasLayoutSnapshot.ts (S2).

interface FloatingPositionInfo {
  behindDoc?: boolean;
  relativeHeight?: number;
  layoutInCell?: boolean;
  wrap?: "none" | "square" | "tight" | "through" | "topAndBottom";
  positionH?: { relativeFrom?: string; offset?: number; align?: string };
  positionV?: { relativeFrom?: string; offset?: number; align?: string };
}

interface FloatingTopLeftOptions {
  pageLeft: number;
  pageTop: number;
  contentLeft: number;
  contentTop: number;
  paragraphTop: number;
  lineTopOffset: number;
  lineLeftOffset: number;
  lineTop: number;
  slotLeft: number;
}

/**
 * Resolves the painted top-left of a floating object from its `positionH/V`,
 * mirroring the offsets the painter applies via `resolveFloatingObjectRect`.
 */
function resolveFloatingTopLeft(
  floating: FloatingPositionInfo,
  opts: FloatingTopLeftOptions,
): { left: number; top: number } {
  const emuToPx = (value: number | undefined): number =>
    value === undefined ? 0 : value / EMU_PER_PX;

  const h = floating.positionH;
  const v = floating.positionV;

  const hBase =
    h?.relativeFrom === "page"
      ? opts.pageLeft
      : h?.relativeFrom === "character"
        ? opts.lineLeftOffset + opts.slotLeft
        : opts.contentLeft;

  const vBase =
    v?.relativeFrom === "page"
      ? opts.pageTop
      : v?.relativeFrom === "line"
        ? opts.lineTopOffset + opts.lineTop
        : v?.relativeFrom === "margin"
          ? opts.contentTop
          : opts.paragraphTop;

  return {
    left: hBase + emuToPx(h?.offset),
    top: vBase + emuToPx(v?.offset),
  };
}

export function collectFloatingImagesFromLines(options: {
  lines: Array<{
    top: number;
    height: number;
    slots: Array<{ offset: number; left: number; top: number; height: number }>;
    fragments: Array<{
      startOffset: number;
      endOffset: number;
      image?: {
        width: number;
        height: number;
        rotation?: number;
        hidden?: boolean;
        hyperlink?: string;
        decorative?: boolean;
        alt?: string;
        relativeWidth?: EditorDrawingRelativeSize;
        relativeHeight?: EditorDrawingRelativeSize;
        floating?: FloatingPositionInfo;
      };
    }>;
  }>;
  paragraphId: string;
  paragraphIndex: number;
  zone: EditorEditingZone;
  footnoteId?: string;
  pageIndex: number;
  pageLeft: number;
  pageTop: number;
  contentLeft: number;
  contentTop: number;
  paragraphTop: number;
  lineTopOffset: number;
  lineLeftOffset: number;
  pageSettings?: EditorPageSettings;
  mirrorMargins?: boolean;
  cellBounds?: { left: number; right: number };
}): CanvasSnapshotFloatingImage[] {
  const result: CanvasSnapshotFloatingImage[] = [];

  for (const line of options.lines) {
    for (const fragment of line.fragments) {
      const image = fragment.image;
      if (!image?.floating || image.hidden) {
        continue;
      }

      const slot = findSlotForOffset(line.slots, fragment.startOffset);
      if (!slot) {
        continue;
      }

      let { left, top } = resolveFloatingTopLeft(image.floating, {
        pageLeft: options.pageLeft,
        pageTop: options.pageTop,
        contentLeft: options.contentLeft,
        contentTop: options.contentTop,
        paragraphTop: options.paragraphTop,
        lineTopOffset: options.lineTopOffset,
        lineLeftOffset: options.lineLeftOffset,
        lineTop: line.top,
        slotLeft: slot.left,
      });

      const resolved = options.pageSettings
        ? resolveDrawingDimensions(
            {
              width: image.width,
              height: image.height,
              relativeWidth: image.relativeWidth,
              relativeHeight: image.relativeHeight,
            },
            {
              pageSettings: options.pageSettings,
              pageIndex: options.pageIndex,
              mirrorMargins: options.mirrorMargins,
            },
          )
        : { width: image.width, height: image.height };
      if (
        options.cellBounds &&
        image.floating.layoutInCell !== false &&
        !image.floating.positionH?.align &&
        image.floating.wrap &&
        image.floating.wrap !== "none"
      ) {
        left = Math.max(
          options.cellBounds.left,
          Math.min(left, options.cellBounds.right - resolved.width),
        );
      }
      result.push({
        paragraphId: options.paragraphId,
        paragraphIndex: options.paragraphIndex,
        zone: options.zone,
        footnoteId: options.footnoteId,
        pageIndex: options.pageIndex,
        startOffset: fragment.startOffset,
        endOffset: resolveInclusiveEndOffset(
          fragment.startOffset,
          fragment.endOffset,
        ),
        left,
        top,
        width: resolved.width,
        height: resolved.height,
        rotation: image.rotation,
        hyperlink: image.hyperlink,
        ...(image.decorative ? { decorative: true } : {}),
        ...(resolveImageAccessibleName(image)
          ? { accessibleName: resolveImageAccessibleName(image) }
          : {}),
        behindDoc: image.floating.behindDoc,
        ...(image.floating.relativeHeight !== undefined
          ? { relativeHeight: image.floating.relativeHeight }
          : {}),
      });
    }
  }

  return result;
}

export function collectFloatingTextBoxesFromLines(options: {
  lines: Array<{
    top: number;
    height: number;
    slots: Array<{ offset: number; left: number; top: number; height: number }>;
    fragments: Array<{
      startOffset: number;
      endOffset: number;
      textBox?: {
        width: number;
        height: number;
        rotation?: number;
        hidden?: boolean;
        hyperlink?: string;
        decorative?: boolean;
        alt?: string;
        body?: { autoFit?: boolean };
        relativeWidth?: EditorDrawingRelativeSize;
        relativeHeight?: EditorDrawingRelativeSize;
        floating?: FloatingPositionInfo;
      };
    }>;
  }>;
  paragraphId: string;
  paragraphIndex: number;
  zone: EditorEditingZone;
  footnoteId?: string;
  pageIndex: number;
  pageLeft: number;
  pageTop: number;
  contentLeft: number;
  contentTop: number;
  contentWidth: number;
  paragraphTop: number;
  lineTopOffset: number;
  lineLeftOffset: number;
  pageSettings?: EditorPageSettings;
  mirrorMargins?: boolean;
  cellBounds?: { left: number; right: number };
  resolveHeight: ResolveTextBoxRenderHeight;
}): CanvasSnapshotFloatingTextBox[] {
  const result: CanvasSnapshotFloatingTextBox[] = [];

  for (const line of options.lines) {
    for (const fragment of line.fragments) {
      const textBox = fragment.textBox;

      if (!textBox?.floating || textBox.hidden) {
        continue;
      }

      const slot = findSlotForOffset(line.slots, fragment.startOffset);

      if (!slot) {
        continue;
      }

      let { left, top } = resolveFloatingTopLeft(textBox.floating, {
        pageLeft: options.pageLeft,
        pageTop: options.pageTop,
        contentLeft: options.contentLeft,
        contentTop: options.contentTop,
        paragraphTop: options.paragraphTop,
        lineTopOffset: options.lineTopOffset,
        lineLeftOffset: options.lineLeftOffset,
        lineTop: line.top,
        slotLeft: slot.left,
      });

      const relativeContext = options.pageSettings
        ? {
            pageSettings: options.pageSettings,
            pageIndex: options.pageIndex,
            mirrorMargins: options.mirrorMargins,
          }
        : undefined;
      const baseResolved = relativeContext
        ? resolveDrawingDimensions(
            {
              width: textBox.width,
              height: textBox.height,
              relativeWidth: textBox.relativeWidth,
              relativeHeight: textBox.relativeHeight,
            },
            relativeContext,
          )
        : { width: textBox.width, height: textBox.height };
      const measuredHeight = options.resolveHeight({
        ...(textBox as unknown as EditorTextBoxData),
        width: baseResolved.width,
      });
      const resolved = textBox.body?.autoFit
        ? { width: baseResolved.width, height: measuredHeight }
        : { width: baseResolved.width, height: baseResolved.height };
      if (
        options.cellBounds &&
        textBox.floating.layoutInCell !== false &&
        !textBox.floating.positionH?.align &&
        textBox.floating.wrap &&
        textBox.floating.wrap !== "none"
      ) {
        left = Math.max(
          options.cellBounds.left,
          Math.min(left, options.cellBounds.right - resolved.width),
        );
      }
      result.push({
        paragraphId: options.paragraphId,
        paragraphIndex: options.paragraphIndex,
        zone: options.zone,
        footnoteId: options.footnoteId,
        pageIndex: options.pageIndex,
        startOffset: fragment.startOffset,
        endOffset: resolveInclusiveEndOffset(
          fragment.startOffset,
          fragment.endOffset,
        ),
        left,
        top,
        width: resolved.width,
        height: resolved.height,
        rotation: textBox.rotation,
        hyperlink: textBox.hyperlink,
        ...(textBox.decorative ? { decorative: true } : {}),
        ...(resolveTextBoxAccessibleName(textBox)
          ? {
              accessibleName: resolveTextBoxAccessibleName(textBox),
            }
          : {}),
        behindDoc: textBox.floating.behindDoc,
        ...(textBox.floating.relativeHeight !== undefined
          ? { relativeHeight: textBox.floating.relativeHeight }
          : {}),
      });
    }
  }

  return result;
}
