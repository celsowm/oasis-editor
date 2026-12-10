# Object Transform 2.0 — implementation evidence

Companion to [object-transform-wordcraft-parity-plan.md](./object-transform-wordcraft-parity-plan.md).
Records only verified evidence, separated by kind: **code inspection**, **unit
verification**, **browser verification** (gesture pipeline only, see below) and
**measured performance** (none yet). Nothing here claims Word parity.

## Baseline

| Item | Value |
| --- | --- |
| Oasis plan pin | `c2cf45d55c75f911b4431e9efd70ed1da7afcca6` |
| Wordcraft reference | `e32a8dcfa5a77100289dddd446e6613751719e32` |
| Characterization method | read-only source inspection + unit tests; no live browser benchmark |
| Scope landed | OT-00 (characterization), OT-01 (pure geometry), the OT-02 scene/identity + cursor slice and the OT-03 gesture-lifecycle + precision slice |

## OT-00 — baseline findings and reproduction tests

Defects are pinned by tests marked `it.fails`: the assertion states the desired
invariant, which the current runtime does not satisfy. CI stays green; when a
fix lands the test starts passing and Vitest fails with "expected test to
fail", forcing the marker removal in the same change. Never delete a marker
without the corresponding runtime change; never leave a marker whose failure
is not the asserted invariant (verified by running each file once with the
markers stripped).

| ID | Defect reproduced | Test location | Marker |
| --- | --- | --- | --- |
| OT-B01 | Handle cursors are static compass directions; overlay rotation does not change them | `tests/vitest/__tests__/ui/objectTransformBaseline.test.tsx` → "rotates the handle cursor with the frame" | **fixed in OT-02** (marker removed) |
| OT-B02 | Resize geometry has no rotation input; page-space delta is treated as unrotated | `tests/vitest/__tests__/core/objectTransformBaseline.test.ts` → "treats the page-space delta as if the object were unrotated" | characterization (passing); correct behavior pinned in `objectResize.test.ts` |
| OT-B03 | Image and text-box resize round to integer pixels inside the document model | core baseline → "keeps fractional image/text-box dimensions" | **fixed in OT-03** (markers removed) |
| OT-B04 | Rotation jumps to the absolute pointer bearing; `pointercancel` commits an undo entry | UI baseline → "cancels without pushing an undo entry", "starts from the current angle…" | **fixed in OT-03** (markers removed) |
| OT-B05 | Image drag ghost renders without the object's rotation | UI baseline → "applies the dragged image rotation to the ghost" | **fixed in OT-03 wiring** (marker removed) |
| OT-B06 | Switching `positionV.relativeFrom` paragraph → page teleports the object by the paragraph offset | core baseline → "preserves the resolved position when switching paragraph → page" | **fixed in OT-04** (marker removed) |
| OT-B07 | Tight/through wrap contour is disabled when `image.rotation` is set | core baseline → "keeps the wrap polygon when the image is rotated" | **fixed in OT-05** (marker removed) |
| OT-B08 | Object selection matches by paragraph id + offsets only, returning the first repeated page instance | UI baseline → "selects the instance indicated by the visual hint" | **fixed in OT-02** (marker removed) |

Known limits of this characterization, to close during OT-02/OT-04:

- OT-B01 is asserted at the component contract level (inline cursor on the
  handle); computed-CSS and real pointer tests still belong to the browser
  qualification config.
- OT-B02 cannot be expressed against `resolveResizedDimensions` because the
  function has no rotation parameter; the passing test documents the current
  behavior and points at the rotation-aware replacement.
- OT-B05 mounts `EditorDragLayers` with stub controller state; the full drag
  controller (`useEditorImageOperations`) and free-placement path still need a
  Playwright trace.
- OT-B08 uses a synthetic snapshot with duplicated paragraph ids; a real
  header/footer repetition fixture is still pending.
- No screenshots, traces or geometry manifests were captured in this slice;
  the plan's OT-00 gate is only partially satisfied until they exist.

## OT-01 — pure geometry

New browser-free modules (no `src/ui` imports, no DOM types):

| Module | Contract |
| --- | --- |
| `src/core/geometry/objectTransform.ts` | Page/local point aliases, frame, quad and bounds; forward `p = C + R·q` and inverse `q = Rᵀ(p − C)`; 8 handles; rotation knob along local north; angle normalization; `sameFrame` with angle-aware tolerance |
| `src/core/geometry/objectResize.ts` | Rotation-aware local-axis resize solver; opposite feature fixed; aspect projection onto the aspect diagonal; min/max with no flipping; screen-direction cursor from the rotated local axis |
| `src/core/geometry/objectContour.ts` | Fractional wrap-contour mapping through flips, scale, rotation and translation; contour envelope |

Unit verification (`tests/vitest/__tests__/core/object{Transform,Resize,Contour}.test.ts`):

- Forward/inverse round trip at 0, 15, 22.5, 45, 89, 90, 135, 180, 270, 359.9°
  to 1e-9 on a non-square frame.
- Opposite handle/edge fixed at all eight handles × the ten angles above.
- Page-space delta projection into rotated local axes (45° and 90° fixtures).
- Aspect lock: corner projection, vertical corner projection, edge coupling
  with an unchanged vertical center, min/max scale bounds.
- Minimum clamp with the opposite edge fixed; inactive dimension not clamped;
  minimum wins over a conflicting maximum.
- 100 successive preview updates from the original frame with no drift.
- NaN / ±Infinity / 1e9 deltas produce finite frames with preserved rotation.
- Cursor mapping for all handles at 0°, 45° and 90°, plus membership in the
  four CSS resize classes across all angles.
