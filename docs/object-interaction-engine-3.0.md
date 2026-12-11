# Object Interaction Engine 3.0 — architecture

Companion to [object-transform-wordcraft-parity-plan.md](./object-transform-wordcraft-parity-plan.md)
and [object-transform-implementation-evidence.md](./object-transform-implementation-evidence.md)
(OT-01…OT-07). This document describes the 3.0 hardening pass over the
floating-object selection/anchoring/resize/rotate/drag subsystem: what was
measurably broken, what changed, and the invariants the new code relies on.
Validation evidence lives in
[object-interaction-validation-report.md](./object-interaction-validation-report.md).

## 1. Previous architecture (summary)

OT-01…OT-06 had already landed the pure geometry core
(`core/geometry/objectTransform|objectResize|objectRotate|objectGesture`),
rotation-aware resize solving, transient previews with single commits
(`ui/canvas/dragPreview.ts`), instance-aware selection resolution through
the object scene, and Playwright gesture coverage. What remained was the
presentation/gesture-ownership layer:

- `ResizeHandlesOverlay` positioned 14px handle buttons with fixed `-7px`
  offsets against the overlay's **padding box**, while the visible outline
  is the 2px **border**. Centers were therefore inset by exactly the border
  width from the frame corners.
- The anchor was an 8px blue dot/square.
- Resize/rotate/crop sessions tracked pointer ids on `window` but never
  called `setPointerCapture`, and never owned the cursor: mid-resize the
  pointer showed the surface's `cursor: text` (mechanically verified).
- The crop session committed on `pointercancel` and pushed a history entry
  even for a no-move press-release.
- The drag preview lived in one module-level store shared by every editor
  instance on the page.
- Commit paths cleared the preview **before** applying the canonical write.
- Inline objects were excluded from both the snapshot preview patch and the
  painters' preview application, so inline resizes gave no live feedback.
- **Coordinate-space bug (the "controls disappear" defect):** resize
  previews record an absolute frame in surface-content coordinates, but the
  layout sync stored it verbatim into snapshot entries whose coordinates are
  surfaceRect-anchored client coordinates. Selection geometry then computed
  a negative overlay box for the whole gesture, clipped outside the
  viewport. The floating painters had the mirror bug: they drew the absolute
  frame as canvas coordinates, which is only coincidentally right on page 1
  (wrong by a page pitch on later pages).

## 2. New architecture

Separation of concerns is unchanged in kind (canonical state, selection,
interaction, preview, presentation) but ownership is now explicit inside the
gesture layer. No new public API; no document-model changes; OOXML behavior
untouched.

### 2.1 Gesture ownership (`app/controllers/pointerGesture.ts`, `interactionCursor.ts`)

- **Pointer capture.** Each session captures the owning pointer on a stable
  element (the handle/knob button, or the press target for body drags) via
  `trySetPointerCapture`, releases it on every terminal path via
  `tryReleasePointerCapture`, and treats `lostpointercapture` as
  cancellation (`onLostPointerCapture`). Helpers are total: Safari can throw
  `NotFoundError` for stale ids, and teardown must never fail, so rejections
  are swallowed and reported as `false`. Window listeners remain as the
  delivery path (capture retargets events to the capturing element, which
  still bubbles to `window`), so behavior is unchanged when capture is
  unavailable (synthetic events, exotic browsers).
- **Cursor ownership.** `acquireInteractionCursor(cursor)` returns a
  refcounted handle backed by one temporary `* { cursor: … !important }`
  style node. The surface itself requests `cursor: text`, so a body-level
  cursor cannot win over a page; the owned rule is the only reliable
  mechanism and is scoped to the gesture's lifetime: innermost claim wins,
  release restores the previous claim, last release removes the node and
  restores the body's inline cursor. Resize claims the rotation-aware
  `cursorForHandle` direction captured at pointer-down; rotate/body/crop
  moves claim `grabbing`. This replaces the image-drag controller's private
  style element + `document.body.style.cursor` writes.
- **Single owner.** Sessions reject starts while one is active and reject
  non-primary buttons (`button !== 0`; synthetic events without a `button`
  field stay accepted, matching the existing `createPointerGesture`
  philosophy). Secondary pointers cannot steer or restart a gesture.

### 2.2 Interaction state machine

