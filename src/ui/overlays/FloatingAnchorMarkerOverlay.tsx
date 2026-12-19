import type { JSX } from "solid-js";
import type { FloatingAnchorBox } from "@/ui/editorUiTypes.js";

/**
 * Anchor affordance for a selected floating object (Engine 3.0 redesign of
 * the OT-04 marker). The anchor denotes semantic paragraph ownership — not
 * a resize point — so it renders as a recognizable anchor glyph in a small
 * badge in the margin of the owning paragraph's first line, on the painted
 * occurrence's page. A locked anchor (`wp:anchor@locked`) adds a lock
 * badge: the owner paragraph is frozen while geometry stays draggable.
 *
 * Badges are 22×22 CSS px with the glyph centered; the box positions the
 * badge 6px left of the paragraph's first-line start, vertically centered
 * on that line. A reassignable anchor (main story, unlocked) renders as a
 * real button so keyboard and assistive-tech users can discover it; the
 * label names the anchor, and Alt+Arrow keys move the object by paragraph
 * from the keyboard. A locked or non-main anchor stays a decorative,
 * `aria-hidden` cue. `data-drop-target="valid"` marks a legal destination
 * paragraph under the pointer during a reanchor drag.
 */

/** Anchor glyph (stroke icon, `currentColor`); decorative, never text. */
function AnchorGlyph(): JSX.Element {
  return (
    <svg
      aria-hidden="true"
      class="oasis-editor-floating-anchor-glyph"
      fill="none"
      height="14"
      stroke="currentColor"
      stroke-linecap="round"
      stroke-linejoin="round"
      stroke-width="2"
      viewBox="0 0 24 24"
      width="14"
    >
      <circle cx="12" cy="5" r="3" />
      <path d="M12 8v13" />
      <path d="M5 13H2a10 10 0 0 0 20 0h-3" />
    </svg>
  );
}

/** Lock badge glyph shown on locked anchors (`wp:anchor@locked`). */
function LockGlyph(): JSX.Element {
  return (
    <svg
      aria-hidden="true"
      class="oasis-editor-floating-anchor-lock"
      fill="none"
      height="9"
      stroke="currentColor"
      stroke-linecap="round"
      stroke-linejoin="round"
      stroke-width="2.4"
      viewBox="0 0 24 24"
      width="9"
    >
      <rect height="10" rx="1.5" width="16" x="4" y="10" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

export function FloatingAnchorMarkerOverlay(props: {
  box: FloatingAnchorBox;
  label: string;
  /** True while a legal destination paragraph is under the pointer. */
  dropTargetValid?: boolean | (() => boolean);
  /**
   * True while dragging with NO legal destination under the pointer
   * (Engine 3.1 §17): renders the explicit invalid state instead of the
   * idle appearance, so a drop that would do nothing is never silent.
   */
  draggingInvalid?: boolean | (() => boolean);
  /** Present only when the anchor may be reassigned (main story, unlocked). */
  onPointerDown?: (
    event: PointerEvent & { currentTarget: HTMLElement },
  ) => void;
  onPointerMove?: (event: PointerEvent) => void;
  onPointerUp?: (event: PointerEvent) => void;
}): JSX.Element {
  const common = {
    class: "oasis-editor-floating-anchor",
    classList: {
      "oasis-editor-floating-anchor-textbox": props.box.textBox,
      "oasis-editor-floating-anchor-chart": Boolean(props.box.chart),
    },
    "data-locked": props.box.locked ? "true" : "false",
    "data-object-kind": props.box.chart
      ? "chart"
      : props.box.textBox
        ? "textBox"
        : "image",
    "data-draggable": props.onPointerDown ? "true" : "false",
    "data-page-index": props.box.pageIndex,
    "data-zone": props.box.zone,
    style: {
      // 22px badge, 6px gap before the first line, centered on the line.
      left: `${props.box.left - 28}px`,
      top: `${props.box.top + props.box.height / 2 - 11}px`,
    },
    title: props.label,
    onPointerDown: props.onPointerDown,
    onPointerMove: props.onPointerMove,
    onPointerUp: props.onPointerUp,
  } as const;
  const glyphs = (
    <>
      <AnchorGlyph />
      {props.box.locked ? <LockGlyph /> : null}
    </>
  );
  // Reactive validity: evaluated per render so the attribute follows the
  // destination paragraph under the pointer during the drag.
  const dropTarget = (): "valid" | "invalid" | "none" => {
    const valid =
      typeof props.dropTargetValid === "function"
        ? props.dropTargetValid()
        : props.dropTargetValid;
    if (valid) return "valid";
    const invalid =
      typeof props.draggingInvalid === "function"
        ? props.draggingInvalid()
        : props.draggingInvalid;
    return invalid ? "invalid" : "none";
  };
  if (props.onPointerDown) {
    return (
      <button
        type="button"
        {...common}
        aria-label={props.label}
        data-drop-target={dropTarget()}
      >
        {glyphs}
      </button>
    );
  }
  return (
    <div {...common} aria-hidden="true" data-drop-target={dropTarget()}>
      {glyphs}
    </div>
  );
}
