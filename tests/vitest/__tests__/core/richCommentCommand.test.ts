import { describe, expect, it, vi } from "vitest";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import { paragraphOffsetToPosition, type EditorState } from "@/core/model.js";
import { insertCommentAtSelection } from "@/core/commands/commentAuthoring.js";
import { buildEssentialsFields } from "@/ui/app/essentials/fields.js";
import type { CreateEditorEssentialsPluginOptions } from "@/ui/app/essentials/types.js";
import { buildFieldsCommands } from "@/plugins/internal/essentialsCommandGroups/fields.js";
import { createActionCommandBuilder } from "@/plugins/internal/essentialsCommandBuilders.js";
import { CommandRegistry } from "@/core/commands/CommandRegistry.js";

describe("replaceCommentBody public command", () => {
  it("dispatches one transaction, validates payloads and honors read-only", () => {
    const paragraph = createEditorParagraph("alpha beta");
    let state = createEditorStateFromDocument(
      createEditorDocument([paragraph]),
    );
    state = {
      ...state,
      selection: {
        anchor: paragraphOffsetToPosition(paragraph, 0),
        focus: paragraphOffsetToPosition(paragraph, 5),
      },
    };
    state = insertCommentAtSelection(state, {
      id: "comment:one",
      author: "A",
      text: "Plain",
      date: 1,
    });
    let readOnly = false;
    let mayEditComment = true;
    const history: EditorState[] = [];
    const options = {
      state: () => state,
      isReadOnly: () => readOnly,
      commentComposer: { canEditId: () => mayEditComment },
      resetTransactionGrouping: vi.fn(),
      clearPreferredColumn: vi.fn(),
      focusInput: vi.fn(),
      applyTransactionalState: (
        producer: (s: EditorState) => EditorState,
      ): void => {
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
      "replaceCommentBody",
      buildFieldsCommands({
        fields,
        actionCommand: createActionCommandBuilder(() => !readOnly),
      })["replaceCommentBody"]!,
    );

    expect(registry.canExecute("replaceCommentBody")).toBe(true);
    expect(registry.execute("replaceCommentBody", { commentId: 7, blocks: [] })).toBe(false);
    expect(history).toHaveLength(0);

    const rich = createEditorParagraph("Structured");
    rich.runs[0] = {
      ...rich.runs[0]!,
      styles: { ...(rich.runs[0]!.styles ?? {}), bold: true },
    };
    expect(
      registry.execute("replaceCommentBody", {
        commentId: "comment:one",
        blocks: [rich],
      }),
    ).toBe(true);
    expect(history).toHaveLength(1);
    expect(state.document.comments?.items["comment:one"]?.text).toBe(
      "Structured",
    );
    expect(state.document.comments?.items["comment:one"]?.blocks).toHaveLength(1);

    mayEditComment = false;
    expect(
      registry.execute("replaceCommentBody", {
        commentId: "comment:one",
        blocks: [rich],
      }),
    ).toBe(false);
    expect(history).toHaveLength(1);
    mayEditComment = true;

    readOnly = true;
    expect(registry.canExecute("replaceCommentBody")).toBe(false);
    expect(() =>
      registry.execute("replaceCommentBody", {
        commentId: "comment:one",
        blocks: [rich],
      }),
    ).toThrow("Command disabled: replaceCommentBody");
    expect(history).toHaveLength(1);
  });
});
