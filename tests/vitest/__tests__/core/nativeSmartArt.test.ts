import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import {
  addNativeSmartArtShape,
  createDefaultSmartArtData,
  createDefaultSmartArtModel,
  demoteNativeSmartArtNode,
  insertNativeSmartArtAtSelection,
  promoteNativeSmartArtNode,
  removeNativeSmartArtNode,
  setNativeSmartArtLayout,
  setNativeSmartArtNodeText,
} from "@/core/commands/nativeSmartArt.js";
import { getSelectedAuthoredSmartArt } from "@/core/commands/nativeSmartArtSelection.js";
import {
  getParagraphs,
  getRunNativeSmartArt,
  paragraphOffsetToPosition,
  type EditorState,
  type EditorTextRun,
} from "@/core/model.js";
import type {
  SmartArtModel,
  SmartArtNode,
} from "@/ooxml/word/smartArtModel.js";

function node(
  id: string,
  text?: string,
  children: string[] = [],
  parentId?: string,
): SmartArtNode {
  return {
    id,
    ...(text ? { text } : {}),
    children,
    ...(parentId ? { parentId } : {}),
  };
}

function baseModel(): SmartArtModel {
  return {
    layout: "orgChart",
    nodes: new Map([
      ["1", node("1", "Root", ["2", "3"])],
      ["2", node("2", "Child A", ["4"], "1")],
      ["3", node("3", "Child B", [], "1")],
      ["4", node("4", "Grandchild", [], "2")],
    ]),
    roots: ["1"],
  };
}

function selectedSmartArtState(
  model: SmartArtModel = baseModel(),
): EditorState {
  const paragraph = createEditorParagraphFromRuns([
    { text: "A" },
    { text: "\uFFFC", nativeSmartArt: { width: 480, height: 288, model } },
    { text: "B" },
  ]);
  const base = createEditorStateFromDocument(
    createEditorDocument([
      paragraph,
      createEditorParagraphFromRuns([{ text: "tail" }]),
    ]),
  );
  return {
    ...base,
    selection: {
      anchor: paragraphOffsetToPosition(paragraph, 1),
      focus: paragraphOffsetToPosition(paragraph, 2),
    },
  };
}

function selectedRun(state: EditorState): EditorTextRun {
  const paragraph = getParagraphs(state)[0]!;
  const run = paragraph.runs.find(
    (candidate) => candidate.kind === "nativeSmartArt",
  );
  if (!run) throw new Error("Expected nativeSmartArt run");
  return run;
}

function selectedModel(state: EditorState): SmartArtModel {
  const run = selectedRun(state);
  const data = getRunNativeSmartArt(run);
  if (!data) throw new Error("Expected authored SmartArt");
  return data.model;
}

describe("OX-022 SmartArt commands", () => {
  describe("selection", () => {
    it("finds the selected authored SmartArt run", () => {
      const state = selectedSmartArtState();
      const selected = getSelectedAuthoredSmartArt(state);
      expect(selected).not.toBeNull();
      expect(selected!.run.kind).toBe("nativeSmartArt");
    });

    it("returns null when nothing is selected", () => {
      const state = selectedSmartArtState();
      const collapsed = {
        ...state,
        selection: {
          anchor: paragraphOffsetToPosition(getParagraphs(state)[0]!, 0),
          focus: paragraphOffsetToPosition(getParagraphs(state)[0]!, 0),
        },
      };
      expect(getSelectedAuthoredSmartArt(collapsed)).toBeNull();
    });
  });

  describe("addNativeSmartArtShape", () => {
    it("adds a child node to the selected diagram", () => {
      const state = selectedSmartArtState();
      const next = addNativeSmartArtShape(state, {
        id: "5",
        text: "New",
        parentId: "1",
      });
      const model = selectedModel(next);
      expect(model.nodes.get("1")!.children).toEqual(["2", "3", "5"]);
      expect(model.nodes.get("5")).toMatchObject({
        id: "5",
        text: "New",
        parentId: "1",
      });
    });

    it("does nothing when no SmartArt is selected", () => {
      const state = selectedSmartArtState();
      const collapsed = {
        ...state,
        selection: {
          anchor: paragraphOffsetToPosition(getParagraphs(state)[0]!, 0),
          focus: paragraphOffsetToPosition(getParagraphs(state)[0]!, 0),
        },
      };
      const next = addNativeSmartArtShape(collapsed, { id: "x" });
      expect(next).toBe(collapsed);
    });

    it("returns the same state on duplicate id", () => {
      const state = selectedSmartArtState();
      const next = addNativeSmartArtShape(state, { id: "1" });
      expect(next).toBe(state);
    });
  });

  describe("setNativeSmartArtNodeText", () => {
    it("updates node text", () => {
      const state = selectedSmartArtState();
      const next = setNativeSmartArtNodeText(state, {
        nodeId: "1",
        text: "Updated",
      });
      expect(selectedModel(next).nodes.get("1")!.text).toBe("Updated");
    });

    it("clears text when undefined is passed", () => {
      const state = selectedSmartArtState();
      const next = setNativeSmartArtNodeText(state, {
        nodeId: "1",
        text: undefined,
      });
      expect(selectedModel(next).nodes.get("1")!.text).toBeUndefined();
    });

    it("returns the same state for unknown node", () => {
      const state = selectedSmartArtState();
      const next = setNativeSmartArtNodeText(state, {
        nodeId: "missing",
        text: "x",
      });
      expect(next).toBe(state);
    });
  });

  describe("promoteNativeSmartArtNode", () => {
    it("promotes a grandchild to a child of the root", () => {
      const state = selectedSmartArtState();
      const next = promoteNativeSmartArtNode(state, "4");
      const model = selectedModel(next);
      expect(model.nodes.get("4")!.parentId).toBe("1");
      expect(model.nodes.get("1")!.children).toEqual(["2", "4", "3"]);
      expect(model.nodes.get("2")!.children).toEqual([]);
    });

    it("returns the same state for a root node", () => {
      const state = selectedSmartArtState();
      const next = promoteNativeSmartArtNode(state, "1");
      expect(next).toBe(state);
    });
  });

  describe("demoteNativeSmartArtNode", () => {
    it("demotes a node under its previous sibling", () => {
      const state = selectedSmartArtState();
      const next = demoteNativeSmartArtNode(state, "3");
      const model = selectedModel(next);
      expect(model.nodes.get("3")!.parentId).toBe("2");
      expect(model.nodes.get("2")!.children).toEqual(["4", "3"]);
      expect(model.nodes.get("1")!.children).toEqual(["2"]);
    });

    it("returns the same state when there is no previous sibling", () => {
      const state = selectedSmartArtState();
      const next = demoteNativeSmartArtNode(state, "2");
      expect(next).toBe(state);
    });
  });

  describe("setNativeSmartArtLayout", () => {
    it("changes the layout family", () => {
      const state = selectedSmartArtState();
      const next = setNativeSmartArtLayout(state, { layout: "cycle" });
      expect(selectedModel(next).layout).toBe("cycle");
    });

    it("returns the same state when layout is unchanged", () => {
      const state = selectedSmartArtState();
      const next = setNativeSmartArtLayout(state, { layout: "orgChart" });
      expect(next).toBe(state);
    });
  });

  describe("removeNativeSmartArtNode", () => {
    it("removes a node and its descendants", () => {
      const state = selectedSmartArtState();
      const next = removeNativeSmartArtNode(state, "2");
      const model = selectedModel(next);
      expect(model.nodes.has("2")).toBe(false);
      expect(model.nodes.has("4")).toBe(false);
      expect(model.nodes.get("1")!.children).toEqual(["3"]);
    });

    it("returns the same state for unknown node", () => {
      const state = selectedSmartArtState();
      const next = removeNativeSmartArtNode(state, "missing");
      expect(next).toBe(state);
    });
  });
});

