import { createRoot } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { createEditorStyleController } from "@/app/controllers/useEditorStyle.js";
import { createEditorStateFromParagraphRuns } from "@/core/editorState.js";
import { getToolbarStyleState } from "@/ui/toolbarStyleState.js";

describe("proofing language style state", () => {
  it("preserves other language script tags in pending typing style", () => {
    const state = createEditorStateFromParagraphRuns(
      [
        [
          {
            text: "Text",
            styles: {
              language: { value: "en-US", eastAsia: "ja-JP", bidi: "ar-SA" },
            },
          },
        ],
      ],
      {
        anchor: { blockIndex: 0, offset: 2 },
        focus: { blockIndex: 0, offset: 2 },
      },
    );
    const before = JSON.stringify(state);
    createRoot((dispose) => {
      const controller = createEditorStyleController({
        state: () => state,
        commandsController: () => ({}) as never,
        clearPreferredColumn: vi.fn(),
        resetTransactionGrouping: vi.fn(),
        focusInput: vi.fn(),
        logger: { info: vi.fn() },
      });
      controller.setPendingProofingLanguage("pt-BR");
      expect(controller.pendingCaretTextStyle()?.language).toEqual({
        value: "pt-BR",
        eastAsia: "ja-JP",
        bidi: "ar-SA",
      });
      expect(controller.toolbarStyleState().language).toBe("pt-BR");

      controller.setPendingProofingLanguage(null);
      expect(controller.pendingCaretTextStyle()?.language).toEqual({
        eastAsia: "ja-JP",
        bidi: "ar-SA",
      });
      expect(controller.toolbarStyleState().language).toBe("");
      controller.applyToolbarBooleanStyleCommand("noProof");
      expect(controller.pendingCaretTextStyle()?.noProof).toBe(true);
      expect(controller.toolbarStyleState().noProof).toBe(true);
      expect(JSON.stringify(state)).toBe(before);
      dispose();
    });
  });

  it("distinguishes a mixed-language selection from an unset language", () => {
    const state = createEditorStateFromParagraphRuns(
      [
        [
          { text: "one", styles: { language: { value: "en-US" } } },
          { text: " dois", styles: { language: { value: "pt-BR" } } },
        ],
      ],
      {
        anchor: { blockIndex: 0, offset: 0 },
        focus: { blockIndex: 0, offset: 8 },
      },
    );
    expect(getToolbarStyleState(state)).toMatchObject({
      language: "",
      languageMixed: true,
    });
  });
});
