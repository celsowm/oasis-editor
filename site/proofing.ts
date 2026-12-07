import type { EditorProofingConfig } from "../src/app/controllers/useEditorProofing.js";

/**
 * First-party demo opt-in. The npm/library default remains disabled; the Pages
 * deployment explicitly builds and serves these assets below its own base URL.
 * Absolute URLs are required because the worker resolves its WASM imports
 * relative to its emitted chunk, not relative to the host page.
 */
export function createSiteProofingConfig(
  language: "pt" | "en",
): EditorProofingConfig {
  const assetRoot = new URL("proofing/", document.baseURI);
  return {
    enabled: true,
    fallbackLanguage: language === "pt" ? "pt-BR" : "en-US",
    dictionaryBaseUrl: new URL("dictionaries/pt-BR/", assetRoot).href,
    wasmModuleUrl: new URL("oasis_proofing_wasm.js", assetRoot).href,
    wasmBinaryUrl: new URL("oasis_proofing_wasm_bg.wasm", assetRoot).href,
  };
}
