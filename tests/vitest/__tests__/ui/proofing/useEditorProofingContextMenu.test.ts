import { describe, expect, it, vi } from "vitest";
import { createEditorProofingContextMenu } from "@/app/controllers/useEditorProofingContextMenu.js";
import {
  createEditorDocument,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import {
  getParagraphs,
  getParagraphText,
  paragraphOffsetToPosition,
  type EditorParagraphNode,
  type EditorState,
} from "@/core/model.js";
import {
  ProofingController,
  type ProofingControllerProvider,
  type ProofingIssue,
} from "@/core/proofing/index.js";
import type { SurfaceHit } from "@/ui/canvas/CanvasHitTestService.js";
import type { TranslateFn } from "@/i18n/index.js";
import type { EditorLogger } from "@/utils/logger.js";

const MISSPELLED = "contestaçao";
const TEXT = `O autor apresentou a ${MISSPELLED}.`;

function paragraph(text = TEXT): EditorParagraphNode {
  return { id: "p1", type: "paragraph", runs: [{ id: "r1", kind: "text", text }] };
}

function stateWith(text = TEXT): EditorState {
  return createEditorStateFromDocument(createEditorDocument([paragraph(text)]));
}

function issue(overrides: Partial<ProofingIssue> = {}): ProofingIssue {
  const start = TEXT.indexOf(MISSPELLED);
  return {
    start,
    end: start + MISSPELLED.length,
    kind: "spelling",
    language: "pt-BR",
    message: "Erro ortográfico",
    suggestions: ["contestação"],
    ...overrides,
  };
}

function hit(offset: number): SurfaceHit {
  return {
    paragraphId: "p1",
    paragraphOffset: offset,
    resolvedFromParagraph: true,
    insideTextLine: true,
  } as SurfaceHit;
}

function setup(options: {
  issue?: ProofingIssue;
  readOnly?: boolean;
  suggest?: ProofingControllerProvider["suggest"];
} = {}) {
  const currentIssue = options.issue ?? issue();
  const provider: ProofingControllerProvider = {
    getGeneration: () => 7,
    check: vi.fn(),
    suggest: options.suggest ?? (async () => ({
      ok: true,
      protocol: 1,
      word: MISSPELLED,
      language: "pt-BR" as const,
      qualified: true,
      suggestions: ["contestação"],
    })),
    ignoreWord: vi.fn(async () => undefined),
    addWord: vi.fn(async () => undefined),
  };
  const controller = new ProofingController({
    provider,
    fallbackLanguage: "pt-BR",
    debounceMs: 100_000,
  });
  let currentState = stateWith();
  controller.updateDocument(currentState.document);
  controller.issueStore.setResult("p1", {
    issues: [currentIssue],
    coverage: [],
    status: "ok",
    dictionaryGeneration: 7,
    checkedAt: 1,
  });
  const focusInput = vi.fn();
  const logger = {
    debug: vi.fn(),
    warn: vi.fn(),
  } as unknown as EditorLogger;
  const appliedMergeKeys: unknown[] = [];
  const t: TranslateFn = ((key: string) => key) as TranslateFn;
  const menu = createEditorProofingContextMenu({
    state: () => currentState,
    isReadOnly: () => options.readOnly === true,
    t,
    logger,
    proofing: { getController: () => controller },
    applyTransactionalState: (producer, transactionOptions) => {
      appliedMergeKeys.push(transactionOptions?.mergeKey);
      currentState = producer(currentState);
    },
    focusInput,
  });
  return {
    menu,
    controller,
    provider,
    logger,
    focusInput,
    appliedMergeKeys,
    getState: () => currentState,
    setState: (next: EditorState) => {
      currentState = next;
    },
  };
}

describe("createEditorProofingContextMenu", () => {
  it("targets the pointer hit rather than the caret and preserves immediate suggestions", () => {
    const { menu, controller } = setup();
    const target = issue();
    // The caret remains at the paragraph start; the pointer is on the word.
    menu.openAtHit(hit(target.start + 2));
    const items = menu.buildItems();
    expect(items[0]).toMatchObject({
      label: "contestação",
      testId: "editor-context-menu-proofing-suggestion-0",
    });
    expect(items.map((item) => item.id)).toEqual(
      expect.arrayContaining([
        "proofing-ignore-once",
        "proofing-ignore-all",
        "proofing-add-to-dictionary",
        "sep-proofing-ordinary",
      ]),
    );
    menu.close();
    expect(menu.buildItems()).toEqual([]);
    controller.dispose();
  });

  it("returns no proofing items for an ordinary miss or non-text fallback hit", () => {
    const { menu, controller } = setup();
    menu.openAtHit(hit(TEXT.length));
    expect(menu.buildItems()).toEqual([]);
    menu.openAtHit({ ...hit(issue().start), insideTextLine: false });
    expect(menu.buildItems()).toEqual([]);
    menu.openAtHit(null);
    expect(menu.buildItems()).toEqual([]);
    controller.dispose();
  });

  it("applies a suggestion as one proofing transaction and restores focus", () => {
    const { menu, controller, focusInput, appliedMergeKeys, getState } = setup();
    menu.openAtHit(hit(issue().start + 1));
    const suggestion = menu.buildItems()[0]!;
    suggestion.onSelect?.();

    expect(getParagraphText(getParagraphs(getState())[0]!)).toContain(
      "contestação",
    );
    expect(appliedMergeKeys).toEqual(["proofingCorrection"]);
    expect(focusInput).toHaveBeenCalledTimes(1);
    controller.dispose();
  });

  it("refuses to apply a captured suggestion after the paragraph changes", () => {
    const { menu, controller, logger, getState, setState } = setup();
    menu.openAtHit(hit(issue().start + 1));
    const suggestion = menu.buildItems()[0]!;
    setState(stateWith("Texto completamente diferente."));

    suggestion.onSelect?.();
    expect(getParagraphText(getParagraphs(getState())[0]!)).toBe(
      "Texto completamente diferente.",
    );
    expect(logger.warn).toHaveBeenCalledWith(
      "proofing:context-menu:correction-refused",
      { code: "stale_text" },
    );
    controller.dispose();
  });

  it("aborts and discards pending suggestions when the menu closes", async () => {
    let resolveSuggest!: (value: {
      ok: true;
      protocol: 1;
      word: string;
      language: "pt-BR";
      qualified: boolean;
      suggestions: string[];
    }) => void;
    let signal: AbortSignal | undefined;
    const { menu, controller } = setup({
      issue: issue({ suggestions: [] }),
      suggest: async (_request, options) => {
        signal = options?.signal ?? undefined;
        return new Promise((resolve) => {
          resolveSuggest = resolve;
        });
      },
    });
    menu.openAtHit(hit(issue().start + 1));
    expect(menu.buildItems()[0]?.id).toBe("proofing-suggestions-loading");

    menu.close();
    expect(signal?.aborted).toBe(true);
    resolveSuggest({
      ok: true,
      protocol: 1,
      word: MISSPELLED,
      language: "pt-BR",
      qualified: true,
      suggestions: ["tarde demais"],
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(menu.buildItems()).toEqual([]);
    controller.dispose();
  });

  it("updates an open menu with lazy suggestions bounded by the controller", async () => {
    const { menu, controller } = setup({
      issue: issue({ suggestions: [] }),
      suggest: async () => ({
        ok: true,
        protocol: 1,
        word: MISSPELLED,
        language: "pt-BR",
        qualified: true,
        suggestions: ["contestação", "contestacão"],
      }),
    });
    menu.openAtHit(hit(issue().start + 1));
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(menu.buildItems().slice(0, 2).map((item) => item.label)).toEqual([
      "contestação",
      "contestacão",
    ]);
    controller.dispose();
  });

  it("runs Ignore Once and exact-word Ignore All/Add to Dictionary actions", async () => {
    const { menu, controller, provider, focusInput } = setup();
    menu.openAtHit(hit(issue().start + 1));
    menu
      .buildItems()
      .find((item) => item.id === "proofing-ignore-all")
      ?.onSelect?.();
    await Promise.resolve();
    expect(provider.ignoreWord).toHaveBeenCalledWith(MISSPELLED);

    menu.openAtHit(hit(issue().start + 1));
    menu
      .buildItems()
      .find((item) => item.id === "proofing-add-to-dictionary")
      ?.onSelect?.();
    await Promise.resolve();
    expect(provider.addWord).toHaveBeenCalledWith(MISSPELLED);

    menu.openAtHit(hit(issue().start + 1));
    menu
      .buildItems()
      .find((item) => item.id === "proofing-ignore-once")
      ?.onSelect?.();
    expect(controller.findIssueAtOffset("p1", issue().start + 1)).toBeNull();
    expect(focusInput).toHaveBeenCalledTimes(3);
    controller.dispose();
  });

  it("keeps corrections read-only while transient ignore actions remain available", () => {
    const { menu, controller } = setup({ readOnly: true });
    menu.openAtHit(hit(issue().start + 1));
    const items = menu.buildItems();
    expect(items[0]?.disabled).toBe(true);
    expect(
      items.find((item) => item.id === "proofing-ignore-once")?.disabled,
    ).not.toBe(true);
    controller.dispose();
  });

  it("targets Shift+F10 at the logical caret, including the word's right edge", () => {
    const { menu, controller } = setup();
    const paragraphNode = paragraph();
    const position = paragraphOffsetToPosition(paragraphNode, issue().end);
    const base = stateWith();
    const state = {
      ...base,
      selection: { anchor: position, focus: position },
    };
    const caretMenu = createEditorProofingContextMenu({
      state: () => state,
      isReadOnly: () => false,
      t: ((key: string) => key) as TranslateFn,
      logger: { debug: vi.fn(), warn: vi.fn() } as unknown as EditorLogger,
      proofing: { getController: () => controller },
      applyTransactionalState: vi.fn(),
      focusInput: vi.fn(),
    });
    caretMenu.openAtSelection();
    expect(caretMenu.buildItems()[0]?.label).toBe("contestação");
    controller.dispose();
  });

  it("shows grammar explanations without spelling dictionary actions", () => {
    const { menu, controller } = setup({
      issue: issue({
        kind: "grammar",
        message: "Revise a concordância",
        suggestions: [],
      }),
    });
    menu.openAtHit(hit(issue().start + 1));
    const items = menu.buildItems();
    expect(items.map((item) => item.label)).toContain("Revise a concordância");
    expect(items.some((item) => item.id === "proofing-ignore-all")).toBe(false);
    expect(items.some((item) => item.id === "proofing-add-to-dictionary")).toBe(
      false,
    );
    expect(items.some((item) => item.id === "proofing-ignore-once")).toBe(true);
    controller.dispose();
  });
});
