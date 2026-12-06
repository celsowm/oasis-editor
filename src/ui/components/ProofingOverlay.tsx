import { Index } from "solid-js";
import { JSX } from "solid-js";
import type { ProofingAnnotationSegment } from "../proofing/proofingGeometry.js";
import { proofingMarkY } from "../proofing/proofingPainter.js";
import {
  PROOFING_WAVE_DEFAULT_AMPLITUDE,
  proofingWavePath,
} from "../proofing/proofingWavePath.js";

const AMPLITUDE = PROOFING_WAVE_DEFAULT_AMPLITUDE;
const MARK_HEIGHT = 2 * AMPLITUDE + 1;

/**
 * Editor-only proofing annotation layer (PF-05).
 *
 * Renders the segments computed by `computeProofingAnnotations` as decorative
 * SVG wavy underlines inside the same scaled layer as the selection overlay,
 * so zoom/DPR are inherited from the existing transform. Purely presentational:
 * `aria-hidden`, `pointer-events: none`, no layout or export effect. Colors are
 * CSS variables with light-theme defaults so hosts and dark themes can override
 * them without touching the document.
 */
export function ProofingOverlay(props: {
  segments: ProofingAnnotationSegment[];
}): JSX.Element {
  return (
    <div
      aria-hidden="true"
      class="oasis-editor-proofing-overlay-root"
      style={{ position: "absolute", inset: "0", "pointer-events": "none" }}
    >
      <Index each={props.segments}>
        {(segment): JSX.Element => {
          const kind = segment().kind;
          const color =
            kind === "grammar"
              ? "var(--oasis-proofing-grammar-color, #2b6cb0)"
              : "var(--oasis-proofing-spelling-color, #d13438)";
          return (
            <svg
              class="oasis-editor-proofing-mark"
              data-testid="editor-proofing-mark"
              data-kind={kind}
              data-paragraph-id={segment().paragraphId}
              data-issue-id={segment().issueId ?? undefined}
              style={{
                position: "absolute",
                left: `${segment().left}px`,
                top: `${proofingMarkY(segment()) - AMPLITUDE - 0.5}px`,
                width: `${segment().width}px`,
                height: `${MARK_HEIGHT}px`,
                "pointer-events": "none",
                overflow: "visible",
              }}
              viewBox={`0 0 ${segment().width} ${MARK_HEIGHT}`}
            >
              <path
                d={proofingWavePath(segment().width)}
                fill="none"
                stroke={color}
                stroke-width="1"
              />
            </svg>
          );
        }}
      </Index>
    </div>
  );
}
