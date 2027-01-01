import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import {
  breakSelectedTextBoxLink,
  getTextBoxLinkOptions,
  linkSelectedTextBox,
} from "@/core/commands/shape.js";
import {
  getParagraphs,
  paragraphOffsetToPosition,
  type EditorState,
} from "@/core/model.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";

function fixture(): EditorState {
  const paragraph = createEditorParagraphFromRuns(
    ["Original", "", "", "Occupied"].map((text) => ({
      text: "\uFFFC",
      textBox: {
        width: 120,
        height: 60,
        blocks: [createEditorParagraph(text)],
      },
    })),
  );
  return createEditorStateFromDocument(createEditorDocument([paragraph]));
}

function select(state: EditorState, index: number): EditorState {
  const paragraph = getParagraphs(state)[0]!;
  return {
    ...state,
    selection: {
      anchor: paragraphOffsetToPosition(paragraph, index),
      focus: paragraphOffsetToPosition(paragraph, index + 1),
    },
  };
}

function boxes(state: EditorState) {
  return getParagraphs(state)[0]!.runs.map((run) => {
    if (run.kind !== "textBox") throw new Error("Expected text box");
    return run;
  });
}

describe("Text box links", () => {
  it("extends a chain and preserves its story through DOCX and a break in the middle", async () => {
    const initial = select(fixture(), 0);
    const [head, second, third] = boxes(initial);
    const pair = linkSelectedTextBox(initial, second!.id);
    const linked = linkSelectedTextBox(select(pair, 1), third!.id);
    expect(boxes(linked).map((run) => run.textBox.link?.sequence)).toEqual([
      0,
      1,
      2,
      undefined,
    ]);
    expect(boxes(initial)[0]!.textBox.link).toBeUndefined();
    expect(boxes(linked)[0]!.textBox.blocks).toEqual(head!.textBox.blocks);
    const doc = await importDocxToEditorDocument(
      await exportEditorDocumentToDocx(linked.document),
    );
    const imported = select(createEditorStateFromDocument(doc), 1);
    expect(getTextBoxLinkOptions(imported).canBreak).toBe(true);
    const broken = breakSelectedTextBoxLink(imported);
    expect(boxes(broken).map((run) => run.textBox.link?.sequence)).toEqual([
      0,
      1,
      undefined,
      undefined,
    ]);
    expect(boxes(broken)[2]!.textBox.blocks).toHaveLength(1);
    const detached = breakSelectedTextBoxLink(select(broken, 0));
    expect(boxes(detached).every((run) => !run.textBox.link)).toBe(true);
    expect(boxes(detached)[0]!.textBox.blocks).toEqual(
      boxes(imported)[0]!.textBox.blocks,
    );
  });

  it("rejects occupied targets, cycles and a second outgoing link", () => {
    const state = select(fixture(), 0);
    const [head, second, third, occupied] = boxes(state);
    expect(
      getTextBoxLinkOptions(state).targets.map((target) => target.runId),
    ).toEqual([second!.id, third!.id]);
    expect(linkSelectedTextBox(state, occupied!.id)).toBe(state);
    const linked = linkSelectedTextBox(state, second!.id);
    expect(linkSelectedTextBox(linked, third!.id)).toBe(linked);
    const tail = select(linked, 1);
    expect(linkSelectedTextBox(tail, head!.id)).toBe(tail);
    expect(breakSelectedTextBoxLink(tail)).toBe(tail);
  });
});
