import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ProofingController,
  ProofingOperationError,
  type ProofingCheckRequest,
  type ProofingCheckResponse,
  type ProofingControllerOptions,
  type ProofingControllerProvider,
} from "@/core/proofing/index.js";
import { createEditorDocument } from "@/core/editorState.js";
import type { EditorDocument, EditorParagraphNode, EditorTextRun } from "@/core/model.js";

function run(id: string, text: string): EditorTextRun {
  return { id, kind: "text", text };
}

function para(id: string, text: string): EditorParagraphNode {
  return { id, type: "paragraph", runs: [run(`${id}-run`, text)] };
}

function docWith(id: string, paragraphs: EditorParagraphNode[]): EditorDocument {
  return { ...createEditorDocument(paragraphs), id };
}

interface FakeProvider {
  provider: ProofingControllerProvider;
  calls: ProofingCheckRequest[];
  lexiconCalls: string[];
  getGeneration: () => number | null;
  setGeneration: (generation: number) => void;
}

function okResponse(request: ProofingCheckRequest, generation: number): ProofingCheckResponse {
  return {
    ok: true,
    protocol: 1,
    status: "ok",
    issues: [],
    coverage: request.spans.map((span) => ({
      start: span.start,
      end: span.end,
      language: span.language,
      spelling: "checked" as const,
      grammar: "skipped" as const,
      qualified: true,
    })),
    dictionaryGeneration: generation,
  };
}

function responseWithIssue(
  request: ProofingCheckRequest,
  generation: number,
  start = 0,
  end = request.text.length,
): ProofingCheckResponse {
  return {
    ok: true,
    protocol: 1,
    status: "ok",
    issues: [
      {
        start,
        end,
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
      spelling: "checked" as const,
      grammar: "skipped" as const,
      qualified: true,
    })),
    dictionaryGeneration: generation,
  };
}

function createFakeProvider(
  options: {
    generation?: number;
    lexicon?: boolean;
    respond?: (
      request: ProofingCheckRequest,
      generation: number,
    ) => ProofingCheckResponse | Promise<ProofingCheckResponse>;
  } = {},
): FakeProvider {
  const calls: ProofingCheckRequest[] = [];
  const lexiconCalls: string[] = [];
  let generation = options.generation ?? 7;
  const respond =
    options.respond ??
    ((request: ProofingCheckRequest, current: number): ProofingCheckResponse =>
      okResponse(request, current));
  const provider: ProofingControllerProvider = {
    getGeneration: () => generation,
    check: (request) => {
      calls.push(request);
      return Promise.resolve(respond(request, generation));
    },
  };
  if (options.lexicon) {
    provider.addWord = async (word: string): Promise<void> => {
      lexiconCalls.push(`add:${word}`);
      generation += 1;
    };
    provider.removeWord = async (word: string): Promise<void> => {
      lexiconCalls.push(`remove:${word}`);
      generation += 1;
    };
    provider.ignoreWord = async (word: string): Promise<void> => {
      lexiconCalls.push(`ignore:${word}`);
      generation += 1;
    };
  }
  return {
    provider,
    calls,
    lexiconCalls,
    getGeneration: () => generation,
    setGeneration: (next: number) => {
      generation = next;
    },
  };
}

