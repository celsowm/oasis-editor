import { For, Show } from "solid-js";
import {
  RESIZE_HANDLE_DIRECTIONS,
  type ResizeHandleDirection,
} from "@/ui/resizeGeometry.js";
import { JSX } from "solid-js";
import { cursorForHandle } from "@/core/geometry/objectResize.js";
import type { ObjectFrame } from "@/core/geometry/objectTransform.js";
import { selectionOverlayFrame } from "./selectionOverlayFrame.js";

export interface ResizeHandlesOverlayBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface ResizeHandlesOverlayProps {
  /** The selected object's box, or `null` when nothing is selected. */
  box: () => ResizeHandlesOverlayBox | null;
  readOnly: boolean;
  /** Variant class appended to the shared overlay class (image vs text box). */
  variantClass: string;
  /** Current rotation in degrees, applied as a CSS transform on the overlay. */
  rotation?: () => number;
  onResizeStart: (
    direction: ResizeHandleDirection,
    event: PointerEvent & { currentTarget: HTMLElement },
  ) => void;
  /** Optional handler for pressing the overlay body (e.g. image drag-to-move). */
  onBodyMouseDown?: (
    event: PointerEvent & { currentTarget: HTMLElement },
  ) => void;
  /** Optional handler for pressing the rotation knob. */
  onRotateStart?: (
    event: PointerEvent & { currentTarget: HTMLElement },
  ) => void;
}

/** Neutral frame used only while no object is selected (handles are hidden). */
const EMPTY_FRAME: ObjectFrame = {
  center: { x: 0, y: 0 },
  width: 0,
  height: 0,
  rotationDeg: 0,
};

/**
 * Renders the 8-handle selection overlay used to resize a floating/inline
 * object. Shared by image and text-box selection so the handle geometry,
 * positioning and pointer plumbing live in one place.
 */
export function ResizeHandlesOverlay(
  props: ResizeHandlesOverlayProps,
): JSX.Element {
  // OT-B01: cursors follow the rotated local axes, not static compass
  // directions. The frame is the same unrotated-box + center-rotation model
  // the CSS overlay paints, so cursor and geometry cannot drift apart.
  const frame = (): ObjectFrame | null => {
    const box = props.box();
    return box ? selectionOverlayFrame(box, props.rotation?.() ?? 0) : null;
  };
  return (
    <div
      aria-hidden="true"
      class={`oasis-editor-selection-overlay ${props.variantClass}`}
      style={{
        display: props.box() ? undefined : "none",
        left: `${props.box()?.left ?? 0}px`,
        top: `${props.box()?.top ?? 0}px`,
        width: `${props.box()?.width ?? 0}px`,
        height: `${props.box()?.height ?? 0}px`,
        transform: props.rotation?.()
          ? `rotate(${props.rotation()}deg)`
          : undefined,
        "transform-origin": "center",
        "pointer-events": !props.readOnly && props.box() ? "auto" : "none",
      }}
      onPointerDown={(event): void => {
        if (props.readOnly || !props.box() || !props.onBodyMouseDown) {
          return;
        }
        event.preventDefault();
        props.onBodyMouseDown(
          event as PointerEvent & { currentTarget: HTMLElement },
        );
      }}
    >
      <Show when={!props.readOnly}>
        <For each={RESIZE_HANDLE_DIRECTIONS}>
          {(direction): JSX.Element => (
            <button
              aria-hidden="true"
              class="oasis-editor-resize-handle"
              data-direction={direction}
              style={{
                cursor: cursorForHandle(frame() ?? EMPTY_FRAME, direction),
              }}
              tabIndex={-1}
              type="button"
              onPointerDown={(event): void => {
                if (!props.box()) {
                  return;
                }
                props.onResizeStart(
                  direction,
                  event as PointerEvent & { currentTarget: HTMLElement },
                );
              }}
            />
          )}
        </For>
        <Show when={props.onRotateStart}>
          <button
            aria-hidden="true"
            class="oasis-editor-rotate-handle"
            tabIndex={-1}
            type="button"
            onPointerDown={(event): void => {
              if (!props.box()) {
                return;
              }
              event.preventDefault();
              event.stopPropagation();
              props.onRotateStart?.(
                event as PointerEvent & { currentTarget: HTMLElement },
              );
            }}
          />
        </Show>
      </Show>
    </div>
  );
}
