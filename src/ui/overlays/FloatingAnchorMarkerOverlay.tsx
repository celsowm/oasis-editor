import type { JSX } from "solid-js";
import type { FloatingAnchorBox } from "@/ui/editorUiTypes.js";

/**
 * Marker at a selected floating object's anchor (OT-04). It points at the first
 * line of the paragraph that owns the drawing on the painted occurrence's page,
 * so a header/footer anchor or a repeated instance is visible at a glance.
 * `data-locked` mirrors `wp:anchor@locked` ("lock anchor"), which freezes the
 * owner paragraph while leaving the geometry draggable.
 *
 * The marker is decorative: the selection overlay, ribbon and keyboard paths
 * carry the accessible state, and this layer must never intercept pointer
 * events.
 */
export function FloatingAnchorMarkerOverlay(props: {
  box: FloatingAnchorBox;
  label: string;
  /** Present only when the anchor may be reassigned (main story, unlocked). */
  onPointerDown?: (
    event: PointerEvent & { currentTarget: HTMLElement },
  ) => void;
  onPointerMove?: (event: PointerEvent) => void;
  onPointerUp?: (event: PointerEvent) => void;
}): JSX.Element {
  return (
    <div
      class="oasis-editor-floating-anchor"
      classList={{ "oasis-editor-floating-anchor-textbox": props.box.textBox }}
      data-locked={props.box.locked ? "true" : "false"}
      data-draggable={props.onPointerDown ? "true" : "false"}
      data-page-index={props.box.pageIndex}
      data-zone={props.box.zone}
      style={{
        left: `${props.box.left - 14}px`,
        top: `${props.box.top + props.box.height / 2 - 4}px`,
      }}
      title={props.label}
      onPointerDown={props.onPointerDown}
      onPointerMove={props.onPointerMove}
      onPointerUp={props.onPointerUp}
      aria-hidden="true"
    />
  );
}
