import { describe, expect, it } from "vitest";
import { projectDiagramGraph } from "@/ooxml/word/diagramGraph.js";
import { layoutDiagramHierarchy } from "@/ooxml/word/diagramHierarchyLayout.js";
import type { DiagramGraph } from "@/ooxml/word/diagramGraph.js";

const graph = (
  ids: string[],
  links: [string, string, number?][],
  doc = false,
): DiagramGraph => ({
  points: ids.map((id, i) => ({
    id,
    type: doc && i === 0 ? "doc" : "node",
    text: doc && i === 0 ? "" : id,
  })),
  connections: links.map(([sourceId, destinationId, sourceOrder], i) => ({
    id: String(i),
    type: "parOf",
    sourceId,
    destinationId,
    ...(sourceOrder === undefined ? {} : { sourceOrder }),
  })),
  preserveOnly: true,
});

const options = { nodeWidth: 100, nodeHeight: 50, columnGap: 20, rowGap: 30 };

describe("SmartArt hierarchy preview (OX-022 B2)", () => {
  it("centers a parent over ordered children and routes orthogonal edges", () => {
    const input = graph(["a", "b", "c"], [["a", "b", 1], ["a", "c", 0]]);
    const before = JSON.stringify(input);
    const result = layoutDiagramHierarchy(input, options)!;
    expect(result.width).toBe(220);
    expect(result.height).toBe(130);
    expect(result.nodes.map(({ id, x, y }) => ({ id, x, y }))).toEqual([
      { id: "a", x: 60, y: 0 },
      { id: "c", x: 0, y: 80 },
      { id: "b", x: 120, y: 80 },
    ]);
    expect(result.edges[0]!.path).toEqual([
      { x: 110, y: 50 },
      { x: 110, y: 65 },
      { x: 50, y: 65 },
      { x: 50, y: 80 },
    ]);
    expect(JSON.stringify(input)).toBe(before);
  });

  it("omits the document root while retaining multiple top-level branches", () => {
    const input = graph(
      ["doc", "a", "b", "c"],
      [["doc", "a"], ["doc", "b"], ["a", "c"]],
      true,
    );
    const result = layoutDiagramHierarchy(input, options)!;
    expect(result.nodes.map((node) => node.id)).toEqual(["a", "c", "b"]);
    expect(result.edges.map((edge) => edge.sourceId)).toEqual(["a"]);
    expect(result.width).toBe(220);
    expect(result.height).toBe(130);
  });

  it("does not overlap boxes in unbalanced subtrees", () => {
    const input = graph(
      ["a", "b", "c", "d", "e", "f"],
      [["a", "b"], ["a", "c"], ["b", "d"], ["b", "e"], ["e", "f"]],
    );
    const result = layoutDiagramHierarchy(input, options)!;
    for (const a of result.nodes) {
      expect(a.x).toBeGreaterThanOrEqual(0);
      expect(a.x + a.width).toBeLessThanOrEqual(result.width);
      expect(a.y + a.height).toBeLessThanOrEqual(result.height);
      for (const b of result.nodes) {
        if (a.id !== b.id && a.y === b.y) {
          expect(
            a.x + a.width <= b.x || b.x + b.width <= a.x,
          ).toBe(true);
        }
      }
    }
  });

  it("refuses cycles, disconnected components, multiple parents and ambiguous order", () => {
    const invalid = [
      graph(["a", "b"], [["a", "b"], ["b", "a"]]),
      graph(["a", "b"], []),
      graph(["a", "b", "c", "d"], [["a", "c"], ["b", "c"]]),
      graph(["a", "b", "c"], [["a", "b", 0], ["a", "c", 0]]),
      graph(["a", "b", "c"], [["a", "b", 0], ["a", "c"]]),
      graph(["a", "b", "c"], [["b", "c"], ["c", "b"]]),
    ];
    for (const item of invalid) {
      expect(layoutDiagramHierarchy(item, options)).toBeUndefined();
    }
  });

  it("refuses invalid geometry, unsupported types and excessive depth", () => {
    const input = graph(["a"], []);
    expect(
      layoutDiagramHierarchy(input, { ...options, nodeWidth: NaN }),
    ).toBeUndefined();
    expect(
      layoutDiagramHierarchy(input, { ...options, rowGap: 0 }),
    ).toBeUndefined();
    expect(
      layoutDiagramHierarchy({
        ...input,
        points: [{ id: "a", type: "asst", text: "" }],
      }),
    ).toBeUndefined();
    const ids = Array.from({ length: 70 }, (_, i) => String(i));
    expect(
      layoutDiagramHierarchy(
        graph(ids, ids.slice(1).map((id, i) => [ids[i]!, id])),
      ),
    ).toBeUndefined();
  });

  it("lays out a qualified data-part graph without mutating the XML", () => {
    const ns = "http://schemas.openxmlformats.org/drawingml/2006/diagram";
    const xml = `<d:dataModel xmlns:d="${ns}"><d:ptLst><d:pt modelId="0" type="doc"/><d:pt modelId="1"/><d:pt modelId="2"/></d:ptLst><d:cxnLst><d:cxn modelId="3" srcId="0" destId="1"/><d:cxn modelId="4" srcId="1" destId="2"/></d:cxnLst></d:dataModel>`;
    const input = projectDiagramGraph(xml)!;
    const result = layoutDiagramHierarchy(input, options)!;
    expect(result.nodes.map((node) => node.id)).toEqual(["1", "2"]);
    expect(result.edges).toHaveLength(1);
    expect(projectDiagramGraph(xml)).toEqual(input);
  });
});
