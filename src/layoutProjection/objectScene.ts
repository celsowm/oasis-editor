/**
 * Canonical placed-object scene (Object Transform 2.0, OT-02).
 *
 * One record per *placed instance* of a drawing. A logical object keeps a
 * stable `objectId` across repagination, while each painted occurrence (page,
 * column, table cell, header/footer repeat) gets its own `instanceId`, so a
 * selection or hit test can never silently resolve to the first repeat.
 *
 * Every record derives its frame, quad and bounds from the shared pure
 * geometry contract in `core/geometry/objectTransform.ts`; overlays, canvas
 * painting, wrapping and gestures must all read the same numbers.
 *
 * Browser-free: no DOM, no zoom, no device pixel ratio. Coordinates are the
 * document logical CSS pixels used by the layout snapshot.
 *
 * See docs/object-transform-wordcraft-parity-plan.md §3.1/§3.4.
 */

import {
  frameBounds,
  frameQuad,
  pageToLocal,
  type ObjectFrame,
  type PagePoint,
  type Quad,
  type Rect,
} from "@/core/geometry/objectTransform.js";

/** Drawing kinds that participate in the shared object scene. */
export type PlacedObjectKind = "image" | "textBox" | "chart" | "smartArt";

/** Geometry + identity of one painted drawing, as produced by layout. */
export interface PlacedObjectPlacement {
  readonly kind: PlacedObjectKind;
  /** True for an anchored (floating) drawing, false for an inline one. */
  readonly floating: boolean;
  readonly paragraphId: string;
  readonly startOffset: number;
  readonly endOffset: number;
  readonly zone: string;
  readonly footnoteId?: string;
  readonly pageIndex: number;
  readonly columnIndex?: number;
  /** Table-cell occurrence (`tableId:row:cell`) for repeated cell content. */
  readonly tableCellKey?: string;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly rotationDeg?: number;
  /** True when the object is painted behind the text (`behindDoc`). */
  readonly behindDoc?: boolean;
}

/** A placed drawing with canonical geometry and explicit instance identity. */
export interface PlacedObject {
  /** Logical identity: survives repagination and repeated painting. */
  readonly objectId: string;
  /** Painted occurrence identity: object + page/column/cell/ordinal. */
  readonly instanceId: string;
  readonly kind: PlacedObjectKind;
  readonly floating: boolean;
  readonly paragraphId: string;
  readonly startOffset: number;
  readonly endOffset: number;
  readonly zone: string;
  readonly footnoteId?: string;
  readonly pageIndex: number;
  readonly columnIndex?: number;
  readonly tableCellKey?: string;
  readonly behindDoc: boolean;
  /** Unrotated frame around the center; rotation lives on the frame. */
  readonly frame: ObjectFrame;
  /** Frame corners in page space (TL, TR, BR, BL). */
  readonly quad: Quad;
  /** Axis-aligned envelope of the rotated frame. */
  readonly bounds: Rect;
}

/** Visual occurrence hint, mirroring the caret navigation hint contract. */
export interface PlacedInstanceHint {
  readonly pageIndex?: number;
  readonly columnIndex?: number;
  readonly tableCellKey?: string;
  /** Snapshot-space vertical position used to disambiguate repeats. */
  readonly top?: number;
  readonly left?: number;
}

export interface HitTestPlacedObjectsOptions {
  /** Behind-text drawings are skipped unless explicitly included. */
  readonly includeBehindText?: boolean;
  /** Extra local-space slack around the frame, in logical pixels. */
  readonly padding?: number;
}

/** Stable logical identity of a drawing, independent of where it is painted. */
export function placedObjectId(
  placement: Pick<
    PlacedObjectPlacement,
    "kind" | "floating" | "paragraphId" | "startOffset" | "endOffset"
  >,
): string {
  const placementKind = placement.floating ? "floating" : "inline";
  return [
    placement.kind,
    placementKind,
    placement.paragraphId,
    placement.startOffset,
    placement.endOffset,
  ].join(":");
}

function instancePrefix(placement: PlacedObjectPlacement): string {
  return [
    placedObjectId(placement),
    placement.zone,
    placement.footnoteId ?? "-",
    placement.pageIndex,
    placement.columnIndex ?? "-",
    placement.tableCellKey ?? "-",
  ].join("@");
}

/**
 * Builds the canonical record for one placement. `ordinal` distinguishes two
 * occurrences that share every other instance key (repeated fragments).
 */
