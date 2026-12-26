import type { EditorSelection, EditorState } from "@/core/model.js";
import type { Editor } from "@/core/Editor.js";
import {
  applyDocumentOperations,
  queryDocument,
  type ApplyEditRequest,
  type ApplyEditValue,
  type DocumentRange,
  type DocumentSelector,
  type OasisResult,
  type SemanticDocumentSnapshot,
} from "./publicDocumentApi.js";
import type { ToolbarRegistry } from "@/ui/components/Toolbar/registry/ToolbarRegistry.js";
import type { MenuRegistry } from "@/ui/components/Menubar/menuRegistry.js";
import { exportEditorDocumentToHtml } from "@/export/html/exportEditorDocumentToHtml.js";

import { createClientCommands } from "./createClientCommands.js";
import { createClientDocument } from "./createClientDocument.js";
import { createClientDataIo } from "./createClientDataIo.js";
import type {
  OasisEditorClientController,
  OasisEditorClientHost,
  OasisEditorUiState,
  OasisEditorClientEvent,
  OasisEditorClientEvents,
  OasisEditorClientEventHandler,
  OasisEditorSelectionApi,
  OasisEditorFocusApi,
} from "./OasisEditorClientTypes.js";

export type * from "./OasisEditorClientTypes.js";

/**
 * Creates a new editor client controller. The client is a lightweight broker
 * that connects the public API surface to the host runtime once mounted.
 *
 * @returns A new {@link OasisEditorClientController} instance.
 */
