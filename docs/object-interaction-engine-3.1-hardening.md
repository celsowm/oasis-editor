# Object Interaction Engine 3.1 — architectural hardening

Companion to [object-interaction-engine-3.0.md](./object-interaction-engine-3.0.md)
and [object-interaction-validation-report.md](./object-interaction-validation-report.md).
This document records what the independent review of Engine 3.0 confirmed,
what was actually defective (vs. already correct), and the architectural
changes 3.1 made. Measured evidence lives in
[object-interaction-engine-3.1-validation.md](./object-interaction-engine-3.1-validation.md).

Base: `a32ac48e` (release 0.0.514). The pure geometry core
(`core/geometry/objectTransform|objectResize|objectRotate|objectGesture`)
was verified sound in 3.0 and is untouched again; all 3.1 changes are in
the gesture-ownership, presentation, wiring, CI and test layers.

## 1. Confirmed defects found by the review (all fixed)

| # | Defect | Evidence | Fix |
| --- | --- | --- | --- |
| D1 | `object-transform-qualification.yml` never executed `object-interaction.spec.ts` or `object-transform-visual.spec.ts`; path filters omitted most Engine 3.0 files | workflow inspection | suites added to Chromium (desktop+touch, one invocation so artifacts survive) and Firefox/WebKit jobs; path filters widened conservatively (`src/app/controllers/**`, `src/ui/app/**`, styles, surface, configs) |
| D2 | Resize `handlePointerCancel` ignored pointer ownership — a secondary pointer's cancel terminated the primary resize | `createResizeSession.ts:373` pre-fix | ownership filter (mirrors crop) |
| D3 | Same defect in rotate; same in text-box body drag (shared blur handler); anchor drag had **no** `pointercancel` path at all (browser-takeover strands the drag + cursor claim) | code audit | all filtered by owning pointer; anchor drag also gained Escape cancel |
| D4 | Resize/rotate pushed a history entry when the owning paragraph vanished before commit and the canonical write was skipped (phantom history) | code audit of both commit paths | history now requires an applied canonical write (`applied` flag); skipped commits log a warning |
| D5 | No cross-controller mutual exclusion: sessions guarded only their own `active` flag, so a second finger could start a second gesture on a different controller (shared preview store, cursor stack and history corruption) | audit | editor-scoped interaction coordinator (§2) |
| D6 | Null-snapshot selection guard keyed only on an active preview — armed phase (pre-first-move) and crop (never uses the preview store) could blank the overlay on a transient outage | `useEditorLayout.ts:437` pre-fix | guard also keys on coordinator activity |
| D7 | Disposing an editor mid-gesture leaked window listeners, pointer capture, the owned cursor rule and the coordinator lease | two-editor browser test (cursor rule survived dispose) | disposal funnel stops every session (§4) |
| D8 | Table corner/drag and text drag owned private document-wide cursor mechanisms (body style writes / private `<style>` element) | audit | migrated onto the centralized `interactionCursor` stack |
| D9 | Handle hit targets scaled linearly with zoom: 14px client at 50% (hard to hit), 56px at 200% (overlapping, visually heavy) | measurement (§9 in validation doc) | clamped counter-scale policy (§5) |
| D10 | Anchor drag gave no feedback for illegal destinations (cursor stayed `grabbing`, badge unchanged) | audit | `not-allowed` cursor claim + explicit invalid badge state (§6) |

Already correct (verified, unchanged): crop `pointercancel` ownership,
surface/table/text-drag ownership filters, image body-drag cancel filter,
commit-before-preview-clear ordering, surfaceRect coordinate seams,
scene-based occurrence resolution (OT-02).

## 2. Interaction coordinator (`app/controllers/interactionCoordinator.ts`)