- Contour mapping for rotated and flipped frames, and envelope equivalence with
  the frame's rotated bounds.

## OT-02 — scene, instance identity and rotated cursors

| Module | Contract |
| --- | --- |
| `src/layoutProjection/objectScene.ts` | Canonical `PlacedObject` per painted occurrence: stable `objectId`, occurrence `instanceId` (zone/page/column/cell/ordinal), plus `frame`/`quad`/`bounds` derived from `core/geometry/objectTransform`. `resolvePlacedInstance` maps a visual hint to an occurrence with deterministic tie-breaks and stale-hint fallback; `hitTestPlacedObjects` inverse-transforms the pointer into local space, honours paint order and keeps behind-text objects from stealing clicks. |
| `src/ui/overlays/selectionOverlayFrame.ts` | Adapter from the overlay's unrotated surface box + CSS center rotation to the canonical `ObjectFrame`. |
| `src/ui/overlays/ResizeHandlesOverlay.tsx` | Per-handle inline `cursor` from `cursorForHandle(frame, direction)`; applies to image, text-box and crop variants. CSS compass cursors remain as the no-JS fallback only. |
| `src/ui/canvas/CanvasSelectionGeometry.ts` | Selected image/text-box occurrences resolve through `buildObjectScene` + `resolvePlacedInstance` using the existing caret visual hint (page/column/cell/top). No hint keeps the previous first-match behaviour; inline-over-floating image priority and floating-over-inline text-box priority are unchanged. Result box shapes are unchanged, so no consumer or public API break. |
| `src/ui/canvas/CanvasHitTestService.ts` | Floating and inline image/text-box hits inverse-transform the pointer into each frame's local space when rotated, so clicks in the AABB corners that the shape does not paint fall through to the text. Paint order and behind-text/pierce rules are unchanged. |

Unit verification:

- `tests/vitest/__tests__/core/objectScene.test.ts`: logical id stability across
  repagination, unique instance ids for page/column/cell/ordinal repeats,
  frame/quad/bounds and handle agreement with `objectTransform`, hint
  resolution (page, position-only, stale hint, deterministic ties, column/cell),
  rotated inverse hit testing, paint-order and behind-text rules, hit slop.
- `tests/vitest/__tests__/ui/objectSelectionOverlay.test.tsx`: adapter
  center/bounds at 0/15/45/90/180/359.9°, every handle cursor at
  0/15/45/90/135/270°, unrotated compass cursors, crop variant, read-only and
  empty-selection rendering, repeated floating text-box occurrence selection
  with and without a hint.
- `tests/vitest/__tests__/ui/canvasHitTestService.test.ts`: pointer inside/outside
  a rotated image uses the local frame (a point in the rotated area but outside
  the unrotated box still hits, and a point beyond the rotated extent does not),
  alongside the existing floating text-box, footnote-zone and main-zone cases.
- Baseline `it.fails` markers for OT-B01 and OT-B08 removed; the assertions now
  pass against the runtime.

Still open within OT-02 (not claimed here): canvas painting itself does not yet
consume the scene, and no Playwright trace or real header/footer repetition
fixture exists.

## OT-03 — gesture lifecycle, precision and cancellation

| Module | Contract |
| --- | --- |
| `src/core/geometry/objectRotate.ts` | Bearing solver: captures the pivot and base angle at pointer-down, accumulates the shortest signed bearing change (`normalizeAngleDelta`) so a full revolution stays monotonic across 0°/360°, ignores samples inside the pivot dead zone, and applies Shift snapping to the reported angle only — the accumulated angle survives a modifier release. |
| `src/core/geometry/objectGesture.ts` | Shared lifecycle `idle → armed → active → committed/canceled`: captures the immutable initial frame, records the latest preview, reports `committed: false` for sub-tolerance movement (no-op click), and cancels without committing. Browser-free; sessions own pointer events and history. |
| `src/app/controllers/createRotateSession.ts` | Wired to the shared lifecycle and the bearing solver. Rotation now starts from the object's current angle (`getRotation` adapter method) instead of the absolute pointer bearing; `pointerup` commits exactly one undo entry when the angle changed; `pointercancel`, Escape and window blur restore the captured state without touching history. |
| `src/app/controllers/createResizeSession.ts` | Wired to the same lifecycle: live previews still apply through the adapter, `pointerup` pushes history only when a dimension actually changed, and `pointercancel`/Escape/blur restore the pre-resize state. All three session kinds preview transiently (see preview row below). |
| `src/ui/canvas/dragPreview.ts` | Transient gesture preview store (OT-03): floating move/resize/rotate gestures record only their total delta, absolute frame, or rotation here; canonical state, layout and history stay untouched until pointerup commits once through the existing adapters. Painters apply the preview (move offset, resize frame, rotation), the layout sync patches cached snapshot entries from recorded originals (selection overlay + snap reads follow), and a dedicated epoch signal repaints the canvas without relayout. Cancel clears the preview with no state write. |
| `src/core/commands/image.ts`, `src/core/commands/textBox.ts` | Resize keeps fractional dimensions (minimum clamp only), rotation keeps fractional degrees normalized into `[0, 360)`, and non-finite input leaves the object unchanged. Ribbon numeric adapters still quantize deliberately. |

Unit and UI verification:

