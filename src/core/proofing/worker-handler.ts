import type { ProofingSuggestRequest } from "./contracts.js";
import { canonicalizeLocaleTag } from "./locale.js";
import { validateCheckRequest } from "./request.js";
import {
  isProofingWorkerRequest,
  workerFailure,
  workerSuccess,
  type ProofingWorkerResponse,
} from "./worker-protocol.js";

/** Wasm-bindgen exports needed by the worker. All return raw JSON strings. */
export interface ProofingWasmEngine {
  engine_info(): string;
  check_paragraph(requestJson: string): string;
  suggest(requestJson: string): string;
  dictionary_status(requestJson: string): string;
  load_dictionary(
    locale: string,
    affBytes: Uint8Array,
    dicBytes: Uint8Array,
  ): string;
  add_word(word: string): string;
  remove_word(word: string): string;
  ignore_word(word: string): string;
  reset_session(): string;
}

function failureFromUnknown(
  id: number,
  error: unknown,
): ProofingWorkerResponse {
  return workerFailure(
    id,
    "worker_crashed",
    error instanceof Error ? error.message : String(error),
  );
}

function isArrayBuffer(value: unknown): value is ArrayBuffer {
  return (
    value instanceof ArrayBuffer ||
    Object.prototype.toString.call(value) === "[object ArrayBuffer]"
  );
}

function validWord(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * Dispatch one already-decoded worker message to the WASM engine.
 *
 * The handler validates the message shape again even though the provider
 * validates first: a compromised or stale main thread must not be able to feed
 * arbitrary structures into the engine. It never lets an exception escape.
 */
export function handleEngineRequest(
  engine: ProofingWasmEngine,
  message: unknown,
): ProofingWorkerResponse | null {
  if (!isProofingWorkerRequest(message)) return null;
  const { id } = message;
  try {
    switch (message.type) {
      case "check": {
        const validated = validateCheckRequest(message.request);
        if (!validated.ok) {
          return workerFailure(
            id,
            validated.error.code,
            validated.error.message,
          );
        }
        return workerSuccess(
          id,
          engine.check_paragraph(JSON.stringify(validated.value)),
        );
      }
      case "suggest": {
        const request = message.request as ProofingSuggestRequest;
        if (!request || !validWord(request.word)) {
          return workerFailure(id, "invalid_word", "empty word");
        }
        const language = canonicalizeLocaleTag(request.language ?? "");
        if (!language) {
          return workerFailure(
            id,
            "invalid_language",
            "suggest needs a canonical language",
          );
        }
        const normalized: ProofingSuggestRequest = {
          word: request.word.trim(),
          language,
          ...(request.max === undefined ? {} : { max: request.max }),
        };
        return workerSuccess(id, engine.suggest(JSON.stringify(normalized)));
      }
      case "dictionary-status": {
        const locale = canonicalizeLocaleTag(message.locale);
        if (!locale) {
          return workerFailure(
            id,
            "invalid_language",
            `${message.locale} is not a valid locale tag`,
          );
        }
        return workerSuccess(
          id,
          engine.dictionary_status(JSON.stringify({ locale })),
        );
      }
      case "load-dictionary": {
        const locale = canonicalizeLocaleTag(message.locale);
        if (!locale) {
          return workerFailure(
            id,
            "invalid_language",
            `${message.locale} is not a valid locale tag`,
          );
        }
        if (!isArrayBuffer(message.aff) || !isArrayBuffer(message.dic)) {
          return workerFailure(
            id,
            "invalid_dictionary",
            "dictionary payloads must be ArrayBuffers",
          );
        }
        if (message.aff.byteLength === 0 || message.dic.byteLength === 0) {
          return workerFailure(
            id,
            "invalid_dictionary",
            "dictionary payloads must not be empty",
          );
        }
        return workerSuccess(
          id,
          engine.load_dictionary(
            locale,
            new Uint8Array(message.aff),
            new Uint8Array(message.dic),
          ),
        );
      }
      case "add-word":
      case "remove-word":
      case "ignore-word": {
        if (!validWord(message.word)) {
          return workerFailure(id, "invalid_word", "empty word");
        }
        const call =
          message.type === "add-word"
            ? engine.add_word
            : message.type === "remove-word"
              ? engine.remove_word
              : engine.ignore_word;
        return workerSuccess(id, call.call(engine, message.word.trim()));
      }
      case "reset-session":
        return workerSuccess(id, engine.reset_session());
      case "boot":
      case "dispose":
        return workerFailure(
          id,
          "invalid_request",
          `${message.type} is owned by the worker entry point`,
        );
      default:
        return workerFailure(
          id,
          "invalid_request",
          "unknown worker message type",
        );
    }
  } catch (error) {
    return failureFromUnknown(id, error);
  }
}
