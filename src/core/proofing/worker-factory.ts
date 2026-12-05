import { ProofingOperationError } from "./errors.js";
import type {
  ProofingWorkerFactory,
  ProofingWorkerLike,
} from "./worker-protocol.js";

/**
 * Default Vite-compatible module worker factory.
 *
 * The `new URL(..., import.meta.url)` form lets Vite (and other ESM bundlers)
 * emit and rewrite the worker chunk, including under a Pages subpath. UMD or
 * self-hosted hosts that cannot resolve `import.meta.url` must pass their own
 * `workerFactory`; see `docs/proofing-adr.md`.
 */
export function createModuleProofingWorker(): ProofingWorkerLike {
  if (typeof Worker === "undefined" || typeof URL === "undefined") {
    throw new ProofingOperationError(
      "worker_crashed",
      "module workers are not available in this environment",
    );
  }
  return new Worker(new URL("./proofing-worker.ts", import.meta.url), {
    type: "module",
    name: "oasis-proofing",
  }) as unknown as ProofingWorkerLike;
}

/**
 * Explicit URL variant for hosts that already have a worker URL, for example a
 * UMD consumer serving `oasis-proofing-worker.js` from the same directory.
 */
export function createUrlProofingWorker(
  workerUrl: string | URL,
): ProofingWorkerFactory {
  return () => {
    if (typeof Worker === "undefined") {
      throw new ProofingOperationError(
        "worker_crashed",
        "module workers are not available in this environment",
      );
    }
    return new Worker(workerUrl, {
      type: "module",
      name: "oasis-proofing",
    }) as unknown as ProofingWorkerLike;
  };
}
