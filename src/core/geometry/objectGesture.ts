/**
 * Unified object gesture lifecycle (Object Transform 2.0, OT-03).
 *
 * One machine drives every direct-manipulation gesture:
 *
 * ```text
 * idle ──begin──▶ armed ──update──▶ active ──commit──▶ committed
 *                    │                 │
 *                    └──────cancel─────┴────────────▶ canceled
 * ```
 *
 * `begin` captures the immutable initial frame, `update` records the latest
 * preview, `commit` reports whether anything actually changed (so a click that
 * never moved does not push an undo entry) and `cancel` discards the preview.
 *
 * Browser-free: the caller owns pointer events, undo stacks and document state.
 * Resize and rotate sessions share this machine so terminal paths (pointerup,
 * pointercancel, Escape, blur, unmount) behave identically.
 */

import { sameFrame, type ObjectFrame } from "./objectTransform.js";

export type ObjectGestureKind = "move" | "resize" | "rotate";

export type ObjectGesturePhase =
  "idle" | "armed" | "active" | "committed" | "canceled";

export interface ObjectGestureCommitOptions {
  /** Position/size tolerance below which a gesture counts as a no-op. */
  readonly tolerance?: number;
}

export interface ObjectGestureCommit {
  readonly committed: boolean;
  readonly kind: ObjectGestureKind | null;
  readonly initialFrame: ObjectFrame | null;
  /** Last preview; equal to the initial frame for a canceled/no-op gesture. */
  readonly frame: ObjectFrame | null;
}

export interface ObjectGestureSession {
  phase: () => ObjectGesturePhase;
  kind: () => ObjectGestureKind | null;
  initialFrame: () => ObjectFrame | null;
  previewFrame: () => ObjectFrame | null;
  /** Enters `armed`. Ignored while another gesture is armed or active. */
  begin: (kind: ObjectGestureKind, frame: ObjectFrame) => void;
  /** Records the latest preview and moves `armed` to `active`. */
  update: (frame: ObjectFrame) => void;
  /** Ends the gesture; `committed` is false for a no-op move. */
  commit: (options?: ObjectGestureCommitOptions) => ObjectGestureCommit;
  /** Aborts without committing; the caller restores its own document state. */
  cancel: () => void;
  /** Returns to `idle`, clearing every captured frame. */
  reset: () => void;
}

/** Default no-op epsilon in logical CSS pixels (and degrees for rotation). */
export const DEFAULT_GESTURE_NOOP_TOLERANCE = 1e-6;

const NO_COMMIT: ObjectGestureCommit = Object.freeze({
  committed: false,
  kind: null,
  initialFrame: null,
  frame: null,
});

export function createObjectGestureSession(): ObjectGestureSession {
  let phase: ObjectGesturePhase = "idle";
  let kind: ObjectGestureKind | null = null;
  let initialFrame: ObjectFrame | null = null;
  let previewFrame: ObjectFrame | null = null;

  const clear = (): void => {
    kind = null;
    initialFrame = null;
    previewFrame = null;
  };

  return {
    phase: (): ObjectGesturePhase => phase,
    kind: (): ObjectGestureKind | null => kind,
    initialFrame: (): ObjectFrame | null => initialFrame,
    previewFrame: (): ObjectFrame | null => previewFrame,

    begin: (nextKind, frame): void => {
      if (phase === "armed" || phase === "active") {
        return;
      }
      phase = "armed";
      kind = nextKind;
      initialFrame = frame;
      previewFrame = frame;
    },

    update: (frame): void => {
      if (phase !== "armed" && phase !== "active") {
        return;
      }
      phase = "active";
      previewFrame = frame;
    },

    commit: (options = {}): ObjectGestureCommit => {
      if ((phase !== "armed" && phase !== "active") || !initialFrame) {
        return NO_COMMIT;
      }
      const tolerance =
        options.tolerance === undefined || !Number.isFinite(options.tolerance)
          ? DEFAULT_GESTURE_NOOP_TOLERANCE
          : Math.abs(options.tolerance);
      const changed =
        previewFrame !== null &&
        !sameFrame(initialFrame, previewFrame, tolerance);
      phase = "committed";
      return {
        committed: changed,
        kind,
        initialFrame,
        frame: previewFrame,
      };
    },

    cancel: (): void => {
      if (phase !== "armed" && phase !== "active") {
        return;
      }
      phase = "canceled";
      previewFrame = null;
    },

    reset: (): void => {
      phase = "idle";
      clear();
    },
  };
}
