# Object Interaction Engine 3.0 — validation report

Evidence for [object-interaction-engine-3.0.md](./object-interaction-engine-3.0.md).
Measured on `celsowm/oasis-editor` at base commit `21011c07` plus the
Engine 3.0 changes, committed locally in six slices (see §7; not pushed).
Nothing here is claimed beyond what was executed.

## 1. Baseline reproduction (before changes)

A temporary probe spec drove the pre-change build in Chromium and recorded,
for the floating image (180×90, rotation 0, DPR 1, zoom 100%):

| Observation | Result |
| --- | --- |
| Handle centers vs frame corners/edges | **every handle off by exactly (2, 2)px** (inward) — the 2px border width |
| Cursor mid-resize (pointer over canvas at each sampled step) | `text` at every step (I-beam during resize) |
| Anchor | 8×8px solid blue square/dot |
| Pointer capture | none in resize/rotate/crop sessions (code inspection; only the anchor marker and unrelated ruler/balloon code called `setPointerCapture`) |
| Crop `pointercancel` | committed a history entry (code inspection) |
| Mid-resize overlay visibility | visible at coarse sampling for the floating path, **but** DOM rect measured `left: 210px` vs painted frame at `842px` — overlay displaced by the surface origin and clipped (found during 3.0 validation, §3) |

## 2. Test commands and results

| Command | Result |
| --- | --- |
| `npm run typecheck` | OK (0 errors) |
| `npx eslint` on all changed `src` files | clean (prettier `--fix` applied to changed files only) |
| `npx vitest run --project ui` | **117 files / 667 tests passed** (incl. new `interactionCursor`, `objectCropSession`; updated anchor-position assertions) |
| `npx vitest run --project core` | 2885 passed, 4 skipped, 1 timeout flake in `docxImport.shapes` (5s test timeout under load; passes isolated — unrelated area, no core files changed) |
| `node scripts/check-import-graph.mjs` | OK — 1016 modules, 0 cycles, no core→ui edges |
| `npm run audit:ribbon` | OK (551 crosswalk / 522 pinned; no ribbon files touched) |
| `VITE_OASIS_CANVAS_DEBUG=1 npm run build:app` | OK |
| Playwright Chromium (`playwright.e2e.config.ts`, desktop): `object-interaction.spec.ts` (new, 8 tests) | **8 passed** |
| Playwright Chromium: `object-transform.spec.ts`, `-multipage`, `-instances`, `-table-cell`, `-autoscroll`, `-visual` | **22 passed** (visual border test updated to sample between the now-white handles — same assertion, correct sample points) |
| Playwright touch project: `object-transform.touch.spec.ts` | **3 passed** |
| Playwright Firefox (`playwright.object-xbrowser.config.ts`): `object-interaction` + `object-transform` | **14 passed** |
| Playwright WebKit (same config): `object-interaction` + `object-transform` | **14 passed** |
| **Real Safari 27.0.1** (this Mac, DPR 2) via `osascript` + JavaScript-from-Apple-Events against the local build (`dist-app` served on 127.0.0.1:4317, fixture injected pre-boot): handle/knob precision at 0° and 45°, mid-resize overlay/cursor/cleanup | **all measurements exact** (see §3); screenshots in §4 |
| `safaridriver` session creation | blocked: session creation times out at exactly 30s; see §6 (corrected in 3.1: the Remote Automation setting was in fact ON; the authenticated `safaridriver --enable` step was outstanding) |

## 3. Geometry precision measurements

All measurements are `getBoundingClientRect()` centers in client CSS px,
compared against frame points computed from the overlay's own rect (rotation
0 / 150% zoom) or from `center + R(θ)·local` using the snapshot's committed
rotation (rotated case). Browser gate tolerance: ≤0.5px axis-aligned, ≤1px
rotated/zoomed (subpixel rendering of rotated 28px buttons).

