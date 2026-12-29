/**
 * PF-05 renderer wiring: the per-editor proofing session.
 *
 * Owns the PF-03 provider + PF-04 controller for one editor instance and
 * exposes the annotation signal consumed by `ProofingOverlay`. Everything is
 * lazy and opt-in: with `enabled` unset/false no provider, worker, dictionary
 * or controller is ever created, and the overlay stays empty. The session is
 * created inside the component owner so its effects and cleanup bind to the
 * editor's lifecycle.
 *
 * Document changes are tracked by reference (`on(() => state.document)`), so
 * selection-only updates never rebuild the proofing snapshot. Issue-store
 * revisions (results arriving after a snapshot sync) schedule one coalesced
 * microtask repaint instead of one per paragraph.
 */

import { createEffect, createSignal, on, onCleanup } from "solid-js";
import type { EditorState } from "@/core/model.js";
import {
  ProofingController,
  createProofingProvider,
  type ProofingControllerProvider,
  type ProofingDictionaryManifest,
} from "@/core/proofing/index.js";
import type { CanvasLayoutSnapshot } from "@/ui/canvas/CanvasLayoutSnapshot.js";
import {
  computeProofingAnnotations,
  type ProofingAnnotationSegment,
} from "@/ui/proofing/proofingGeometry.js";

export interface EditorProofingConfig {
  /** Master switch. Default false: no worker/WASM/dictionary work at all. */
  enabled?: boolean;
  /** Document fallback language for runs without an explicit language. */
  fallbackLanguage?: string | null;
  /** Host-served verified dictionary assets (see dictionary-preset). */
  dictionaryBaseUrl?: string;
  /** Explicit manifest; wins over dictionaryBaseUrl. */
  manifest?: ProofingDictionaryManifest;
  /** wasm-bindgen glue/binary URLs; defaults match the local build output. */
  wasmModuleUrl?: string;
  wasmBinaryUrl?: string;
  /** Custom provider (tests, UMD hosts, alternative engines). */
  providerFactory?: () => ProofingControllerProvider;
  /** Controller debounce override, mainly for deterministic tests. */
  debounceMs?: number;
}

export interface UseEditorProofingProps {
  state: EditorState;
  config: () => EditorProofingConfig | undefined;
}

const DEFAULT_WASM_MODULE_URL = "/rust/proofing/pkg/oasis_proofing_wasm.js";
const DEFAULT_WASM_BINARY_URL =
  "/rust/proofing/pkg/oasis_proofing_wasm_bg.wasm";

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
export function useEditorProofing(props: UseEditorProofingProps) {
  const enabled = (): boolean => props.config()?.enabled === true;

  let controller: ProofingController | null = null;
  let lastSnapshot: CanvasLayoutSnapshot | null = null;
  let repaintQueued = false;

  const [annotations, setAnnotations] = createSignal<
    ProofingAnnotationSegment[]
  >([]);
  const [issueCount, setIssueCount] = createSignal(0);
  // Separate from issueCount: pending/unavailable/error transitions must
  // refresh the review pane even when the number of visible issues is unchanged.
  const [reviewRevision, setReviewRevision] = createSignal(0);

  const recompute = (): void => {
    setReviewRevision((revision) => revision + 1);
    if (!enabled() || !controller) {
      setAnnotations([]);
      setIssueCount(0);
      return;
    }
    const issues = controller.listIssues();
    setIssueCount(issues.length);
    const settings = props.state.document.settings;
    const visibleIssues = issues.filter((issue) =>
      issue.kind === "spelling"
        ? !settings?.hideSpellingErrors
        : !settings?.hideGrammaticalErrors,
    );
    // The snapshot only contains pages that actually exist in the DOM, so the
    // renderer's page virtualization already bounds painting to visible pages.
    const snapshot = lastSnapshot;
    if (!snapshot) {
      setAnnotations([]);
      return;
    }
    // Snapshot geometry is client/surface anchored; the overlay lives inside
    // the surface's scaled layer. Match selection/caret geometry by converting
    // once here — otherwise marks drift by the editor's viewport page offset.
    const { left: surfaceLeft, top: surfaceTop } = snapshot.surfaceRect;
    setAnnotations(
      computeProofingAnnotations(snapshot, visibleIssues).segments.map(
        (segment) => ({
          ...segment,
          left: segment.left - surfaceLeft,
          top: segment.top - surfaceTop,
          baseline: segment.baseline - surfaceTop,
        }),
      ),
    );
  };

  const queueRepaint = (): void => {
    if (repaintQueued) return;
    repaintQueued = true;
    queueMicrotask((): void => {
      repaintQueued = false;
      recompute();
    });
  };

  const ensureController = (): ProofingController => {
    if (controller) return controller;
    const config = props.config() ?? {};
    const provider =
      config.providerFactory?.() ??
      createProofingProvider({
        boot: {
          wasmModuleUrl: config.wasmModuleUrl ?? DEFAULT_WASM_MODULE_URL,
          wasmBinaryUrl: config.wasmBinaryUrl ?? DEFAULT_WASM_BINARY_URL,
        },
        ...(config.manifest ? { manifest: config.manifest } : {}),
        dictionaryBaseUrl: config.dictionaryBaseUrl ?? "",
      });
    const created = new ProofingController({
      provider,
      fallbackLanguage: config.fallbackLanguage ?? "pt-BR",
      ...(config.debounceMs === undefined
        ? {}
        : { debounceMs: config.debounceMs }),
    });
    created.subscribe(() => queueRepaint());
    controller = created;
    return created;
  };

  /** Called by the layout controller after each snapshot sync (null clears). */
  const syncSnapshot = (snapshot: CanvasLayoutSnapshot | null): void => {
    lastSnapshot = snapshot;
    recompute();
  };

  /** IME lifecycle: suppress checks/marks for the composing paragraphs. */
  const setCompositionActive = (
    keys: Iterable<string>,
    active: boolean,
  ): void => {
    if (!enabled()) return;
    controller?.setCompositionActive(keys, active);
  };

  createEffect(
    on(
      () => props.state.document,
      (document): void => {
        if (!enabled()) return;
        ensureController().updateDocument(document);
        recompute();
      },
    ),
  );

  createEffect(
    on(enabled, (isEnabled): void => {
      if (isEnabled) {
        ensureController().updateDocument(props.state.document);
      }
      recompute();
    }),
  );

  onCleanup((): void => {
    controller?.dispose();
    controller = null;
    lastSnapshot = null;
  });

  return {
    annotations,
    issueCount,
    reviewRevision,
    syncSnapshot,
    setCompositionActive,
    /** Current enabled controller, for status/navigation/correction commands. */
    getController: (): ProofingController | null =>
      enabled() ? controller : null,
  };
}
