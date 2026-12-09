/**
 * OT-02 canonical placed-object scene: identity, geometry and hit testing.
 * Pure, browser-free verification; no DOM or zoom involved.
 */
import { describe, expect, it } from "vitest";
import {
  buildObjectScene,
  buildPlacedObject,
  hitTestPlacedObjects,
  placedObjectId,
  resolvePlacedInstance,
  type PlacedObjectPlacement,
} from "@/layoutProjection/objectScene.js";
import {
  frameBounds,
  frameQuad,
  handlePagePoint,
  localToPage,
} from "@/core/geometry/objectTransform.js";

function placement(
  overrides: Partial<PlacedObjectPlacement> = {},
): PlacedObjectPlacement {
  return {
    kind: "image",
    floating: true,
    paragraphId: "p1",
    startOffset: 0,
    endOffset: 1,
    zone: "main",
    pageIndex: 0,
    left: 100,
    top: 200,
    width: 200,
    height: 100,
    rotationDeg: 0,
    ...overrides,
  };
}

describe("placed object identity", () => {
  it("keeps the logical id stable across repagination", () => {
    const first = buildPlacedObject(placement({ pageIndex: 0 }));
    const moved = buildPlacedObject(placement({ pageIndex: 3, top: 900 }));
    expect(first.objectId).toBe(moved.objectId);
    expect(first.instanceId).not.toBe(moved.instanceId);
  });

  it("separates inline and floating occurrences of the same run", () => {
    expect(placedObjectId(placement({ floating: true }))).not.toBe(
      placedObjectId(placement({ floating: false })),
    );
  });

  it("assigns unique instance ids to repeated page, column and cell occurrences", () => {
    const scene = buildObjectScene([
      placement({ pageIndex: 0 }),
      placement({ pageIndex: 1 }),
      placement({ pageIndex: 1, columnIndex: 1 }),
      placement({ pageIndex: 1, tableCellKey: "t1:0:0" }),
      placement({ pageIndex: 1 }),
    ]);
    expect(new Set(scene.map((object) => object.instanceId)).size).toBe(5);
    expect(scene[0]!.objectId).toBe(scene[4]!.objectId);
  });

  it("is deterministic for identical input", () => {
    const placements = [placement(), placement({ pageIndex: 2 })];
    expect(buildObjectScene(placements)).toEqual(buildObjectScene(placements));
  });
});

describe("placed object geometry", () => {
  it("derives frame, quad and bounds from the shared geometry contract", () => {
    const object = buildPlacedObject(
      placement({ left: 40, top: 80, width: 120, height: 60, rotationDeg: 30 }),
    );
    expect(object.frame.center).toEqual({ x: 100, y: 110 });
    expect(object.frame.width).toBe(120);
    expect(object.frame.height).toBe(60);
    expect(object.frame.rotationDeg).toBe(30);
    expect(object.quad).toEqual(frameQuad(object.frame));
    expect(object.bounds).toEqual(frameBounds(object.frame));
  });

  it("places handles on the same quad the canvas paints", () => {
    const object = buildPlacedObject(placement({ rotationDeg: 45 }));
    for (const corner of ["nw", "ne", "se", "sw"] as const) {
      const handle = handlePagePoint(object.frame, corner);
      expect(object.quad).toContainEqual(handle);
    }
    const north = handlePagePoint(object.frame, "n");
    expect(north).toEqual(localToPage(object.frame, { x: 0, y: -50 }));
  });
});

