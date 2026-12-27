import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot } from "solid-js";
import { createEditorAppState } from "@/ui/app/useEditorAppState.js";
import { useEditorProofing } from "@/app/controllers/useEditorProofing.js";
import { createEditorDocument, createEditorStateFromDocument } from "@/core/editorState.js";
import type {
  EditorDocument,
  EditorParagraphNode,
  EditorState,
  EditorTextRun,
} from "@/core/model.js";
import type {
  ProofingCheckRequest,
  ProofingCheckResponse,
  ProofingControllerProvider,
} from "@/core/proofing/index.js";
import type { CanvasLayoutSnapshot } from "@/ui/canvas/CanvasLayoutSnapshot.js";

const TEXT = "contestaçao"; // 11 UTF-16 units

function paragraph(): EditorParagraphNode {
  const run: EditorTextRun = { id: "r1", kind: "text", text: TEXT };
  return { id: "p1", type: "paragraph", runs: [run] };
}

function documentWith(id: string): EditorDocument {
  return { ...createEditorDocument([paragraph()]), id };
}

function fakeSnapshot(surfaceLeft = 0, surfaceTop = 0): CanvasLayoutSnapshot {
  const slots = Array.from({ length: TEXT.length + 1 }, (_, offset) => ({
    offset,
    left: 100 + offset * 10,
    top: 50,
    height: 20,
  }));
  const occurrence = {
    paragraph: paragraph(),
    paragraphId: "p1",
    paragraphIndex: 0,
    zone: "main" as const,
    pageIndex: 0,
    startOffset: 0,
    endOffset: TEXT.length,
    textLength: TEXT.length,
    left: 100,
    top: 50,
    width: 400,
    height: 20,
    lines: [{ startOffset: 0, endOffset: TEXT.length, top: 50, height: 20, slots }],
  };
  return {
    surfaceRect: {
      left: surfaceLeft,
      top: surfaceTop,
      width: 900,
      height: 700,
    } as DOMRect,
    pages: [],
    paragraphs: [occurrence],
    paragraphsById: new Map([["p1", [occurrence]]]),
    inlineImages: [],
    floatingImages: [],
    inlineTextBoxes: [],
    floatingTextBoxes: [],
    floatingTables: [],
    unsupportedRegions: [],
  } as unknown as CanvasLayoutSnapshot;
}

