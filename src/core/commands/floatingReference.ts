/**
 * Forward/inverse floating-reference resolver (Object Transform 2.0, OT-04).
 *
 * A floating drawing stores an offset relative to a reference area
 * (`positionV.relativeFrom`), not a page-space position. Switching the
 * reference (Move with Text ↔ Fix Position on Page) must therefore materialize
 * a new offset from the *currently resolved* placement; otherwise the object
 * teleports by the old reference's origin.
 *
 * `CapturedPlacement` is the minimal geometry needed for the conversion: the
 * object's resolved top in page space and the origins of the reference areas in
 * the same coordinate space. Snapshots provide all of them; differences cancel
 * any shared screen origin, so callers never have to un-zoom.
 *
 * See docs/object-transform-wordcraft-parity-plan.md §5.
 */

import { EMU_PER_PX } from "@/core/units.js";
import type {
  EditorImageFloatingLayout,
  EditorImageFloatingPosition,
} from "@/core/model.js";

/** Resolved placement plus reference origins, all in one coordinate space. */
export interface CapturedPlacement {
  /** Page-space top of the object's unrotated frame. */
  readonly top: number;
  /** Page-space top of the anchor paragraph. */
  readonly paragraphTop?: number;
  /** Page-space top of the page. */
  readonly pageTop?: number;
  /** Page-space top of the margin/column area. */
  readonly marginTop?: number;
  /** Page-space top of the anchor line. */
  readonly lineTop?: number;
}

/** Vertical reference switch supported by the layout options toggle. */
export type FloatingVerticalReference = "page" | "paragraph";

function verticalOrigin(
  relativeFrom: string | undefined,
  placement: CapturedPlacement,
): number | null {
  switch (relativeFrom) {
    case "page":
      return placement.pageTop ?? 0;
    case "margin":
      return placement.marginTop ?? null;
    case "column":
    case "paragraph":
    case undefined:
      return placement.paragraphTop ?? null;
    case "line":
      return placement.lineTop ?? null;
    case "character":
      return placement.paragraphTop ?? null;
    default:
      return null;
  }
}

function withoutAlign(
  position: EditorImageFloatingPosition | undefined,
): EditorImageFloatingPosition {
  if (!position) {
    return { relativeFrom: "paragraph" } as EditorImageFloatingPosition;
  }
  const { align: _align, ...rest } = position;
  return rest as EditorImageFloatingPosition;
}

/**
 * Returns `floating` with its vertical reference retargeted while preserving
 * the captured page-space top. A caller without placement geometry falls back
 * to the historical behaviour (change `relativeFrom`, keep the offset).
 */
export function retargetFloatingVerticalReference(
  floating: EditorImageFloatingLayout,
  target: FloatingVerticalReference,
  placement: CapturedPlacement | undefined,
): EditorImageFloatingLayout {
  const current = floating.positionV;
  if (!placement || current?.relativeFrom === target) {
    return {
      ...floating,
      positionV: { ...(current ?? {}), relativeFrom: target },
    };
  }
  const origin = verticalOrigin(target, placement);
  if (origin === null || !Number.isFinite(placement.top)) {
    return {
      ...floating,
      positionV: { ...(current ?? {}), relativeFrom: target },
    };
  }
  // Alignment fixes an edge; materialize it as an explicit offset so the
  // resolved position stays identical after the reference changes.
  return {
    ...floating,
    positionV: {
      ...withoutAlign(current),
      relativeFrom: target,
      offset: (placement.top - origin) * EMU_PER_PX,
    },
  };
}

/** Inverse of the reference switch: which page-space top would resolve now. */
export function resolveCapturedTop(
  floating: EditorImageFloatingLayout,
  placement: CapturedPlacement,
): number | null {
  const origin = verticalOrigin(floating.positionV?.relativeFrom, placement);
  const offset = floating.positionV?.offset;
  if (origin === null || offset === undefined || !Number.isFinite(offset)) {
    return null;
  }
  return origin + offset / EMU_PER_PX;
}
