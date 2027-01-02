import type { EditorDocument } from "@/core/model.js";
import {
  importDocxToEditorDocument,
  type DocxImportStage,
} from "./importDocxToEditorDocument.js";
import {
  attachCapturedDocxSourcePackage,
  captureDocxSourcePackage,
} from "./opc/sourcePackage.js";
import { prepareDocxForCurrentImporter } from "./opc/legacyCompatibilityPackage.js";

interface ImportDocxInWorkerOptions {
  onProgress?: (stage: DocxImportStage, progress?: number) => void;
  /** Password used to open a password-encrypted DOCX package. */
  password?: string;
}

type WorkerResponse =
  | {
      type: "progress";
      id: number;
      stage: DocxImportStage;
      progress?: number;
    }
  | {
      type: "done";
      id: number;
      document: EditorDocument;
    }
  | {
      type: "error";
      id: number;
      error: string;
    };

let nextRequestId = 1;

function canUseDocxWorker(): boolean {
  return typeof Worker !== "undefined" && typeof URL !== "undefined";
}

export async function importDocxInWorker(
  buffer: ArrayBuffer,
  options: ImportDocxInWorkerOptions = {},
): Promise<EditorDocument> {
  if (!canUseDocxWorker()) {
    const sourcePackage = await captureDocxSourcePackage(buffer);
    const importerBuffer = await prepareDocxForCurrentImporter(
      buffer,
      sourcePackage,
    );
    const document = await importDocxToEditorDocument(importerBuffer, {
      onProgress: options.onProgress,
      password: options.password,
    });
    await attachCapturedDocxSourcePackage(document, sourcePackage);
    return document;
  }

  const requestId = nextRequestId;
  nextRequestId += 1;

  return new Promise((resolve, reject): void => {
    const worker = new Worker(
      new URL("./importDocxWorker.ts", import.meta.url),
      {
        type: "module",
      },
    );

    const cleanup = (): void => {
      worker.removeEventListener("message", handleMessage);
      worker.removeEventListener("error", handleError);
      worker.terminate();
    };

    const handleError = (event: ErrorEvent): void => {
      cleanup();
      reject(
        event.error instanceof Error ? event.error : new Error(event.message),
      );
    };

    const handleMessage = (event: MessageEvent<WorkerResponse>): void => {
      const message = event.data;
      if (!message || message.id !== requestId) {
        return;
      }

      if (message.type === "progress") {
        options.onProgress?.(message.stage, message.progress);
        return;
      }

      cleanup();
      if (message.type === "done") {
        resolve(message.document);
      } else {
        reject(new Error(message.error));
      }
    };

    worker.addEventListener("message", handleMessage);
    worker.addEventListener("error", handleError);
    worker.postMessage(
      {
        type: "import-docx",
        id: requestId,
        buffer,
        password: options.password,
      },
      [buffer],
    );
  });
}
