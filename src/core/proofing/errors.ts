import type { ProofingErrorCode, ProofingErrorInfo } from "./contracts.js";

/**
 * Error type for provider, worker and dictionary-manager failures. The code is
 * stable and machine-readable; `retryable` tells the controller whether a later
 * `ensure`/call may succeed without user action.
 */
export class ProofingOperationError extends Error {
  readonly code: ProofingErrorCode;
  readonly retryable: boolean;

  constructor(
    code: ProofingErrorCode,
    message: string,
    options: { retryable?: boolean; cause?: unknown } = {},
  ) {
    super(
      message,
      options.cause === undefined ? undefined : { cause: options.cause },
    );
    this.name = "ProofingOperationError";
    this.code = code;
    this.retryable = options.retryable ?? false;
  }

  toInfo(): ProofingErrorInfo {
    return { code: this.code, message: this.message };
  }
}

export function isProofingOperationError(
  value: unknown,
): value is ProofingOperationError {
  return value instanceof ProofingOperationError;
}

export function proofingErrorInfo(error: unknown): ProofingErrorInfo {
  if (error instanceof ProofingOperationError) return error.toInfo();
  if (error instanceof Error) {
    return { code: "invalid_request", message: error.message };
  }
  return { code: "invalid_request", message: String(error) };
}
