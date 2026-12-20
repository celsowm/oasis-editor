import { describe, expect, it } from "vitest";
import { buildObjectScene, hitTestPlacedObjects, resolvePlacedInstance } from "@/layoutProjection/objectScene.js";

describe("chart object scene (OX-021 E3a)", () => {
  const placement = {
    kind: "chart" as const,
    floating: false,
    paragraphId: "p",
    startOffset: 4,
    endOffset: 5,
    zone: "main",
    pageIndex: 1,
    columnIndex: 0,
    left: 20,
    top: 30,
    width: 300,
    height: 200,
  };

  it("keeps chart identity separate from image and text box identity", () => {
    const [chart, image, box] = buildObjectScene([
      placement,
      { ...placement, kind: "image" },
      { ...placement, kind: "textBox" },
    ]);
    expect(new Set([chart!.objectId, image!.objectId, box!.objectId]).size).toBe(3);
    expect(chart!.bounds).toEqual({ left: 20, top: 30, width: 300, height: 200 });
  });

  it("uses the actual rectangle rather than the nearest text line", () => {
    const scene = buildObjectScene([placement]);
    expect(hitTestPlacedObjects(scene, { x: 170, y: 130 })?.kind).toBe("chart");
    expect(hitTestPlacedObjects(scene, { x: 19, y: 130 })).toBeNull();
  });

  it("distinguishes repeated occurrences without creating another logical chart", () => {
    const scene = buildObjectScene([
      placement,
      { ...placement, pageIndex: 2, top: 900 },
    ]);
    expect(scene[0]!.objectId).toBe(scene[1]!.objectId);
    expect(scene[0]!.instanceId).not.toBe(scene[1]!.instanceId);
    expect(resolvePlacedInstance(scene, { pageIndex: 2 })).toBe(scene[1]);
  });
});
