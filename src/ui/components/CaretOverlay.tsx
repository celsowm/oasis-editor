import type { JSX } from "solid-js";

interface CaretOverlayProps {
  active: boolean;
  left: number;
  top: number;
  height: number;
  width?: number;
  fixed?: boolean;
  /** Presentation controller opacity; defaults to a steady visible caret. */
  opacity?: number;
}

export function CaretOverlay(props: CaretOverlayProps): JSX.Element {
  const opacity = (): number | undefined =>
    Number.isFinite(props.opacity)
      ? Math.min(1, Math.max(0, props.opacity ?? 1))
      : undefined;
  return (
    <span
      aria-hidden="true"
      classList={{
        "oasis-editor-caret": true,
        "oasis-editor-caret-painted": props.active,
      }}
      style={{
        left: `${props.left}px`,
        top: `${props.top}px`,
        height: `${props.height}px`,
        ...(props.width ? { width: `${props.width}px` } : {}),
        ...(opacity() !== undefined ? { opacity: `${opacity()}` } : {}),
        ...(props.fixed ? { position: "fixed", zIndex: 10002 } : {}),
      }}
    />
  );
}
