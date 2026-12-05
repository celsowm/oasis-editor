import { createPtBrDictionaryManifest } from "./dictionary-preset.js";
import type { ProofingDictionaryManifest } from "./dictionary-manifest.js";
import { ProofingOperationError } from "./errors.js";
import { ProofingProvider, type ProofingProviderOptions } from "./provider.js";
import { createModuleProofingWorker } from "./worker-factory.js";
import type {
  ProofingWorkerBootConfig,
  ProofingWorkerFactory,
} from "./worker-protocol.js";

export interface CreateProofingProviderOptions extends Omit<
  ProofingProviderOptions,
  "workerFactory" | "boot" | "manifest"
> {
  /** Asset URLs for the worker-owned WASM module. */
  boot: ProofingWorkerBootConfig;
  /** Defaults to the Vite-compatible module worker. */
  workerFactory?: ProofingWorkerFactory;
  /** Explicit manifest; wins over `dictionaryBaseUrl`. */
  manifest?: ProofingDictionaryManifest;
  /** Convenience: build the pinned pt-BR manifest from this asset prefix. */
  dictionaryBaseUrl?: string;
}

/**
 * One-call provider setup for first-party and Pages hosts.
 *
 * Still lazy: the worker and IndexedDB are untouched until the first action.
 * A host with its own manifest, asset pipeline or UMD worker URL can pass
 * `manifest` and `workerFactory` explicitly.
 */
export function createProofingProvider(
  options: CreateProofingProviderOptions,
): ProofingProvider {
  const manifest =
    options.manifest ??
    (options.dictionaryBaseUrl
      ? createPtBrDictionaryManifest({ baseUrl: options.dictionaryBaseUrl })
      : undefined);
  if (!manifest) {
    throw new ProofingOperationError(
      "dictionary_not_configured",
      "createProofingProvider needs a manifest or dictionaryBaseUrl",
    );
  }
  return new ProofingProvider({
    ...options,
    manifest,
    workerFactory: options.workerFactory ?? createModuleProofingWorker,
  });
}