function createFakeProvider(): {
  provider: ProofingControllerProvider;
  calls: ProofingCheckRequest[];
} {
  const calls: ProofingCheckRequest[] = [];
  return {
    calls,
    provider: {
      getGeneration: () => 7,
      check: (request): Promise<ProofingCheckResponse> => {
        calls.push(request);
        return Promise.resolve({
          ok: true,
          protocol: 1,
          status: "ok",
          issues: [
            {
              start: 0,
              end: TEXT.length,
              kind: "spelling",
              language: "pt-BR",
              message: "Erro ortográfico",
              suggestions: ["contestação"],
            },
          ],
          coverage: request.spans.map((span) => ({
            start: span.start,
            end: span.end,
            language: span.language,
            spelling: "checked" as const,
            grammar: "skipped" as const,
            qualified: true,
          })),
          dictionaryGeneration: 7,
        });
      },
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

function setup(options: { enabled: boolean }) {
  const fake = createFakeProvider();
  const providerFactory = vi.fn(() => fake.provider);
  const { state, commitState } = createEditorAppState({
    initialDocument: documentWith("doc-1"),
  });
  const config = () => ({
    enabled: options.enabled,
    fallbackLanguage: "pt-BR",
    debounceMs: 0,
    providerFactory,
  });
  return { state, commitState, config, fake, providerFactory };
}

function commitDocument(
  commitState: (next: EditorState) => void,
  id: string,
): void {
  commitState(createEditorStateFromDocument(documentWith(id)));
}

describe("useEditorProofing", () => {
  it("does nothing when disabled: no provider, no controller, no annotations", async () => {
    const { state, config, providerFactory, fake } = setup({ enabled: false });
    await createRoot(async (dispose) => {
      const session = useEditorProofing({ state, config });
      await vi.advanceTimersByTimeAsync(10);
      expect(providerFactory).not.toHaveBeenCalled();
      expect(session.getController()).toBeNull();
      expect(session.annotations()).toEqual([]);
      expect(session.issueCount()).toBe(0);
      session.syncSnapshot(fakeSnapshot());
      expect(session.annotations()).toEqual([]);
      expect(fake.calls).toHaveLength(0);
      dispose();
    });
  });

  it("checks the document lazily and maps issues onto the snapshot", async () => {
    const { state, config, fake, providerFactory } = setup({ enabled: true });
    await createRoot(async (dispose) => {
      const session = useEditorProofing({ state, config });
      await vi.advanceTimersByTimeAsync(0);
      expect(providerFactory).toHaveBeenCalledTimes(1);
      expect(fake.calls).toHaveLength(1);
      expect(session.issueCount()).toBe(1);
      // No snapshot yet: issues are known but nothing is painted.
      expect(session.annotations()).toEqual([]);

      session.syncSnapshot(fakeSnapshot());
      expect(session.annotations()).toHaveLength(1);
      expect(session.annotations()[0]).toMatchObject({
        paragraphId: "p1",
        kind: "spelling",
        left: 100,
        width: 110,
        top: 50,
      });
      dispose();
    });
  });

  it("converts surface-anchored geometry into overlay-local coordinates", async () => {
    const { state, config } = setup({ enabled: true });
    await createRoot(async (dispose) => {
      const session = useEditorProofing({ state, config });
      await vi.advanceTimersByTimeAsync(0);
      session.syncSnapshot(fakeSnapshot(420, 175));
      expect(session.annotations()[0]).toMatchObject({
        left: -320,
        top: -125,
        baseline: -109,
        descent: 4,
        width: 110,
      });
      dispose();
    });
  });

  it("suppresses marks during IME composition and restores them after", async () => {
    const { state, config } = setup({ enabled: true });
    await createRoot(async (dispose) => {
      const session = useEditorProofing({ state, config });
      await vi.advanceTimersByTimeAsync(0);
      session.syncSnapshot(fakeSnapshot());
      expect(session.annotations()).toHaveLength(1);

      session.setCompositionActive(["p1"], true);
      await vi.advanceTimersByTimeAsync(0);
      expect(session.annotations()).toEqual([]);
      expect(session.issueCount()).toBe(0);

      session.setCompositionActive(["p1"], false);
      await vi.advanceTimersByTimeAsync(0);
      expect(session.annotations()).toHaveLength(1);
      dispose();
    });
  });

  it("re-checks when the document reference changes", async () => {
    const { state, commitState, config, fake } = setup({ enabled: true });
    await createRoot(async (dispose) => {
      useEditorProofing({ state, config });
      await vi.advanceTimersByTimeAsync(0);
      expect(fake.calls).toHaveLength(1);

      commitDocument(commitState, "doc-2");
      await vi.advanceTimersByTimeAsync(0);
      expect(fake.calls).toHaveLength(2);
      dispose();
    });
  });

  it("clears annotations and stops work on cleanup", async () => {
    const { state, commitState, config, fake } = setup({ enabled: true });
    const dispose = await createRoot(async (dispose) => {
      const session = useEditorProofing({ state, config });
      await vi.advanceTimersByTimeAsync(0);
      session.syncSnapshot(fakeSnapshot());
      expect(session.annotations()).toHaveLength(1);
      return dispose;
    });
    dispose();
    const before = fake.calls.length;
    commitDocument(commitState, "doc-3");
    await vi.advanceTimersByTimeAsync(10);
    expect(fake.calls).toHaveLength(before);
  });
});