describe("resolvePlacedInstance", () => {
  const repeated = buildObjectScene([
    placement({ pageIndex: 0, top: 100 }),
    placement({ pageIndex: 1, top: 500 }),
  ]);

  it("returns null without candidates and the first candidate without a hint", () => {
    expect(resolvePlacedInstance([])).toBeNull();
    expect(resolvePlacedInstance(repeated)).toBe(repeated[0]);
  });

  it("selects the page occurrence named by the hint", () => {
    const resolved = resolvePlacedInstance(repeated, { pageIndex: 1 });
    expect(resolved).toBe(repeated[1]);
  });

  it("uses snapshot position when only a vertical hint is available", () => {
    expect(resolvePlacedInstance(repeated, { top: 505 })).toBe(repeated[1]);
    expect(resolvePlacedInstance(repeated, { top: 90 })).toBe(repeated[0]);
  });

  it("falls back to all candidates when the hint is stale", () => {
    const resolved = resolvePlacedInstance(repeated, { pageIndex: 9, top: 500 });
    expect(resolved).toBe(repeated[1]);
  });

  it("breaks remaining ties deterministically by instance id", () => {
    const twins = buildObjectScene([
      placement({ columnIndex: 0 }),
      placement({ columnIndex: 1 }),
    ]);
    const resolved = resolvePlacedInstance(twins, { top: 200 });
    expect(resolved).toBe(
      twins.reduce((best, candidate) =>
        candidate.instanceId < best.instanceId ? candidate : best,
      ),
    );
  });

  it("honours column and cell occurrences", () => {
    const scene = buildObjectScene([
      placement({ columnIndex: 0 }),
      placement({ columnIndex: 1 }),
      placement({ tableCellKey: "t1:0:0" }),
    ]);
    expect(resolvePlacedInstance(scene, { columnIndex: 1 })).toBe(scene[1]);
    expect(resolvePlacedInstance(scene, { tableCellKey: "t1:0:0" })).toBe(
      scene[2],
    );
  });
});

describe("hitTestPlacedObjects", () => {
  it("hits inside an unrotated frame and misses outside it", () => {
    const scene = buildObjectScene([placement()]);
    expect(hitTestPlacedObjects(scene, { x: 150, y: 220 })?.instanceId).toBe(
      scene[0]!.instanceId,
    );
    expect(hitTestPlacedObjects(scene, { x: 150, y: 400 })).toBeNull();
  });

  it("inverse-transforms the pointer for rotated frames", () => {
    const scene = buildObjectScene([placement({ rotationDeg: 90 })]);
    // Local point near the east edge becomes a page point below the center.
    const inside = localToPage(scene[0]!.frame, { x: 90, y: 0 });
    const outside = { x: inside.x, y: inside.y + 30 };
    expect(hitTestPlacedObjects(scene, inside)).toBe(scene[0]);
    expect(hitTestPlacedObjects(scene, outside)).toBeNull();
    // The unrotated rect's corner is outside the rotated quad.
    expect(hitTestPlacedObjects(scene, { x: 105, y: 205 })).toBeNull();
  });

  it("returns the topmost object in paint order", () => {
    const scene = buildObjectScene([
      placement({ paragraphId: "p1" }),
      placement({ paragraphId: "p2" }),
    ]);
    expect(hitTestPlacedObjects(scene, { x: 150, y: 220 })).toBe(scene[1]);
  });

  it("does not let behind-text objects steal ordinary clicks", () => {
    const scene = buildObjectScene([
      placement({ paragraphId: "front" }),
      placement({ paragraphId: "behind", behindDoc: true }),
    ]);
    expect(hitTestPlacedObjects(scene, { x: 150, y: 220 })).toBe(scene[0]);
    const behindOnly = buildObjectScene([placement({ behindDoc: true })]);
    expect(hitTestPlacedObjects(behindOnly, { x: 150, y: 220 })).toBeNull();
    expect(
      hitTestPlacedObjects(behindOnly, { x: 150, y: 220 }, {
        includeBehindText: true,
      }),
    ).toBe(behindOnly[0]);
  });

  it("supports a local-space hit slop for thin objects", () => {
    const scene = buildObjectScene([placement({ width: 40, height: 4 })]);
    const point = { x: 120, y: 200 + 2 + 5 };
    expect(hitTestPlacedObjects(scene, point)).toBeNull();
    expect(hitTestPlacedObjects(scene, point, { padding: 6 })).toBe(scene[0]);
  });
});
