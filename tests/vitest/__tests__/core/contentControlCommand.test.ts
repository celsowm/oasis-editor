import { describe, expect, it, vi } from "vitest";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import type { EditorParagraphNode, EditorState } from "@/core/model.js";
import { CommandRegistry } from "@/core/commands/CommandRegistry.js";
import { buildEssentialsFields } from "@/ui/app/essentials/fields.js";
import type { CreateEditorEssentialsPluginOptions } from "@/ui/app/essentials/types.js";
import { buildFieldsCommands } from "@/plugins/internal/essentialsCommandGroups/fields.js";
import { createActionCommandBuilder } from "@/plugins/internal/essentialsCommandBuilders.js";
import { setContentControlValue } from "@/core/document/contentControlTransactions.js";
import { insertTextAtSelection } from "@/core/commands/textEditing.js";
import { paragraphOffsetToPosition } from "@/core/model.js";
import {
  applyEditorHistoryTransaction,
  createEmptyEditorHistoryState,
  takeEditorUndoStep,
} from "@/ui/editorHistory.js";

describe("content control command bridge", () => {
  it("removes an unbound temporary inline text wrapper after a direct edit", () => {
    const paragraph = createEditorParagraph("old");
    paragraph.runs[0]!.sdtWrappers = [
      {
        groupId: "sdt:temporary-text",
        sdtPr: { temporary: true, subtype: { kind: "text" } },
      },
    ];
    const base = createEditorStateFromDocument(
      createEditorDocument([paragraph]),
    );
    const selected = {
      ...base,
      selection: {
        anchor: paragraphOffsetToPosition(paragraph, 0),
        focus: paragraphOffsetToPosition(paragraph, 3),
      },
    };
    const result = insertTextAtSelection(selected, "new");
    const edited = result.document.sections![0]!
      .blocks[0] as EditorParagraphNode;
    expect(edited.runs[0]!.text).toBe("new");
    expect(edited.runs[0]!.sdtWrappers).toBeUndefined();
  });
  it("removes a temporary checkbox wrapper after editing and restores it on undo", () => {
    const paragraph = createEditorParagraph("☐");
    paragraph.runs[0]!.sdtWrappers = [
      {
        groupId: "sdt:temporary",
        sdtPr: {
          temporary: true,
          subtype: { kind: "checkbox", checked: false },
        },
      },
    ];
    const initial = createEditorStateFromDocument(
      createEditorDocument([paragraph]),
    );
    const next = setContentControlValue(initial, "sdt:temporary", "1");
    const result = next.document.sections![0]!.blocks[0] as EditorParagraphNode;
    expect(result.runs[0]!.text).toBe("☒");
    expect(result.runs[0]!.sdtWrappers).toBeUndefined();
    const history = applyEditorHistoryTransaction(
      createEmptyEditorHistoryState(),
      initial,
      next,
    );
    const restored = takeEditorUndoStep(history, next)!.nextState.document
      .sections![0]!.blocks[0] as EditorParagraphNode;
    expect(restored.runs[0]!.sdtWrappers![0]!.sdtPr.temporary).toBe(true);
  });

  it("keeps a locked temporary wrapper and its original value", () => {
    const paragraph = createEditorParagraph("☐");
    paragraph.sdtWrappers = [
      {
        groupId: "sdt:temporary",
        sdtPr: {
          temporary: true,
          lock: "sdtLocked",
          subtype: { kind: "checkbox", checked: false },
        },
      },
    ];
    const initial = createEditorStateFromDocument(
      createEditorDocument([paragraph]),
    );
    expect(setContentControlValue(initial, "sdt:temporary", "1")).toBe(initial);
  });

  it("replaces a dropdown placeholder when a valid value is selected", () => {
    const paragraph = createEditorParagraph("Choose an item");
    paragraph.sdtWrappers = [
      {
        groupId: "sdt:list",
        sdtPr: {
          showingPlcHdr: true,
          subtype: {
            kind: "dropDownList",
            listItems: [{ value: "a", displayText: "Alpha" }],
          },
        },
      },
    ];
    let state = createEditorStateFromDocument(
      createEditorDocument([paragraph]),
    );
    const fields = buildEssentialsFields({
      state: () => state,
      isReadOnly: () => false,
      resetTransactionGrouping: vi.fn(),
      clearPreferredColumn: vi.fn(),
      focusInput: vi.fn(),
      applyTransactionalState: (produce: (s: EditorState) => EditorState) => {
        state = produce(state);
      },
    } as unknown as CreateEditorEssentialsPluginOptions);
    expect(fields.setContentControlValue?.("sdt:list", "a")).toBe(true);
    const result = state.document.sections![0]!
      .blocks[0] as EditorParagraphNode;
    expect(result.runs[0]!.text).toBe("Alpha");
    expect(result.sdtWrappers![0]!.sdtPr.showingPlcHdr).toBe(false);
  });

  it("validates payloads and commits typed edits with read-only protection", () => {
    const paragraph = createEditorParagraph("☐");
    paragraph.sdtWrappers = [
      {
        groupId: "sdt:check",
        sdtPr: { subtype: { kind: "checkbox", checked: false } },
      },
    ];
    let state = createEditorStateFromDocument(
      createEditorDocument([paragraph]),
    );
    let readOnly = false;
    const history: EditorState[] = [];
    const options = {
      state: () => state,
      isReadOnly: () => readOnly,
      resetTransactionGrouping: vi.fn(),
      clearPreferredColumn: vi.fn(),
      focusInput: vi.fn(),
      applyTransactionalState: (
        producer: (current: EditorState) => EditorState,
      ) => {
        const next = producer(state);
        if (next !== state) {
          history.push(state);
          state = next;
        }
      },
    } as unknown as CreateEditorEssentialsPluginOptions;
    const fields = buildEssentialsFields(options);
    const registry = new CommandRegistry();
    registry.register(
      "setContentControlValue",
      buildFieldsCommands({
        fields,
        actionCommand: createActionCommandBuilder(() => !readOnly),
      }).setContentControlValue!,
    );
    expect(
      registry.execute("setContentControlValue", {
        groupId: "sdt:check",
        value: 1,
      }),
    ).toBe(false);
    expect(
      registry.execute("setContentControlValue", {
        groupId: "sdt:check",
        value: "invalid",
      }),
    ).toBe(false);
    expect(
      registry.execute("setContentControlValue", {
        groupId: "sdt:check",
        value: "1",
      }),
    ).toBe(true);
    const updated = state.document.sections![0]!
      .blocks[0] as EditorParagraphNode;
    expect(updated.runs[0]!.text).toBe("☒");
    expect(updated.sdtWrappers![0]!.sdtPr.subtype).toMatchObject({
      checked: true,
    });
    expect(history).toHaveLength(1);
    expect(
      registry.execute("setContentControlValue", {
        groupId: "sdt:check",
        value: "1",
      }),
    ).toBe(false);
    readOnly = true;
    expect(() =>
      registry.execute("setContentControlValue", {
        groupId: "sdt:check",
        value: "0",
      }),
    ).toThrow("Command disabled");
    expect(history).toHaveLength(1);
  });

  it("registers insertContentControl with payload validation and undo history", () => {
    let state = createEditorStateFromDocument(
      createEditorDocument([createEditorParagraph("")]),
    );
    let readOnly = false;
    const history: EditorState[] = [];
    const options = {
      state: () => state,
      isReadOnly: () => readOnly,
      resetTransactionGrouping: vi.fn(),
      clearPreferredColumn: vi.fn(),
      focusInput: vi.fn(),
      applyTransactionalState: (
        producer: (current: EditorState) => EditorState,
      ) => {
        const next = producer(state);
        if (next !== state) {
          history.push(state);
          state = next;
        }
      },
    } as unknown as CreateEditorEssentialsPluginOptions;
    const fields = buildEssentialsFields(options);
    const registry = new CommandRegistry();
    registry.register(
      "insertContentControl",
      buildFieldsCommands({
        fields,
        actionCommand: createActionCommandBuilder(() => !readOnly),
      }).insertContentControl!,
    );
    expect(registry.execute("insertContentControl", { text: 1 })).toBe(false);
    expect(history).toHaveLength(0);
    expect(
      registry.execute("insertContentControl", { kind: "text", text: "x" }),
    ).toBe(true);
    expect(history).toHaveLength(1);
    readOnly = true;
    expect(() =>
      registry.execute("insertContentControl", { text: "y" }),
    ).toThrow("Command disabled");
  });
});
