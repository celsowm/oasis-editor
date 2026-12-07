import { createOasisEditor } from "/src/index.ts";
import { createEditorDocument } from "/src/core/editorState.js";

const INITIAL_TEXTS = [
  "O autor apresentou a contestaçao.",
  "A saude é um direito.",
];
const CORRECTIONS = { "contestaçao": "contestação", "saude": "saúde" };
const params = new URLSearchParams(location.search);
const shell = params.get("shell") ?? "document";
const theme = params.get("theme") ?? "light";
const readOnly = params.get("readOnly") === "true";
const unavailable = params.get("unavailable") === "true";
let generation = 7;
let latestTexts = [...INITIAL_TEXTS];
let languageTags = [];
let noProofValues = [];

function issueFor(request) {
  if (unavailable || request.spans.length === 0) return [];
  const checkedText = request.spans
    .filter((span) => !span.skip)
    .map((span) => request.text.slice(span.start, span.end))
    .join("");
  const word = Object.keys(CORRECTIONS).find((candidate) =>
    checkedText.includes(candidate),
  );
  if (!word) return [];
  const start = request.text.indexOf(word);
  return [{
    start,
    end: start + word.length,
    kind: "spelling",
    language: "pt-BR",
    message: "Spelling error",
    suggestions: [],
  }];
}

const provider = {
  getGeneration: () => generation,
  async check(request) {
    await new Promise((resolve) => setTimeout(resolve, 10));
    return {
      ok: true,
      protocol: 1,
      status: unavailable ? "unavailable" : "ok",
      issues: issueFor(request),
      coverage: unavailable ? [] : request.spans.map((span) => ({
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
  async suggest(request) {
    await new Promise((resolve) => setTimeout(resolve, 20));
    return {
      ok: true,
      protocol: 1,
      word: request.word,
      language: "pt-BR",
      qualified: true,
      suggestions: [CORRECTIONS[request.word] ?? request.word],
    };
  },
  async ignoreWord() { generation += 1; },
  async addWord() { generation += 1; },
  async removeWord() { generation += 1; },
};

const initialDocument = createEditorDocument(
  INITIAL_TEXTS.map((text, index) => ({
    id: `p${index + 1}`,
    type: "paragraph",
    runs: [{
      id: `r${index + 1}`,
      kind: "text",
      text,
      styles: {
        language: { value: "pt-BR", eastAsia: "ja-JP", bidi: "ar-SA" },
      },
    }],
  })),
);

const client = createOasisEditor(document.getElementById("editor"), {
  ui: {
    shell,
    theme,
    locale: "en",
    showChrome: true,
    showMenubar: true,
    showToolbar: true,
    toolbarView: "ribbon",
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
      latestTexts = state.document.sections[0].blocks.map((block) =>
        block.type === "paragraph" ? block.runs.map((run) => run.text).join("") : "",
      );
      languageTags = state.document.sections[0].blocks.flatMap((block) =>
        block.type === "paragraph" ? block.runs.map((run) => run.styles?.language ?? null) : [],
      );
      noProofValues = state.document.sections[0].blocks.flatMap((block) =>
        block.type === "paragraph" ? block.runs.map((run) => run.styles?.noProof ?? null) : [],
      );
    },
  },
});

window.reviewHarness = {
  client,
  get latestTexts() { return latestTexts; },
  get languageTags() { return languageTags; },
  get noProofValues() { return noProofValues; },
};