function createController(
  fake: FakeProvider,
  overrides: Partial<ProofingControllerOptions> = {},
): ProofingController {
  return new ProofingController({
    provider: fake.provider,
    fallbackLanguage: "pt-BR",
    debounceMs: 250,
    ...overrides,
  });
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("ProofingController", () => {
  it("checks every paragraph after the debounce with a full-partition request", async () => {
    const fake = createFakeProvider();
    const controller = createController(fake);
    controller.updateDocument(docWith("doc-1", [para("p1", "O autor apresentou a contestaçao."), para("p2", "A saude é um direito.")]));

    expect(controller.queuedCount).toBe(2);
    expect(fake.calls).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(250);
    expect(fake.calls).toHaveLength(2);
    const request = fake.calls[0];
    expect(request?.text).toBe("O autor apresentou a contestaçao.");
    expect(request?.spelling).toBe(true);
    expect(request?.grammar).toBe(false);
    expect(request?.listItem).toBe(false);
    expect(request?.dictionaryGeneration).toBe(7);
    // Full contiguous partition from 0 to text.length.
    expect(request?.spans).toEqual([
      { start: 0, end: request.text.length, language: "pt-BR", skip: false },
    ]);
    expect(controller.getState("p1")?.status).toBe("ok");
    expect(controller.getState("p2")?.status).toBe("ok");
    expect(controller.getState("p1")?.dictionaryGeneration).toBe(7);
    controller.dispose();
  });

  it("coalesces repeated updates inside the debounce window", async () => {
    const fake = createFakeProvider();
    const controller = createController(fake);
    const doc = docWith("doc-1", [para("p1", "texto")]);
    controller.updateDocument(doc);
    controller.updateDocument(doc);
    controller.updateDocument(doc);
    await vi.advanceTimersByTimeAsync(250);
    expect(fake.calls).toHaveLength(1);
    controller.dispose();
  });

  it("re-checks only the paragraphs whose proofing-relevant content changed", async () => {
    const fake = createFakeProvider();
    const controller = createController(fake);
    controller.updateDocument(docWith("doc-1", [para("p1", "antes"), para("p2", "inalterado")]));
    await vi.advanceTimersByTimeAsync(250);
    expect(fake.calls).toHaveLength(2);

    fake.calls.length = 0;
    controller.updateDocument(docWith("doc-1", [para("p1", "depois"), para("p2", "inalterado")]));
    await vi.advanceTimersByTimeAsync(250);
    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0]?.text).toBe("depois");
    controller.dispose();
  });

  it("stores engine issues with paragraph keys", async () => {
    const fake = createFakeProvider({
      respond: (request, generation) => ({
        ok: true,
        protocol: 1,
        status: "ok",
        issues: [
          {
            start: 20,
            end: 30,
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
        dictionaryGeneration: generation,
      }),
    });
    const controller = createController(fake);
    controller.updateDocument(docWith("doc-1", [para("p1", "O autor apresentou a contestaçao.")]));
    await vi.advanceTimersByTimeAsync(250);

    const issues = controller.listIssues();
    expect(issues).toHaveLength(1);
    expect(issues[0]?.paragraphKey).toBe("p1");
    expect(issues[0]?.kind).toBe("spelling");
    expect(issues[0]?.suggestions).toEqual(["contestação"]);
    expect(typeof issues[0]?.id).toBe("string");
    controller.dispose();
  });

  it("discards a stale reply when the paragraph changes while in flight", async () => {
    const resolvers: Array<(response: ProofingCheckResponse) => void> = [];
    const fake = createFakeProvider({
      respond: (request) =>
        new Promise<ProofingCheckResponse>((resolve) => {
          resolvers.push(resolve);
        }),
    });
    const controller = createController(fake);
    controller.updateDocument(docWith("doc-1", [para("p1", "versão um")]));
    await vi.advanceTimersByTimeAsync(250);
    expect(fake.calls).toHaveLength(1);
    expect(controller.inFlightCount).toBe(1);

    // Edit the paragraph while the first request is in flight.
    controller.updateDocument(docWith("doc-1", [para("p1", "versão dois")]));
    await vi.advanceTimersByTimeAsync(250);
    // Still in flight: the queued entry is not dispatched concurrently.
    expect(fake.calls).toHaveLength(1);

    // The stale reply arrives and must be discarded.
    resolvers[0]?.(okResponse(fake.calls[0]!, 7));
    await vi.advanceTimersByTimeAsync(0);
    expect(controller.getState("p1")?.status).not.toBe("ok");
    // The newer version is dispatched once capacity frees.
    expect(fake.calls).toHaveLength(2);
    expect(fake.calls[1]?.text).toBe("versão dois");

    resolvers[1]?.(okResponse(fake.calls[1]!, 7));
    await vi.advanceTimersByTimeAsync(0);
    expect(controller.getState("p1")?.status).toBe("ok");
    controller.dispose();
  });

  it("bumps the epoch and wipes results on document swap, rejecting old replies", async () => {
    const resolvers: Array<(response: ProofingCheckResponse) => void> = [];
    const fake = createFakeProvider({
      respond: () => new Promise<ProofingCheckResponse>((resolve) => resolvers.push(resolve)),
    });
    const controller = createController(fake);
    controller.updateDocument(docWith("doc-1", [para("p1", "doc um")]));
    await vi.advanceTimersByTimeAsync(250);
    expect(controller.currentEpoch).toBe(0);

    controller.updateDocument(docWith("doc-2", [para("p9", "doc dois")]));
    expect(controller.currentEpoch).toBe(1);
    // Old results are gone; the new document's paragraph is queued.
    expect(controller.issueStore.get("p1")).toBeUndefined();
    expect(controller.getState("p9")?.status).toBe("queued");

    // The pre-swap reply arrives late and must not land in the store.
    resolvers[0]?.(okResponse({ text: "doc um", spans: [], spelling: true, grammar: false }, 7));
    await vi.advanceTimersByTimeAsync(250);
    expect(controller.getState("p1")).toBeUndefined();
    // The swap dispatched a fresh request for the new document.
    expect(fake.calls).toHaveLength(2);
    resolvers[1]?.(okResponse(fake.calls[1]!, 7));
    await vi.advanceTimersByTimeAsync(0);
    expect(controller.getState("p9")?.status).toBe("ok");
    controller.dispose();
  });

  it("refuses oversized paragraphs before dispatch with paragraph_too_large", async () => {
    const fake = createFakeProvider();
    const controller = createController(fake);
    controller.updateDocument(docWith("doc-1", [para("p1", "a".repeat(100_001))]));
    await vi.advanceTimersByTimeAsync(250);
    expect(fake.calls).toHaveLength(0);
    expect(controller.getState("p1")?.status).toBe("skipped");
    expect(controller.getState("p1")?.error).toBe("paragraph_too_large");
    controller.dispose();
  });

  it("refuses checked runs without language when no fallback is configured", async () => {
    const fake = createFakeProvider();
    const controller = new ProofingController({
      provider: fake.provider,
      debounceMs: 250,
      // no fallbackLanguage
    });
    controller.updateDocument(docWith("doc-1", [para("p1", "sem idioma")]));
    await vi.advanceTimersByTimeAsync(250);
    expect(fake.calls).toHaveLength(0);
    expect(controller.getState("p1")?.status).toBe("skipped");
    expect(controller.getState("p1")?.error).toBe("missing_language");
    controller.dispose();
  });

  it("suppresses dispatch and markers during IME composition and re-checks after", async () => {
    const fake = createFakeProvider();
    const controller = createController(fake);
    controller.updateDocument(docWith("doc-1", [para("p1", "digitando")]));

    controller.setCompositionActive(["p1"], true);
    await vi.advanceTimersByTimeAsync(1000);
    expect(fake.calls).toHaveLength(0);
    expect(controller.getState("p1")?.suppressed).toBe(true);
    expect(controller.listIssues()).toEqual([]);

    controller.setCompositionActive(["p1"], false);
    await vi.advanceTimersByTimeAsync(250);
    expect(fake.calls).toHaveLength(1);
    expect(controller.getState("p1")?.suppressed).toBe(false);
    expect(controller.getState("p1")?.status).toBe("ok");
    controller.dispose();
  });

  it("re-checks everything when features change and bumps the options generation", async () => {
    const fake = createFakeProvider();
    const controller = createController(fake);
    controller.updateDocument(docWith("doc-1", [para("p1", "um"), para("p2", "dois")]));
    await vi.advanceTimersByTimeAsync(250);
    expect(fake.calls).toHaveLength(2);
    expect(controller.currentOptionsGeneration).toBe(0);

    controller.setFeatures({ grammar: true });
    expect(controller.currentOptionsGeneration).toBe(1);
    await vi.advanceTimersByTimeAsync(250);
    expect(fake.calls).toHaveLength(4);
    expect(fake.calls[2]?.grammar).toBe(true);

    // A no-op setFeatures does not re-check.
    controller.setFeatures({ grammar: true });
    await vi.advanceTimersByTimeAsync(250);
    expect(fake.calls).toHaveLength(4);
    expect(controller.currentOptionsGeneration).toBe(1);
    controller.dispose();
  });

  it("bounds concurrent engine requests to maxInFlight", async () => {
    const resolvers: Array<(response: ProofingCheckResponse) => void> = [];
    const fake = createFakeProvider({
      respond: () => new Promise<ProofingCheckResponse>((resolve) => resolvers.push(resolve)),
    });
    const controller = new ProofingController({
      provider: fake.provider,
      fallbackLanguage: "pt-BR",
      debounceMs: 250,
      maxInFlight: 2,
    });
    controller.updateDocument(
      docWith("doc-1", [para("p1", "a"), para("p2", "b"), para("p3", "c"), para("p4", "d"), para("p5", "e")]),
    );
    await vi.advanceTimersByTimeAsync(250);
    expect(fake.calls).toHaveLength(2);
    expect(controller.inFlightCount).toBe(2);

    resolvers.splice(0).forEach((resolve, index) => resolve(okResponse(fake.calls[index]!, 7)));
    await vi.advanceTimersByTimeAsync(0);
    expect(fake.calls).toHaveLength(4);

    resolvers.splice(0).forEach((resolve, index) => resolve(okResponse(fake.calls[index + 2]!, 7)));
    await vi.advanceTimersByTimeAsync(0);
    expect(fake.calls).toHaveLength(5);

    resolvers.splice(0).forEach((resolve) => resolve(okResponse(fake.calls[4]!, 7)));
    await vi.advanceTimersByTimeAsync(0);
    expect(controller.inFlightCount).toBe(0);
    for (const key of ["p1", "p2", "p3", "p4", "p5"]) {
      expect(controller.getState(key)?.status).toBe("ok");
    }
    controller.dispose();
  });

  it("priority requestCheck dispatches immediately and returns false for unknown keys", async () => {
    const fake = createFakeProvider();
    const controller = createController(fake);
    controller.updateDocument(docWith("doc-1", [para("p1", "texto")]));

    expect(controller.requestCheck("ghost")).toBe(false);
    expect(controller.requestCheck("p1", { priority: true })).toBe(true);
    // No timer advance: priority requests bypass the debounce.
    expect(fake.calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(0);
    expect(controller.getState("p1")?.status).toBe("ok");
    controller.dispose();
  });

  it("records engine error responses as error status with the sanitized code", async () => {
    const fake = createFakeProvider({
      respond: (): ProofingCheckResponse => ({
        ok: false,
        protocol: 1,
        error: { code: "dictionary_unavailable", message: "sem dicionário" },
      }),
    });
    const controller = createController(fake);
    controller.updateDocument(docWith("doc-1", [para("p1", "texto")]));
    await vi.advanceTimersByTimeAsync(250);
    expect(controller.getState("p1")?.status).toBe("error");
    expect(controller.getState("p1")?.error).toBe("dictionary_unavailable");
    controller.dispose();
  });

  it("re-checks a stale-generation error instead of recording a failed check", async () => {
    let staleOnce = true;
    const fake = createFakeProvider({
      respond: (request, generation) => {
        if (staleOnce) {
          staleOnce = false;
          return {
            ok: false,
            protocol: 1,
            error: {
              code: "stale_dictionary_generation",
              message: "dictionary moved on",
            },
          };
        }
        return okResponse(request, generation);
      },
    });
    const controller = createController(fake);
    controller.updateDocument(docWith("doc-1", [para("p1", "texto")]));
    await vi.advanceTimersByTimeAsync(500);
    expect(controller.getState("p1")?.status).toBe("ok");
    expect(controller.getState("p1")?.error).toBeNull();
    expect(fake.calls).toHaveLength(2);
    controller.dispose();
  });

  it("records thrown provider errors, using the typed code when available", async () => {
    const fake = createFakeProvider({
      respond: (): ProofingCheckResponse => {
        throw new ProofingOperationError("worker_timeout", "expirou");
      },
    });
    const controller = createController(fake);
    controller.updateDocument(docWith("doc-1", [para("p1", "texto")]));
    await vi.advanceTimersByTimeAsync(250);
    expect(controller.getState("p1")?.status).toBe("error");
    expect(controller.getState("p1")?.error).toBe("worker_timeout");
    controller.dispose();
  });

  it("re-checks against the current generation when the dictionary generation changes", async () => {
    let mismatchOnce = true;
    const fake = createFakeProvider({
      respond: (request, generation) => {
        if (mismatchOnce) {
          mismatchOnce = false;
          return okResponse(request, 999); // stale generation: must be dropped
        }
        return okResponse(request, generation);
      },
    });
    const controller = createController(fake);
    controller.updateDocument(docWith("doc-1", [para("p1", "texto")]));
    await vi.advanceTimersByTimeAsync(250);
    // The stale-generation reply was dropped and the paragraph re-checked.
    expect(fake.calls.length).toBe(2);
    expect(controller.getState("p1")?.status).toBe("ok");
    expect(controller.getState("p1")?.dictionaryGeneration).toBe(7);

    fake.calls.length = 0;
    fake.setGeneration(8);
    controller.invalidateForDictionaryGeneration();
    await vi.advanceTimersByTimeAsync(250);
    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0]?.dictionaryGeneration).toBe(8);
    expect(controller.getState("p1")?.dictionaryGeneration).toBe(8);
    controller.dispose();
  });

  it("treats replies from a previous options generation as stale", async () => {
    const resolvers: Array<(response: ProofingCheckResponse) => void> = [];
    const fake = createFakeProvider({
      respond: () => new Promise<ProofingCheckResponse>((resolve) => resolvers.push(resolve)),
    });
    const controller = createController(fake);
    controller.updateDocument(docWith("doc-1", [para("p1", "texto")]));
    await vi.advanceTimersByTimeAsync(250);
    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0]?.grammar).toBe(false);

    // Options change while the request is in flight: its reply must not win
    // over the queued re-check with the new options.
    controller.setFeatures({ grammar: true });
    resolvers[0]?.(okResponse(fake.calls[0]!, 7));
    await vi.advanceTimersByTimeAsync(0);
    expect(controller.getState("p1")?.status).not.toBe("ok");
    expect(fake.calls).toHaveLength(2);
    expect(fake.calls[1]?.grammar).toBe(true);

    resolvers[1]?.(okResponse(fake.calls[1]!, 7));
    await vi.advanceTimersByTimeAsync(0);
    expect(controller.getState("p1")?.status).toBe("ok");
    controller.dispose();
  });

  it("does not let an in-flight priority entry starve other paragraphs", async () => {
    const resolvers: Array<(response: ProofingCheckResponse) => void> = [];
    const fake = createFakeProvider({
      respond: () => new Promise<ProofingCheckResponse>((resolve) => resolvers.push(resolve)),
    });
    const controller = new ProofingController({
      provider: fake.provider,
      fallbackLanguage: "pt-BR",
      debounceMs: 250,
      maxInFlight: 2,
    });
    controller.updateDocument(docWith("doc-1", [para("p1", "um"), para("p2", "dois")]));
    await vi.advanceTimersByTimeAsync(250);
    expect(fake.calls).toHaveLength(2);

    // p2 finishes, freeing one in-flight slot.
    resolvers[1]?.(okResponse(fake.calls[1]!, 7));
    await vi.advanceTimersByTimeAsync(0);

    // A new paragraph arrives and p1 gets a priority (F7-style) request while
    // still in flight. p1's queued duplicate must not block p3.
    controller.updateDocument(
      docWith("doc-1", [para("p1", "um"), para("p2", "dois"), para("p3", "três")]),
    );
    expect(controller.requestCheck("p1", { priority: true })).toBe(true);
    expect(fake.calls).toHaveLength(3);
    expect(fake.calls[2]?.text).toBe("três");

    resolvers[0]?.(okResponse(fake.calls[0]!, 7));
    resolvers[2]?.(okResponse(fake.calls[2]!, 7));
    await vi.advanceTimersByTimeAsync(0);
    expect(controller.getState("p1")?.status).toBe("ok");
    expect(controller.getState("p3")?.status).toBe("ok");
    controller.dispose();
  });

  it("Ignore Once hides one occurrence until the text changes or an explicit recheck", async () => {
    const fake = createFakeProvider({
      respond: (request, generation) => ({
        ok: true,
        protocol: 1,
        status: "ok",
        issues: [
          {
            start: 0,
            end: 5,
            kind: "spelling",
            language: "pt-BR",
            message: "Erro ortográfico",
            suggestions: ["palavra"],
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
        dictionaryGeneration: generation,
      }),
    });
    const controller = createController(fake);
    controller.updateDocument(docWith("doc-1", [para("p1", "errado")]));
    await vi.advanceTimersByTimeAsync(250);
    const issueId = controller.listIssues()[0]?.id;
    expect(issueId).toBeDefined();

    expect(controller.ignoreOnce("p1", "unknown-id")).toBe(false);
    expect(controller.ignoreOnce("ghost", issueId!)).toBe(false);
    expect(controller.ignoreOnce("p1", issueId!)).toBe(true);
    expect(controller.listIssues()).toHaveLength(0);
    expect(controller.listIssues({ includeIgnoredOnce: true })).toHaveLength(1);
    expect(controller.issueStore.isIgnoredOnce("p1", issueId!)).toBe(true);

    // F7 can prioritize its active paragraph without reviving the occurrence.
    controller.requestCheck("p1", {
      priority: true,
      reviveIgnoredOnce: false,
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(controller.listIssues()).toHaveLength(0);
    expect(controller.issueStore.isIgnoredOnce("p1", issueId!)).toBe(true);

    // An explicit Check Again recheck revives the occurrence by default.
    controller.requestCheck("p1", { priority: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(controller.listIssues()).toHaveLength(1);

    // Ignore again, then change the text: the suppression must not survive.
    expect(controller.ignoreOnce("p1", issueId!)).toBe(true);
    controller.updateDocument(docWith("doc-1", [para("p1", "outro erro")]));
    await vi.advanceTimersByTimeAsync(250);
    expect(controller.listIssues()).toHaveLength(1);
    expect(controller.issueStore.isIgnoredOnce("p1", issueId!)).toBe(false);
    controller.dispose();
  });

  it("lexicon actions call the provider and re-check against the new generation", async () => {
    const fake = createFakeProvider({ lexicon: true });
    const controller = createController(fake);
    controller.updateDocument(docWith("doc-1", [para("p1", "texto")]));
    await vi.advanceTimersByTimeAsync(250);
    expect(fake.calls).toHaveLength(1);

    await controller.addWordToDictionary("litisconsorcial");
    expect(fake.lexiconCalls).toEqual(["add:litisconsorcial"]);
    await vi.advanceTimersByTimeAsync(250);
    expect(fake.calls).toHaveLength(2);
    expect(fake.calls[1]?.dictionaryGeneration).toBe(8);
    expect(controller.getState("p1")?.dictionaryGeneration).toBe(8);

    await controller.ignoreAll("PGE-RJ");
    await controller.removeWordFromDictionary("litisconsorcial");
    expect(fake.lexiconCalls).toEqual([
      "add:litisconsorcial",
      "ignore:PGE-RJ",
      "remove:litisconsorcial",
    ]);
    await vi.advanceTimersByTimeAsync(250);
    expect(fake.calls.at(-1)?.dictionaryGeneration).toBe(10);
    controller.dispose();
  });

  it("lexicon actions reject when the provider lacks them or the controller is disposed", async () => {
    const fake = createFakeProvider(); // no lexicon methods
    const controller = createController(fake);
    await expect(controller.addWordToDictionary("x")).rejects.toMatchObject({
      code: "unsupported_operation",
    });
    await expect(controller.ignoreAll("x")).rejects.toMatchObject({
      code: "unsupported_operation",
    });
    controller.dispose();
    await expect(controller.ignoreAll("x")).rejects.toMatchObject({
      code: "provider_disposed",
    });
  });

  it("finds issues by logical hit offset, including right-edge caret placement", async () => {
    const fake = createFakeProvider({ respond: responseWithIssue });
    const controller = createController(fake);
    controller.updateDocument(docWith("doc-1", [para("p1", "errado")]));
    await vi.advanceTimersByTimeAsync(250);
    const issue = controller.listIssues()[0]!;

    expect(controller.findIssueAtOffset("p1", 0)?.id).toBe(issue.id);
    expect(controller.findIssueAtOffset("p1", 3)?.id).toBe(issue.id);
    expect(controller.findIssueAtOffset("p1", 6)?.id).toBe(issue.id);
    expect(controller.findIssueAtOffset("p1", 7)).toBeNull();
    expect(controller.findIssueAtOffset("ghost", 3)).toBeNull();
    expect(controller.findIssueAtOffset("p1", -1)).toBeNull();

    controller.ignoreOnce("p1", issue.id);
    expect(controller.findIssueAtOffset("p1", 3)).toBeNull();
    expect(controller.getIssue("p1", issue.id)).toBeNull();
    controller.dispose();
  });

  it("loads bounded lazy suggestions for the exact current issue word", async () => {
    const suggest = vi.fn(async () => ({
      ok: true as const,
      protocol: 1 as const,
      word: "contestaçao",
      language: "pt-BR" as const,
      qualified: true,
      suggestions: ["um", "dois", "três", "quatro", "cinco", "seis", "sete"],
    }));
    const targetedFake = createFakeProvider({
      respond: (request, generation) => {
        const start = request.text.indexOf("contestaçao");
        return responseWithIssue(
          request,
          generation,
          start,
          start + "contestaçao".length,
        );
      },
    });
    targetedFake.provider.suggest = suggest;
    const targeted = createController(targetedFake);
    targeted.updateDocument(
      docWith("doc-1", [para("p1", "O autor apresentou a contestaçao.")]),
    );
    await vi.advanceTimersByTimeAsync(250);
    const issue = targeted.listIssues()[0]!;

    await expect(targeted.suggest("p1", issue.id)).resolves.toEqual([
      "um",
      "dois",
      "três",
      "quatro",
      "cinco",
      "seis",
    ]);
    expect(suggest).toHaveBeenCalledWith(
      { word: "contestaçao", language: "pt-BR", max: 6 },
      {},
    );
    targeted.dispose();
  });

  it("rejects lazy suggestions that arrive after the issue becomes stale", async () => {
    const fake = createFakeProvider({ respond: responseWithIssue });
    let resolveSuggestions!: (value: {
      ok: true;
      protocol: 1;
      word: string;
      language: "pt-BR";
      qualified: boolean;
      suggestions: string[];
    }) => void;
    fake.provider.suggest = async () =>
      new Promise((resolve) => {
        resolveSuggestions = resolve;
      });
    const controller = createController(fake);
    controller.updateDocument(docWith("doc-1", [para("p1", "errado")]));
    await vi.advanceTimersByTimeAsync(250);
    const issue = controller.listIssues()[0]!;
    const pending = controller.suggest("p1", issue.id);

    controller.updateDocument(docWith("doc-1", [para("p1", "outro")]));
    resolveSuggestions({
      ok: true,
      protocol: 1,
      word: "errado",
      language: "pt-BR",
      qualified: true,
      suggestions: ["errada"],
    });
    await expect(pending).rejects.toMatchObject({ code: "stale_issue" });
    controller.dispose();
  });

  it("rejects lazy suggestions when the provider has no suggest operation", async () => {
    const fake = createFakeProvider({ respond: responseWithIssue });
    const controller = createController(fake);
    controller.updateDocument(docWith("doc-1", [para("p1", "errado")]));
    await vi.advanceTimersByTimeAsync(250);
    const issue = controller.listIssues()[0]!;
    await expect(controller.suggest("p1", issue.id)).rejects.toMatchObject({
      code: "unsupported_operation",
    });
    controller.dispose();
  });

  it("orders review issues by document position and summarizes story coverage", () => {
    const fake = createFakeProvider();
    const controller = createController(fake);
    const document = docWith("doc-1", [
      para("p1", "dois erros"),
      para("p2", "terceiro"),
    ]);
    document.sections![0]!.header = [para("h1", "cabeçalho")];
    controller.updateDocument(document);
    const issue = (start: number, end: number) => ({
      start,
      end,
      kind: "spelling" as const,
      language: "pt-BR",
      message: "Erro",
      suggestions: [],
    });
    // Deliberately write p2 before p1 and ranges out of order: Map insertion
    // order must never become F7 order.
    controller.issueStore.setResult("p2", {
      issues: [issue(0, 8)],
      coverage: [],
      status: "ok",
      dictionaryGeneration: 7,
      checkedAt: 1,
    });
    controller.issueStore.setResult("p1", {
      issues: [issue(5, 10), issue(0, 4)],
      coverage: [],
      status: "partial",
      dictionaryGeneration: 7,
      checkedAt: 1,
    });
    controller.issueStore.setResult("h1", {
      issues: [issue(0, 9)],
      coverage: [],
      status: "unavailable",
      dictionaryGeneration: 7,
      checkedAt: 1,
    });
    controller.issueStore.setFailure("p2", "error", "worker_crashed");

    expect(
      controller.listIssuesInDocumentOrder({ story: "main" }).map((entry) => [
        entry.paragraphKey,
        entry.start,
      ]),
    ).toEqual([
      ["p1", 0],
      ["p1", 5],
      ["p2", 0],
    ]);
    expect(
      controller.listIssuesInDocumentOrder({ story: "header" }).map(
        (entry) => entry.paragraphKey,
      ),
    ).toEqual(["h1"]);
    expect(controller.getReviewStatus({ story: "main" })).toEqual({
      paragraphCount: 2,
      issueCount: 3,
      uncheckedCount: 0,
      pendingCount: 0,
      partialCount: 1,
      unavailableCount: 0,
      skippedCount: 0,
      errorCount: 1,
    });
    expect(controller.getReviewStatus({ story: "header" })).toMatchObject({
      paragraphCount: 1,
      issueCount: 1,
      unavailableCount: 1,
    });
    controller.dispose();
  });

  it("dispose aborts in-flight work and ignores late replies", async () => {
    const resolvers: Array<(response: ProofingCheckResponse) => void> = [];
    const fake = createFakeProvider({
      respond: () => new Promise<ProofingCheckResponse>((resolve) => resolvers.push(resolve)),
    });
    const controller = createController(fake);
    controller.updateDocument(docWith("doc-1", [para("p1", "texto")]));
    await vi.advanceTimersByTimeAsync(250);
    expect(controller.inFlightCount).toBe(1);

    controller.dispose();
    expect(controller.inFlightCount).toBe(0);
    expect(controller.queuedCount).toBe(0);
    expect(controller.issueStore.size).toBe(0);

    resolvers[0]?.(okResponse(fake.calls[0]!, 7));
    await vi.advanceTimersByTimeAsync(1000);
    expect(controller.issueStore.size).toBe(0);
    // After dispose the controller is inert.
    controller.updateDocument(docWith("doc-1", [para("p1", "texto")]));
    await vi.advanceTimersByTimeAsync(1000);
    expect(fake.calls).toHaveLength(1);
  });
});
