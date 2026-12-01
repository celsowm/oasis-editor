import type { JSX } from "solid-js";

interface CaretOverlayProps {
  active: boolean;
  left: number;
  top: number;
  height: number;
  fixed?: boolean;
  /**
   * Presentation-driven mode (CARET-05/06): opacity comes from the caret
   * controller and the CSS stepped blink is disabled to avoid double motion.
   * Omitted keeps the legacy CSS-blink behavior unchanged.
   */
  opacity?: number;
  presentation?: boolean;
}

export function CaretOverlay(props: CaretOverlayProps): JSX.Element {
  const opacity = (): number | undefined =>
    props.presentation === true && Number.isFinite(props.opacity)
      ? Math.min(1, Math.max(0, props.opacity ?? 1))
      : undefined;
  return (
    <span
      aria-hidden="true"
      classList={{
        "oasis-editor-caret": true,
        "oasis-editor-caret-active":
          props.active && props.presentation !== true,
        "oasis-editor-caret-painted":
          props.presentation === true && props.active,
      }}
      style={{
        left: `${props.left}px`,
        top: `${props.top}px`,
        height: `${props.height}px`,
        ...(opacity() !== undefined ? { opacity: `${opacity()}` } : {}),
        ...(props.fixed ? { position: "fixed", zIndex: 10002 } : {}),
      }}
    />
  );
}
