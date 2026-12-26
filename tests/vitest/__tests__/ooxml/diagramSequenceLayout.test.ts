import { describe, expect, it } from "vitest";
import type { DiagramGraph } from "@/ooxml/word/diagramGraph.js";
import { projectDiagramGraph } from "@/ooxml/word/diagramGraph.js";
import { layoutDiagramSequence } from "@/ooxml/word/diagramSequenceLayout.js";

const options = { nodeWidth: 100, nodeHeight: 50, gap: 20 };

function graph(count: number): DiagramGraph {
  return {
    points: [
      { id: "doc", type: "doc", text: "" },
      ...Array.from({ length: count }, (_, i) => ({
        id: String(i),
        type: "node",
        text: "Step " + i,
      })),
    ],
    connections: Array.from({ length: count }, (_, i) => ({
      id: "edge" + i,
      type: "parOf",
      sourceId: "doc",
      destinationId: String(i),
      sourceOrder: i,
    })).reverse(),
    preserveOnly: true,
  };
}

describe("SmartArt process and cycle previews (OX-022 B3)", () => {
  it("lays out a horizontal process by source order, not XML edge order", () => {
    const input = graph(3);
    const before = JSON.stringify(input);
    const result = layoutDiagramSequence(input, "horizontal", options)!;
    expect([result.width, result.height]).toEqual([340, 50]);
    expect(result.nodes.map(({ id, x, y }) => ({ id, x, y }))).toEqual([
      { id: "0", x: 0, y: 0 },
      { id: "1", x: 120, y: 0 },
      { id: "2", x: 240, y: 0 },
    ]);
    expect(result.connectors[0]).toEqual({
      sourceId: "0",
      destinationId: "1",
      path: [{ x: 100, y: 25 }, { x: 120, y: 25 }],
    });
    expect(result.connectors).toHaveLength(2);
    expect(JSON.stringify(input)).toBe(before);
  });

  it("lays out a vertical process with exact boundary connectors", () => {
    const result = layoutDiagramSequence(graph(3), "vertical", options)!;
    expect([result.width, result.height]).toEqual([100, 190]);
    expect(result.nodes.map((node) => node.y)).toEqual([0, 70, 140]);
    expect(result.connectors[0]!.path).toEqual([
      { x: 50, y: 50 },
      { x: 50, y: 70 },
    ]);
  });

  it("closes the preview cycle without inventing semantic graph edges", () => {
    const input = graph(4);
    const result = layoutDiagramSequence(input, "cycle", options)!;
    expect(result.connectors.map((edge) => [edge.sourceId, edge.destinationId]))
      .toEqual([["0", "1"], ["1", "2"], ["2", "3"], ["3", "0"]]);
    expect(result.nodes[0]!.y).toBeCloseTo(0);
    expect(result.nodes[1]!.x).toBeCloseTo(result.width - options.nodeWidth);
    expect(input.connections.every((edge) => edge.sourceId === "doc")).toBe(true);
  });

  it("keeps circular boxes within bounds and pairwise disjoint", () => {
    for (const count of [3, 4, 5, 12, 50]) {
      const result = layoutDiagramSequence(graph(count), "cycle", options)!;
      for (const a of result.nodes) {
        expect(a.x).toBeGreaterThanOrEqual(0);
        expect(a.y).toBeGreaterThanOrEqual(0);
        expect(a.x + a.width).toBeLessThanOrEqual(result.width + 1e-8);
        expect(a.y + a.height).toBeLessThanOrEqual(result.height + 1e-8);
        for (const b of result.nodes) {
          if (a.id === b.id) continue;
          expect(
            a.x + a.width <= b.x ||
            b.x + b.width <= a.x ||
            a.y + a.height <= b.y ||
            b.y + b.height <= a.y,
          ).toBe(true);
        }
      }
    }
  });

  it("rejects unsupported, disconnected and ambiguously ordered graphs", () => {
    const input = graph(3);
    const [first, ...rest] = input.connections;
    const invalid = [
      { ...input, connections: rest },
      { ...input, connections: [{ ...first!, sourceId: "0" }, ...rest] },
      { ...input, connections: [{ ...first!, sourceOrder: 0 }, ...rest] },
      { ...input, connections: [{ ...first!, sourceOrder: undefined }, ...rest] },
      { ...input, connections: [{ ...first!, type: "presOf" }, ...rest] },
    ];
    for (const item of invalid) {
      expect(layoutDiagramSequence(item, "horizontal", options)).toBeUndefined();
    }
  });

  it("rejects undersized cycles, invalid geometry and excessive dimensions", () => {
    expect(layoutDiagramSequence(graph(2), "cycle")).toBeUndefined();
    expect(layoutDiagramSequence(graph(0), "horizontal")).toBeUndefined();
    expect(layoutDiagramSequence(graph(1000), "vertical")).toBeUndefined();
    expect(
      layoutDiagramSequence(graph(3), "cycle", { ...options, gap: NaN }),
    ).toBeUndefined();
    expect(
      layoutDiagramSequence(graph(999), "horizontal", {
        nodeWidth: 4096,
        nodeHeight: 4096,
        gap: 4096,
      }),
    ).toBeUndefined();
    expect(layoutDiagramSequence(graph(1), "horizontal")?.connectors).toEqual([]);
  });

  it("consumes the qualified OOXML data graph with explicit layout selection", () => {
    const ns = "http://schemas.openxmlformats.org/drawingml/2006/diagram";
    const xml = `<d:dataModel xmlns:d="${ns}"><d:ptLst><d:pt modelId="0" type="doc"/><d:pt modelId="1"/><d:pt modelId="2"/></d:ptLst><d:cxnLst><d:cxn modelId="3" srcId="0" destId="1"/><d:cxn modelId="4" srcId="0" destId="2"/></d:cxnLst></d:dataModel>`;
    const input = projectDiagramGraph(xml)!;
    expect(layoutDiagramSequence(input, "vertical")?.nodes.map((n) => n.id))
      .toEqual(["1", "2"]);
    expect(projectDiagramGraph(xml)).toEqual(input);
  });
});