- `tests/vitest/__tests__/core/objectRotate.test.ts`: bearing compass mapping, start-from-current-angle, bearing-relative rotation, full-revolution accumulation, seam crossing, Shift snap and release, dead-zone anchoring and pivot crossing, non-finite samples, normalization.
- `tests/vitest/__tests__/core/objectGesture.test.ts`: phase transitions, no-op tolerance, rotation-only change, 359.9° vs 0.1°, cancel semantics, re-entrant `begin` rejection, reset and reuse.
- `tests/vitest/__tests__/core/objectTransformCommands.test.ts`: fractional image/text-box sizes and rotation, minimum clamp, non-finite guard, selection preservation.
- `tests/vitest/__tests__/ui/objectResizeSession.test.tsx`: live preview + single history entry, `pointercancel` and Escape restore without history, no-move no-op, fractional preview.
- `tests/vitest/__tests__/ui/objectRotateSession.test.tsx`: relative rotation commit, Escape restore, Shift snap then continuous resume, no-move no-op.
- `tests/vitest/__tests__/ui/objectDragPreview.test.ts`: preview moves write no canonical state (store carries the total delta), pointerup commits exactly once with one history entry (images, text boxes, resize and rotate sessions), cancel/Escape clears the preview with zero writes.
- Baseline `it.fails` markers for OT-B03 (2 tests) and OT-B04 (2 tests) removed; the baseline rotation harness now supplies the required `getRotation` adapter method.

### OT-03 wiring — rotation-aware resize and drag ghost

| Module | Contract |
| --- | --- |
| `src/core/commands/floatingResize.ts` | Converts the solver's page-space center shift into the unrotated top-left offset change (`ΔtopLeft = Δcenter − Δ/2`) and moves `positionH/V.offset` in EMU, skipping align-anchored axes. Unrotated east/south handles collapse to the historical no-move offset; west/north handles move by the full size delta. |
| `src/app/controllers/createResizeSession.ts` | Captures the rotation at pointer-down and feeds the page-space pointer delta through `resizeFrame`, so the delta is projected into the object's local axes. The solved center shift travels to the command adapters. |
| `src/core/commands/image.ts`, `src/core/commands/textBox.ts` | `resizeSelectedImage` / `resizeSelectedTextBox` accept `handleDirection` and `centerShift`; floating offsets are shifted through the shared helper. Absent geometry keeps the legacy center estimate, so existing callers are source-compatible. |
| `src/app/controllers/useEditorImageOperations.ts`, `useEditorTextBoxOperations.ts` | Supply `getRotation` and forward the handle/center shift; the image drag ghost now carries the object's rotation and `EditorDragLayers` renders it around the same center (OT-B05). |

Unit and UI verification:

- `tests/vitest/__tests__/core/floatingResize.test.ts`: half-delta
  conversion, legacy west/north collapse, EMU offset movement, zero-delta
  identity, align-anchor immunity and unrelated-field preservation.
- `tests/vitest/__tests__/core/objectResizeWiring.test.ts`: the opposite
  edge/corner stays fixed for unrotated east/west drags and for 45°/90° rotated
  north/southeast drags, using the real `resizeFrame` solver; rotation survives
  a resize.
- `tests/vitest/__tests__/ui/objectResizeSession.test.tsx`: a 90°-rotated
  image grows its width from a vertical page drag, commits one undo entry and
  keeps fractional previews.
- Baseline `it.fails` markers for OT-B05 removed; the component assertion now
  passes.

Still open within OT-03: the renderer still paints through per-object paths
rather than one preview surface; all three gesture kinds preview through
`dragPreview.ts` with single commits. Playwright gesture traces and measured
drag characterization exist (see Gates).

## OT-04 — floating reference switch (partial)

