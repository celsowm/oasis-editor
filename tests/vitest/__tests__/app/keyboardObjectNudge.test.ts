import { describe, expect, it, vi } from "vitest";
import { createEditorKeyboardController } from "@/app/controllers/useEditorKeyboard.js";
import type { EditorKeyboardDeps } from "@/app/controllers/EditorKeyboardDeps.js";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import {
  getParagraphs,
  getRunImage,
  paragraphOffsetToPosition,
  type EditorState,
} from "@/core/model.js";
import { nudgeSelectedFloatingObject } from "@/core/commands/floatingAlignCommands.js";
import { EMU_PER_PX } from "@/core/units.js";

function selectedFloatingImage(): EditorState {
  const paragraph = createEditorParagraphFromRuns([
    {
      text: "\uFFFC",
      image: {
        src: "asset:1",
        width: 200,
        height: 100,
        floating: {
          type: "floating",
          wrap: "square",
          positionH: { relativeFrom: "column", offset: 30 * EMU_PER_PX },
          positionV: { relativeFrom: "paragraph", offset: 40 * EMU_PER_PX },
        },
      },
    },
    { text: "after" },
  ]);
  const base = createEditorStateFromDocument(createEditorDocument([paragraph]));
  return {
    ...base,
    selection: {
      anchor: paragraphOffsetToPosition(paragraph, 0),
      focus: paragraphOffsetToPosition(paragraph, 1),
    },
  };
}

function offsets(state: EditorState): { x: number; y: number } {
  const floating = getRunImage(getParagraphs(state)[0]!.runs[0]!)!.floating!;
  return {
    x: floating.positionH!.offset! / EMU_PER_PX,
    y: floating.positionV!.offset! / EMU_PER_PX,
  };
}

function harness(initial = selectedFloatingImage()): {
  press: (overrides?: Partial<KeyboardEvent>) => KeyboardEvent;
  state: () => EditorState;
  moveByParagraph: ReturnType<typeof vi.fn>;
} {
  let state = initial;
  const moveByParagraph = vi.fn(() => true);
  const deps = {
    state: () => state,
    isReadOnly: () => false,
    focusInput: vi.fn(),
    clearPreferredColumn: vi.fn(),
    resetTransactionGrouping: vi.fn(),
    applyState: (next: EditorState): void => {
      state = next;
    },
    applyTransactionalState: (
      producer: (current: EditorState) => EditorState,
    ): void => {
      state = producer(state);
    },
    applySelectionAwareParagraphCommand: (
      producer: (current: EditorState) => EditorState,
    ): void => {
      state = producer(state);
    },
    applyTableAwareParagraphEdit: (
      current: EditorState,
      edit: (current: EditorState) => EditorState,
    ): EditorState => edit(current),
    resolveAdjacentTableCellPosition: vi.fn(() => null),
    moveSelectedImageByParagraph: moveByParagraph,
    commandsController: { handleListBoundaryBackspace: () => false },
    executeCommand: (name: string, payload?: unknown): unknown => {
      if (name !== "nudgeFloatingObject") return undefined;
      const { dx, dy } = payload as { dx: number; dy: number };
      state = nudgeSelectedFloatingObject(state, dx, dy);
      return true;
    },
    canExecuteCommand: (): boolean => true,
  } as unknown as EditorKeyboardDeps;
  const controller = createEditorKeyboardController(deps);

  const press = (overrides: Partial<KeyboardEvent> = {}): KeyboardEvent => {
    const event = {
      key: "ArrowRight",
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      altKey: false,
      preventDefault: vi.fn(),
      currentTarget: { value: "" },
      ...overrides,
    } as unknown as KeyboardEvent & { currentTarget: HTMLTextAreaElement };
    controller.handleKeyDown(event);
    return event;
  };

  return { press, state: () => state, moveByParagraph };
}

describe("keyboard nudge for selected objects", () => {
  it("moves one logical pixel per arrow and ten with Shift", () => {
    const h = harness();
    h.press({ key: "ArrowRight" });
    expect(offsets(h.state())).toEqual({ x: 31, y: 40 });
    h.press({ key: "ArrowDown" });
    expect(offsets(h.state())).toEqual({ x: 31, y: 41 });
    h.press({ key: "ArrowLeft", shiftKey: true });
    expect(offsets(h.state())).toEqual({ x: 21, y: 41 });
    h.press({ key: "ArrowUp", shiftKey: true });
    expect(offsets(h.state())).toEqual({ x: 21, y: 31 });
  });

  it("takes precedence over caret movement and prevents the default", () => {
    const h = harness();
    const event = h.press({ key: "ArrowLeft" });
    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(offsets(h.state())).toEqual({ x: 29, y: 40 });
  });

  it("keeps Alt+Arrow on the paragraph-move command", () => {
    const h = harness();
    h.press({ key: "ArrowUp", altKey: true });
    expect(h.moveByParagraph).toHaveBeenCalledWith(-1);
    expect(offsets(h.state())).toEqual({ x: 30, y: 40 });
  });

  it("respects a disabled command", () => {
    let state = selectedFloatingImage();
    const controller = createEditorKeyboardController({
      state: () => state,
      isReadOnly: () => false,
      focusInput: vi.fn(),
      clearPreferredColumn: vi.fn(),
      resetTransactionGrouping: vi.fn(),
      applyState: (next: EditorState) => {
        state = next;
      },
      applyTransactionalState: vi.fn(),
      applySelectionAwareParagraphCommand: vi.fn(),
      applyTableAwareParagraphEdit: (current: EditorState) => current,
      resolveAdjacentTableCellPosition: () => null,
      commandsController: { handleListBoundaryBackspace: () => false },
      canExecuteCommand: () => false,
      executeCommand: vi.fn(),
    } as unknown as EditorKeyboardDeps);
    controller.handleKeyDown({
      key: "ArrowRight",
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      altKey: false,
      preventDefault: vi.fn(),
      currentTarget: { value: "" },
    } as unknown as KeyboardEvent & { currentTarget: HTMLTextAreaElement });
    expect(offsets(state)).toEqual({ x: 30, y: 40 });
  });
});
