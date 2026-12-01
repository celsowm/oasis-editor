/**
 * Pure, DOM-free caret glide state machine (CARET-05).
 *
 * Mirrors the behavioral policy of Wordcraft's `caret_glide.rs`: a 100 ms
 * eased glide for key/typing moves, immediate placement for pointer and
 * programmatic moves, fade-in from the previously painted opacity, no glide
 * across view changes or offscreen endpoints, and a half-pixel dead zone.
 *
 * The logical destination is always available immediately through
 * `logicalTarget`; interpolated endpoints are presentation only and must never
 * feed back into editing, scrolling, hit testing, selection or the IME anchor.
 */
import {
  type CaretBar,
  type CaretCause,
  type CaretRect,
  CARET_FADE_MS,
  CARET_GLIDE_MS,
  CARET_MIN_MOVE_PX,
  CARET_OFFSCREEN_SLACK_PX,
  caretBarDistance,
  caretBarWithinRect,
  easeCaret,
  interpolateCaretBar,
  isGlideCause,
} from "./caretTiming.js";

export interface CaretPresentationContext {
  /** Whether the caret was drawn immediately before this placement. */
  visible: boolean;
  /** Both endpoints must be onscreen for a glide (48 px slack is allowed). */
  onscreen: boolean;
  /** Changes on zoom, resize, layout-mode switch or document replacement. */
  viewKey: string;
  documentId: string;
  /** Content-space viewport; omitted means unbounded. */
  viewport?: CaretRect;
  /** IME composition fixes the input anchor and forbids glide. */
  composing?: boolean;
}

export interface CaretAnimatorOptions {
  animation?: boolean;
  glideDurationMs?: number;
  fadeDurationMs?: number;
  respectReducedMotion?: boolean;
}

export interface CaretLook {
  bar: CaretBar;
  opacity: number;
  moving: boolean;
}

interface Glide {
  from: CaretBar;
  to: CaretBar;
  startMs: number;
}

interface Fade {
  from: number;
  to: number;
  startMs: number;
}

const UNBOUNDED: CaretRect = {
  left: -Number.MAX_VALUE,
  top: -Number.MAX_VALUE,
  right: Number.MAX_VALUE,
  bottom: Number.MAX_VALUE,
};

function snapshot(bar: CaretBar): CaretBar {
  return { start: { ...bar.start }, end: { ...bar.end } };
}

function finiteBar(bar: CaretBar): boolean {
  return (
    Number.isFinite(bar.start.x) &&
    Number.isFinite(bar.start.y) &&
    Number.isFinite(bar.end.x) &&
    Number.isFinite(bar.end.y)
  );
}

export class CaretAnimator {
  private logical: CaretBar | undefined;
  private painted: CaretBar | undefined;
  private glide: Glide | undefined;
  private fade: Fade | undefined;
  private visible = false;
  private viewKey = "";
  private documentId = "";
  private lastOpacity = 0;
  private suppressed = false;
  private readonly options: Required<CaretAnimatorOptions>;

  constructor(options: CaretAnimatorOptions = {}) {
    this.options = {
      animation: options.animation ?? true,
      glideDurationMs: options.glideDurationMs ?? CARET_GLIDE_MS,
      fadeDurationMs: options.fadeDurationMs ?? CARET_FADE_MS,
      respectReducedMotion: options.respectReducedMotion ?? false,
    };
  }

  /** The exact, synchronous logical target — always safe for editing use. */
  get logicalTarget(): CaretBar | undefined {
    return this.logical;
  }

  get isMoving(): boolean {
    return this.glide !== undefined || this.fade !== undefined;
  }

  /** True only while an eased position glide is active (no fade). */
  get isGliding(): boolean {
    return this.glide !== undefined;
  }

  get isSuppressed(): boolean {
    return this.suppressed;
  }

