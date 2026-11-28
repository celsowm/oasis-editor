import { describe, expect, it, vi } from "vitest";
import { createEditorKeyboardController } from "@/app/controllers/useEditorKeyboard.js";
import type { EditorKeyboardDeps } from "@/app/controllers/EditorKeyboardDeps.js";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import type {
  EditorParagraphNode,
  EditorState,
  EditorSdtSubtype,
} from "@/core/model.js";

function setup(
  lock?: string,
  subtype: EditorSdtSubtype = { kind: "checkbox", checked: false },
  text = "☐",
) {
  const paragraph = createEditorParagraph(text);
  paragraph.runs[0]!.sdtWrappers = [
    {
      groupId: "sdt:check",
      sdtPr: { lock, subtype },
    },
  ];
  let state = createEditorStateFromDocument(createEditorDocument([paragraph]));
  const deps = {
    state: () => state,
    isReadOnly: () => false,
    resetTransactionGrouping: vi.fn(),
    clearPreferredColumn: vi.fn(),
    focusInput: vi.fn(),
    applyTransactionalState: (produce: (s: EditorState) => EditorState) => {
      state = produce(state);
    },
  } as unknown as EditorKeyboardDeps;
  const controller = createEditorKeyboardController(deps);
  const press = (options: Partial<KeyboardEvent> = {}) => {
    const event = {
      key: " ",
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      shiftKey: false,
      preventDefault: vi.fn(),
      currentTarget: { value: "" },
      ...options,
    } as unknown as KeyboardEvent & { currentTarget: HTMLTextAreaElement };
    controller.handleKeyDown(event);
    return event;
  };
  return { press, state: () => state };
}

describe("checkbox keyboard interaction", () => {
  it("toggles the selected checkbox with Space", () => {
    const editor = setup();
    expect(editor.press().preventDefault).toHaveBeenCalledOnce();
    const paragraph = editor.state().document.sections![0]!
      .blocks[0] as EditorParagraphNode;
    expect(paragraph.runs[0]!.text).toBe("☒");
    expect(paragraph.runs[0]!.sdtWrappers![0]!.sdtPr.subtype).toMatchObject({
      checked: true,
    });
    editor.press();
    expect(
      (editor.state().document.sections![0]!.blocks[0] as EditorParagraphNode)
        .runs[0]!.text,
    ).toBe("☐");
  });

  it("honors locks and leaves IME input alone", () => {
    const locked = setup("contentLocked");
    expect(locked.press().preventDefault).toHaveBeenCalledOnce();
    expect(
      (locked.state().document.sections![0]!.blocks[0] as EditorParagraphNode)
        .runs[0]!.text,
    ).toBe("☐");
    const composing = setup();
    expect(
      composing.press({ isComposing: true }).preventDefault,
    ).not.toHaveBeenCalled();
    expect(
      (
        composing.state().document.sections![0]!
          .blocks[0] as EditorParagraphNode
      ).runs[0]!.text,
    ).toBe("☐");
  });
});

describe("dropdown keyboard interaction", () => {
  it("moves between list values and stops at the ends", () => {
    const editor = setup(
      undefined,
      {
        kind: "dropDownList",
        lastSelectedValue: "a",
        listItems: [
          { value: "a", displayText: "Alpha" },
          { value: "b", displayText: "Beta" },
        ],
      },
      "Alpha",
    );
    expect(
      editor.press({ key: "ArrowDown" }).preventDefault,
    ).toHaveBeenCalledOnce();
    const paragraph = editor.state().document.sections![0]!
      .blocks[0] as EditorParagraphNode;
    expect(paragraph.runs[0]!.text).toBe("Beta");
    expect(paragraph.runs[0]!.sdtWrappers![0]!.sdtPr.subtype).toMatchObject({
      lastSelectedValue: "b",
    });
    editor.press({ key: "ArrowDown" });
    expect(
      (editor.state().document.sections![0]!.blocks[0] as EditorParagraphNode)
        .runs[0]!.text,
    ).toBe("Beta");
    editor.press({ key: "ArrowUp" });
    expect(
      (editor.state().document.sections![0]!.blocks[0] as EditorParagraphNode)
        .runs[0]!.text,
    ).toBe("Alpha");
  });
});