| Module | Contract |
| --- | --- |
| `src/core/commands/floatingReference.ts` | Forward/inverse resolver for the vertical reference area. `CapturedPlacement` carries the resolved top plus the origins of the page/margin/paragraph/line areas in one coordinate space; `retargetFloatingVerticalReference` clears an `align` when materializing an offset and computes `newOffset = targetTop − targetOrigin`; `resolveCapturedTop` is the inverse used by round-trip tests. Missing geometry falls back to changing `relativeFrom` while keeping the offset (legacy behaviour), and a caller without a snapshot reaches that path explicitly. |
| `src/core/commands/floatingLayout.ts` | `applyMoveWithText` accepts the captured placement and delegates to the resolver, so Move with Text ↔ Fix Position on Page keeps the resolved position. |
| `src/ui/app/createEditorInteractionRuntime.ts` | `captureSelectedPlacement` reads the selected floating occurrence from the canvas snapshot and pairs its top with the anchor paragraph, line and page tops. Snapshot values share one origin, so the differences are page-space distances and do not need un-zooming. |
| `src/ui/app/createEditorLayoutOptionsController.ts` | Captures the placement before the toggle and passes it into the image/text-box commands. |
| `src/core/commands/image.ts` | `moveSelectedFloatingImageBy` translates a floating image's page-space offsets; inline images, zero deltas and non-finite deltas are no-ops. `setSelectedFloatingImageOffset` materializes both axes as explicit offsets (dropping `align`), and `reanchorSelectedFloatingImage` moves the run to the target paragraph and applies the rebased offsets in one state write, restoring the object selection. |
| `src/core/commands/textBox.ts` | `moveSelectedFloatingTextBoxBy` mirrors the image translation for floating text boxes; inline boxes and zero/non-finite deltas are identity and an aligned axis is left untouched. `moveSelectedTextBoxToPosition` and `reanchorSelectedFloatingTextBox` move the run to another paragraph and rebase both offsets (materializing `align`) in one state write.
| `src/core/commands/moveObjectRun.ts` | Shared inline object-run surgery: moving the replacement-character run between paragraphs, re-inserting it with its style and payload, and patching the re-inserted run by caret offset after the move. Images and text boxes both delegate here. |
| `src/app/controllers/useEditorImageOperations.ts` | A drag on a floating image now translates instead of reordering text. Deltas are incremental, divided by zoom, so the grabbed point stays under the pointer for rotated frames too; `pointerup` pushes one undo entry, `pointercancel`/Escape/blur restore the pre-drag state. When the drop target resolves to another paragraph, the commit reanchors the run and rebases its offsets before recording history. |
| `src/ui/app/createEditorInteractionRuntime.ts` | `captureFloatingReanchorTarget` rebuilds the canvas snapshot after the drag, finds the page under the pointer and the nearest main-story, non-cell paragraph on it, and returns offsets measured from that anchor's actual `positionH/V` reference origins (page, margin, column, line, character). Same-page drops fall through to plain translation. |
| `src/ui/canvas/CanvasSelectionGeometry.ts` | `floatingAnchor` reports the anchor marker for a selected floating image/text box: the first line of the owning paragraph on the painted occurrence's page (surface-relative, with the story, table-cell key and `wp:anchor@locked` state). Repeated instances resolve through the same object scene as the selection box, so the marker follows the clicked page. |
| `src/ui/overlays/FloatingAnchorMarkerOverlay.tsx` | Renders the marker as a decorative (`aria-hidden`, pointer-transparent unless draggable) dot with localized `title`; `data-locked` switches to a hollow amber ring, `data-draggable` enables the reanchor gesture. |
| `src/app/controllers/useEditorAnchorMarker.ts` | Drag-to-reanchor: captures the painted frame on pointerdown, resolves the owner paragraph under the pointer, and reanchors in one state write plus one undo entry. Locked anchors, non-main stories and read-only editors leave state and history untouched; a cancelled gesture is a no-op. |
| `src/ui/app/createEditorInteractionRuntime.ts` | `captureFloatingReanchorTarget` refuses non-main-story objects (a header/footer anchor repeats per page and is owned by the section story) and gained an `allowSamePage` mode for the marker gesture. `settleFloatingPlacement` is the bounded two-pass correction: moving the run between paragraphs changes the anchor's text flow, so the offsets are re-corrected against the captured frame (never more than two passes, then the last placement stands). |
| `src/core/commands/image.ts` / `textBox.ts` | `reanchorSelectedFloatingImage/TextBox` refuse a locked anchor (`wp:anchor@locked` freezes the owner paragraph, not the geometry); `setSelectedFloatingTextBoxOffset` materializes both axes for the settle pass. |
| `src/app/controllers/useEditorTextBoxOperations.ts` | Mouse/pen drag on a floating text box body translates its offsets, recomputing from the captured pre-drag state so rounding never accumulates; `pointerup` commits one undo entry, `pointercancel`/Escape/blur restore the captured state without history, and touch keeps select-only taps. A drop over another paragraph reanchors the run and rebases its offsets before recording history. |

Unit and UI verification:

- `tests/vitest/__tests__/core/floatingReference.test.ts`: paragraph → page
  and page → paragraph preserve the resolved top; margin/line references;
  alignment materialization; geometry-free fallback; same-target idempotence;
  full round trip; shared toggle; horizontal placement untouched.
- `tests/vitest/__tests__/core/floatingMove.test.ts`: both offsets move by the
  page-space delta, selection survives, inline images are untouched, zero and
  non-finite deltas are identity; explicit-offset materialization drops `align`,
  inline/non-finite inputs are identity, and reanchoring moves the run, rebases
  both offsets and restores the object selection.
- `tests/vitest/__tests__/ui/objectFloatingDrag.test.tsx`: translation plus one
  undo entry (rotation unchanged), zoom-scaled deltas, no history for a click,
  and `pointercancel`/Escape restore without history.
- `tests/vitest/__tests__/ui/objectFloatingReanchor.test.tsx`: a cross-page drop
  moves the run, rebases offsets and selection, and records exactly one undo
  entry; no target keeps plain translation; a same-owner target is ignored;
  cancelled drags never reanchor.
- `tests/vitest/__tests__/core/textBoxMove.test.ts`: both offsets move by the
  page-space delta, sibling runs and selection survive, inline boxes and
  zero/non-finite deltas are identity, and an aligned axis stays aligned; a
  cross-paragraph reanchor moves the run, rebases both offsets, restores the
  object selection, materializes an aligned axis, and applies offsets in place
  when the target is the source paragraph.
- `tests/vitest/__tests__/ui/objectTextBoxDrag.test.tsx`: body drag translates
  and records one undo entry, zoom-scaled deltas, no accumulation across moves,
  no history for a click, `pointercancel`/Escape restore the pre-drag state, an
  inline box never starts a drag, and a cross-page drop moves the run to the
  target paragraph with exactly one undo entry.
- `tests/vitest/__tests__/ui/floatingAnchorMarker.test.ts`: the marker points at
  the anchor line on the occurrence's page, reports `locked` for both object
  kinds, and stays null for inline objects and plain text selections.
- `tests/vitest/__tests__/ui/anchorMarkerDrag.test.ts`: a marker drop reanchors
  the run with exactly one undo entry (images and text boxes), while no legal
  target, a locked anchor and a read-only editor leave state and history alone.
- `tests/vitest/__tests__/ui/objectSelectionOverlay.test.tsx`: the marker paints
  at the anchor line, exposes `data-locked`/`data-zone`/`data-page-index` and the
  localized label.
