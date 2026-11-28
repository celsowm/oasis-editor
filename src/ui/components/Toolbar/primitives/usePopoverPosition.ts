import { createEffect, createSignal, onCleanup, type Accessor } from "solid-js";

export type PopoverPlacement = "bottom-start" | "bottom-end" | "bottom-auto";

export interface PopoverPositionOptions {
  /** The element the panel is anchored to. */
  anchor: Accessor<HTMLElement | undefined>;
  /** The floating panel element (used to measure its width for clamping). */
  panel: Accessor<HTMLElement | undefined>;
  /** Whether the popover is currently open. Listeners attach only while open. */
  open: Accessor<boolean>;
  placement?: PopoverPlacement;
  /** Clamp the panel's vertical position to the visible viewport. */
  fitViewport?: boolean;
  /** Watch anchor and panel size while open (opt-in for dynamic galleries). */
  observeSize?: boolean;
  /** Vertical gap between anchor and panel, in px. */
  gap?: number;
  /** Minimum distance from the viewport edges, in px. */
  viewportPadding?: number;
  /** Fallback panel width when it cannot be measured yet, in px. */
  fallbackWidth?: number;
}

export interface PopoverCoords {
  top: number;
  left: number;
}

/**
 * Viewport-aware positioning for a portalled popover panel.
 *
 * Consolidates the `updateCoords` logic that used to be copy-pasted across
 * ColorSplitButton, UnderlineSplitButton, LineSpacingButton, TableGridPicker
 * and ToolbarDropdown. The math is preserved verbatim: anchor below, left
 * clamped into the viewport accounting for the measured panel width.
 */
export function usePopoverPosition(
  options: PopoverPositionOptions,
): Accessor<PopoverCoords> {
  const [coords, setCoords] = createSignal<PopoverCoords>({ top: 0, left: 0 });

  const gap = (): number => options.gap ?? 4;
  const viewportPadding = (): number => options.viewportPadding ?? 8;
  const fallbackWidth = (): number => options.fallbackWidth ?? 240;

  const updateCoords = (): void => {
    const anchor = options.anchor();
    if (!anchor || !options.open()) {
      return;
    }
    const rect = anchor.getBoundingClientRect();
    const panelWidth = options.panel()?.offsetWidth || fallbackWidth();
    const pad = viewportPadding();
    const maxLeft = window.scrollX + window.innerWidth - panelWidth - pad;

    const preferredLeft =
      options.placement === "bottom-end" ||
      (options.placement === "bottom-auto" &&
        rect.left + window.scrollX > maxLeft)
        ? rect.right + window.scrollX - panelWidth
        : rect.left + window.scrollX;

    const preferredTop = rect.bottom + window.scrollY + gap();
    const top = options.fitViewport
      ? Math.max(
          window.scrollY + pad,
          Math.min(
            preferredTop,
            window.scrollY +
              window.innerHeight -
              (options.panel()?.offsetHeight ?? 0) -
              pad,
          ),
        )
      : preferredTop;

    setCoords({
      top,
      left: Math.max(window.scrollX + pad, Math.min(preferredLeft, maxLeft)),
    });
  };

  createEffect((): void => {
    if (!options.open()) {
      return;
    }
    updateCoords();
    // A second measure once the panel has rendered gives an accurate width.
    let observer: ResizeObserver | undefined;
    const frame = requestAnimationFrame(() => {
      updateCoords();
      if (options.observeSize && typeof ResizeObserver !== "undefined") {
        observer = new ResizeObserver(updateCoords);
        const anchor = options.anchor();
        const panel = options.panel();
        if (anchor) observer.observe(anchor);
        if (panel) observer.observe(panel);
        // A sidebar or host resize may move the anchor without resizing it.
        const owner = anchor?.closest<HTMLElement>(".oasis-editor-toolbar");
        if (owner && owner !== anchor) observer.observe(owner);
      }
    });
    window.addEventListener("resize", updateCoords);
    window.addEventListener("scroll", updateCoords, true);
    onCleanup((): void => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("resize", updateCoords);
      window.removeEventListener("scroll", updateCoords, true);
    });
  });

  return coords;
}
