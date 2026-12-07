import type { ProofingDictionaryManifest } from "./dictionary-manifest.js";

/**
 * Pinned pt-BR dictionary metadata. Bytes stay out of source control: hosts run
 * `npm run proofing:dictionary` and serve the verified files from a cache or
 * their own asset pipeline. The first-party Pages demo is approved to distribute
 * the unmodified pack with its source-form files and notices; see
 * `docs/proofing-dictionary-provenance.md`.
 */
export const PT_BR_DICTIONARY = {
  version: "VERO-3.2-79195b0",
  engine: "craft-proof/ProofLang::Pt",
  aff: {
    file: "pt_BR.aff",
    bytes: 979_792,
    sha256: "21d8ad2a769a60e17e2b5ea4ef11d4d593a58b9e2a82d642ef82d6a4c5523865",
  },
  dic: {
    file: "pt_BR.dic",
    bytes: 4_477_695,
    sha256: "a38bfb26b68ece2834e79fe83e48d5792652970ace12db89d1b9674bf9933183",
  },
  license: {
    spdx: "LGPL-3.0-only AND MPL-2.0",
    redistribution: "approved" as const,
    notice:
      "VERO dictionary from LibreOffice/dictionaries commit 79195b017e6d70151337856c59e7d13d311d6630.",
  },
} as const;

function joinBase(baseUrl: string, file: string): string {
  if (!baseUrl) return file;
  return baseUrl.endsWith("/") ? `${baseUrl}${file}` : `${baseUrl}/${file}`;
}

export interface PtBrDictionaryManifestOptions {
  /**
   * URL/path prefix where the verified files are served. Relative paths are
   * resolved against the host page; GitHub Pages hosts can pass
   * `<base>/proofing/dictionaries/`.
   */
  baseUrl: string;
  /** Override the pack version when a host re-pins the same bytes. */
  version?: string;
}

export function createPtBrDictionaryManifest(
  options: PtBrDictionaryManifestOptions,
): ProofingDictionaryManifest {
  return {
    schemaVersion: 1,
    locales: {
      "pt-BR": {
        bcp47: "pt-BR",
        version: options.version ?? PT_BR_DICTIONARY.version,
        engine: PT_BR_DICTIONARY.engine,
        files: {
          aff: {
            url: joinBase(options.baseUrl, PT_BR_DICTIONARY.aff.file),
            bytes: PT_BR_DICTIONARY.aff.bytes,
            sha256: PT_BR_DICTIONARY.aff.sha256,
          },
          dic: {
            url: joinBase(options.baseUrl, PT_BR_DICTIONARY.dic.file),
            bytes: PT_BR_DICTIONARY.dic.bytes,
            sha256: PT_BR_DICTIONARY.dic.sha256,
          },
        },
        license: {
          spdx: PT_BR_DICTIONARY.license.spdx,
          redistribution: PT_BR_DICTIONARY.license.redistribution,
          notice: PT_BR_DICTIONARY.license.notice,
        },
      },
    },
  };
}