  /** Place the caret at a resolved logical target. `nowMs` is monotonic. */
  place(
    target: CaretBar,
    cause: CaretCause,
    nowMs: number,
    context: CaretPresentationContext,
  ): void {
    const sameView =
      context.viewKey === this.viewKey &&
      context.documentId === this.documentId;
    const sane = finiteBar(target) && Number.isFinite(nowMs);

    if (!context.visible || !sane) {
      // Selection, blur, stale or malformed coordinates appear in place.
      this.glide = undefined;
      this.fade = undefined;
      this.painted = finiteBar(target) ? snapshot(target) : undefined;
      this.suppressed = false;
      this.lastOpacity = 0;
      if (finiteBar(target)) this.logical = snapshot(target);
      this.visible = context.visible;
      this.viewKey = context.viewKey;
      this.documentId = context.documentId;
      return;
    }

    const heading = this.glide?.to ?? this.logical;
    const moved =
      heading === undefined ||
      caretBarDistance(heading, target) >= CARET_MIN_MOVE_PX;
    const byKeys = isGlideCause(cause);
    const byPointer = cause === "pointer";
    const previousOpacity = this.visible ? this.lastOpacity : 0;

    this.logical = snapshot(target);
    this.visible = context.visible;
    this.viewKey = context.viewKey;
    this.documentId = context.documentId;
    this.suppressed = false;

    if (cause === "scroll") {
      // Content translated under an active glide: shift it rather than restart.
      if (this.glide && heading) {
        const dx = target.start.x - heading.start.x;
        const dy = target.start.y - heading.start.y;
        const shifted = (bar: CaretBar): CaretBar => ({
          start: { x: bar.start.x + dx, y: bar.start.y + dy },
          end: { x: bar.end.x + dx, y: bar.end.y + dy },
        });
        this.glide = {
          from: shifted(this.glide.from),
          to: snapshot(target),
          startMs: this.glide.startMs,
        };
        this.painted = shifted(this.glide.from);
      } else {
        this.glide = undefined;
        this.painted = snapshot(target);
      }
      return;
    }

    const mayFade =
      moved &&
      (byKeys || byPointer) &&
      sameView &&
      context.composing !== true &&
      this.options.animation &&
      !(this.options.respectReducedMotion && byKeys);
    const viewport = context.viewport ?? UNBOUNDED;
    const canGlide =
      moved &&
      byKeys &&
      !byPointer &&
      sameView &&
      context.onscreen &&
      context.composing !== true &&
      this.options.animation &&
      !(this.options.respectReducedMotion && byKeys) &&
      heading !== undefined &&
      caretBarWithinRect(heading, viewport, CARET_OFFSCREEN_SLACK_PX) &&
      caretBarWithinRect(target, viewport, CARET_OFFSCREEN_SLACK_PX);

    if (canGlide) {
      // Rapid consecutive moves start from where the caret was heading, never
      // from a mid-flight painted bar (Wordcraft parity).
      this.glide = {
        from: snapshot(heading),
        to: snapshot(target),
        startMs: nowMs,
      };
      this.painted = snapshot(heading);
    } else {
      this.glide = undefined;
      this.painted = snapshot(target);
    }

    this.fade = mayFade
      ? { from: previousOpacity, to: 1, startMs: nowMs }
      : undefined;
  }

  /** Freeze motion (blur, focus loss, selection, offscreen, doc replacement). */
  cancel(nowMs: number, opacityFrom = 1): void {
    if (this.glide && this.logical) this.painted = snapshot(this.logical);
    this.glide = undefined;
    this.fade = {
      from: Number.isFinite(opacityFrom)
        ? Math.min(1, Math.max(0, opacityFrom))
        : 1,
      to: 1,
      startMs: nowMs,
    };
  }

  /** Suppress presentation entirely (hidden caret / noncollapsed selection). */
  suppress(): void {
    this.glide = undefined;
    this.fade = undefined;
    this.suppressed = true;
    this.lastOpacity = 0;
  }

  /** Presentation-only sample. */
  sample(nowMs: number): CaretLook {
    const target = this.logical;
    if (!target) {
      return {
        bar: { start: { x: 0, y: 0 }, end: { x: 0, y: 0 } },
        opacity: 0,
        moving: false,
      };
    }
    if (this.suppressed) {
      return { bar: snapshot(target), opacity: 0, moving: false };
    }

    let moving = false;
    let bar = this.painted ?? snapshot(target);
    if (this.glide) {
      const progress =
        (nowMs - this.glide.startMs) /
        Math.max(1e-6, this.options.glideDurationMs);
      if (!Number.isFinite(progress) || progress < 0 || progress >= 1) {
        bar = snapshot(this.glide.to);
        this.glide = undefined;
      } else {
        bar = interpolateCaretBar(
          this.glide.from,
          this.glide.to,
          easeCaret(progress),
        );
        moving = true;
      }
      this.painted = bar;
    }

    let opacity = 1;
    if (this.fade) {
      const progress =
        (nowMs - this.fade.startMs) /
        Math.max(1e-6, this.options.fadeDurationMs);
      if (!Number.isFinite(progress) || progress >= 1) {
        opacity = this.fade.to;
        this.fade = undefined;
      } else if (progress >= 0) {
        opacity = this.fade.from + (this.fade.to - this.fade.from) * progress;
      } else {
        opacity = this.fade.from;
      }
    }
    this.lastOpacity = Math.min(1, Math.max(0, opacity));
    return {
      bar,
      opacity: this.lastOpacity,
      moving: moving || this.glide !== undefined || this.fade !== undefined,
    };
  }
}