One lease slot per editor instance:
`acquire(mode) -> release | null`, `activeMode()`, `isActive()`.
Modes: `text-selection`, `text-drag`, `object-drag`, `object-resize`,
`object-rotate`, `object-crop`, `object-reanchor`, `table-resize`,
`table-drag` (the mission's suggested set plus `table-drag`).

Semantics that make rejection side-effect free:

- Controllers acquire **after** their validation guards and **before** any
  state mutation (selection writes included — the image pointer-down
  wrapper checks `isActive()` before its selection `applyState`).
- Release is idempotent and identity-checked: a stale release cannot evict
  a newer holder (`lostpointercapture` after commit, disposal races).
- Release funnels through each controller's existing terminal path
  (`stop` / `finishBodyDrag` / `clearImagePointerTracking` / table
  `stop` / text-drag `stopDrag`).

Wiring: `OasisEditorApp` creates one coordinator beside the scoped preview
store and threads it through both runtimes to every gesture controller.
Surface pointer presses *yield* while a gesture owns the editor (the
owning press already passed through when the slot was free; any later
press is competing by definition). Text selection itself does not acquire
— it is the default path object/table controllers preempt during the same
dispatch — but text *drag* acquires `text-drag`.

Fallback: ops factories constructed without a threaded coordinator (unit
tests, standalone compositions) substitute a local coordinator, so
same-family sessions still exclude each other; cross-family exclusion
(image vs text-box) requires the threaded instance, which every real
editor (`OasisEditorApp`) provides.

Cursor arbitration across instances remains the document-level stack in
`interactionCursor.ts`: the browser shows one cursor per document, claims
from all editors join one stack in acquisition order, innermost wins,
out-of-order/double release is safe by identity (§3 of that module's doc).

## 3. Pointer ownership

Every gesture controller now filters move/up/cancel/lost-capture through
its owning pointer:

- Sessions (`createPointerGesture.owns`): resize, rotate, crop.
- Direct `pointerId` checks: image body drag, text-box body drag, anchor
  drag, surface text selection (`activePointerId`), table resize/corner/
  drag, text drag.
- `pointercancel` is ownership-filtered everywhere; `blur` remains an
  unfiltered whole-gesture cancel (correct: blur has no pointer).

Invariants pinned by unit tests (secondary move/cancel/up isolation for
resize/rotate/crop/anchor), CDP multi-touch browser tests (trusted two-
finger resize + cancel, knob-press rejection), and the coordinator suite.

## 4. Disposal

`createEditorInteractionRuntime` registers an `onCleanup` funnel stopping
every session: image/text-box resize/rotate/crop/body, anchor drag,
table resize/corner/drag, text drag, surface dragging. Stop is
teardown-only (no canonical writes, no history): a crop interrupted by
disposal keeps the last per-move applied crop without an undo entry —
the same semantics as the pre-existing stop-on-mode-exit path. The
two-editor browser test disposes editor B mid-rotate and asserts the
cursor rule is released and editor A remains fully operational.

## 5. Handle sizing policy (§9)

Policy: **counter-scale manipulation controls against zoom, clamped to
[0.5, 1.5]**. The zoom layer (`OasisEditorEditor`) publishes
`--oasis-handle-scale = clamp(1/z, 0.5, 1.5)` and its inverse as CSS
variables on the scroll-content element; handle/knob transforms append
`scale(var(--oasis-handle-scale))` (center-origin, so centers stay exactly
on frame points), the rotation stem's height is compensated by the
inverse variable (knob-center→outline stays 24 content px), and the
anchor badge scales identically.

Measured client hit-target sizes: 21.0px at 50% zoom, 28.0px at 100%,
28.0px at 200% (was 14/28/56). Word keeps manipulation affordances near
constant screen size; full constant-size (unclamped 1/z) was rejected
because at 200% the 28px target would shrink to 14 content px (visual
circle 6px — too small to read) and at 50% grow to 56 content px
(overlapping neighbours on small objects). The clamp keeps both visual
and hit geometry sane across the supported 50–200% range; centers are
zoom-invariant by construction (scale about each element's own center).

Product constraint discovered: the zoom control steps by 10 from 50, so
75%/125%/175% are **not reachable** through the UI (`ZOOM_MIN=50`,
`ZOOM_STEP=10` in `editorZoom.ts`). The qualification matrix covers the
reachable set (50…200 in steps, incl. extremes) and documents this
rather than simulating unreachable values.

## 6. Anchor affordances (§17)

- Invalid destination (dragging, no legal paragraph): owned cursor
  escalates to `not-allowed` (a second claim stacked over `grabbing`,
  released on reaching a valid target or drag end), and the badge renders
  an explicit red `data-drop-target="invalid"` state. Dropping there (or
  Escape) commits nothing (unit + browser tests).
- A new `anchorDragActive` signal (controller `onDragActiveChange`)
  distinguishes dragging-invalid from idle, which the target signal
  (null in both states) cannot.
- Badge counter-scales with the handles (§5): 16.5px client at 50% zoom,
  22px at ≥100%. Visual weight/positioning otherwise unchanged from 3.0
  (22px glyph badge, 6px margin gap, lock badge for `wp:anchor@locked`);
  header/footer locked behaviour covered by the 3.0 locked-header gate.
- Known residual: at very small zoom the badge+glyph remain small
  (16.5px client at 50%); acceptable per the clamp policy.

## 7. Selection identity (§5 audit)

No document-model change was needed. Current identity layers:

- **Selection**: `EditorPosition {paragraphId, runId, offset}` ranges —
  stable across relayout/repagination; text edits transform positions
  through the normal selection machinery.
- **Occurrence**: `layoutProjection/objectScene.ts` builds per-paint
  `PlacedObject {objectId, instanceId(zone/page/column/cell/ordinal),
  frame}`; `resolvePlacedInstance` maps the caret visual hint to an
  occurrence with deterministic tie-breaks and stale-hint fallback
  (OT-02). Header/footer repetitions resolve by zone+ordinal.
- **Gesture binding**: sessions capture `(paragraphId, paragraphOffset)`
  at pointer-down. Offsets cannot change mid-gesture (no text edits occur
  while a pointer is captured); external state replacement that removes
  the paragraph makes commit skip cleanly (D4).

Ownership rules now documented and enforced:

- Failure to resolve geometry (null snapshot, pending relayout, stale
  hint) ⟹ keep last selection boxes while a gesture/coordinator is
  active (D6); never treated as deselection.
- Explicit deselection is a selection write (click-away, Delete clearing
  the run) — only those clear the overlay.
- Object deletion invalidates the selection range through the editing
  commands; scene resolution then returns null and the overlay hides on
  the next successful sync. No stale geometry is substituted beyond the
  active-gesture window.
- Editor focus loss does not clear object selection (selection is state,
  not focus); blur *cancels* an active gesture without writing selection.

## 8. Transaction integrity (§19)

- Preview gestures (resize/rotate/crop/body/anchor) write canonical state
  exactly once on pointerup (crop writes per-move by design and restores
  on cancel; its history entry is gated on actual change).
- No-op (no move / moved-back-to-start / sub-tolerance) ⇒ no history.
- Cancel/Escape/blur/lost-capture/secondary-pointer events ⇒ no history.
- Commit with unresolvable paragraph ⇒ canonical write skipped **and** no
  history (D4). History is registered only after `applyState` returns.
- Undo/redo restore geometry + selection from the stored states (browser
  triangle test exercises resize undo/redo; unit suites cover cancel and
  no-op paths for every session kind).

## 9. Preview lifecycle (§6)

Atomicity chain (unchanged seams, hardened guard): canonical frame →
armed (coordinator held, preview store still empty) → preview frames
(store + snapshot patch) → commit (canonical write first, preview clear
second) → canonical frame. The coordinator-active condition now covers
the armed window and crop in the layout sync's transient-outage guard.
A frame sampler in the browser suite records every animation frame
during resize/rotation and asserts **zero** missing-overlay frames
(33/29 frames sampled, 0 missing; see validation doc). Zoom change
mid-resize (forced invalidation) ends in safe cancellation: original
geometry intact, cursor/capture released, no commit (measured).

## 10. Cursor ownership (§11 audit)

The 3.0 centralized manager already satisfied the core invariants
(idempotent identity release, nesting, out-of-order safety — all unit
pinned). 3.1 changes: null-body guard; a host cursor set during a gesture
is no longer clobbered on release; private cursor mechanisms in table
corner/drag and text drag migrated onto the stack (D8). Remaining
documented semantics: claims are document-global (one visible cursor);
the most recent claim wins across editor instances until released.

## 11. Diagnostics (§23)

`window.__oasisCanvasDebug.getInteractionState()` (debug builds only)
returns `{activeMode, hasPreview, cursor}` from the owning editor's
coordinator/preview store/cursor stack — no document content. Registration
is last-mounted-wins under the existing singleton debug API; each editor
unregisters on cleanup. Used by the §9 pressability test.

## 12. Multiple editors (§10) and the shared fallback

Full browser test mounts two complete editors (same fixture, identical
paragraph IDs/offsets): independent selection, isolated preview/geometry
during cross-editor gestures, cursor claim lifecycle, dispose-mid-rotate
cleanup, remount freshness. The scoped preview store + coordinator are
created per `OasisEditorApp` instance; the shared module fallback store
remains only for non-editor consumers (PDF painters, unit tests) —
standalone `OasisEditorEditor` compositions that mount two instances
without threading stores would still share the fallback, which is now
documented at the store definition; the supported public entry
(`OasisEditorApp`/`createOasisEditor`) always threads per-instance state.
`createOasisEditor` itself (the bootstrap factory) constructs the app
per call, so public-API instances are isolated by construction.

## 13. Wordcraft comparison (§22, source-inspected)

Inspected at `storytold/wordcraft@56d7f3a` (Rust/egui, dual MIT/Apache —
no code copied; concepts compared only):

- **Gesture state**: Wordcraft keeps one `CanvasState` struct with
  `Option<ResizeDrag>`-style fields (`table_resize: Option<ResizeDrag>`,
  documented "from the press to its release or cancel"). Mutual exclusion
  is structural (one egui pointer + one state struct). Oasis (DOM/web)
  needs the explicit coordinator — now equivalent in guarantee, more
  modular in shape.
- **Object gestures**: `ObjectGesture::press/cursor` in `canvas/input.rs`
  dispatch object press/cursor from the same pointer path as text —
  analogous to Oasis's surface dispatch + sessions.
- **Hit resolution**: `layout.hit(page, x, y, story_hint)` mirrors
  Oasis's scene + caret-hint occurrence resolution, including stale-hint
  tolerance.
- **Caret contrast**: Wordcraft computes caret color from the paper
  luminance under the caret (`caret_contrast`, WCAG ratio) per point.
  Oasis uses theme tokens; on light paper inside a dark UI the caret
  token still has to contrast with paper, not chrome. Recorded as a
  candidate improvement, not implemented (dark-mode gates pass with
  painted-pixel assertions; paper color is theme-configurable).
- **Repaint economy**: Wordcraft caches settled page pictures to avoid
  repaint during scroll/zoom. Oasis repaints via preview epochs; measured
  frame times (median 16.7ms, p95 ≈18ms at 60Hz headless rAF) show no
  correctness need; noted as a perf optimisation candidate only.

No Oasis design was changed solely to match Wordcraft; Word remains the
behavioral reference where they differ.

## 14. Remaining limitations

- **Real Safari trusted input**: `safaridriver` session creation still
  times out at exactly 30s on this machine (probed again 2026-12-11)
  despite `AllowRemoteAutomation=true` (set 2026-10-27). The missing step
  is the authenticated `safaridriver --enable` (tty password prompt; the
  assistant cannot enter the user's password). Exact manual steps are in
  the validation doc. Real-Safari evidence for 3.1 is synthetic-event
  osascript-driven (genuine Safari layout/CSS/cursor/geometry, incl.
  zoom 50/200 counter-scale measurements); trusted-input capture
  retargeting remains proven in Chromium + Playwright WebKit only.
- Zoom values 75/125/175 are unreachable through the product zoom control
  (step 10 from 50); matrix covers the reachable set.
- Perf numbers are headless-rAF measurements on this machine, not a
  hardware-locked guarantee (see validation doc).
- Crop disposal mid-gesture retains the last per-move crop without a
  history entry (pre-existing stop semantics; §4).
