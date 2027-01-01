import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { describe, expect, it, vi } from "vitest";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import {
  getParagraphs,
  paragraphOffsetToPosition,
  type EditorState,
} from "@/core/model.js";
import { createTranslator } from "@/i18n/index.js";
import { I18nProvider } from "@/i18n/I18nContext.js";
import { createEditorLayoutOptionsController } from "@/ui/app/createEditorLayoutOptionsController.js";
import { FloatingLayoutOptions } from "@/ui/components/FloatingToolbar/FloatingLayoutOptions.js";

describe("Text box layout options", () => {
  it("links only the empty destination, then breaks the link in a separate transaction", () => {
    const paragraph = createEditorParagraphFromRuns(
      ["Original", "", "Occupied"].map((text) => ({
        text: "\uFFFC",
        textBox: {
          width: 100,
          height: 60,
          blocks: [createEditorParagraph(text)],
        },
      })),
    );
    const [state, setState] = createSignal<EditorState>({
      ...createEditorStateFromDocument(createEditorDocument([paragraph])),
      selection: {
        anchor: paragraphOffsetToPosition(paragraph, 0),
        focus: paragraphOffsetToPosition(paragraph, 1),
      },
    });
    const reset = vi.fn();
    const layoutOptions = createEditorLayoutOptionsController({
      state,
      resetTransactionGrouping: reset,
      applyTransactionalState: (transform) => {
        setState(transform);
      },
      focusInput: vi.fn(),
    });
    const host = document.createElement("div");
    document.body.append(host);
    const dispose = render(
      () => (
        <I18nProvider translator={createTranslator(() => "pt-BR")}>
          <FloatingLayoutOptions
            box={() => ({ left: 0, top: 0, width: 100, height: 60 })}
            surfaceRef={() => host}
            layoutOptions={layoutOptions}
          />
        </I18nProvider>
      ),
      host,
    );
    const click = (id: string): void => {
      document
        .querySelector<HTMLButtonElement>(
          `[data-testid="editor-layout-options-${id}"]`,
        )!
        .click();
    };
    try {
      click("anchor");
      const select = document.querySelector<HTMLSelectElement>(
        'select[aria-label="Continuar texto em"]',
      )!;
      expect(select.options).toHaveLength(2);
      select.value = paragraph.runs[1]!.id;
      select.dispatchEvent(new Event("change", { bubbles: true }));
      click("create-link");
      const target = getParagraphs(state())[0]!.runs[1]!;
      expect(target.kind === "textBox" && target.textBox.link?.sequence).toBe(
        1,
      );
      click("anchor");
      click("break-link");
      expect(layoutOptions.textBoxLinks().canBreak).toBe(false);
      expect(layoutOptions.textBoxLinks().targets).toHaveLength(1);
      expect(reset).toHaveBeenCalledTimes(2);
    } finally {
      dispose();
      host.remove();
    }
  });
});
