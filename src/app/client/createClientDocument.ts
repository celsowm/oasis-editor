import type { EditorDocument } from "@/core/model.js";
import { getDocumentParagraphs } from "@/core/model.js";
import type {
  OasisEditorDocumentApi,
  OasisEditorClientHost,
} from "./OasisEditorClientTypes.js";
/**
 * Compare the editable body first. A text edit can then skip serializing the
 * original DOCX package and embedded media. Undo can restore a different
 * object with the same contents, so compare values rather than identities.
 */
function documentFingerprint(
  document: EditorDocument,
): (next: EditorDocument) => boolean {
  const serialize = (value: unknown): string | undefined =>
    JSON.stringify(value, (_key, item) =>
      item instanceof Map ? Array.from(item.entries()) : item,
    );
  try {
    const { sections, ...rest } = document;
    const savedText = getDocumentParagraphs(document).map((paragraph) =>
      paragraph.runs.map((run) => run.text),
    );
    const savedSections = serialize(sections);
    const savedRest = serialize(rest);
    return (next): boolean => {
      try {
        const paragraphs = getDocumentParagraphs(next);
        if (paragraphs.length !== savedText.length) return false;
        for (let i = 0; i < paragraphs.length; i++) {
          const runs = paragraphs[i]!.runs;
          const text = savedText[i]!;
          if (runs.length !== text.length) return false;
          for (let j = 0; j < runs.length; j++) {
            if (runs[j]!.text !== text[j]) return false;
          }
        }
        if (serialize(next.sections) !== savedSections) return false;
        const { sections: _, ...other } = next;
        return serialize(other) === savedRest;
      } catch {
        return false;
      }
    };
  } catch {
    return () => false;
  }
}

interface ClientDocument {
  api: OasisEditorDocumentApi;
  connect(host: OasisEditorClientHost): void;
  onChange(document: EditorDocument): void;
  incrementVersion(): void;
}

export function createClientDocument(
  getHost: () => OasisEditorClientHost | null,
  requireHost: () => OasisEditorClientHost,
  isDisposed: () => boolean,
): ClientDocument {
  let dirty = false;
  /** Fingerprint of the document at the last load/save/mark-clean point. */
  let savedDocumentFingerprint:
    ReturnType<typeof documentFingerprint> | undefined;
  let version = 0;
  let pendingDocument:
    { mode: "set" | "load"; document: EditorDocument } | undefined;

  const markClean = (): void => {
    dirty = false;
    const host = getHost();
    savedDocumentFingerprint = host
      ? documentFingerprint(host.getDocument())
      : undefined;
  };
  const api: OasisEditorDocumentApi = {
    get: (): EditorDocument => {
      const host = getHost();
      if (!host && pendingDocument) return pendingDocument.document;
      return requireHost().getDocument();
    },
    set(document): void {
      if (isDisposed()) return;
      const host = getHost();
      if (!host) {
        pendingDocument = { mode: "set", document };
        dirty = true;
      } else host.setDocument(document);
      version += 1;
    },
    load(document): void {
      if (isDisposed()) return;
      const host = getHost();
      if (!host) {
        pendingDocument = { mode: "load", document };
        dirty = false;
        savedDocumentFingerprint = documentFingerprint(document);
      } else {
        host.setDocument(document);
        markClean();
      }
      version += 1;
    },
    update(updater): void {
      const currentHost = requireHost();
      if (currentHost.applyTransactionalState)
        currentHost.applyTransactionalState((state) => ({
          ...state,
          document: updater(state.document),
        }));
      else currentHost.setDocument(updater(currentHost.getDocument()));
      version += 1;
    },
    reset(): void {
      if (isDisposed()) return;
      if (!getHost()) {
        pendingDocument = undefined;
        dirty = false;
        savedDocumentFingerprint = undefined;
      } else {
        requireHost().resetDocument();
        markClean();
      }
      version += 1;
    },
    async save(): Promise<void> {
      await requireHost().saveDocument();
      markClean();
    },
    isDirty: (): boolean => dirty,
    markClean,
    version: (): number => version,
  };
  return {
    api,
    connect(host): void {
      if (!pendingDocument) return;
      const queued = pendingDocument;
      pendingDocument = undefined;
      host.setDocument(queued.document);
      if (queued.mode === "load") markClean();
    },
    onChange(document): void {
      dirty = !savedDocumentFingerprint?.(document);
    },
    incrementVersion(): void {
      version += 1;
    },
  };
}