The existing shared lifecycle (`core/geometry/objectGesture`: `idle →
armed → active → committed/canceled`, immutable initial frame, no-op
tolerance) remains the state machine; Engine 3.0 adds deterministic
ownership around it. Terminal paths are uniform across resize, rotate,
crop, body drags and the anchor drag:

| Path | Preview | Canonical write | History | Capture/cursor |
| --- | --- | --- | --- | --- |
| `pointerup` (changed) | cleared **after** apply | one atomic apply | exactly one entry | released |
| `pointerup` (no-op) | cleared | none | none | released |
| `pointercancel` / Escape / blur / `lostpointercapture` | cleared | none (crop/body per-move writes are restored from the captured state where they exist) | none | released |

Invariants: starting a transformation never deselects (sessions re-assert
the object selection on commit; preview paths never touch
`state.selection`); the overlay follows preview geometry through the
snapshot patch; the caret stays suppressed for object selections
(`CanvasSelectionGeometry` already hides it); cleanup is idempotent, so
`lostpointercapture` firing after a deliberate release cannot re-cancel a
committed gesture (per-session `terminated` flag + unsubscribe-before-release).

### 2.3 Geometry and overlay precision

One frame drives everything: `ObjectFrame{center,width,height,rotationDeg}`
from `core/geometry/objectTransform`. The overlay div's border box is the
unrotated frame; CSS rotation about its center matches
`selectionOverlayFrame`. Engine 3.0 fixes the presentation math:

- Handles are 28px invisible hit targets, centered with
  `transform: translate(-50%,-50%)`. Near-edge handles anchor at `-2px`
  (the overlay border width) from the padding box; far-edge handles anchor
  at `calc(100% + 2px)` by their left/top edge — using `right/bottom`
  anchoring with a `-50%` translate double-counts the button size (measured
  −28px error; this was caught by the new browser gate before shipping).
  Result: handle centers coincide with frame corners/edge midpoints
  exactly (0.00px measured at DPR 1; ≤1px tolerance green at rotation and
  at 150% zoom / DPR 2).
- The visible handle is a 12px white circle with a 1.5px accent outline,
  drawn by `::before` inside the hit target — visual diameter and hit area
  are independent. Hover/active states are tint-only; no halo shadow.
- The rotation knob is a 28px hit target centered 24px beyond the top edge
  on the local north axis (`top:-26px` from the padding box); its stem
  (`::after`, 24px from knob center) ends exactly at the outline's outer
  edge at every angle. Crop handles use the same centered hit targets with
  bracket marks drawn outward from the frame point (1px border inset).
- The rotate session's lifecycle frame now uses the overlay's untransformed
  `clientWidth/clientHeight` instead of the rotated envelope's dimensions.

### 2.4 Coordinate systems

| Space | Meaning | Consumers |
| --- | --- | --- |
| Object-local | centered on frame, `±w/2, ±h/2` | `objectTransform`, resize solver |
| Page (canvas) | per-page canvas pixels, origin at page top-left | painters (`resolveFloatingObjectRect`, slot rects) |
| Snapshot | surfaceRect-anchored client coords at zoom 1 (`entry = surfaceRect.origin + content`) | `CanvasLayoutSnapshot` entries, hit testing, debug API |
| Surface-content | unzoomed CSS px inside the zoom-scaled scroll content | overlay boxes (`entry − surfaceRect`), preview frames |
| Client/screen | browser viewport px | pointer events, `getBoundingClientRect` |

Conversions are explicit at exactly three seams:

1. **Session → preview store:** frames are surface-content coordinates;
   `dx/dy` additionally carry the space-invariant center delta.
2. **Layout sync patch:** preview frame → snapshot entry by adding
   `snapshot.surfaceRect` origin (the fix in §1); move deltas apply in
   entry space directly.
3. **Painters:** preview placement is computed as
   `rect.center + (dx,dy) − frame/2` in canvas space — never by consuming
   absolute frame coordinates in a foreign space.

Zoom never enters `core/geometry`; pointer deltas are divided by the zoom
factor in sessions exactly as before. Device pixel ratio only affects
canvas backing stores (existing renderer code), never CSS-px geometry.

### 2.5 Preview lifecycle and scoping

