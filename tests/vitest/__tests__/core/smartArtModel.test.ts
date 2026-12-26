import { describe, expect, it } from "vitest";
import {
  addSmartArtNode,
  demoteSmartArtNode,
  parseSmartArtData,
  promoteSmartArtNode,
  removeSmartArtNode,
  serializeSmartArtData,
  setSmartArtLayout,
  setSmartArtNodeText,
  type SmartArtModel,
} from "@/ooxml/word/smartArtModel.js";

const DG = "http://schemas.openxmlformats.org/drawingml/2006/diagram";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";

function wrapDataModel(layout: string, body: string): string {
  return (
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<dgm:dataModel xmlns:dgm="${DG}" xmlns:a="${A}" layout="${layout}">` +
    body +
    `</dgm:dataModel>`
  );
}

function twoLevelXml(): string {
  return wrapDataModel(
    "orgChart",
    `<dgm:ptLst>` +
      `<dgm:pt id="1"><dgm:t>Root</dgm:t><dgm:children><dgm:pt id="2"/></dgm:children></dgm:pt>` +
      `<dgm:pt id="2"><dgm:t>Child</dgm:t></dgm:pt>` +
      `</dgm:ptLst>`,
  );
}

function threeLevelXml(): string {
  return wrapDataModel(
    "process",
    `<dgm:ptLst>` +
      `<dgm:pt id="1"><dgm:t>Root</dgm:t><dgm:children><dgm:pt id="2"/></dgm:children></dgm:pt>` +
      `<dgm:pt id="2"><dgm:t>Child</dgm:t><dgm:children><dgm:pt id="3"/></dgm:children></dgm:pt>` +
      `<dgm:pt id="3"><dgm:t>Grandchild</dgm:t></dgm:pt>` +
      `</dgm:ptLst>`,
  );
}

describe("OX-022 SmartArt model", () => {
  describe("parseSmartArtData", () => {
    it("parses a two-level diagram into a typed model", () => {
      const model = parseSmartArtData(twoLevelXml());
      expect(model).toBeDefined();
      expect(model!.layout).toBe("orgChart");
      expect(model!.roots).toEqual(["1"]);
      expect(model!.nodes.get("1")).toMatchObject({
        id: "1",
        text: "Root",
        children: ["2"],
      });
      expect(model!.nodes.get("2")).toMatchObject({
        id: "2",
        text: "Child",
        children: [],
        parentId: "1",
      });
    });

    it("parses a three-level diagram and resolves parents", () => {
      const model = parseSmartArtData(threeLevelXml());
      expect(model).toBeDefined();
      expect(model!.layout).toBe("process");
      expect(model!.roots).toEqual(["1"]);
      expect(model!.nodes.get("2")!.parentId).toBe("1");
      expect(model!.nodes.get("3")!.parentId).toBe("2");
      expect(model!.nodes.get("2")!.children).toEqual(["3"]);
    });

    it("returns undefined for invalid or non-dataModel XML", () => {
      expect(parseSmartArtData("<not-xml/>")).toBeUndefined();
      expect(
        parseSmartArtData(`<root xmlns:dgm="${DG}"><child/></root>`),
      ).toBeUndefined();
    });

    it("resolves layout families from the layout attribute", () => {
      const cases: Array<[string, string]> = [
        ["orgChart", "orgChart"],
        ["process", "process"],
        ["cycle", "cycle"],
        ["list", "list"],
        ["relationship", "relationship"],
        ["matrix", "matrix"],
        ["pyramid", "pyramid"],
        ["unknownLayout", "unknown"],
      ];
      for (const [attr, expected] of cases) {
        const model = parseSmartArtData(wrapDataModel(attr, ""));
        expect(model!.layout).toBe(expected);
      }
    });
  });

  describe("serializeSmartArtData", () => {
    it("round-trips a model through parse and serialize", () => {
      const original = parseSmartArtData(threeLevelXml())!;
      const xml = serializeSmartArtData(original);
      const reparsed = parseSmartArtData(xml);
      expect(reparsed).toBeDefined();
      expect(reparsed!.layout).toBe(original.layout);
      expect(reparsed!.roots).toEqual(original.roots);
      expect(reparsed!.nodes.size).toBe(original.nodes.size);
      for (const [id, node] of original.nodes) {
        const got = reparsed!.nodes.get(id);
        expect(got).toBeDefined();
        expect(got!.id).toBe(node.id);
        expect(got!.text).toBe(node.text);
        expect(got!.children).toEqual(node.children);
        expect(got!.parentId).toBe(node.parentId);
      }
    });

    it("escapes special characters in text and assigns valid numeric ids", () => {
      const model: SmartArtModel = {
        layout: "list",
        nodes: new Map([
          ["a&b", { id: "a&b", text: '<tag>"quoted"</tag>', children: [] }],
        ]),
        roots: ["a&b"],
      };
      const xml = serializeSmartArtData(model);
      expect(xml).not.toContain("a&amp;b");
      expect(xml).toContain('modelId="1"');
      expect(xml).toContain("&lt;tag&gt;");
      const reparsed = parseSmartArtData(xml);
      expect(reparsed).toBeDefined();
      expect(reparsed!.nodes.get("1")!.text).toBe('<tag>"quoted"</tag>');
    });
  });

  describe("addSmartArtNode", () => {
    it("appends a child to a parent", () => {
      const model = parseSmartArtData(twoLevelXml())!;
      const next = addSmartArtNode(model, {
        id: "3",
        text: "New",
        parentId: "1",
      });
      expect(next.nodes.get("1")!.children).toEqual(["2", "3"]);
      expect(next.nodes.get("3")).toMatchObject({
        id: "3",
        text: "New",
        children: [],
        parentId: "1",
      });
      // Original model is untouched.
      expect(model.nodes.get("1")!.children).toEqual(["2"]);
      expect(model.nodes.has("3")).toBe(false);
    });

    it("inserts at a specific sibling position", () => {
      const model = parseSmartArtData(twoLevelXml())!;
      const next = addSmartArtNode(model, {
        id: "3",
        parentId: "1",
        insertAt: 0,
      });
      expect(next.nodes.get("1")!.children).toEqual(["3", "2"]);
    });

    it("adds a root when no parent is given", () => {
      const model = parseSmartArtData(twoLevelXml())!;
      const next = addSmartArtNode(model, { id: "r2", text: "Root2" });
      expect(next.roots).toEqual(["1", "r2"]);
      expect(next.nodes.get("r2")!.parentId).toBeUndefined();
    });

    it("throws on duplicate id or unknown parent", () => {
      const model = parseSmartArtData(twoLevelXml())!;
      expect(() => addSmartArtNode(model, { id: "1" })).toThrow(
        "duplicate-node-id",
      );
      expect(() =>
        addSmartArtNode(model, { id: "x", parentId: "missing" }),
      ).toThrow("unknown-parent-id");
    });
  });

  describe("removeSmartArtNode", () => {
    it("removes a node and all its descendants", () => {
      const model = parseSmartArtData(threeLevelXml())!;
      const next = removeSmartArtNode(model, "2");
      expect(next.nodes.has("2")).toBe(false);
      expect(next.nodes.has("3")).toBe(false);
      expect(next.nodes.has("1")).toBe(true);
      expect(next.nodes.get("1")!.children).toEqual([]);
      expect(next.roots).toEqual(["1"]);
    });

    it("throws on unknown node id", () => {
      const model = parseSmartArtData(twoLevelXml())!;
      expect(() => removeSmartArtNode(model, "missing")).toThrow(
        "unknown-node-id",
      );
    });
  });

  describe("setSmartArtNodeText", () => {
    it("sets and clears node text", () => {
      const model = parseSmartArtData(twoLevelXml())!;
      const next = setSmartArtNodeText(model, "1", "Updated");
      expect(next.nodes.get("1")!.text).toBe("Updated");
      const cleared = setSmartArtNodeText(next, "1", undefined);
      expect(cleared.nodes.get("1")!.text).toBeUndefined();
    });

    it("throws on unknown node id", () => {
      const model = parseSmartArtData(twoLevelXml())!;
      expect(() => setSmartArtNodeText(model, "missing", "x")).toThrow(
        "unknown-node-id",
      );
    });
  });

  describe("promoteSmartArtNode", () => {
    it("moves a node up to become a sibling of its parent", () => {
      const model = parseSmartArtData(threeLevelXml())!;
      const next = promoteSmartArtNode(model, "3");
      expect(next.nodes.get("3")!.parentId).toBe("1");
      expect(next.nodes.get("1")!.children).toEqual(["2", "3"]);
      expect(next.nodes.get("2")!.children).toEqual([]);
    });

    it("rejects a root but promotes a child of a root with its subtree intact", () => {
      const model = parseSmartArtData(threeLevelXml())!;
      expect(() => promoteSmartArtNode(model, "1")).toThrow(
        "cannot-promote-root",
      );
      const promoted = promoteSmartArtNode(model, "2");
      expect(promoted.roots).toEqual(["1", "2"]);
      expect(promoted.nodes.get("1")!.children).toEqual([]);
      expect(promoted.nodes.get("2")!.parentId).toBeUndefined();
      expect(promoted.nodes.get("2")!.children).toEqual(["3"]);
      expect(promoted.nodes.get("3")!.parentId).toBe("2");
      expect(model.roots).toEqual(["1"]);
    });
  });

  describe("demoteSmartArtNode", () => {
    it("moves a node under its previous sibling", () => {
      const xml = wrapDataModel(
        "list",
        `<dgm:ptLst>` +
          `<dgm:pt id="1"><dgm:t>Root</dgm:t><dgm:children><dgm:pt id="2"/><dgm:pt id="3"/></dgm:children></dgm:pt>` +
          `<dgm:pt id="2"><dgm:t>A</dgm:t></dgm:pt>` +
          `<dgm:pt id="3"><dgm:t>B</dgm:t></dgm:pt>` +
          `</dgm:ptLst>`,
      );
      const model = parseSmartArtData(xml)!;
      const next = demoteSmartArtNode(model, "3");
      expect(next.nodes.get("3")!.parentId).toBe("2");
      expect(next.nodes.get("2")!.children).toEqual(["3"]);
      expect(next.nodes.get("1")!.children).toEqual(["2"]);
    });

    it("throws when there is no previous sibling", () => {
      const model = parseSmartArtData(twoLevelXml())!;
      expect(() => demoteSmartArtNode(model, "2")).toThrow(
        "no-previous-sibling-to-demote-under",
      );
    });
  });

  describe("setSmartArtLayout", () => {
    it("changes the layout family", () => {
      const model = parseSmartArtData(twoLevelXml())!;
      const next = setSmartArtLayout(model, "cycle");
      expect(next.layout).toBe("cycle");
      expect(model.layout).toBe("orgChart");
    });
  });
});
