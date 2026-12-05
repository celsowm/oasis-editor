/**
 * PF-05 proofing annotation geometry.
 *
 * Maps logical proofing issue ranges onto the immutable CanvasLayoutSnapshot
 * used for selection and hit testing. Issue ranges are half-open UTF-16 offsets
 * in the *projected* paragraph text; the projection masks objects, tracked
 * deletions, field codes and hidden text with one U+FFFC per UTF-16 unit, so
 * projected offsets are identical to source paragraph offsets — the same space
 * the snapshot's line/slot offsets use (after `displayOffsetToSource`).
 *
 * The output is pure geometry in the snapshot's "screen-anchored local" space:
 * no DOM reads, no mutation, no effect on layout, hit testing, export or the
 * document model. Rendering only paints these segments for visible pages.
 *
 * Rules:
 * - One segment per (issue, visible line) intersection; an issue wrapping over
 *   several lines produces several segments, each clipped to its line.
 * - Repeated occurrences of one logical paragraph (repeated headers, page or
 *   column fragments, repeated table cells) each get their own segments.
 * - Segment x-extent comes from the per-character boundary slots: the left edge
 *   is the slot at the segment start and the right edge the slot at the segment
 *   end; interior slots extend the right edge in RTL runs. Missing boundary
 *   slots (compressed display offsets) are linearly interpolated.
 * - Vertical-text paragraphs are unsupported for 1.0 and reported as skipped,
 *   never silently dropped or mis-projected.
 */

import type { ProofingIssueKind } from "@/core/proofing/contracts.js";
import type { EditorEditingZone } from "@/core/model.js";
import type {
  CanvasLayoutSnapshot,
  CanvasSnapshotLine,
} from "@/ui/canvas/CanvasLayoutSnapshot.js";

export interface ProofingIssueRange {
  /** Logical paragraph key (`EditorParagraphNode.id`). */
  paragraphKey: string;
  /** Half-open UTF-16 range in the paragraph's projected (= source) text. */
  start: number;
  end: number;
  kind: ProofingIssueKind;
  /** Store issue id, carried through for hit-testing/menus. */
  issueId?: string;
}

export interface ProofingAnnotationSegment {
  paragraphId: string;
  issueId: string | null;
  kind: ProofingIssueKind;
  zone: EditorEditingZone;
  pageIndex: number;
  /** Segment bounds in paragraph source offsets. */
  startOffset: number;
  endOffset: number;
  /** Surface-anchored snapshot space (same convention as selection boxes). */
  left: number;
  top: number;
  width: number;
  height: number;
  baseline: number;
  descent: number;
}

export interface ProofingAnnotationSkipped {
  paragraphKey: string;
  reason: "not-in-snapshot" | "unsupported-layout";
}

export interface ProofingAnnotationResult {
  segments: ProofingAnnotationSegment[];
  skipped: ProofingAnnotationSkipped[];
}

export interface ComputeProofingAnnotationsOptions {
  /** Restrict segments to these page indexes (viewport painting). */
  visiblePages?: ReadonlySet<number>;
}

const BASELINE_RATIO = 0.8;

/** Exact slot left, or linear interpolation between bracketing slots. */
function leftAtOffset(line: CanvasSnapshotLine, offset: number): number | null {
  let lower: { offset: number; left: number } | null = null;
  let upper: { offset: number; left: number } | null = null;
  for (const slot of line.slots) {
    if (slot.offset <= offset && (!lower || slot.offset > lower.offset)) {
      lower = slot;
    }
    if (slot.offset >= offset && (!upper || slot.offset < upper.offset)) {
      upper = slot;
    }
  }
  if (!lower && !upper) return null;
  if (!lower) return upper!.left;
  if (!upper) return lower.left;
  if (lower.offset === upper.offset) return lower.left;
  const ratio = (offset - lower.offset) / (upper.offset - lower.offset);
  return lower.left + (upper.left - lower.left) * ratio;
}

/**
 * Visual x-extent of [segStart, segEnd) on one line. Slots are per-character
 * boundaries: in LTR the slot at `segEnd` sits at the segment's right edge; in
 * RTL slot lefts decrease with offset, so the segment spans from the `segEnd`
 * slot leftwards to the `segStart` slot plus its advance. Mixed-direction
 * (bidi) lines use the line's overall direction — an accepted 1.0 approximation.
 */
