import { createOasisEditor } from "/src/index.ts";
import { createEditorDocument } from "/src/core/editorState.js";

const MISSPELLED = "contestaçao";
const CORRECTED = "contestação";
const INITIAL_TEXT = `O autor apresentou a ${MISSPELLED}.`;
const params = new URLSearchParams(location.search);
const shell = params.get("shell") ?? "document";
const theme = params.get("theme") ?? "light";
const readOnly = params.get("readOnly") === "true";

let generation = 7;
let latestText = INITIAL_TEXT;
const ignoredWords = new Set();
const addedWords = new Set();
const checks = [];
const suggests = [];

function issueFor(text) {
  const start = text.indexOf(MISSPELLED);
  const normalized = MISSPELLED.toLocaleLowerCase("pt-BR");
  if (start < 0 || ignoredWords.has(normalized) || addedWords.has(normalized)) {
    return [];
  }
  return [
    {
      start,
      end: start + MISSPELLED.length,
      kind: "spelling",
      language: "pt-BR",
      message: "Spelling error",
      suggestions: [],
    },
  ];
}

const provider = {
  getGeneration: () => generation,
  async check(request) {
    checks.push({ generation, suggestions: request.suggestions });
    // Give the loading state a predictable window without delaying opening.
    await new Promise((resolve) => setTimeout(resolve, 20));
    return {
      ok: true,
      protocol: 1,
      status: "ok",
      issues: issueFor(request.text),
      coverage: request.spans.map((span) => ({
        start: span.start,
        end: span.end,
        language: span.language,
        spelling: "checked",
        grammar: "skipped",
        qualified: true,
      })),
      dictionaryGeneration: generation,
    };
  },
  async suggest(request, options = {}) {
    suggests.push({ word: request.word, max: request.max });
    await new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, 180);
      options.signal?.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(
          Object.assign(new Error("aborted"), { code: "request_aborted" }),
        );
      });
    });
    return {
      ok: true,
      protocol: 1,
      word: request.word,
      language: "pt-BR",
      qualified: true,
      suggestions: [CORRECTED, "contestacão", "conteste", "quatro", "cinco", "seis", "sete"],
    };
  },
  async ignoreWord(word) {
    ignoredWords.add(word.toLocaleLowerCase("pt-BR"));
    generation += 1;
  },
  async addWord(word) {
    addedWords.add(word.toLocaleLowerCase("pt-BR"));
    generation += 1;
  },
  async removeWord(word) {
    addedWords.delete(word.toLocaleLowerCase("pt-BR"));
    generation += 1;
  },
};

const initialDocument = createEditorDocument([
  {
    id: "p1",
    type: "paragraph",
    runs: [{ id: "r1", kind: "text", text: INITIAL_TEXT }],
  },
]);

window.proofingHarness = {
  checks,
  suggests,
  ignoredWords,
  addedWords,
  get generation() {
    return generation;
  },
  get latestText() {
    return latestText;
  },
};

createOasisEditor(document.getElementById("editor"), {
  ui: {
    shell,
    theme,
    locale: "en",
    showChrome: false,
    viewportHeight: "100vh",
  },
  document: {
    initialDocument,
    persistenceEnabled: false,
    readOnly,
    proofing: {
      enabled: true,
      fallbackLanguage: "pt-BR",
      debounceMs: 0,
      providerFactory: () => provider,
    },
    onStateChange: (state) => {
      const block = state.document.sections[0]?.blocks[0];
      if (block?.type === "paragraph") {
        latestText = block.runs.map((run) => run.text).join("");
      }
    },
  },
});