export function buildPlacedObject(
  placement: PlacedObjectPlacement,
  ordinal = 0,
): PlacedObject {
  const frame: ObjectFrame = {
    center: {
      x: placement.left + placement.width / 2,
      y: placement.top + placement.height / 2,
    },
    width: placement.width,
    height: placement.height,
    rotationDeg: placement.rotationDeg ?? 0,
  };
  return {
    objectId: placedObjectId(placement),
    instanceId: `${instancePrefix(placement)}@${ordinal}`,
    kind: placement.kind,
    floating: placement.floating,
    paragraphId: placement.paragraphId,
    startOffset: placement.startOffset,
    endOffset: placement.endOffset,
    zone: placement.zone,
    footnoteId: placement.footnoteId,
    pageIndex: placement.pageIndex,
    columnIndex: placement.columnIndex,
    tableCellKey: placement.tableCellKey,
    behindDoc: placement.behindDoc ?? false,
    frame,
    quad: frameQuad(frame),
    bounds: frameBounds(frame),
  };
}

/**
 * Builds a scene, assigning per-instance ordinals in input order so repeated
 * occurrences of the same logical object never share an `instanceId`.
 */
export function buildObjectScene(
  placements: readonly PlacedObjectPlacement[],
): PlacedObject[] {
  const ordinals = new Map<string, number>();
  return placements.map((placement): PlacedObject => {
    const prefix = instancePrefix(placement);
    const ordinal = ordinals.get(prefix) ?? 0;
    ordinals.set(prefix, ordinal + 1);
    return buildPlacedObject(placement, ordinal);
  });
}

function matchesHintField(
  object: PlacedObject,
  hint: PlacedInstanceHint,
): boolean {
  if (hint.pageIndex !== undefined && object.pageIndex !== hint.pageIndex) {
    return false;
  }
  if (
    hint.columnIndex !== undefined &&
    object.columnIndex !== hint.columnIndex
  ) {
    return false;
  }
  if (
    hint.tableCellKey !== undefined &&
    object.tableCellKey !== hint.tableCellKey
  ) {
    return false;
  }
  return true;
}

/**
 * Resolves which painted instance a visual hint refers to.
 *
 * Candidates must already share the logical object identity. Exact occurrence
 * fields (page/column/cell) win; a stale hint that matches nothing falls back
 * to the full candidate set instead of dropping the selection. Remaining ties
 * break on snapshot position and finally on `instanceId`, so the result is
 * deterministic regardless of input ordering.
 */
export function resolvePlacedInstance(
  candidates: readonly PlacedObject[],
  hint?: PlacedInstanceHint,
): PlacedObject | null {
  if (candidates.length === 0) return null;
  if (!hint) return candidates[0]!;
  const hinted = candidates.filter((candidate): boolean =>
    matchesHintField(candidate, hint),
  );
  const pool = hinted.length > 0 ? hinted : candidates;
  if (pool.length === 1) return pool[0]!;
  if (hint.top === undefined && hint.left === undefined) return pool[0]!;
  const distance = (candidate: PlacedObject): number => {
    const left = candidate.frame.center.x - candidate.frame.width / 2;
    const top = candidate.frame.center.y - candidate.frame.height / 2;
    const dx = hint.left === undefined ? 0 : Math.abs(left - hint.left);
    const dy = hint.top === undefined ? 0 : Math.abs(top - hint.top);
    return dx + dy;
  };
  return pool.reduce((best, candidate): PlacedObject => {
    const candidateDistance = distance(candidate);
    const bestDistance = distance(best);
    if (candidateDistance < bestDistance) return candidate;
    if (candidateDistance > bestDistance) return best;
    return candidate.instanceId < best.instanceId ? candidate : best;
  });
}

/**
 * Inverse-transform hit test against the canonical frame. The last object in
 * scene order paints on top, so the scan runs backwards. Behind-text drawings
 * never steal ordinary text clicks unless explicitly requested.
 */
export function hitTestPlacedObjects(
  objects: readonly PlacedObject[],
  point: PagePoint,
  options: HitTestPlacedObjectsOptions = {},
): PlacedObject | null {
  const padding = Number.isFinite(options.padding) ? (options.padding ?? 0) : 0;
  for (let index = objects.length - 1; index >= 0; index -= 1) {
    const object = objects[index]!;
    if (object.behindDoc && !options.includeBehindText) continue;
    const local = pageToLocal(object.frame, point);
    if (
      Math.abs(local.x) <= object.frame.width / 2 + padding &&
      Math.abs(local.y) <= object.frame.height / 2 + padding
    ) {
      return object;
    }
  }
  return null;
}