function segmentExtent(
  line: CanvasSnapshotLine,
  segStart: number,
  segEnd: number,
): { left: number; right: number } | null {
  const slots = line.slots;
  if (slots.length === 0) return null;
  const startLeft = leftAtOffset(line, segStart);
  const endLeft = leftAtOffset(line, segEnd);
  if (startLeft === null || endLeft === null) return null;

  const first = slots[0]!;
  const last = slots[slots.length - 1]!;
  const isLtr = last.left >= first.left;

  let left: number;
  let right: number;
  if (isLtr) {
    left = startLeft;
    right = endLeft;
  } else {
    // RTL: the segment's right edge is the start slot advanced by one char.
    const nextLeft = leftAtOffset(line, segStart + 1);
    const advance = nextLeft !== null ? Math.abs(nextLeft - startLeft) : 0;
    left = endLeft;
    right = startLeft + advance;
  }
  if (right < left) return null;
  return { left, right };
}

/**
 * Compute annotation segments for the given issues against a layout snapshot.
 * Pure: no DOM, no timers, no editor state.
 */
export function computeProofingAnnotations(
  snapshot: CanvasLayoutSnapshot,
  issues: readonly ProofingIssueRange[],
  options: ComputeProofingAnnotationsOptions = {},
): ProofingAnnotationResult {
  const segments: ProofingAnnotationSegment[] = [];
  const skipped: ProofingAnnotationSkipped[] = [];
  const visiblePages = options.visiblePages;

  const issuesByParagraph = new Map<string, ProofingIssueRange[]>();
  for (const issue of issues) {
    if (issue.end <= issue.start) continue; // empty ranges draw nothing
    const list = issuesByParagraph.get(issue.paragraphKey) ?? [];
    list.push(issue);
    issuesByParagraph.set(issue.paragraphKey, list);
  }

  for (const [paragraphKey, paragraphIssues] of issuesByParagraph) {
    const occurrences = snapshot.paragraphsById.get(paragraphKey) ?? [];
    if (occurrences.length === 0) {
      skipped.push({ paragraphKey, reason: "not-in-snapshot" });
      continue;
    }

    let produced = 0;
    let sawUnsupported = false;
    let sawOccurrence = false;

    for (const occurrence of occurrences) {
      if (occurrence.verticalMode !== undefined) {
        sawUnsupported = true;
        continue;
      }
      if (visiblePages && !visiblePages.has(occurrence.pageIndex)) continue;
      sawOccurrence = true;

      const occurrenceStart = occurrence.startOffset;
      const occurrenceEnd = occurrence.endOffset;
      for (const issue of paragraphIssues) {
        const issueStart = Math.max(issue.start, occurrenceStart);
        const issueEnd = Math.min(issue.end, occurrenceEnd);
        if (issueStart >= issueEnd) continue;

        for (const line of occurrence.lines) {
          const segStart = Math.max(issueStart, line.startOffset);
          const segEnd = Math.min(issueEnd, line.endOffset);
          if (segStart >= segEnd) continue;
          const extent = segmentExtent(line, segStart, segEnd);
          if (!extent) continue;
          const baseline =
            line.baseline ?? line.top + line.height * BASELINE_RATIO;
          const descent =
            line.descent ?? Math.max(0, line.top + line.height - baseline);
          segments.push({
            paragraphId: occurrence.paragraphId,
            issueId: issue.issueId ?? null,
            kind: issue.kind,
            zone: occurrence.zone,
            pageIndex: occurrence.pageIndex,
            startOffset: segStart,
            endOffset: segEnd,
            left: extent.left,
            top: line.top,
            width: Math.max(1, extent.right - extent.left),
            height: line.height,
            baseline,
            descent,
          });
          produced += 1;
        }
      }
    }

    if (produced === 0 && sawOccurrence === false && sawUnsupported) {
      skipped.push({ paragraphKey, reason: "unsupported-layout" });
    }
  }

  return { segments, skipped };
}
