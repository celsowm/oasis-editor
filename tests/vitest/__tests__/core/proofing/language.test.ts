import { describe, expect, it } from "vitest";
import {
  clearProofingLanguage,
  setProofingLanguage,
} from "@/core/proofing/index.js";
import { toggleTextStyle } from "@/core/commands/textFormatting.js";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import {
  getParagraphs,
  paragraphOffsetToPosition,
  resolveEffectiveTextStyleForParagraph,
  type EditorParagraphNode,
  type EditorState,
} from "@/core/model.js";

function selectAll(state: EditorState, paragraph: EditorParagraphNode): EditorState {
  return {
    ...state,
    selection: {
      anchor: paragraphOffsetToPosition(paragraph, 0),
      focus: paragraphOffsetToPosition(
        paragraph,
        paragraph.runs.reduce((length, run) => length + run.text.length, 0),
      ),
    },
  };
}

describe("proofing language authoring", () => {
  it("canonicalizes the primary tag and preserves eastAsia/bidi per run", () => {
    const paragraph = createEditorParagraphFromRuns([
      {
        text: "one",
        styles: {
          language: { value: "en-US", eastAsia: "ja-JP", bidi: "ar-SA" },
        },
      },
      {
        text: " two",
        styles: { language: { value: "en-GB", eastAsia: "zh-CN" } },
      },
    ]);
    const state = selectAll(
      createEditorStateFromDocument(createEditorDocument([paragraph])),
      paragraph,
    );
    const result = setProofingLanguage(state, "pt_br");
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const runs = getParagraphs(result.value)[0]!.runs;
    expect(runs[0]?.styles?.language).toEqual({
      value: "pt-BR",
      eastAsia: "ja-JP",
      bidi: "ar-SA",
    });
    expect(runs[1]?.styles?.language).toEqual({
      value: "pt-BR",
      eastAsia: "zh-CN",
    });
  });

  it("clears only the requested direct language field", () => {
    const paragraph = createEditorParagraphFromRuns([
      {
        text: "texto",
        styles: {
          language: { value: "pt-BR", eastAsia: "ja-JP", bidi: "ar-SA" },
        },
      },
    ]);
    const state = selectAll(
      createEditorStateFromDocument(createEditorDocument([paragraph])),
      paragraph,
    );
    const next = clearProofingLanguage(state);
    expect(getParagraphs(next)[0]!.runs[0]?.styles?.language).toEqual({
      eastAsia: "ja-JP",
      bidi: "ar-SA",
    });
    const clearedAll = clearProofingLanguage(next, "eastAsia");
    expect(getParagraphs(clearedAll)[0]!.runs[0]?.styles?.language).toEqual({
      bidi: "ar-SA",
    });
  });

  it("rejects invalid locale tags without changing the document", () => {
    const paragraph = createEditorParagraphFromRuns([{ text: "texto" }]);
    const state = selectAll(
      createEditorStateFromDocument(createEditorDocument([paragraph])),
      paragraph,
    );
    const result = setProofingLanguage(state, "not a locale");
    expect(result).toMatchObject({
      ok: false,
      error: { code: "invalid_language" },
    });
    expect(getParagraphs(state)[0]!.runs[0]?.styles).toBeUndefined();
  });

  it("writes explicit noProof=false when clearing inherited noProof=true", () => {
    const paragraph = createEditorParagraphFromRuns([{ text: "texto" }]);
    paragraph.style = { styleId: "NoProof" };
    const document = createEditorDocument([paragraph]);
    document.styles = {
      NoProof: {
        id: "NoProof",
        name: "No Proof",
        type: "paragraph",
        textStyle: { noProof: true },
      },
    };
    const state = selectAll(createEditorStateFromDocument(document), paragraph);
    const next = toggleTextStyle(state, "noProof");
    const run = getParagraphs(next)[0]!.runs[0]!;
    expect(run.styles?.noProof).toBe(false);
    expect(
      resolveEffectiveTextStyleForParagraph(
        run.styles,
        paragraph.style.styleId,
        document.styles,
      ).noProof,
    ).toBe(false);
  });
});