- Baseline OT-B06 marker removed; the assertion now passes with the captured
  placement.

Browser coverage for the marker and lock rule:

- Dragging the marker onto a lower paragraph keeps the drawing's page-space
  frame within 2 px while the owner paragraph changes, and one undo restores the
  original owner.
- A header image dragged across pages stays in the header story and translates
  exactly by the pointer delta (the pre-fix build added 1124 px); with
  `wp:anchor@locked` the marker reports the locked state and the owner paragraph
  is never reassigned, while geometry movement still works.

Still open within OT-04: nothing for touch selection/reanchor (covered);
body-drag settling,
footer/first/even variants and table-cell anchors are covered above.

## OT-05 — rotated wrap contour (partial)

| Module | Contract |
| --- | --- |
| `src/layoutProjection/floatingObjects.ts` | No longer discards a tight/through `wrapPolygon` when the object is rotated. Fractional points map through `core/geometry/objectContour` using the resolved unrotated rect as the frame. Square/top-and-bottom (and polygon-less tight/through) exclusions now use the object's rotated axis-aligned `frameBounds`, so a turned drawing excludes the area it paints. |
| `src/core/geometry/objectContour.ts` | `isValidContour` rejects fewer than three points, non-finite coordinates and (near-)zero signed area; malformed outlines deterministically fall back to the rotated bounds instead of carving text through an invalid shape. |
| `src/core/geometry/scanlineCarving.ts` | Shared pure wrap interval math: scanline crossings, conservative multi-sample union across a line band, interval merging/subtraction and vertical-band tests. |
| `src/core/geometry/indentation.ts` | Paragraph first-line/left insets and available-width resolution (indents, list gutters/tabs), previously under `src/ui/textMeasurement`. Pure model math with no DOM dependency, now shared by canvas painting, the composer, PDF export and DOCX import. |
| `src/core/geometry/lineFlow.ts` | Writable line segments around floating exclusions (square/tight/through/top-and-bottom, wrap-side restrictions, polygon carving, multi-gap flow, indentation, empty fallback). Canvas measurement, PDF/export and any future pipeline now call the same core implementation. |
| `src/layoutProjection/blocksPagination.ts` + `paginationTrack.ts` | Bounded two-pass layout for upward floats. A float anchored in a later paragraph can paint above it (negative paragraph-relative offset), where the sequential pass already composed the preceding text full-width underneath it. Registering an exclusion with paragraph-relative y < 0 sets `hasUpwardExclusion`; the driver then runs exactly one more pass seeded with pass 1's sealed per-page exclusions, so preceding paragraphs wrap around the float. No retry loop: pass 2 stands even if reflow shifts an anchor. Documents without upward floats keep the single-pass result. |

Unit verification:

- Baseline OT-B07 marker removed; "keeps the wrap polygon when the image is
  rotated" passes.
- `tests/vitest/__tests__/core/floatingExclusions.test.ts`: 90° square wrap
  uses swapped AABB extents, 0° is unchanged, a two-point contour and a
  non-finite contour fall back to bounds, and a valid rotated through-contour
  survives.
- Existing contour mapping tests (`objectContour.test.ts`) cover rotation and
  flips.
- `tests/vitest/__tests__/core/scanlineCarving.test.ts`: scanline span, band
  union, split/keep/sliver interval subtraction, merging, vertical edge
  semantics and malformed polygon/band guards.
- `tests/vitest/__tests__/core/lineFlow.test.ts`: full-width default, widest
  single side for square wrap, multi-gap through flow, top-and-bottom forced
  top, left/right wrap-side restrictions, out-of-band exclusions, the
  cut-away fallback and paragraph indentation.

Still open within OT-05: effect-extent auditing, bounded reflow convergence
diagnostics and PDF parity fixtures. Line-flow composition and indentation are
now browser-free core modules.

## OT-06 — keyboard nudge and drag snapping (partial)

`src/app/controllers/useEditorKeyboard.ts` now gives a selected image/text box
the arrow keys: 1 logical px per press, 10 with Shift, executed through the
existing `nudgeFloatingObject` command so inline objects float and consecutive
nudges share the `floatingNudge` merge key. Alt+Arrow keeps the existing
paragraph-move behaviour, and a command that reports itself unavailable leaves
the arrows to caret navigation.

| Module | Contract |
| --- | --- |
| `src/core/geometry/objectSnap.ts` | Pure nearest-line snapping for left/center/right and top/middle/bottom, with deterministic ties, finite-value guards and a threshold. `buildSnapContext` combines page edges/body bounds, margin-text edges, column starts/ends and other objects' painted rotated AABBs; corrections are derived from the drag origin rather than accumulated. `snapResizeDelta` aligns the dragged resize handle to the same candidates and leaves rotated frames untouched. |
| `src/core/geometry/objectAutoscroll.ts` | Pure edge-autoscroll speed curve: per-axis viewport bands, linear acceleration with depth, maximum step, diagonal corners, full speed once the pointer leaves the viewport, and no scroll for non-finite geometry. |
| `src/ui/app/createEditorInteractionRuntime.ts` | Captures page edges and the other floating occurrences on the same page as snap candidates, excluding the dragged occurrence. Main-story paragraph boxes supply margin edges and distinct column edges. The moving and candidate boxes pass through their rotation-aware bounds. The selected page instance follows the same hint resolution as the anchor capture. |
| `src/app/controllers/useEditorImageOperations.ts` | Floating drags apply a 6-client-px snap correction without losing the raw pointer delta; Alt bypasses snapping and Shift locks the first dominant page axis after the drag threshold. A `requestAnimationFrame` loop scrolls the viewport near its edges, folds the *applied* scroll delta into the drag origin and stops at the scroll limit; the loop is cancelled on commit, `pointercancel`, Escape, blur and `stopImageDrag`. The ghost receives the same correction and noninteractive vertical/horizontal guides are exposed for the drag layer. Returning to the drag origin creates no history entry. |
| `src/ui/app/EditorDragLayers.tsx` | Renders the snapped ghost and dashed guide lines; guides clear on every terminal drag path. |
| `src/app/controllers/createResizeSession.ts` | Snaps the moving resize handle to the captured guide candidates (6 client px, divided by zoom) before solving the frame; Alt bypasses, Shift preserve-aspect and rotated frames skip the correction. The snapped handle point preserves the opposite edge exactly like an unsnapped resize. |

