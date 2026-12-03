/**
 * Thin scheduler adapter for the caret presentation controller (CARET-05/06).
 *
 * The controller itself is pure; this module owns frame scheduling and is the
 * only place that talks to a clock/RAF. Tests inject a deterministic scheduler.
 */
import { CaretPresentation } from "./CaretPresentation.js";
import type { CaretPresentationLook } from "./CaretPresentation.js";
import type { CaretCause, CaretRect } from "./caretTiming.js";
import { recordDuration } from "@/utils/performanceMetrics.js";

export interface CaretScheduler {
  now(): number;
  requestFrame(callback: () => void): number;
  cancelFrame(handle: number): void;
  requestTimeout(callback: () => void, delayMs: number): number;
  cancelTimeout(handle: number): void;
}

export interface CaretPlacement {
  bar: {
    start: { x: number; y: number };
    end: { x: number; y: number };
  };
  cause: CaretCause;
  visible: boolean;
  onscreen: boolean;
  viewKey: string;
  documentId: string;
  viewport?: CaretRect;
  composing?: boolean;
}

export interface CaretAdapter {
  setListener(next: (look: CaretPresentationLook) => void): void;
  place(placement: CaretPlacement): void;
  hide(): void;
  stop(): void;
  dispose(): void;
  readonly isScheduled: boolean;
}

export function createCaretPresentationAdapter(
  presentation: CaretPresentation,
  scheduler: CaretScheduler,
): CaretAdapter {
  let frame: number | undefined;
  let timer: number | undefined;
  let listener: ((look: CaretPresentationLook) => void) | undefined;

  const stop = (): void => {
    if (frame !== undefined) scheduler.cancelFrame(frame);
    if (timer !== undefined) scheduler.cancelTimeout(timer);
    frame = undefined;
    timer = undefined;
  };

  const scheduleNext = (now: number, moving: boolean): void => {
    // rAF only during motion/fades; a timeout is enough at rest.
    if (moving || presentation.isBlinkFading(now)) {
      if (frame === undefined) frame = scheduler.requestFrame(tick);
      return;
    }
    const delay = presentation.nextBlinkTransitionMs(now) - now;
    if (
      timer === undefined &&
      Number.isFinite(delay) &&
      delay >= 0 &&
      Number.isFinite(delay)
    ) {
      timer = scheduler.requestTimeout(tick, delay);
    }
  };

  const tick = (): void => {
    frame = undefined;
    timer = undefined;
    const started = scheduler.now();
    const now = started;
    const look = presentation.look(now);
    listener?.(look);
    recordDuration("caret:presentation", scheduler.now() - started);
    scheduleNext(now, look.moving);
  };

  return {
    setListener(next: (look: CaretPresentationLook) => void): void {
      listener = next;
    },
    place(placement: CaretPlacement): void {
      stop();
      const now = scheduler.now();
      presentation.place(placement.bar, placement.cause, now, {
        visible: placement.visible,
        onscreen: placement.onscreen,
        viewKey: placement.viewKey,
        documentId: placement.documentId,
        viewport: placement.viewport,
        composing: placement.composing,
      });
      const look = presentation.look(now);
      listener?.(look);
      scheduleNext(now, look.moving);
    },
    hide(): void {
      stop();
      const now = scheduler.now();
      presentation.hide(now);
      listener?.(presentation.look(now));
      // A hidden caret needs no blink or fade frames; the next place() resumes
      // scheduling from the fresh logical target.
      stop();
    },
    stop,
    dispose(): void {
      stop();
      listener = undefined;
    },
    get isScheduled(): boolean {
      return frame !== undefined || timer !== undefined;
    },
  };
}

export type CaretPresentationAdapter = CaretAdapter;

export function createDefaultScheduler(): CaretScheduler {
  return {
    now: () => performance.now(),
    requestFrame: (callback) =>
      typeof requestAnimationFrame === "function"
        ? requestAnimationFrame(() => callback())
        : 0,
    cancelFrame: (handle): void => {
      if (typeof cancelAnimationFrame === "function")
        cancelAnimationFrame(handle);
    },
    requestTimeout: (callback, delayMs): number =>
      globalThis.setTimeout(
        callback,
        Math.max(0, delayMs),
      ) as unknown as number,
    cancelTimeout: (handle): void => {
      globalThis.clearTimeout(handle);
    },
  };
}
