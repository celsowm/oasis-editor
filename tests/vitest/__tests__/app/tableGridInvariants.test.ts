import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorStateFromDocument,
  createEditorTable,
  createEditorTableCell,
  createEditorTableRow,
} from "@/core/editorState.js";
import {
  getDocumentSectionsCanonical,
  paragraphOffsetToPosition,
  type EditorState,
  type EditorTableNode,
} from "@/core/model.js";
import { buildTableCellLayout } from "@/core/tableLayout.js";
import {
  applyEditorHistoryTransaction,
  createEmptyEditorHistoryState,
  takeEditorUndoStep,
} from "@/ui/editorHistory.js";
import { createEditorTableOperations } from "@/app/controllers/useEditorTableOperations.js";

/** Small deterministic PRNG (mulberry32); no dependency. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ops = createEditorTableOperations({
  applyTransactionalState: (): void => undefined,
  applySelectionToStatePreservingStructure: (current, selection) => ({
    ...current,
    selection,
  }),
  focusInput: (): void => undefined,
});

function initial(): EditorState {
  const cell = (): ReturnType<typeof createEditorTableCell> =>
    createEditorTableCell([createEditorParagraph("x")]);
  const table = createEditorTable(
    Array.from({ length: 4 }, () =>
      createEditorTableRow(Array.from({ length: 4 }, cell)),
    ),
  );
  return createEditorStateFromDocument(createEditorDocument([table]));
}

const tableOf = (state: EditorState): EditorTableNode =>
  getDocumentSectionsCanonical(state.document)[0]!.blocks.find(
    (block): block is EditorTableNode => block.type === "table",
  )!;

/** Every visual row must be fully covered exactly once. */
function assertRectangular(table: EditorTableNode): void {
  const layout = buildTableCellLayout(table);
  const width = Math.max(
    ...layout.map((entry) => entry.visualColumnIndex + entry.colSpan),
  );
  const occupied = new Map<string, number>();
  for (const entry of layout) {
    for (let r = 0; r < entry.rowSpan; r += 1) {
      for (let c = 0; c < entry.colSpan; c += 1) {
        const key = `${entry.visualRowIndex + r}:${entry.visualColumnIndex + c}`;
        occupied.set(key, (occupied.get(key) ?? 0) + 1);
      }
    }
  }
  for (const [key, count] of occupied) {
    expect(count, `overlap at ${key}`).toBe(1);
  }
  for (let r = 0; r < table.rows.length; r += 1) {
    for (let c = 0; c < width; c += 1) {
      expect(occupied.has(`${r}:${c}`), `hole at ${r}:${c}`).toBe(true);
    }
  }
}

function placeCaret(state: EditorState, random: () => number): EditorState {
  const table = tableOf(state);
  const row = table.rows[Math.floor(random() * table.rows.length)]!;
  const cell = row.cells[Math.floor(random() * row.cells.length)]!;
  const paragraph = cell.blocks.find((block) => block.type === "paragraph");
  if (!paragraph || paragraph.type !== "paragraph") return state;
  const position = paragraphOffsetToPosition(paragraph, 0);
  return { ...state, selection: { anchor: position, focus: position } };
}

describe("table grid invariants (seeded random edits)", () => {
  it.each([1, 2, 3, 4, 5])("seed %i keeps the grid rectangular", (seed) => {
    const random = rng(seed);
    let state = initial();
    let changed = 0;
    for (let step = 0; step < 100; step += 1) {
      state = placeCaret(state, random);
      const snapshot = JSON.stringify(state.document);
      const pick = Math.floor(random() * 9);
      const next =
        pick === 0
          ? ops.insertSelectedTableRow(state, -1)
          : pick === 1
            ? ops.insertSelectedTableRow(state, 1)
            : pick === 2
              ? ops.deleteSelectedTableRow(state)
              : pick === 3
                ? ops.insertSelectedTableColumn(state, -1)
                : pick === 4
                  ? ops.insertSelectedTableColumn(state, 1)
                  : pick === 5
                    ? ops.deleteSelectedTableColumn(state)
                    : pick === 6
                      ? ops.splitSelectedTableCell(state)
                      : pick === 7
                        ? ops.splitSelectedTableCellVertically(state)
                        : ops.mergeSelectedTableCells(state);
      // Undo restores the previous state object, so an edit must never mutate
      // its input: the prior document stays byte-identical.
      expect(JSON.stringify(state.document)).toBe(snapshot);
      const table = tableOf(next);
      if (table.rows.length === 0) break;
      assertRectangular(table);
      if (next !== state) changed += 1;
      state = next;
    }
    expect(changed).toBeGreaterThan(30);
  });
});

describe("table edits through the real undo history", () => {
  it.each([11, 12, 13])(
    "seed %i: undo restores the exact prior document",
    (seed) => {
      const random = rng(seed);
      let state = initial();
      let history = createEmptyEditorHistoryState();
      let undone = 0;
      for (let step = 0; step < 60; step += 1) {
        state = placeCaret(state, random);
        const pick = Math.floor(random() * 5);
        const next =
          pick === 0
            ? ops.insertSelectedTableRow(state, 1)
            : pick === 1
              ? ops.insertSelectedTableColumn(state, 1)
              : pick === 2
                ? ops.deleteSelectedTableRow(state)
                : pick === 3
                  ? ops.deleteSelectedTableColumn(state)
                  : ops.splitSelectedTableCell(state);
        if (next === state) continue;
        const before = JSON.stringify(state.document);
        history = applyEditorHistoryTransaction(history, state, next);
        const undo = takeEditorUndoStep(history, next);
        expect(undo).not.toBeNull();
        expect(JSON.stringify(undo!.nextState.document)).toBe(before);
        undone += 1;
        // Keep the edit (do not adopt the undo) so the sequence keeps growing.
        state = next;
      }
      expect(undone).toBeGreaterThan(10);
    },
  );
});