Unit and UI verification:

- `tests/vitest/__tests__/app/keyboardObjectNudge.test.ts`: 1/10 px steps in
  all four directions, preventDefault, Alt+Arrow paragraph-move priority, and
  disabled-command fallthrough.
- `tests/vitest/__tests__/core/objectSnap.test.ts`: edge and center guides,
  both axes, nearest/deterministic choices, threshold guards, non-finite input,
  non-accumulating results, rotated moving/candidate bounds, margin/column
  candidates and context assembly.
- `tests/vitest/__tests__/ui/objectFloatingDrag.test.tsx`: snap correction,
  ghost offset, guide visibility/cleanup, out-of-threshold movement,
  successive pointer samples that do not accumulate the correction, Alt
  bypass/release, persistent Shift axis locking and origin-return no-op history.
- `tests/vitest/__tests__/core/objectAutoscroll.test.ts`: band detection on both
  axes, linear depth ramp, diagonal corners, pointer outside the viewport,
  custom edge/step options and invalid-input guards.
- `tests/vitest/__tests__/ui/objectFloatingAutoscroll.test.tsx`: frame-driven
  scroll near the bottom edge, drag translation following the applied scroll,
  zoom division, no loop in the middle of the viewport, stopping when the scroll
  range is exhausted, cancellation restoring state and frame cleanup, and no
  autoscroll for inline images.
- `tests/vitest/__tests__/ui/objectResizeSnap.test.tsx`: east/south handle
  snapping, Alt bypass, Shift skip, rotated-frame skip, one history entry on
  release; core `objectSnap.test.ts` covers the corner snap and threshold guard.

Still open within OT-06: touch/pen qualification, accessibility affordances and
browser coverage.

## Browser verification — gesture pipeline

`tests/e2e/object-transform.spec.ts` drives the built app in Chromium against an
injected document (`tests/e2e/fixtures/floating-objects-state.json`) that holds
one floating image and one floating text box at fixed page-space anchors. The
app is built with `VITE_OASIS_CANVAS_DEBUG=1 npm run build:app` and served by
`vite preview`. Geometry comes from `window.__oasisCanvasDebug`; because that
snapshot is only rebuilt during hit testing, every read first clicks a neutral
canvas point.

| Test | Observed in the browser |
| --- | --- |
| floating image drag | With Alt held (snapping bypass), a 48/32 px pointer move translates the painted frame by exactly 48/32 px; one undo restores the original anchor. |
| floating image rotate | Dragging the rotate handle a quarter turn sets rotation and one undo restores 0°. |
| floating image resize | Dragging the SE handle grows width/height by the pointer delta while the opposite corner stays fixed. |
| floating text box drag | A canvas pointerdown on the box body moves it by the pointer delta and one undo restores the anchor. |
| cross-page drag (image + text box) | `object-transform-multipage.spec.ts` drags each floating object onto the next page: the object run moves to a paragraph on that page, the grabbed point stays under the cursor, and one undo restores the page, anchor paragraph and placement. |
| repeated header instance | `object-transform-instances.spec.ts` anchors an image in the default header so it paints on six pages with one object identity. Selecting the page-2 occurrence places the overlay on that occurrence, dragging it moves every painted instance with one undo, and dragging it across pages stays inside the header story (pure translation by the pointer delta). |
| repeated footer instance | The same image anchored in the default footer (`floating-objects-footer-state.json`): selecting the page-2 occurrence targets that instance with a `data-zone="footer"` anchor marker, and dragging it to page 1 stays inside the footer story as a pure translation by the pointer delta, with one undo restoring every occurrence. |
| first/even header variants | `floating-objects-header-variants-state.json` gives each story kind its own image: page 1 paints the first-page variant, even pages the even-page variant and odd pages the default. Selecting the page-2 occurrence targets the even variant (overlay on that page, marker on its anchor line), dragging it moves only the even occurrences, and one undo restores them. |
| table-cell anchor | `object-transform-table-cell.spec.ts` anchors a floating image in a table cell (`floating-objects-table-cell-state.json`): selection targets its painted frame, the marker sits on the cell paragraph's line, and a same-page drag translates it by the pointer delta while the run stays in the cell; one undo restores it. |

Defects found and fixed by this evidence:

1. **Resize drift (OT-03).** `createResizeSession` re-applies an absolute size
   on every pointer move, and `resizeSelectedImage` / `resizeSelectedTextBox`
   derived the offset shift from the already-resized object. A 36 px width
   increase grew the object *and* translated it by +45/+22.5 px in the browser
   (stored offsets 80/40 px → 125/62.5 px). The session now passes the total
   delta measured from the captured start frame, and both commands accept
   `widthDelta`/`heightDelta`, falling back to current-vs-next for one-shot
   callers. `objectResizeWiring.test.ts` pins repeated live applications for
   both object kinds.
