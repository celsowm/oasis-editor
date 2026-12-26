import { describe, expect, it } from "vitest";
import { createDefaultSmartArtModel } from "@/core/commands/nativeSmartArt.js";
import { addSmartArtNode } from "@/ooxml/word/smartArtModel.js";
import {
  canPromoteSmartArtNode,
  canDemoteSmartArtNode,
  canMoveSmartArtNode,
  promoteSmartArtNode,
  demoteSmartArtNode,
  moveSmartArtNode,
  orderedSmartArtNodes,
} from "@/ooxml/word/smartArtHierarchy.js";
import type { SmartArtModel } from "@/ooxml/word/smartArtTypes.js";

describe("SmartArt ordered hierarchy", () => {
  it("preserves entire subtrees when moving between root slots", () => {
    const base = createDefaultSmartArtModel("orgChart");
    const promoted = promoteSmartArtNode(
      addSmartArtNode(base, { id: "child", parentId: "2", text: "Descendant" }),
      "2",
    );
    expect(promoted.roots).toEqual(["1", "2"]);
    const moved = moveSmartArtNode(promoted, "2", "up");
    expect(
      orderedSmartArtNodes(moved).map(({ node, depth }) => [node.id, depth]),
    ).toEqual([
      ["2", 0],
      ["child", 1],
      ["1", 0],
      ["3", 1],
      ["4", 1],
    ]);
    expect(moved.nodes.get("2")!.children).toEqual(["child"]);
    expect(promoted.roots).toEqual(["1", "2"]);
    expect(canMoveSmartArtNode(moved, "2", "up")).toBe(false);
    expect(canMoveSmartArtNode(moved, "1", "down")).toBe(false);
  });

  it("keeps the forest and labels valid across a deterministic mixed sequence of 200 operations", () => {
    let model: SmartArtModel = {
      ...createDefaultSmartArtModel("orgChart"),
      palette: "purple",
    };
    for (let i = 5; i <= 14; i++)
      model = addSmartArtNode(model, {
        id: String(i),
        parentId: i % 3 === 0 ? undefined : String((i % 4) + 1),
        text: "Node " + i,
      });
    const textById = new Map(
      Array.from(model.nodes, ([id, node]) => [id, node.text]),
    );
    let seed = 42,
      changed = 0;
    const rand = (n: number) => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed % n;
    };
    for (let i = 0; i < 200; i++) {
      const id = String(1 + rand(14)),
        op = rand(5);
      const before = structuredClone(model);
      let next = model;
      if (op === 0 && canPromoteSmartArtNode(model, id))
        next = promoteSmartArtNode(model, id);
      if (op === 1 && canDemoteSmartArtNode(model, id))
        next = demoteSmartArtNode(model, id);
      if (
        (op === 2 || op === 3) &&
        canMoveSmartArtNode(model, id, op === 2 ? "up" : "down")
      )
        next = moveSmartArtNode(model, id, op === 2 ? "up" : "down");
      if (next !== model) changed++;
      expect(model).toEqual(before);
      model = next;
      expect(orderedSmartArtNodes(model)).toHaveLength(14);
      expect(
        new Map(Array.from(model.nodes, ([key, node]) => [key, node.text])),
      ).toEqual(textById);
      expect(model.palette).toBe("purple");
    }
    expect(changed).toBeGreaterThan(25);
  });

  it("rejects malformed forests instead of returning an incomplete outline", () => {
    const base = createDefaultSmartArtModel("orgChart");
    expect(() => orderedSmartArtNodes({ ...base, roots: ["1", "1"] })).toThrow(
      "Invalid SmartArt tree",
    );
    const nodes = new Map(base.nodes);
    nodes.set("2", { ...nodes.get("2")!, parentId: undefined });
    expect(() => orderedSmartArtNodes({ ...base, nodes })).toThrow(
      "Invalid SmartArt tree",
    );
  });
});
