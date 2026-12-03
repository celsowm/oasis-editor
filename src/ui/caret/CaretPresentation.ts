/**
 * Caret presentation controller (CARET-05/06/09).
 *
 * Combines the pure glide state machine and blink policy with resolved
 * preferences. It is DOM-free and has no scheduler: the host calls `look(now)`
 * on its own frames. The logical target is never derived from painted values.
 */
import {
  CaretAnimator,
  type CaretAnimatorOptions,
  type CaretLook,
  type CaretPresentationContext,
} from "./CaretAnimator.js";
import { CaretBlink } from "./CaretBlink.js";
import {
  type CaretBar,
  type CaretCause,
  type CaretRect,
} from "./caretTiming.js";
import {
  type CaretMotionPreferences,
  type ResolvedCaretOptions,
  resolveCaretOptions,
} from "./caretOptions.js";

export interface CaretPresentationLook extends CaretLook {
  /** Opacity after composing glide/fade with the blink policy. */
  opacity: number;
}

function restartsBlink(cause: CaretCause): boolean {
  return (
    cause === "keyboard" ||
    cause === "typing" ||
    cause === "pointer" ||
    cause === "composition"
  );
}

export class CaretPresentation {
  private readonly animator: CaretAnimator;
  private readonly blink: CaretBlink;
  private readonly options: ResolvedCaretOptions;

  constructor(
    preferences: CaretMotionPreferences = {},
    systemReducedMotion = false,
    nowMs = 0,
  ) {
    this.options = resolveCaretOptions(preferences, systemReducedMotion);
    const animatorOptions: CaretAnimatorOptions = {
      animation: this.options.animation,
      glideDurationMs: this.options.glideDurationMs,
      fadeDurationMs: this.options.fadeDurationMs,
      respectReducedMotion: this.options.reducedMotion,
    };
    this.animator = new CaretAnimator(animatorOptions);
    this.blink = new CaretBlink(
      {
        enabled: !this.options.testMode,
        reducedMotion: this.options.reducedMotion,
        nonBlinking: this.options.nonBlinking,
        halfPeriodMs: this.options.blinkHalfPeriodMs,
        fadeMs: this.options.fadeDurationMs,
      },
      nowMs,
    );
  }

  get logicalTarget(): CaretBar | undefined {
    return this.animator.logicalTarget;
  }

  get resolvedOptions(): ResolvedCaretOptions {
    return this.options;
  }

  place(
    target: CaretBar,
    cause: CaretCause,
    nowMs: number,
    context: CaretPresentationContext,
  ): void {
    this.animator.place(target, cause, nowMs, context);
    if (restartsBlink(cause)) this.blink.restart(nowMs);
  }

  /** Blur, selection, offscreen or document replacement hides the caret. */
  hide(_nowMs: number, _fadeFrom?: number): void {
    // `suppress` (not `cancel`) is the hiding primitive: it keeps the logical
    // target for the next placement but reports opacity 0 and no motion.
    this.animator.suppress();
  }

  suppress(): void {
    this.animator.suppress();
  }

  isBlinkFading(nowMs: number): boolean {
    return this.blink.isFading(nowMs);
  }

  nextBlinkTransitionMs(nowMs: number): number {
    return this.blink.nextTransitionMs(nowMs);
  }

  look(nowMs: number): CaretPresentationLook {
    const look = this.animator.sample(nowMs);
    if (this.animator.isSuppressed) return { ...look, opacity: 0 };
    if (look.moving) return look;
    return { ...look, opacity: this.blink.opacity(nowMs) };
  }

  /** Content-space viewport forwarded to the glide state machine. */
  static viewport(
    left: number,
    top: number,
    right: number,
    bottom: number,
  ): CaretRect {
    return { left, top, right, bottom };
  }
}