2. **Text-box drag accumulation (OT-04).** `startTextBoxBodyDrag` stored
   `deps.state` directly. In the app that is a live proxy whose identity never
   changes, so each pointer move re-applied the full delta against the current
   box (a 40 px drag moved it roughly 140 px). The session now captures
   `deps.cloneState(deps.state)` like the image drag;
   `objectTextBoxDrag.test.tsx` reproduces the proxy-backed case.
3. **Text-box body drag was not wired.** `createEditorInteractionRuntime` did
   not forward `textBoxOps` to the surface events, so `startTextBoxBodyDrag`
   was never called. The runtime now passes it; touch/pen stays select-only.
4. **Repeated-instance selection fell back to page 1 (OT-02).** The selection
   overlay disambiguates repeated occurrences with the caret hint, but a
   pointer hit on an image or text box never reported one, so a header object
   selected on page 2 drew its handles over the page-1 occurrence. The hit
   service now carries the painted `pageIndex`, and the surface handlers report
   that occurrence as the visual hint before the overlay geometry is computed.
   `objectInstanceHint.test.tsx` pins both object kinds.
5. **Header drag jumped by the page-to-body distance (OT-04).** A header object
   repeats on every page, so its offsets are measured from the header's own
   reference origins. `captureFloatingReanchorTarget` still resolved a body
   paragraph on the drop page and returned offsets rebased onto *that* anchor;
   the object command cannot move a run across stories, so it fell back to
   applying the body-relative offsets to the header run. Dragging a header
   image from page 2 to page 3 moved it 1124 px further than the pointer. The
   runtime now refuses to reanchor anything outside the main story, and the
   browser test asserts the drag is a pure translation by the pointer delta
   (it reported `1124` before the guard).

6. **First/even header variants selected the default story object (OT-02).**
   Clicking an even-page header occurrence hit the right paragraph, but
   `applyWithZone` never switched `activeHeaderFooterStory`, so the editable
   stream (scoped to the default story) remapped the selection onto the
   default header's paragraph and the overlay landed one page-pitch
   (1124 px) away. The surface events now resolve the story kind owning the
   clicked paragraph and activate it on both the zone-transition and
   same-zone paths. The browser probe showed selection in
   `paragraph:even-header-image` with story `evenPage` after the fix, and the
   variant test fails with the fix disabled.

Still missing from browser coverage: autoscroll traces, pen/touch input and
accessibility affordances.

## Gates run

OT-00/OT-01 slice:

```text
npm run typecheck     OK
eslint src/core/geometry   OK (0 errors, 0 warnings)
npx vitest run --project core   410 files passed, 2735 passed, 4 expected fail, 4 skipped
npx vitest run --project ui     102 files passed, 573 passed, 5 expected fail
node scripts/check-import-graph.mjs   OK — 1002 modules, 0 cycles, no core→ui edges
npm run audit:ribbon   OK — 551 crosswalk features against 522 pinned entries
```

OT-02 scene/identity + cursor slice (2026-12-09):

```text
npm run typecheck     OK
eslint (changed src files)   OK (0 errors, 0 warnings)
npx vitest run --project core   411 files passed, 2752 passed, 4 expected fail, 4 skipped
npx vitest run --project ui     103 files passed, 583 passed, 3 expected fail
node scripts/check-import-graph.mjs   OK — 1004 modules, 0 cycles, no core→ui edges
npm run audit:ribbon   OK — 551 crosswalk features against 522 pinned entries
```

OT-03 gesture-lifecycle + precision slice (2026-12-09):

```text
npm run typecheck     OK
eslint (changed src files)   OK (0 errors, 0 warnings)
npx vitest run --project core   414 files passed, 2784 passed, 2 expected fail, 4 skipped
npx vitest run --project ui     105 files passed, 594 passed, 1 expected fail
node scripts/check-import-graph.mjs   OK — 1006 modules, 0 cycles, no core→ui edges
npm run audit:ribbon   OK — 551 crosswalk features against 522 pinned entries
```

OT-03 wiring + OT-04 anchor + OT-05 contour slice (2026-12-09):

```text
npm run typecheck     OK
eslint (changed src files)   OK (0 errors, 0 warnings)
npx vitest run --project core   421 files passed, 2833 passed, 4 skipped (0 expected fail)
npx vitest run --project ui     106 files passed, 606 passed (0 expected fail)
node scripts/check-import-graph.mjs   OK — 1009 modules, 0 cycles, no core→ui edges
npm run audit:ribbon   OK — 551 crosswalk features against 522 pinned entries
```

OT-06 rotated snapping + autoscroll + margin/column guides + resize snapping, OT-04 cross-page reanchor for images and text boxes, OT-05 core line-flow/indentation, OT-02 rotated hit testing (2026-12-10):

```text
npm run typecheck     OK
eslint (changed src files)   OK (0 errors, 0 warnings)
npx vitest run --project core   425 files passed, 2879 passed, 4 skipped (0 expected fail)
npx vitest run --project ui     110 files passed, 631 passed (0 expected fail)
node scripts/check-import-graph.mjs   OK — 1012 modules, 0 cycles, no core→ui edges
npm run audit:ribbon   OK — 551 crosswalk features against 522 pinned entries
npm run build         OK — app bundle, UMD/CJS lib and d.ts emit all succeed
```

Browser gesture slice, resize-basis and text-box drag fixes (2026-12-10):

