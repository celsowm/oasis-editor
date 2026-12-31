import { describe, expect, it } from "vitest";
import type { EditorPageBorder, EditorPageSettings } from "@/core/model.js";
import {
  resolvePageBorderLines,
  pageBorderVisible,
} from "@/core/geometry/pageBorderGeometry.js";
import { drawPageBorder } from "@/export/pdf/draw/drawPageBackground.js";

const pageSettings: EditorPageSettings = {
  width: 800,
  height: 1000,
  orientation: "portrait",
  margins: { top: 80, right: 90, bottom: 100, left: 70, header: 40, footer: 40, gutter: 0 },
};

describe("page border geometry", () => {
  it("resolves per-edge styles, distances, double lines and text-relative offsets", () => {
    const border: EditorPageBorder = {
      style: "single",
      color: "#000000",
      width: 1,
      distance: 12,
      offsetFrom: "text",
      edges: {
        top: { style: "double", color: "#FF0000", width: 2, distance: 5 },
        right: { style: "dashed", color: "#00FF00", width: 1, distance: 10 },
        bottom: { style: "dotted", color: "#0000FF", width: 1 },
      },
    };
    const lines = resolvePageBorderLines(border, pageSettings, 0);
    const top = lines.filter((line) => line.side === "top");
    expect(top).toHaveLength(2);
    expect(top[0]).toMatchObject({
      x1: 70,
      x2: 710,
      y1: 75,
      y2: 75,
      color: "#FF0000",
      width: 2,
      style: "solid",
    });
    expect(top[1]).toMatchObject({ y1: 79, y2: 79 });
    expect(lines.find((line) => line.side === "right")).toMatchObject({
      x1: 720,
      y1: 80,
      y2: 900,
      color: "#00FF00",
      style: "dashed",
    });
    expect(lines.find((line) => line.side === "bottom")).toMatchObject({
      y1: 912,
      x1: 70,
      x2: 710,
      color: "#0000FF",
      style: "dotted",
    });
    expect(lines.find((line) => line.side === "left")).toMatchObject({
      x1: 58,
      y1: 80,
      y2: 900,
    });
  });

  it("honors display modes by physical page parity and position", () => {
    const base: EditorPageBorder = { style: "single", color: "#000000", width: 1 };
    expect(pageBorderVisible({ ...base, display: "firstPage" }, 0)).toBe(true);
    expect(pageBorderVisible({ ...base, display: "firstPage" }, 1)).toBe(false);
    expect(pageBorderVisible({ ...base, display: "notFirstPage" }, 0)).toBe(false);
    expect(pageBorderVisible({ ...base, display: "notFirstPage" }, 1)).toBe(true);
    expect(pageBorderVisible({ ...base, display: "oddPage" }, 0)).toBe(true);
    expect(pageBorderVisible({ ...base, display: "oddPage" }, 1)).toBe(false);
    expect(pageBorderVisible({ ...base, display: "evenPage" }, 1)).toBe(true);
    expect(resolvePageBorderLines({ ...base, display: "firstPage" }, pageSettings, 1)).toEqual([]);
  });

  it("draws resolved lines in PDF including front-order dispatch", () => {
    const calls: Array<Record<string, unknown>> = [];
    const writer = {
      drawLine: (_pageIndex: number, options: Record<string, unknown>) => calls.push(options),
    } as never;
    drawPageBorder(
      writer,
      0,
      800,
      1000,
      { style: "double", color: "#123456", width: 2, distance: 10, zOrder: "front" },
      pageSettings,
    );
    expect(calls).toHaveLength(8);
    expect(calls[0]).toMatchObject({ stroke: "#123456", lineWidth: 2 });
    expect(calls.some((call) => call.dashArray)).toBe(false);
  });
});