export function createOasisEditorClient(): OasisEditorClientController {
  let host: OasisEditorClientHost | null = null;
  let resolveReady!: (editor: Editor) => void;
  let rejectReady!: (error: unknown) => void;
  const listeners = new Map<
    OasisEditorClientEvent,
    Set<OasisEditorClientEventHandler<OasisEditorClientEvent>>
  >();
  let disposed = false;
  let disposeHost: (() => void | Promise<void>) | undefined;
  const idempotent = new Map<string, OasisResult<ApplyEditValue>>();
  let pendingUiPatch: OasisEditorUiState = {};
  let pendingZoom: number | undefined;
  let pendingZoomDelta = 0;
  let pendingFocus: "focus" | "blur" | undefined;

  const mergeUiPatch = (patch: OasisEditorUiState): OasisEditorUiState => {
    pendingUiPatch = {
      ...pendingUiPatch,
      ...patch,
      ...(patch.toolbar || pendingUiPatch.toolbar
        ? { toolbar: { ...pendingUiPatch.toolbar, ...patch.toolbar } }
        : {}),
    };
    return { ...pendingUiPatch };
  };

  const applyUiPatch = (
    patch: OasisEditorUiState,
    emitChange = false,
  ): OasisEditorUiState => {
    const merged = mergeUiPatch(patch);
    if (disposed) return merged;
    if (!host) {
      if (emitChange) emit("uiChange", merged);
      return merged;
    }
    const next = host.updateUiState?.(patch) ?? merged;
    if (emitChange) emit("uiChange", next);
    return next;
  };

  const ready = new Promise<Editor>((resolve, reject): void => {
    resolveReady = resolve;
    rejectReady = reject;
  });

  const emit = <TEvent extends OasisEditorClientEvent>(
    event: TEvent,
    payload: OasisEditorClientEvents[TEvent],
  ): void => {
    if (event === "change") {
      const nextDocument = (payload as OasisEditorClientEvents["change"])
        .document;
      documents.onChange(nextDocument);
    }
    const handlers = listeners.get(event);
    if (!handlers) return;
    for (const handler of [...handlers]) {
      handler(payload);
    }
  };

  const addListener = <TEvent extends OasisEditorClientEvent>(
    event: TEvent,
    callback: OasisEditorClientEventHandler<TEvent>,
  ) => {
    const handlers = listeners.get(event) ?? new Set();
    handlers.add(
      callback as OasisEditorClientEventHandler<OasisEditorClientEvent>,
    );
    listeners.set(event, handlers);
    return (): void => {
      handlers.delete(
        callback as OasisEditorClientEventHandler<OasisEditorClientEvent>,
      );
      if (handlers.size === 0) listeners.delete(event);
    };
  };

  const getRuntimeEditor = (): Editor | null =>
    host?.getRuntimeEditor() ?? null;
  const requireHost = (): OasisEditorClientHost => {
    if (!host) throw new Error("Oasis editor client is not mounted.");
    return host;
  };

  const commands = createClientCommands(getRuntimeEditor);
  const documents = createClientDocument(
    () => host,
    requireHost,
    () => disposed,
  );
  const document = documents.api;
  const { io, importHtml } = createClientDataIo(
    requireHost,
    document,
    documents.incrementVersion,
  );
  const selection: OasisEditorSelectionApi = {
    get: (): EditorSelection => requireHost().getSelection(),
    set: (selection): void => requireHost().setSelection(selection),
  };
  const focus: OasisEditorFocusApi = {
    focus: (): void => {
      if (disposed) return;
      if (!host) pendingFocus = "focus";
      else host.focus();
    },
    blur: (): void => {
      if (disposed) return;
      if (!host) pendingFocus = "blur";
      else host.blur();
    },
  };
  return {
    ready,
    commands,
    connectHost(nextHost): void {
      host = nextHost;
      if (Object.keys(pendingUiPatch).length > 0) {
        nextHost.updateUiState?.(pendingUiPatch);
      }
      if (pendingZoom !== undefined) {
        nextHost.setZoom?.(pendingZoom);
        pendingZoom = undefined;
      }
      if (pendingZoomDelta !== 0) {
        nextHost.adjustZoom?.(pendingZoomDelta);
        pendingZoomDelta = 0;
      }
      documents.connect(nextHost);
      if (pendingFocus) {
        const focusAction = pendingFocus;
        pendingFocus = undefined;
        if (focusAction === "focus") nextHost.focus();
        else nextHost.blur();
      }
    },
    setDispose(dispose): void {
      disposeHost = dispose;
    },
    resolveReady(editor): void {
      document.markClean();
      resolveReady(editor);
      emit("ready", editor);
    },
    rejectReady(error): void {
      rejectReady(error);
      emit("error", error);
    },
    emit,
    dispose(): void | Promise<void> {
      if (disposed) return;
      disposed = true;
      host = null;
      return disposeHost?.();
    },
    getState(): EditorState {
      return requireHost().getState();
    },

    getDocument: document.get,
    setDocument: document.set,
    loadDocument: document.load,
    updateDocument: document.update,
    resetDocument: document.reset,
    save: document.save,
    isDirty: document.isDirty,
    markClean: document.markClean,
    getSelection: selection.get,
    setSelection: selection.set,
    focusEditor: focus.focus,
    blurEditor: focus.blur,
    document,
    selection,
    focus,
    history: {
      undo: (): unknown => commands.execute("undo"),
      redo: (): unknown => commands.execute("redo"),
      canUndo: (): boolean => commands.canExecute("undo"),
      canRedo: (): boolean => commands.canExecute("redo"),
      clear: (): void => requireHost().clearHistory(),
    },
    import: {
      docx: (file): Promise<void> => requireHost().importDocx(file),
      html: async (html): Promise<void> => importHtml(html),
    },
    export: {
      docx: (): Promise<unknown> => requireHost().exportDocx(),
      pdf: (): Promise<unknown> => requireHost().exportPdf(),
      html: async (options): Promise<string> =>
        exportEditorDocumentToHtml(requireHost().getDocument(), options),
    },
    query: {
      snapshot: (): SemanticDocumentSnapshot =>
        queryDocument(requireHost().getDocument()).snapshot(),
      getText: (target?: DocumentSelector | DocumentRange): string =>
        queryDocument(requireHost().getDocument()).getText(target),
      getNode: (selector: DocumentSelector) =>
        queryDocument(requireHost().getDocument()).getNode(selector),
      find: (text: string) =>
        queryDocument(requireHost().getDocument()).find(text),
      outline: () => queryDocument(requireHost().getDocument()).outline(),
    },
    edit: {
      async apply(
        request: ApplyEditRequest,
      ): Promise<OasisResult<ApplyEditValue>> {
        if (
          request.expectedVersion !== undefined &&
          request.expectedVersion !== document.version()
        ) {
          return {
            ok: false,
            error: {
              code: "DOCUMENT_VERSION_CONFLICT",
              message: "Document version does not match expectedVersion",
              expectedVersion: request.expectedVersion,
              actualVersion: document.version(),
            },
          };
        }
        if (request.idempotencyKey && idempotent.has(request.idempotencyKey))
          return idempotent.get(request.idempotencyKey)!;
        const host = requireHost();
        try {
          const applied = applyDocumentOperations(
            host.getDocument(),
            request.operations,
          );
          if (host.applyTransactionalState)
            host.applyTransactionalState((state) => ({
              ...state,
              document: applied.document,
            }));
          else host.setDocument(applied.document);
          documents.incrementVersion();
          const result: OasisResult<ApplyEditValue> = {
            ok: true,
            value: applied.value,
            version: document.version(),
            warnings: [],
          };
          if (request.idempotencyKey)
            idempotent.set(request.idempotencyKey, result);
          return result;
        } catch (error) {
          const message =
            error instanceof Error ? error.message : "Edit failed";
          const code =
            message === "AMBIGUOUS_SELECTOR"
              ? "AMBIGUOUS_SELECTOR"
              : message === "INVALID_RANGE"
                ? "INVALID_RANGE"
                : message === "VALIDATION_FAILED"
                  ? "VALIDATION_FAILED"
                  : message === "UNSUPPORTED_OPERATION"
                    ? "UNSUPPORTED_OPERATION"
                    : "NODE_NOT_FOUND";
          return { ok: false, error: { code, message } };
        }
      },
    },
    io,
    ui: {
      state: (): OasisEditorUiState =>
        host
          ? (host.getUiState?.() ?? { ...pendingUiPatch })
          : { ...pendingUiPatch },
      update: (patch: OasisEditorUiState): OasisEditorUiState =>
        applyUiPatch(patch, true),
      setReadOnly: (value): void => {
        applyUiPatch({ readOnly: value });
      },
      zoom: {
        get: (): number =>
          host
            ? (host.getZoom?.() ?? 100)
            : (pendingZoom ?? 100) + pendingZoomDelta,
        set: (value): void => {
          if (disposed) return;
          if (!host) {
            pendingZoom = value;
            pendingZoomDelta = 0;
            return;
          }
          host.setZoom?.(value);
        },
        adjust: (delta): void => {
          if (disposed) return;
          if (!host) {
            pendingZoomDelta += delta;
            return;
          }
          host.adjustZoom?.(delta);
        },
      },
      chrome: {
        setVisible: (value): void => {
          applyUiPatch({ showChrome: value });
        },
      },
      titleBar: {
        setVisible: (value): void => {
          applyUiPatch({ showTitleBar: value });
        },
      },
      menubar: {
        setVisible: (value): void => {
          applyUiPatch({ showMenubar: value });
        },
        items: {
          register: (...args) => requireHost().menuRegistry?.register(...args),
          unregister: (id) => requireHost().menuRegistry?.unregister(id),
          getItems: () => requireHost().menuRegistry?.getItems() ?? [],
        } as MenuRegistry,
      },
      toolbar: {
        setVisible: (value): void => {
          applyUiPatch({ showToolbar: value });
        },
        items: {
          register: (...args) =>
            requireHost().toolbarRegistry?.register(...args),
          insertBefore: (...args) =>
            requireHost().toolbarRegistry?.insertBefore(...args),
          insertAfter: (...args) =>
            requireHost().toolbarRegistry?.insertAfter(...args),
          replace: (...args) => requireHost().toolbarRegistry?.replace(...args),
          remove: (id) => requireHost().toolbarRegistry?.remove(id),
          move: (...args) => requireHost().toolbarRegistry?.move(...args),
          get: (id) => requireHost().toolbarRegistry?.get(id),
          getOrdered: () => requireHost().toolbarRegistry?.getOrdered() ?? [],
          getItems: () => requireHost().toolbarRegistry?.getItems() ?? [],
          clear: () => requireHost().toolbarRegistry?.clear(),
          onChange: (cb: () => void): (() => void) =>
            requireHost().toolbarRegistry?.onChange(cb) ??
            ((): void => undefined),
        } as ToolbarRegistry,
      },
      outline: {
        setVisible: (value): void => {
          applyUiPatch({ showOutline: value });
        },
      },
      shell: {
        set: (shell): void => {
          applyUiPatch({ shell });
        },
      },
      locale: {
        set: (locale): void => {
          applyUiPatch({ locale });
        },
      },
    },
    on: addListener,
    once(event, callback) {
      const unsubscribe = addListener(event, (payload): void => {
        unsubscribe();
        callback(payload);
      });
      return unsubscribe;
    },
    off(event, callback): void {
      const handlers = listeners.get(event);
      if (!handlers) return;
      handlers.delete(
        callback as OasisEditorClientEventHandler<OasisEditorClientEvent>,
      );
      if (handlers.size === 0) listeners.delete(event);
    },
  } as OasisEditorClientController;
}