| Scenario | Before | After |
| --- | --- | --- |
| 8 handles, rotation 0, DPR 1, zoom 100% | error (2.00, 2.00)px on every handle | **0.00px on all 8 handles** |
| Rotation knob on local north axis, 24px beyond top edge | stem bottom ended 2px short of the outline (padding-box anchored) | center exact; stem ends at the outline's outer edge by construction |
| Handles + knob after rotating ≈45° (committed rotation read from snapshot) | not measurable as a set (2px systematic error + cursor wrong) | within 1px budget on all 8 handles and the knob |
| 150% editor zoom, DPR 2 context | not measured | within 1px budget (knob offset scales with zoomed content: 36 client px = 24 layout px) |
| Mid-resize overlay vs pointer-derived frame (SE drag, NW corner invariant) | overlay displaced −632px/−218px (surface origin), clipped invisible | NW corner fixed ≤1.5px, width/height follow pointer ≤1.5px at every sampled step (inside object / outside object / over text) |
| **Real Safari 27.0.1, DPR 2** (osascript-driven): 8 handles at rotation 0 | — | **0.00px max axis error**; knob 0.00px; anchor badge 22×22 with glyph |
| **Real Safari 27.0.1, DPR 2**: handles + knob after rotating to exactly 45° | — | **0.00px max axis error** on all 8 handles and the knob |
| **Real Safari 27.0.1, DPR 2**: mid-resize steps (inside / outside / over text) | — | overlay exactly pointer-derived (NW err 0.00, w/h exact at all steps); computed cursor `nwse-resize` over canvas/text; owned cursor rule installed during, removed after `pointerup` |

## 4. Mid-gesture evidence

`tests/e2e/object-interaction.spec.ts` asserts state **during** gestures,
not only after release:

- sampled at three pointer positions during one resize (Alt held): overlay
  visible, anchor visible, computed cursor at the pointer is `nwse-resize`,
  the owned cursor style rule is installed, overlay geometry matches the
  pointer-derived frame; pointermove events are retargeted to the SE handle
  (DOM capture proof); after `pointerup` the cursor rule is gone.
- Escape mid-resize restores the original 180×90 frame and keeps the
  selection and anchor (crop Escape/cancel/no-op history behavior is
  covered in `objectCropSession.test.tsx`).
- Anchor drag: destination highlight visible and marker
  `data-drop-target="valid"` **while the pointer is still down**; drop
  reanchors; locked fixture shows the lock badge and `data-locked="true"`.

Screenshots (in [`object-interaction-evidence/`](./object-interaction-evidence/)):

- `selected-floating-image.png` — white handles centered on the outline,
  rotation knob + stem on the north axis, anchor glyph badge in the margin.
- `mid-resize.png` — overlay and active (filled) SE handle tracking the
  enlarged painted frame mid-gesture; anchor still visible.
- `anchor-drag-target.png` — destination paragraph dashed highlight and
  valid-state anchor badge during the drag.
