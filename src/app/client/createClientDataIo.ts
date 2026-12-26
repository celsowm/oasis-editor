import type {
  OasisEditorDataIoApi,
  OasisEditorDocumentApi,
  OasisEditorClientHost,
} from "./OasisEditorClientTypes.js";
import type { OasisResult } from "./publicDocumentApi.js";
import { importHtmlToEditorDocument } from "@/import/html/importHtmlToEditorDocument.js";
import { exportEditorDocumentToHtml } from "@/export/html/exportEditorDocumentToHtml.js";

export function createClientDataIo(
  requireHost: () => OasisEditorClientHost,
  document: OasisEditorDocumentApi,
  incrementVersion: () => void,
): { io: OasisEditorDataIoApi; importHtml: (html: string) => void } {
  const importHtml = (html: string): void => {
    const parsed = importHtmlToEditorDocument(html);
    requireHost().setDocument(parsed);
    incrementVersion();
    document.markClean();
  };
  const io: OasisEditorDataIoApi = {
    async import(request): Promise<OasisResult<{ format: "docx" | "html" }>> {
      if (request.signal?.aborted)
        return {
          ok: false,
          error: { code: "ABORTED", message: "Import aborted" },
        };
      try {
        if (request.format === "html") {
          const html =
            typeof request.data === "string"
              ? request.data
              : request.data instanceof Blob
                ? await request.data.text()
                : new TextDecoder("utf-8", { fatal: true }).decode(
                    request.data,
                  );
          if (request.signal?.aborted)
            return {
              ok: false,
              error: { code: "ABORTED", message: "Import aborted" },
            };
          importHtml(html);
          request.onProgress?.({ phase: "done", progress: 100 });
          return {
            ok: true,
            value: { format: "html" },
            version: document.version(),
            warnings: [],
          };
        }
        const data =
          request.data instanceof Blob
            ? request.data
            : new Blob([
                request.data instanceof Uint8Array
                  ? Uint8Array.from(request.data).buffer
                  : request.data,
              ]);
        const file = new File([data], request.filename ?? "document.docx", {
          type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        });
        await requireHost().importDocx(file);
        incrementVersion();
        request.onProgress?.({ phase: "done", progress: 100 });
        return {
          ok: true,
          value: { format: "docx" },
          version: document.version(),
          warnings: [],
        };
      } catch (error) {
        return {
          ok: false,
          error: {
            code: "IMPORT_FAILED",
            message: error instanceof Error ? error.message : "Import failed",
          },
        };
      }
    },
    async export(request): Promise<
      OasisResult<{
        format: "docx" | "pdf" | "html";
        blob: Blob;
        arrayBuffer: () => Promise<ArrayBuffer>;
      }>
    > {
      try {
        const value =
          request.format === "html"
            ? new Blob(
                [
                  exportEditorDocumentToHtml(requireHost().getDocument(), {
                    fullDocument: request.fullDocument,
                  }),
                ],
                { type: "text/html;charset=utf-8" },
              )
            : request.format === "docx"
              ? await requireHost().exportDocxBlob()
              : await requireHost().exportPdfBlob();
        return {
          ok: true,
          value: {
            format: request.format,
            blob: value,
            arrayBuffer: () => value.arrayBuffer(),
          },
          version: document.version(),
          warnings: [],
        };
      } catch (error) {
        return {
          ok: false,
          error: {
            code: "EXPORT_FAILED",
            message: error instanceof Error ? error.message : "Export failed",
          },
        };
      }
    },
  };
  return { io, importHtml };
}
