import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorStateFromDocument,
  createEditorTable,
  createEditorTableCell,
  createEditorTableRow,
} from "@/core/editorState.js";
import type {
  EditorTableCellNode,
  EditorTableNode,
} from "@/core/model.js";
import { projectTrackedRevisions } from "@/core/document/trackedRevisions.js";
import {
  acceptRevision,
  rejectRevision,
} from "@/core/commands/history.js";

function text(cell: EditorTableCellNode): string {
  return cell.blocks
    .flatMap((block) => (block.type === "paragraph" ? block.runs : []))
    .map((run) => run.text)
    .join("");
}

function tableFromRow(): EditorTableNode {
  return createEditorTable(
    [
      createEditorTableRow([
        createEditorTableCell([createEditorParagraph("Left")]),
        createEditorTableCell([createEditorParagraph("Middle")]),
        createEditorTableCell([createEditorParagraph("Right")]),
      ]),
    ],
    [80, 80, 80],
  );
}

function mergedDocument(): {
  document: ReturnType<typeof createEditorDocument>;
  revisionId: string;
} {
  const table = tableFromRow();
  const [left, middle, right] = table.rows[0]!.cells;
  const snapshot = (cell: EditorTableCellNode): EditorTableCellNode => ({
    ...cell,
    mergeRevisionState: undefined,
  });
  const merged: EditorTableCellNode = {
    ...left!,
    colSpan: 3,
    blocks: [
      createEditorParagraph("Left"),
      createEditorParagraph("Middle"),
      createEditorParagraph("Right"),
    ],
    style: {
      ...(left!.style ?? {}),
      revision: {
        id: "merge-1",
        type: "merge",
        author: "Merger",
        date: 10,
        previous: { colSpan: 1 },
      },
    },
    mergeRevisionState: {
      revisionId: "merge-1",
      orientation: "horizontal",
      currentCellCount: 1,
      previousCells: [snapshot(left!), snapshot(middle!), snapshot(right!)],
    },
  };
  table.rows[0]!.cells = [merged];
  return {
    document: createEditorDocument([table]),
    revisionId: "merge-1",
  };
}

function splitDocument(): {
  document: ReturnType<typeof createEditorDocument>;
  revisionId: string;
} {
  const table = tableFromRow();
  const [left, middle, right] = table.rows[0]!.cells;
  const previous = createEditorTableCell([createEditorParagraph("Together")]);
  previous.colSpan = 3;
  const first: EditorTableCellNode = {
    ...left!,
    style: {
      ...(left!.style ?? {}),
      revision: {
        id: "split-1",
        type: "merge",
        author: "Merger",
        date: 20,
        previous: { colSpan: 3 },
      },
    },
    mergeRevisionState: {
      revisionId: "split-1",
      orientation: "horizontal",
      currentCellCount: 3,
      previousCells: [previous],
    },
  };
  table.rows[0]!.cells = [first, middle!, right!];
  return {
    document: createEditorDocument([table]),
    revisionId: "split-1",
  };
}

describe("horizontal cell merge revisions", () => {
  it("rejects a merge revision by restoring the previous cells", () => {
    const { document } = mergedDocument();
    const original = projectTrackedRevisions(document, "original");
    expect(original.complete).toBe(true);
    const table = original.document.sections![0]!.blocks[0] as EditorTableNode;
    expect(table.rows[0]!.cells.map(text)).toEqual([
      "Left",
      "Middle",
      "Right",
    ]);
    expect(table.rows[0]!.cells.every((cell) => cell.colSpan === undefined)).toBe(
      true,
    );
    expect(table.rows[0]!.cells[0]!.style?.revision).toBeUndefined();
    expect(table.rows[0]!.cells[0]!.mergeRevisionState).toBeUndefined();
  });

  it("accepts a merge revision by keeping the merged cell", () => {
    const { document } = mergedDocument();
    const final = projectTrackedRevisions(document, "final");
    expect(final.complete).toBe(true);
    const table = final.document.sections![0]!.blocks[0] as EditorTableNode;
    expect(table.rows[0]!.cells).toHaveLength(1);
    expect(table.rows[0]!.cells[0]!.colSpan).toBe(3);
    expect(table.rows[0]!.cells[0]!.style?.revision).toBeUndefined();
    expect(table.rows[0]!.cells[0]!.mergeRevisionState).toBeUndefined();
  });

  it("rejects a split revision by restoring the merged cell", () => {
    const { document } = splitDocument();
    const original = projectTrackedRevisions(document, "original");
    expect(original.complete).toBe(true);
    const table = original.document.sections![0]!.blocks[0] as EditorTableNode;
    expect(table.rows[0]!.cells).toHaveLength(1);
    expect(table.rows[0]!.cells[0]!.colSpan).toBe(3);
    expect(text(table.rows[0]!.cells[0]!)).toBe("Together");
  });

  it("accepts a split revision by keeping the split cells", () => {
    const { document } = splitDocument();
    const final = projectTrackedRevisions(document, "final");
    expect(final.complete).toBe(true);
    const table = final.document.sections![0]!.blocks[0] as EditorTableNode;
    expect(table.rows[0]!.cells.map(text)).toEqual([
      "Left",
      "Middle",
      "Right",
    ]);
    expect(table.rows[0]!.cells[0]!.style?.revision).toBeUndefined();
    expect(table.rows[0]!.cells[0]!.mergeRevisionState).toBeUndefined();
  });

  it("resolves a single horizontal merge revision through accept/reject", () => {
    const merged = mergedDocument();
    const state = createEditorStateFromDocument(merged.document);
    const accepted = acceptRevision(state, merged.revisionId);
    expect(
      (accepted.document.sections![0]!.blocks[0] as EditorTableNode).rows[0]!
        .cells,
    ).toHaveLength(1);
    const rejected = rejectRevision(state, merged.revisionId);
    expect(
      (rejected.document.sections![0]!.blocks[0] as EditorTableNode).rows[0]!
        .cells.map(text),
    ).toEqual(["Left", "Middle", "Right"]);
  });

  it("resolves inserted and deleted cells in original and final views", () => {
    const table = tableFromRow();
    const [left, middle, right] = table.rows[0]!.cells;
    left!.style = {
      revision: { id: "cell-del", type: "delete", author: "Editor", date: 30 },
    };
    middle!.style = {
      revision: { id: "cell-ins", type: "insert", author: "Editor", date: 31 },
    };
    const document = createEditorDocument([table]);
    const original = projectTrackedRevisions(document, "original");
    expect(original.complete).toBe(true);
    const originalCells = (
      original.document.sections![0]!.blocks[0] as EditorTableNode
    ).rows[0]!.cells;
    expect(originalCells.map(text)).toEqual(["Left", "Right"]);
    const final = projectTrackedRevisions(document, "final");
    expect(final.complete).toBe(true);
    const finalCells = (
      final.document.sections![0]!.blocks[0] as EditorTableNode
    ).rows[0]!.cells;
    expect(finalCells.map(text)).toEqual(["Middle", "Right"]);
    expect(finalCells.every((cell) => cell.style?.revision === undefined)).toBe(
      true,
    );
  });
})
