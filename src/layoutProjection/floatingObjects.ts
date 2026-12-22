import type {
  EditorImageFloatingLayout,
  EditorImageRunData,
  EditorLayoutFragment,
  EditorLayoutLine,
  EditorPageSettings,
  EditorTextBoxData,
  EditorTableFloatingLayout,
} from "@/core/model.js";
import {
  placeFloatingNativeChart,
  floatingChartExclusions,
  isFixedPageSquareChart,
} from "./floatingNativeCharts.js";
import { EMU_PER_PX, PX_PER_POINT } from "@/core/units.js";
import {
  contourToPage,
  isValidContour,
} from "@/core/geometry/objectContour.js";
import {
  frameBounds,
  type ObjectFrame,
} from "@/core/geometry/objectTransform.js";

import type {
  FloatingExclusionRect,
  FloatingObjectRect,
} from "./floatingObjectTypes.js";
export type {
  ExclusionPolygonPoint,
  FloatingExclusionRect,
  FloatingObjectRect,
} from "./floatingObjectTypes.js";

export interface FloatingObjectGeometry {
  width: number;
  height: number;
  floating: EditorImageFloatingLayout;
}

function emuToPx(value: number | undefined): number {
  return value === undefined ? 0 : value / EMU_PER_PX;
}

function clampFinite(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

function resolveAlignedOffset(
  align: string | undefined,
  containerSize: number,
  boxSize: number,
  pageIndex = 0,
): number | null {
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

/** Resolves typed `w:tblpPr` positioning into the same page-space rectangle
 * consumed by floating images and text boxes. Table values are stored in
 * points; DrawingML values remain EMUs at their adapter boundary. */
export function resolveFloatingTableRect(options: {
  floating: EditorTableFloatingLayout;
  pageSettings: EditorPageSettings;
  contentLeft: number;
  contentTop: number;
  contentWidth: number;
  anchorTop: number;
  width: number;
  height: number;
  pageIndex: number;
}): FloatingObjectRect {
  const {
    floating,
    pageSettings,
    contentLeft,
    contentTop,
    contentWidth,
    anchorTop,
    width,
    height,
    pageIndex,
  } = options;
  const horizontalPage = floating.horizontalAnchor === "page";
  const verticalPage = floating.verticalAnchor === "page";
  const verticalMargin = floating.verticalAnchor === "margin";
  const hBase = horizontalPage ? 0 : contentLeft;
  const hSize = horizontalPage ? pageSettings.width : contentWidth;
  const vBase = verticalPage ? 0 : verticalMargin ? contentTop : anchorTop;
  const vSize = verticalPage
    ? pageSettings.height
    : verticalMargin
      ? Math.max(1, pageSettings.height - contentTop)
      : Math.max(1, pageSettings.height - anchorTop);
  const alignedX = resolveAlignedOffset(
    floating.xAlign,
    hSize,
    width,
    pageIndex,
  );
  const alignedY = resolveAlignedOffset(
    floating.yAlign,
    vSize,
    height,
    pageIndex,
  );
  return {
    x: hBase + (alignedX ?? (floating.x ?? 0) * PX_PER_POINT),
    y: vBase + (alignedY ?? (floating.y ?? 0) * PX_PER_POINT),
    width: Math.max(1, width),
    height: Math.max(1, height),
  };
}

export type ResolveTextBoxHeight = (textBox: EditorTextBoxData) => number;

export function getTextBoxFloatingGeometry(
  textBox: EditorTextBoxData,
  heightOverride?: number,
): FloatingObjectGeometry {
  return {
    width: textBox.width,
    height: Math.max(1, heightOverride ?? textBox.height),
    floating: textBox.floating!,
  };
}

export function getImageFloatingGeometry(
  image: EditorImageRunData,
): FloatingObjectGeometry {
  return {
    width: image.width,
    height: image.height,
    floating: image.floating!,
  };
}

function shouldExclude(
  floating: EditorImageFloatingLayout | undefined,
): boolean {
  if (!floating) return false;
  if (floating.behindDoc) return false;
  if (!floating.wrap || floating.wrap === "none") return false;
  return true;
}

function expandForWrap(
  rect: FloatingObjectRect,
  floating: EditorImageFloatingLayout,
): FloatingObjectRect {
  const left = emuToPx(floating.distL);
  const right = emuToPx(floating.distR);
  const top = emuToPx(floating.distT);
  const bottom = emuToPx(floating.distB);

  return {
    x: rect.x - left,
    y: rect.y - top,
    width: rect.width + left + right,
    height: rect.height + top + bottom,
  };
}

export function resolveFloatingObjectRect(options: {
  object: FloatingObjectGeometry;
  pageSettings: EditorPageSettings;
  contentLeft: number;
  contentTop: number;
  contentWidth: number;
  paragraphTop: number;
  lineTop: number;
  anchorLeft: number;
}): FloatingObjectRect {
  const {
    object,
    pageSettings,
    contentLeft,
    contentTop,
    contentWidth,
    paragraphTop,
    lineTop,
    anchorLeft,
  } = options;

  const width = Math.max(1, object.width);
  const height = Math.max(1, object.height);
  const floating = object.floating;

  const h = floating?.positionH;
  const hRelativeFrom = h?.relativeFrom ?? "column";

  let hBase = contentLeft;
  let hContainerWidth = contentWidth;

  if (hRelativeFrom === "page") {
    hBase = 0;
    hContainerWidth = pageSettings.width;
  } else if (hRelativeFrom === "character") {
    hBase = anchorLeft;
    hContainerWidth = Math.max(1, pageSettings.width - anchorLeft);
  } else if (hRelativeFrom === "margin" || hRelativeFrom === "column") {
    hBase = contentLeft;
    hContainerWidth = contentWidth;
  }

  const alignedX = resolveAlignedOffset(h?.align, hContainerWidth, width);
  const x = hBase + (alignedX !== null ? alignedX : emuToPx(h?.offset));

  const v = floating?.positionV;
  const vRelativeFrom = v?.relativeFrom ?? "paragraph";

  let vBase = paragraphTop;
  let vContainerHeight = pageSettings.height;

  if (vRelativeFrom === "page") {
    vBase = 0;
    vContainerHeight = pageSettings.height;
  } else if (vRelativeFrom === "margin") {
    vBase = contentTop;
    vContainerHeight = Math.max(1, pageSettings.height - contentTop);
  } else if (vRelativeFrom === "line") {
    vBase = lineTop;
    vContainerHeight = Math.max(1, pageSettings.height - lineTop);
  } else if (vRelativeFrom === "paragraph") {
    vBase = paragraphTop;
    vContainerHeight = Math.max(1, pageSettings.height - paragraphTop);
  }

  const alignedY = resolveAlignedOffset(v?.align, vContainerHeight, height);
  const y = vBase + (alignedY !== null ? alignedY : emuToPx(v?.offset));

  return {
    x: clampFinite(x, contentLeft),
    y: clampFinite(y, paragraphTop),
    width,
    height,
  };
}

export function collectParagraphFloatingExclusions(options: {
  fragments: EditorLayoutFragment[];
  preliminaryLines: EditorLayoutLine[];
  pageSettings: EditorPageSettings;
  contentWidth: number;
  pageIndex?: number;
  resolveTextBoxHeight?: ResolveTextBoxHeight;
}): FloatingExclusionRect[] {
  const {
    fragments,
    preliminaryLines,
    pageSettings,
    contentWidth,
    pageIndex = 0,
    resolveTextBoxHeight,
  } = options;

  const slotByOffset = new Map<number, { left: number; top: number }>();

  for (const line of preliminaryLines) {
    for (const slot of line.slots) {
      slotByOffset.set(slot.offset, {
        left: slot.left,
        top: line.top,
      });
    }
  }

  const exclusions: FloatingExclusionRect[] = [];

  for (const fragment of fragments) {
    if (fragment.floatingChart) {
      // Fixed page anchors in multi-column sections are seeded by the
      // physical-page column driver. Local registration would apply the
      // exclusion a second time at a different (paragraph-relative) origin.
      // In a single column the paragraph-local exclusion is authoritative.
      if (
        (pageSettings.columns?.count ?? 1) > 1 &&
        isFixedPageSquareChart(fragment.floatingChart)
      )
        continue;
      const marginLeft =
        pageSettings.margins.left + pageSettings.margins.gutter;
      const entry = placeFloatingNativeChart(
        fragment.floatingChart,
        {
          pageLeft: -marginLeft,
          pageTop: 0,
          marginLeft: 0,
          marginTop: 0,
          columnLeft: 0,
          paragraphTop: 0,
          pageWidth: pageSettings.width,
          pageHeight: pageSettings.height,
          contentWidth,
        },
        {
          paragraphId: fragment.paragraphId,
          sourceRunId: "native-chart:" + fragment.runId,
          startOffset: fragment.startOffset,
          pageIndex,
        },
      );
      if (entry)
        exclusions.push(
          ...floatingChartExclusions([entry], {
            pageIndex,
            left: 0,
            top: 0,
            contentWidth,
          }),
        );
      continue;
    }
    const textBox = fragment.textBox;
    const image = fragment.image;
    const floating = textBox?.floating ?? image?.floating;

    if (!floating || !shouldExclude(floating)) {
      continue;
    }

    const geom: FloatingObjectGeometry = textBox
      ? getTextBoxFloatingGeometry(textBox, resolveTextBoxHeight?.(textBox))
      : getImageFloatingGeometry(image!);

    const anchorSlot = slotByOffset.get(fragment.startOffset);
    const anchorLeft = anchorSlot?.left ?? 0;
    const lineTop = anchorSlot?.top ?? 0;

    const rawRect = resolveFloatingObjectRect({
      object: geom,
      pageSettings,
      contentLeft: 0,
      contentTop: 0,
      contentWidth,
      paragraphTop: 0,
      lineTop,
      anchorLeft,
    });

    const wrap = floating.wrap ?? "square";
    // OT-B07: keep the contour when the object is rotated. The stored polygon
    // is fractional in the unrotated box, so it maps through the frame's
    // flips, scale, rotation and translation instead of being discarded.
    const frame: ObjectFrame = {
      center: {
        x: rawRect.x + rawRect.width / 2,
        y: rawRect.y + rawRect.height / 2,
      },
      width: rawRect.width,
      height: rawRect.height,
      rotationDeg: textBox?.rotation ?? image?.rotation ?? 0,
      flipX: image?.flipH ?? false,
      flipY: image?.flipV ?? false,
    };
    // Square/top-and-bottom wraps use the object's rotated axis-aligned
    // bounds, so a turned drawing excludes the area it actually paints.
    const bounds = frameBounds(frame);
    const rotatedRect: FloatingObjectRect = {
      x: bounds.left,
      y: bounds.top,
      width: bounds.width,
      height: bounds.height,
    };
    const expanded = expandForWrap(rotatedRect, floating);

    const mapped =
      image && image.wrapPolygon && (wrap === "tight" || wrap === "through")
        ? contourToPage(frame, image.wrapPolygon)
        : undefined;
    // Invalid/degenerate outlines fall back to the rotated bounds; never carve
    // text through a malformed contour.
    const polygon = mapped && isValidContour(mapped) ? mapped : undefined;

    exclusions.push({
      ...expanded,
      wrap,
      ...(floating.wrapText && floating.wrapText !== "bothSides"
        ? { wrapText: floating.wrapText }
        : {}),
      sourceRunId: fragment.runId,
      ...(polygon ? { polygon } : {}),
    });
  }

  return exclusions;
}