`createDragPreviewStore()` returns an independent store (signal + epoch +
listeners). `OasisEditorApp` creates one per editor instance and threads it
through the document runtime (layout sync), the interaction runtime
(image/text-box operations → resize/rotate sessions, anchor controller
separately), the view props → `CanvasEditorSurface` (epoch effect) →
renderer options → block/paragraph painters. Every hop is optional and
falls back to the shared module store, preserving all non-editor callers
(unit tests, PDF painters, standalone `OasisEditorEditor` compositions).

Lifecycle: pointer-down captures the initial frame/state; moves write only
the store (canonical state, layout and history untouched); pointer-up
applies **one** canonical write first and clears the preview second — the
snapshot provider keys its cache on layout identity, so the first sync
after the write already rebuilds from committed geometry and the patch
restores entries from post-commit originals. Previously the order was
reversed, guaranteeing a one-frame revert to pre-gesture geometry whenever
a paint intervened. Additionally, `syncInputBox` no longer blanks selection
boxes when the snapshot is momentarily unavailable **while a preview is
active** — the last boxes stand until the next successful sync.

Inline entries are now patched and painted like floating ones (previously
excluded), closing the "inline resize gives no live feedback" gap through
the same seams: patch list + center/delta placement in the inline painters.

### 2.6 Anchor affordance and reassign feedback

The 8px dot is replaced by a 22px badge (border + tinted background) with an
SVG anchor glyph, positioned 6px left of the owning paragraph's first line
and centered on it; `wp:anchor@locked` turns it amber and adds a lock badge
(SVG) at the corner. `data-drop-target="valid"` marks a legal destination.

The anchor drag now resolves the destination paragraph on **every move**
(previously only on pointerup, blind) and publishes it through the
interaction runtime (`anchorDragTarget`): the destination paragraph line is
painted with a dashed highlight (`targetFrame`, surface-relative, computed
in `captureFloatingReanchorTarget` alongside the existing rebased offsets),
and the marker badge switches to its valid-target styling. The object still
does not move during the drag, so cancellation remains a document no-op;
locked anchors and non-main stories remain non-draggable exactly as before,
and the drop still commits one state write + one history entry with the
bounded settle pass.

### 2.7 Selection persistence

Unchanged in model (selection is the object run's text range, resolved to a
painted instance via the object scene + caret hint — OT-02), hardened in
lifetime: preview gestures never write `state.selection`; commits re-assert
it; the layout sync keeps the last boxes during transient snapshot outages
while a preview is active (§2.5). A floating object therefore cannot vanish
from selection because a canvas snapshot momentarily returns null, the
document reflows, or the pointer leaves the object.

## 3. Compatibility decisions

- **Public API:** no breaking changes. Optional props added
  (`dragPreviewStore`, `anchorDragTarget` on editor view props;
  `dragPreviewStore` in internal deps). `FloatingDragPreview` gains no
  required fields (`dx/dy` semantics for resize previews are now the center
  delta — additive information; existing consumers ignore them when a frame
  is present).
- **OOXML:** untouched. Sizing keeps fractional px, rotation normalization
  and `wp:anchor@locked` semantics are OT-03/OT-04 behavior, preserved.
- **Modes:** document, embedded and balloon all render through
  `OasisEditorApp` → one scoped store per app instance; standalone
  `OasisEditorEditor` compositions fall back to the shared store.
- **Crop:** same session contract as resize (capture, cursor, Escape/blur/
  cancel restore, no-op creates no history). Crop still applies canonical
  writes per move (its preview surface is the crop overlay image, not the
  drag-preview store) — cancellation restores from the captured state.
- **Deliberately not done:** migrating canvas painting onto the object
  scene wholesale (OT-02 remainder), PDF-export preview parity, and a
  two-editor browser mount test (isolation is unit-verified at the store
  seam; see validation report limitations).

> **3.1 addendum:** the two-editor browser mount test now exists
> (`object-interaction-two-editors.spec.ts`, incl. dispose-mid-gesture),
> the preview-store fallback's scope is documented in
> `object-interaction-engine-3.1-hardening.md` §12, and an editor-scoped
> interaction coordinator now guarantees single-gesture ownership.
> See the 3.1 hardening document.

## 4. Extension strategy

New object kinds plug into the same seams: an adapter
(`getSelected`/`applyResize`/`getRotation`/`applyRotate`) for sessions, a
snapshot entry list for the patch, and center/delta placement in its
painter. Grouped/nested objects would enter as additional scene entries
with their own identity; the session/cursor/capture machinery is
object-agnostic and needs no changes.