describe("OX-022 SmartArt insertion", () => {
  it("createDefaultSmartArtModel builds a root with three children", () => {
    const model = createDefaultSmartArtModel("process");
    expect(model.layout).toBe("process");
    expect(model.roots).toEqual(["1"]);
    expect(model.nodes.size).toBe(4);
    expect(model.nodes.get("1")!.children).toEqual(["2", "3", "4"]);
    expect(model.nodes.get("2")!.parentId).toBe("1");
    expect(model.nodes.get("4")!.parentId).toBe("1");
  });

  it("createDefaultSmartArtData clamps extents and normalizes layout", () => {
    const data = createDefaultSmartArtData({
      layout: "cycle",
      width: 10,
      height: 5000,
    });
    expect(data.width).toBe(120);
    expect(data.height).toBe(4096);
    expect(data.model.layout).toBe("cycle");

    const fallback = createDefaultSmartArtData({ layout: "not-a-layout" });
    expect(fallback.model.layout).toBe("orgChart");
    expect(fallback.width).toBe(480);
    expect(fallback.height).toBe(288);
  });

  it("inserts a nativeSmartArt run at a collapsed selection", () => {
    const paragraph = createEditorParagraphFromRuns([{ text: "Hello" }]);
    const base = createEditorStateFromDocument(
      createEditorDocument([paragraph]),
    );
    const state: EditorState = {
      ...base,
      selection: {
        anchor: paragraphOffsetToPosition(paragraph, 5),
        focus: paragraphOffsetToPosition(paragraph, 5),
      },
    };
    const next = insertNativeSmartArtAtSelection(state, {
      layout: "process",
    });
    const runs = getParagraphs(next)[0]!.runs;
    const smartArtRun = runs.find(
      (run): boolean => run.kind === "nativeSmartArt",
    );
    expect(smartArtRun).toBeDefined();
    const data = getRunNativeSmartArt(smartArtRun!);
    expect(data).toBeDefined();
    expect(data!.model.layout).toBe("process");
    expect(data!.model.nodes.size).toBe(4);
  });

  it("replaces a selected range when inserting", () => {
    const paragraph = createEditorParagraphFromRuns([
      { text: "Hello world" },
    ]);
    const base = createEditorStateFromDocument(
      createEditorDocument([paragraph]),
    );
    const state: EditorState = {
      ...base,
      selection: {
        anchor: paragraphOffsetToPosition(paragraph, 0),
        focus: paragraphOffsetToPosition(paragraph, 5),
      },
    };
    const next = insertNativeSmartArtAtSelection(state, {});
    const runs = getParagraphs(next)[0]!.runs;
    expect(
      runs.some((run): boolean => run.kind === "nativeSmartArt"),
    ).toBe(true);
  });
});