```text
npm run typecheck     OK
eslint (changed src files)   OK (0 errors, 0 warnings)
npx vitest run --project core   425 files passed, 2881 passed, 4 skipped (0 expected fail)
npx vitest run --project ui     110 files passed, 632 passed (0 expected fail)
node scripts/check-import-graph.mjs   OK — 1012 modules, 0 cycles, no core→ui edges
npm run audit:ribbon   OK — 551 crosswalk features against 522 pinned entries
npm run build         OK — app bundle, UMD/CJS lib and d.ts emit all succeed
npx playwright test --config playwright.e2e.config.ts \
  tests/e2e/object-transform.spec.ts --project=desktop   4 passed
```

Cross-page and repeated-instance browser coverage (2026-12-10):

```text
npm run typecheck     OK
eslint (changed src files)   OK (0 errors, 0 warnings)
npx vitest run --project core   425 files passed, 2883 passed, 4 skipped (0 expected fail)
npx vitest run --project ui     113 files passed, 642 passed (0 expected fail)
node scripts/check-import-graph.mjs   OK — 1012 modules, 0 cycles, no core→ui edges
npm run audit:ribbon   OK — 551 crosswalk features against 522 pinned entries
npm run build         OK — app bundle, UMD/CJS lib and d.ts emit all succeed
npx playwright test (object-transform*, desktop)   23 passed (incl. 2 visual pixel gates)
npx playwright test object-transform.touch.spec.ts --project=touch   3 passed
npx playwright test --config playwright.object-xbrowser.config.ts \
  (object-transform single+multipage+instances) --project=firefox   18 passed
npx playwright test --config playwright.object-xbrowser.config.ts \
  (object-transform single+multipage+instances) --project=webkit    18 passed
```

The Playwright run is behavioural evidence only: it shows the wiring works in a
real browser.

Performance characterization (2026-12-10, local preview build, multipage
fixture, 60-step Alt-drag): median pointermove round-trip 33 ms, p95 37 ms,
max 55 ms (Playwright CDP dispatch dominates, so this is an upper bound on
handler+paint cost, not a handler-only measurement), and exactly 60 canonical
state writes for 60 moves. After the OT-03 transient preview (same probe):
0 state writes across the 60 moves, exactly 1 commit write on pointerup,
overlay tracking the preview exactly, median 17 ms / p95 19 ms per move. No
16.7 ms budget is claimed (CDP dispatch still dominates the measurement).

## Next

1. OT-02 (partial): migrate canvas painting and hit testing onto the scene.
   Browser coverage now spans default/first/even headers, the default footer
   and table-cell anchors.
2. OT-03 (partial): move/resize/rotate gestures preview transiently via
   `dragPreview.ts`; remaining work is consolidating the per-object paint
   paths behind one preview surface. Gesture wiring is covered by the
   Playwright spec.
3. OT-04 (partial): touch. Body-drag settling after a
   cross-page reanchor is implemented, as are first/even header and footer
   browser coverage. The anchor
   marker, drag-to-reanchor with a bounded settle pass, lock restrictions
   (`wp:anchor@locked`) and story restrictions are implemented; free
   image/text-box drag, grabbed-point preservation, reference switches and
   cross-page reanchor for both object kinds are implemented.
4. OT-05 (partial): PDF parity is exercised by `pdfUpwardFloatParity.test.ts`
   (the PDF content stream shifts the preceding line by the float width, since
   export shares `projectDocumentLayout`). The effect-extent audit is closed (nothing renders
   imported effect extents; export writes zeroes), and bounded reflow is
   implemented as the two-pass layout above with a determinism test. Contour
   validity, rotated bounds, scanline interval carving, line-flow composition
   and indentation are implemented in core.
5. OT-06 (partial): keyboard equivalents for the resize/rotate
   handles (ribbon numeric fields and arrow-key nudge cover size/position);
   the draggable anchor marker is a labelled focusable button. Browser coverage
   for touch (tap selects, drag is select-only) and for keyboard nudge
   (1px / 10px with Shift, Alt+Arrow by paragraph) is in
   `object-transform.spec.ts`. Nudge,
   page/margin/column/object snapping, resize snapping and autoscroll are
   implemented.
6. OT-07 (partial): synthetic DOCX anchor round-trip is covered by
   `docxFloatingAnchorRoundTrip.test.ts` (locked/behindDoc/layoutInCell/
   allowOverlap/relativeHeight/distances and page/margin offsets survive
   import -> export -> import). The extended corpus now includes
   `floating-upward.docx`; measured locally against WordCraft CLI 0.6.1
   (commit cbfd38bf): page counts agree exactly across all 15 fixtures
   (`check-wordcraft-oracle.mjs --max-line-delta=0` passes), WordCraft
   `inspect` reports the object at x=0, y=-67.5pt, w/h=150x90pt with
   column/paragraph references and square wrap — the Oasis model values in
   points. Line counts differ informationally (Oasis 10 PDF text lines vs
   WordCraft 8 laid-out lines on this fixture; the oracle only gates page
   counts outside plain-text fixtures). Public API surface is unchanged by
   OT work (no new exports; floating operations remain reachable through the
   existing builtin-command registry types, and `npm run build` emits the
   lib d.ts cleanly). Visual gates exist as deterministic canvas/screenshot
   pixel assertions (`object-transform-visual.spec.ts`: selection-border blue
   pixels and painted image content), not font-fragile PNG baselines. Still
   open: legacy cleanup beyond the gesture sessions, paint-path consolidation.
