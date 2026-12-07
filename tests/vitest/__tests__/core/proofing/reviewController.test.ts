import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot } from "solid-js";
import { createEditorProofingReview } from "@/app/controllers/useEditorProofingReview.js";
import { createEditorDocument, createEditorStateFromDocument } from "@/core/editorState.js";
import {
  getParagraphById,
  getParagraphText,
  paragraphOffsetToPosition,
  type EditorParagraphNode,
  type EditorState,
} from "@/core/model.js";
import {
  ProofingController,
  type ProofingControllerProvider,
} from "@/core/proofing/index.js";
import type { EditorLogger } from "@/utils/logger.js";

function paragraph(id: string, text: string): EditorParagraphNode {
  return {
    id,
    type: "paragraph",
    runs: [{ id: `${id}-run`, kind: "text", text }],
  };
}

function fixture() {
  const provider: ProofingControllerProvider = {
    getGeneration: () => 7,
    check: async (request) => ({
      ok: true,
      protocol: 1,
      status: "ok",
      issues: [
        {
          start: 0,
          end: request.text.length,
          kind: "spelling",
          language: "pt-BR",
          message: "Erro ortográfico",
          suggestions: [],
        },
      ],
      coverage: request.spans.map((span) => ({
        start: span.start,
        end: span.end,
        language: span.language,
        spelling: "checked",
        grammar: "skipped",
        qualified: true,
      })),
      dictionaryGeneration: 7,
    }),
    suggest: async (request) => ({
      ok: true,
      protocol: 1,
      word: request.word,
      language: "pt-BR",
      qualified: true,
      suggestions: ["corrigido"],
    }),
  };
  const controller = new ProofingController({
    provider,
    fallbackLanguage: "pt-BR",
    debounceMs: 0,
  });
  let state = createEditorStateFromDocument(
    createEditorDocument([paragraph("p1", "errado"), paragraph("p2", "outro")]),
  );
  const first = getParagraphById(state.document, "p1")!;
  state = {
    ...state,
    selection: {
      anchor: paragraphOffsetToPosition(first, 0),
      focus: paragraphOffsetToPosition(first, 0),
    },
  };
  let readOnly = false;
  const review = createRoot((dispose) => {
    const created = createEditorProofingReview({
      state: () => state,
      proofing: { reviewRevision: () => 0, getController: () => controller },
      isReadOnly: () => readOnly,
      logger: {
        debug: vi.fn(),
        warn: vi.fn(),
      } as unknown as EditorLogger,
      applyState: (next) => {
        state = next;
      },
      applyTransactionalState: (producer) => {
        state = producer(state);
      },
      focusInput: vi.fn(),
      scrollToParagraph: vi.fn(),
    });
    return { created, dispose };
  });
  controller.updateDocument(state.document);
  return {
    controller,
    review: review.created,
    state: (): EditorState => state,
    setReadOnly: (value: boolean): void => {
      readOnly = value;
    },
    dispose: (): void => {
      review.dispose();
      controller.dispose();
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("PF-08 proofing review session", () => {
  it("advances after Ignore Once without reviving it on later F7 navigation", async () => {
    const fixtureValue = fixture();
    await vi.advanceTimersByTimeAsync(0);
    expect(fixtureValue.review.navigate("next")).toBe(true);
    expect(fixtureValue.review.target()?.issue.paragraphKey).toBe("p1");
    expect(fixtureValue.state().selection.focus.paragraphId).toBe("p1");

    fixtureValue.review.ignoreOnce();
    expect(fixtureValue.review.target()?.issue.paragraphKey).toBe("p2");
    expect(
      fixtureValue.controller.listIssuesInDocumentOrder({ story: "main" }),
    ).toHaveLength(1);

    // With one visible issue, bounded wrapping stays on that issue; p1 must
    // not reappear merely because navigation requested a priority recheck.
    fixtureValue.review.navigate("next");
    expect(fixtureValue.review.target()?.issue.paragraphKey).toBe("p2");
    expect(
      fixtureValue.controller.listIssuesInDocumentOrder({ story: "main" }),
    ).toHaveLength(1);

    fixtureValue.review.checkAgain();
    expect(fixtureValue.controller.issueStore.size).toBe(2);
    expect(
      fixtureValue.controller.listIssuesInDocumentOrder({ story: "main" }),
    ).toHaveLength(2);
    fixtureValue.dispose();
  });

  it("loads bounded suggestions and applies the typed correction", async () => {
    const fixtureValue = fixture();
    await vi.advanceTimersByTimeAsync(0);
    fixtureValue.review.navigate("next");
    await vi.advanceTimersByTimeAsync(0);
    expect(fixtureValue.review.suggestions()).toEqual(["corrigido"]);

    fixtureValue.review.applySuggestion("corrigido");
    expect(
      getParagraphText(getParagraphById(fixtureValue.state().document, "p1")!),
    ).toBe("corrigido");
    expect(fixtureValue.review.target()).toBeNull();
    fixtureValue.dispose();
  });

  it("allows inspection but refuses correction in read-only mode", async () => {
    const fixtureValue = fixture();
    fixtureValue.setReadOnly(true);
    await vi.advanceTimersByTimeAsync(0);
    fixtureValue.review.navigate("next");
    await vi.advanceTimersByTimeAsync(0);
    fixtureValue.review.applySuggestion("corrigido");
    expect(
      getParagraphText(getParagraphById(fixtureValue.state().document, "p1")!),
    ).toBe("errado");
    expect(fixtureValue.review.target()?.issue.paragraphKey).toBe("p1");
    fixtureValue.dispose();
  });
});