- `zoom150-dpr2-selected.png` — selection at 150% zoom on a 2× display.
- `safari-selected.png` / `safari-mid-resize.png` — real Safari 27 (DPR 2)
  selection and mid-resize states, cropped from full-screen captures of the
  osascript-driven window (anchor badge at the crop's left edge).

## 5. Performance

No new benchmark was run for 3.0 and none is claimed. The OT-03 probe
recorded in [object-transform-implementation-evidence.md](./object-transform-implementation-evidence.md)
(median 17ms / p95 19ms per move under CDP dispatch, 0 canonical writes
during preview, exactly 1 commit write) remains the reference; 3.0 does not
change the per-move work (one store write + snapshot patch + rAF repaint)
and adds no per-move layout reads. The commit-order swap is O(1).

## 6. Known limitations and unverified scenarios

- **Real Safari was tested via osascript, with one honest caveat.**
  Safari 27.0.1 on this Mac was driven through AppleScript JavaScript
  (`AllowJavaScriptFromAppleEvents` is enabled) against the local build:
  layout, CSS transforms, hit-test geometry, computed cursors and the owned
  cursor rule are all real Safari rendering (§3). The events were synthetic
  (untrusted `PointerEvent`s dispatched from JS), so DOM pointer-capture
  *retargeting* could not be proven in Safari — capture calls with a
  synthetic pointer id are correctly rejected by the engine and swallowed
  by the guarded helpers, with window listeners carrying the gesture.
  Trusted-input retargeting is proven in Chromium instead. `safaridriver`
  could not create a session (creation times out at exactly 30s), so no
  trusted-input Safari drag was performed. Playwright WebKit results
  above remain separate evidence, not a Safari substitute.

  > **3.1 correction (2026-12-11):** the blocker was misdiagnosed in the
  > original text. "Allow Remote Automation" was verified **enabled**
  > (`AllowRemoteAutomation=true`, set 2026-10-27, before the running
  > Safari instance started). The outstanding step is the authenticated
  > `safaridriver --enable` (tty password), which cannot be completed by
  > an agent. See `object-interaction-engine-3.1-validation.md` §6.
- **Two simultaneous editor instances** are verified at the store seam
  (`interactionCursor.test.ts`: two scoped stores never see each other's
  previews/epochs) and by construction (one store per `OasisEditorApp`,
  threaded to that instance's layout/sessions/painters). A browser test
  mounting two full editors on one page was not added — no existing harness
  mounts two apps; this remains the main unverified integration.
- **Inline-object resize preview** now flows through the same patch +
  painter seams as floating objects, but no browser gate asserts it (the
  object-transform fixtures carry floating objects). Session-level preview
  behavior is unit-covered.
- **Page ≥2 resize painting** is corrected by construction (center+delta
  placement) and the overlay side is covered by the multipage suites'
  final-geometry assertions; a pixel assertion of page-2 mid-resize paint
  was not added.
- Zoom matrix validated at 100% and 150%; DPR at 1.0 and 2.0. Other levels
  (50–200%, DPR 1.25–3.0) were not individually run; the geometry is
  zoom/DPR-invariant by construction (CSS px throughout, canvas backing
  store handled by the existing renderer).
- Dark theme: handles/badges were not screenshot-verified in dark mode;
  colors are tinted fills + white handle faces chosen to read on both
  paper colors, but this is design reasoning, not measurement.
- The flaky `docxImport.shapes` timeout (see §2) is pre-existing under
  machine load and unrelated to this change set.

## 7. Change inventory (base `21011c07`, committed locally, not pushed)

Sliced commits (infrastructure → sessions → wiring → presentation → tests → docs):

- `78d6d8b5` refactor(objects): interaction cursor / capture helpers / scoped preview store
- `42dc4678` fix(objects): capture + cursor ownership in all object gestures; crop cancel semantics
- `c634024d` refactor(objects): scoped-store threading, preview coordinate-space fix, anchor destination feedback
- `c36fbb9a` style(objects): precision selection handles, stem, anchor glyph badge
- `67102149` test(objects): crop lifecycle tests and Engine 3.0 browser gates
- `1dcf1bcc` docs(objects): this report set (hashes as rebased onto 103c5afa)

Infrastructure: `src/app/controllers/interactionCursor.ts` (new),
`pointerGesture.ts` (capture helpers), `ui/canvas/dragPreview.ts` (scoped
store factory). Sessions/ops: `createResizeSession.ts`,
`createRotateSession.ts`, `createCropSession.ts`, `useEditorImageOperations.ts`,
`useEditorTextBoxOperations.ts`, `useEditorAnchorMarker.ts`,
`useEditorLayout.ts` (scoped store, inline patch, coordinate fix, null-snapshot
guard). Wiring: `OasisEditorApp.tsx`, `app/createEditorDocumentRuntime.ts`,
`app/createEditorInteractionRuntime.ts` (anchor target signal + `targetFrame`),
`app/buildEditorViewProps.ts`, `OasisEditorEditor.tsx`,
`OasisEditorEditorProps.ts`, `editorUiTypes.ts`. Canvas: `CanvasEditorSurface.tsx`,
`canvasPageRenderer.ts`, `canvasBlockPainter.ts`, `canvasParagraphPainter.ts`,
`canvasTextBoxPainter.ts`, `paragraph/canvasInlineImage.ts` (store threading +
center/delta placement). Presentation: `overlays/FloatingAnchorMarkerOverlay.tsx`,
`styles/oasis-editor/surface.css`. Tests: new `object-interaction.spec.ts`,
`interactionCursor.test.ts`, `objectCropSession.test.tsx`; updated
`objectSelectionOverlay.test.tsx`, `object-transform-visual.spec.ts`.
Docs: this file, `object-interaction-engine-3.0.md`, evidence screenshots.

Commits are local only (six slices, infrastructure first per `AGENTS.md`);
nothing was pushed — push remains subject to the repository's CI-wait
protocol.
