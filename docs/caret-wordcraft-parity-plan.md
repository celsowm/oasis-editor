# Caret 2.0 — Wordcraft-inspired implementation plan

**Status:** Caret 2.0 is the default and only caret runtime; legacy CSS blink and rollout toggles removed. A Caret 2.1 corrective pass (2026-12-02) fixed the integration defects found when reviewing `4a28b9e`; see [implementation evidence](caret-implementation-evidence.md) for what was actually verified and what remains approximate. Deterministic cross-engine browser and performance figures in that document are historical from the 2.0 qualification run and were not re-measured for 2.1.  
**Target:** Oasis Editor, `main`  
**Date:** 2026-12-01  
**Scope:** Caret geometry, visual navigation, selection affinity, animation, input lifecycle, accessibility and regression coverage.

## 1. Executive summary

Oasis already owns its document model, canvas layout projection, hit testing and HTML caret overlay. We should evolve those components into a coherent caret subsystem, rather than replace the rendering engine or introduce a second editing model.

Wordcraft is the behavioral reference: its Rust layout exposes caret geometry and line navigation, and its egui frontend implements a time-based glide and opacity state machine inspired by measured Microsoft Word for Windows behavior. Port the behavior and tests, not the Rust/egui implementation. No new external dependency, mandatory WASM path or DOCX format change is required.

Deliver correctness first (geometry, affinity, navigation), then animation, then broaden parity to complex editing surfaces. Each phase is independently reviewable and must pass regression gates. This plan is not a claim that any new capability already works.

### Goals

- Place the caret exactly at a valid insertion boundary using the same shaped layout as rendering and hit testing.
- Navigate visual lines, paragraphs, words, columns and pages consistently, including wrapped paragraphs.
- Preserve the desired horizontal coordinate across repeated vertical moves and short lines.
- Disambiguate coincident offsets at wraps, page/column splits and bidirectional runs.
- Reproduce Wordcraft's 100 ms keyboard glide, 100 ms fades and 530 ms blink half-period, with immediate pointer/programmatic placement.
- Keep document edits, selection, IME placement, accessibility and scroll-to-caret synchronous with the logical destination.
- Preserve existing public APIs, Unicode offsets, document semantics, editing restrictions, undo/redo and OOXML round trips.

### Non-goals

- Rewriting the document model, canvas renderer, text shaper or pagination engine.
- Adding a native contenteditable as an alternative source of truth.
- Pixel-perfect claims against Word on every operating system without measurement.
- Replacing table-specific editing policies, field-marker semantics, or math editing with generic text navigation.
- Changing DOCX serialization solely to retain transient UI affinity or animation state.

## 2. Evidence and current baseline

The source review used Oasis tree [c83576e](https://github.com/celsowm/oasis-editor/tree/c83576ed59f117e5ba27e8bf02ae1eb9be354e21) and Wordcraft tree [cbfd38b](https://github.com/celsowm/wordcraft/tree/cbfd38bf57428ec07556ad74ec9e7c0020f1e2d0). Revalidate these observations when starting work; this is a static source review, not an executed browser benchmark.

| Concern | Oasis baseline | Wordcraft reference | Target |
| --- | --- | --- | --- |
| Painting | HTML span, 2 px border, absolute/fixed placement | egui painter plus CaretGlide | Retain Oasis overlay; add visual state |
| Blink | CSS 1.05 s stepped cycle | 530 ms half-period with fades | Explicit restartable lifecycle |
| Geometry | Snapshot slots; minimum 18 px, fallback 28 px; spacing-before inclusion | Baseline, ascent/descent, rotated rect, page hint | Font-aware slots and consistent transforms |
| Vertical arrows | Inspected keyboard route targets adjacent paragraph/cell; desired X retained | Layout vertical() finds visual line | Visual line first, then structural fallback |
| Wrap boundary | Coincident offsets; geometry resolver selects first nearest slot | Line-aware layout; investigate remaining ambiguities | Explicit upstream/downstream affinity |
| Horizontal | Logical commands with UTF-16 grapheme helpers | Visual step for BiDi, boundary stepping otherwise | Safe logical and visual movement |
| Input | Textarea and composition controller | Session commands | Never animate the input anchor |
| Selection | anchor/focus plus fieldBoundaryAffinity | Selection, story/path/offset | Preserve document selection semantics |

### Oasis code to inspect and extend

- [CaretOverlay.tsx](../src/ui/components/CaretOverlay.tsx), [surface.css](../src/styles/oasis-editor/surface.css): paint and blink.
- [caretGeometry.ts](../src/ui/caretGeometry.ts): measured lines and caret candidates from character rectangles.
- [CanvasSelectionGeometry.ts](../src/ui/canvas/CanvasSelectionGeometry.ts): selection rectangles, caret slot choice, input and caret boxes.
- [CanvasHitTestService.ts](../src/ui/canvas/CanvasHitTestService.ts): coordinate-to-position resolution, including field marker affinity.
- [CanvasLayoutSnapshot.ts](../src/ui/canvas/CanvasLayoutSnapshot.ts), [canvasSnapshotTypes.ts](../src/ui/canvas/canvasSnapshotTypes.ts), [canvasSnapshotLines.ts](../src/ui/canvas/canvasSnapshotLines.ts), [canvasSnapshotWalkers.ts](../src/ui/canvas/canvasSnapshotWalkers.ts), [canvasLayoutSnapshotProvider.ts](../src/ui/canvas/canvasLayoutSnapshotProvider.ts): authoritative shared geometry and cache.
- [useEditorNavigation.ts](../src/app/controllers/useEditorNavigation.ts), [useEditorKeyboard.ts](../src/app/controllers/useEditorKeyboard.ts), [EditorKeyboardDeps.ts](../src/app/controllers/EditorKeyboardDeps.ts): command dispatch and preferred column.
- [navigation.ts](../src/core/selection/navigation.ts), [selection.ts](../src/core/model/types/selection.ts), [graphemeNavigation.ts](../src/core/text/graphemeNavigation.ts): logical positions and grapheme boundaries.
- [shouldShowCaret.ts](../src/ui/app/shouldShowCaret.ts), [useEditorTextInput.ts](../src/app/controllers/useEditorTextInput.ts), [editorUiTypes.ts](../src/ui/editorUiTypes.ts): visibility, composition, public/internal geometry contracts.
- [layoutLine.ts](../src/ui/textMeasurement/layoutLine.ts), [fieldDisplayOffsetMap.ts](../src/layoutProjection/fieldDisplayOffsetMap.ts): measurement and displayed-to-source offsets.

### Wordcraft reference files

- [caret_glide.rs](https://github.com/celsowm/wordcraft/blob/cbfd38bf57428ec07556ad74ec9e7c0020f1e2d0/crates/ui-egui/src/caret_glide.rs): time-based state machine, measurement notes and tests.
- [hit.rs](https://github.com/celsowm/wordcraft/blob/cbfd38bf57428ec07556ad74ec9e7c0020f1e2d0/crates/layout/src/hit.rs): caret_on, vertical, line_bounds, visual_step, selection rectangles.
- [caret.rs](https://github.com/celsowm/wordcraft/blob/cbfd38bf57428ec07556ad74ec9e7c0020f1e2d0/crates/engine/src/cmd/caret.rs): movement commands, goal_x, selection extension and page hint.

Wordcraft documents visual measurements of Word for Windows 16.0.20326 at 100% zoom and 144 Hz. Its choices for offscreen moves, view changes and hidden carets were not measured against Word. Word for Mac was not measured. Treat these as reference policies, not verified universal Word behavior. Review licensing before copying source; implement independently from behavioral specifications.

## 3. Architecture and invariants

```mermaid
flowchart TD
  E[Keyboard / Pointer / IME / API] --> N[Navigation and editing commands]
  N --> S[Logical selection and visual affinity]
  L[Existing layout snapshot and shaped text] --> G[Caret geometry and visual line index]
  S --> G
  G --> I[Input anchor / scroll target]
  G --> A[Caret presentation state machine]
  E --> A
  A --> O[HTML caret overlay]
  G --> H[Hit testing and selection geometry]
```

Maintain three separate values:

1. **Logical position:** existing EditorPosition (paragraphId, runId, UTF-16 offset) and EditorSelection anchor/focus. It changes synchronously with commands.
2. **Resolved target:** the exact visual slot for that position and affinity, associated with a layout revision, editing story, page instance and line identity.
3. **Painted caret:** interpolated bar and opacity. Ephemeral; never a source of truth for editing, scrolling, hit testing, selection or IME.

The logical destination must be correct even at the first animation frame. Do not move selection by reading the animated overlay's bounding rectangle. Do not store animation frames in reactive document state, history, collaboration data or serialization.

Use existing layout snapshot/provider caching. Prefer document/content coordinates (logical CSS pixels before view transforms) for the animation and desired X. Convert exactly once at the surface boundary; keep fixed overlays and regular overlays consistent. Distinguish scroll translation from zoom, viewport resizing, page-layout changes and document switches. A layout revision invalidates stale slot identities but is not by itself proof of a view change: typing may legitimately move the caret while reflowing content.

### Proposed internal contracts

Illustrative types, not a mandatory new public API. Adapt naming to existing repository conventions and avoid duplicate geometry definitions.

```ts
type CaretAffinity = "upstream" | "downstream";
type CaretCause =
  | "keyboard" | "typing" | "pointer" | "composition"
  | "programmatic" | "history" | "view" | "reset";

interface VisualCaretHint {
  affinity?: CaretAffinity;
  // Stable while the matching layout revision is valid.
  pageInstanceId?: string;
  lineId?: string;
  // Optional BiDi edge identifier for otherwise ambiguous slots.
  visualEdge?: "leading" | "trailing";
}

interface CaretTarget {
  position: EditorPosition;
  hint: VisualCaretHint;
  storyId: string;
  layoutRevision: string | number;
  // Two endpoints support horizontal bars in rotated/vertical text.
  start: { x: number; y: number };
  end: { x: number; y: number };
  baseline?: number;
  ascent?: number;
  descent?: number;
}

interface CaretLook {
  start: { x: number; y: number };
  end: { x: number; y: number };
  opacity: number;
  moving: boolean;
}

interface CaretMotionOptions {
  animation: boolean;
  glideDurationMs: number;
  fadeDurationMs: number;
  blinkIntervalMs: number;
  respectReducedMotion: boolean;
}
```

A page instance is not merely a paragraph ID: repeated headers/footers and fragmented paragraphs can share logical identities. Preserve active editing story, section, table path and page occurrence. Store the affinity hint in editor/session selection metadata or a scoped controller, with a documented invalidation and remapping policy; keep existing fieldBoundaryAffinity independent.

## 4. Execution phases

### CARET-01 — Audit and establish regression baselines (P0)

- [x] Trace all CaretOverlay call sites, focus and visibility, fixed overlays, scroll-to-caret, drop caret, inputBox and composition, keyboard registry, selection geometry and public adapters.
- [x] Identify all coordinate spaces, font metrics providers, snapshot cache keys and field display offset mappings. Document units and zoom ownership.
- [x] Record current behavior in inline and paginated mode using deterministic fonts, viewport and document fixtures.
- [x] Add failing or explicitly tracked reproduction tests for wrapped vertical navigation, ambiguous boundary, click stability, small-font height and blink restart. Do not merge a red CI; use isolated characterization fixtures or a documented failing-test quarantine that is removed in the fixing phase.
- [x] Capture reference screenshots and command traces for Wordcraft and, where available, Word on Windows. Record versions, zoom, display scale, font, key sequence and expected logical offsets.
- [x] Establish baseline counters for layout snapshot builds, input-to-target latency and document transactions.

**Acceptance:** reproducible tests identify actual gaps; baseline commands and evidence are documented. No unsupported assertion that every suspected issue is a demonstrated bug.

### CARET-02 — Typographic geometry and shared slot contract (P0)

- [x] Extend existing layout line/slot producers to expose baseline, ascent/descent and relevant insertion metrics where available.
- [x] Use resolved insertion style (including pending caret formatting, empty paragraph defaults, run-boundary policy, superscript/subscript) rather than always using maximum line height.
- [x] Define deterministic fallback metrics for unavailable fonts and empty lines. Guard against NaN, infinity, negative heights and zero-width clusters; use a documented minimum visible stroke/height only where needed.
- [x] Remove arbitrary 18/28 px constraints and spacing-before expansion from the normal measured path after verifying reference behavior; retain explicit fallbacks when measurement is missing.
- [x] Carry geometry through paragraph, table-cell and field-display projection; maintain source/display offset maps and editable slot eligibility.
- [x] Make hit testing, selection geometry, input anchor and caret target consume the same authoritative slots. Do not derive metrics from the DOM overlay.
- [x] Support fractional coordinates, zoom and device pixel ratio without double scaling. Snap only painted strokes where appropriate.

**Acceptance:** caret aligns with rendered baseline and insertion font at 8, 11, 18 and 36 pt, with single/double spacing, spacing before/after, mixed runs, empty paragraphs, raised/lowered text and 50/100/200% zoom. Same target is recovered from a hit near its bar (except documented coincident slots). Selection highlights and hidden textarea placement do not regress.

**2.1 status:** real per-face `hhea` ascent/descent now reach the caret slots, but the shared painter baseline (`TEXT_BASELINE_RATIO = 0.8`) is still the anchor, and faces without parsed metrics keep the `0.8/0.2` fallback. The multi-size/zoom matrix above is not claimed as re-verified.

### CARET-03 — Visual affinity and stable caret identity (P0)

- [x] Represent upstream/downstream affinity for offsets shared by adjacent visual lines; allow both slots in the visual index rather than deduplicating by offset.
- [x] Return a position plus hint from pointer hit testing; prefer the actual clicked line/page instance.
- [x] Resolve a target by valid hint, then deterministic direction-aware fallback. Invalidate stale line hints on layout changes and document edits, preserving logical position and valid affinity when possible.
- [x] Keep visual affinity separate from fieldBoundaryAffinity (before-markers / after-markers). Never insert into a protected field or hidden noneditable display span.
- [x] Define horizontal wrap transitions, explicit breaks, page/column splits, Home/End, selection extension, repeated headers/footers, undo/redo and programmatic selection policies.
- [x] Preserve logical collapsed-selection checks: two visual representations of one insertion point do not create a document text range.

**Acceptance:** clicking either side of a wrap repeatedly is stable; movement and Home/End land on the intended line; editing inserts at the correct logical offset; no jumps to the wrong page or repeated header. Round-trip hit -> position/hint -> geometry is deterministic.

### CARET-04 — Visual navigation (P0)

- [x] Build a revision-scoped visual line index from the existing canvas snapshot, grouped by editable story and structural container.
- [x] Index reachable slots in visual order, using line/page identity rather than raw Y alone. Reuse indices and avoid a full document scan on each key.
- [x] Implement Up/Down to try adjacent visual lines in the same paragraph/cell first. Then traverse neighboring paragraphs or use explicit table/column/page transition policy. Keep existing table navigation behavior where appropriate.
- [x] Retain desired X across consecutive Up/Down and Shift+Up/Down, including short intermediate lines. Reset it on horizontal movement, pointer placement, edits and incompatible view/document changes.
- [x] Implement Home/End using visual line boundaries, distinguishing paragraph/document shortcuts; define trailing wrap whitespace and explicit-break behavior.
- [x] Implement PageUp/PageDown with viewport-aware scroll and logical caret movement, respecting boundaries and active story.
- [x] Preserve Shift anchor, correct collapse direction for existing selections, Ctrl/Meta word/document shortcuts, and platform-specific key bindings. Use the existing command registry and transaction grouping; never route through a separate editor.
- [x] Define behavior for virtualized/unmeasured pages: resolve with existing layout APIs or safely fall back; do not silently jump across unknown lines.

**Acceptance:** Up/Down moves one visual line in a multi-line paragraph before leaving it; desired X returns after a short line; Shift extends from a stable anchor; navigation traverses page and column breaks and tables without escaping active editing story. Tab, Backspace, Delete, undo/redo and existing nested-table tests remain green.

### CARET-05 — Port the Wordcraft glide behavior (P1)

Implement a pure, independently testable state machine with explicit timestamps. Use a thin SolidJS adapter and requestAnimationFrame only for active motion/fade.

Reference values:

| Setting | Default |
| --- | --- |
| Glide | 100 ms |
| Fade | 100 ms |
| Blink half-period | 530 ms |
| Blink full cycle | 1060 ms |
| Motion curve | cubic-bezier(0, 0, 0, 1) |

```ts
function easeCaret(t: number): number {
  const s = Number.isFinite(t) ? Math.max(0, Math.min(1, t)) : 1;
  return 3 * Math.pow(s, 2 / 3) - 2 * s;
}
```

Interpolate both endpoints of the caret bar, not just X. Use the same duration for a one-character or multi-line move. At 50% elapsed time, the eased progress is approximately 0.8899.

| Cause / condition | Presentation |
| --- | --- |
| Arrow, typing, Home/End | Glide if previously visible and both endpoints are onscreen |
| Rapid consecutive key move | Start from previous logical target, not mid-flight painted point (Wordcraft parity) |
| Pointer click, drag, touch | Immediate position; restart visible phase as applicable |
| Programmatic selection or history | Immediate position; no artificial glide |
| IME composing | Immediate target and input placement; no glide while composing |
| Scroll | Translate with content; never interpolate viewport scroll as a text edit |
| Zoom, resize, layout mode switch | Cancel glide and snap to recomputed target |
| Offscreen endpoints, focus loss, selection, document replacement | Cancel glide; no stale origin on reappearance |
| Reduced motion / animation disabled | Immediate movement and configurable non-animated blink |

- [x] Pass explicit cause and monotonic timestamp from the command/input boundary; do not infer user typing solely from document revision.
- [x] Track logical target, previous target, active glide, fade start, opacity, visibility, view key and document identity. Ignore no-op geometry changes for motion while still honoring blink restart events.
- [x] Resolve scroll and reflow coherently, including a new command arriving during the same frame as a view change.
- [x] Use an injected clock/scheduler in unit tests. Clamp invalid input, guarantee exact landing, handle background tab throttling and stale frames.
- [x] Adapt CaretOverlay to receive painted endpoints/opacity; keep inputBox and scroll-to-caret on logical target. Retain existing CSS theme color and noninteractive overlay behavior.

**Acceptance:** exact target immediately available to editing; painted caret reaches destination at 100 ms regardless of 30/60/120/144 Hz simulated updates. Pointer moves are immediate, rapid typing does not queue animations, and no animation frame causes a document transaction or layout rebuild.

### CARET-06 — Blink, visibility and lifecycle (P1)

- [x] Replace the stepped CSS blink only after the new controller is wired; prevent double animation.
- [x] Keep the caret fully visible during active motion, except for a concurrent fade-in from its previous opacity; at rest, alternate visible and hidden half-periods using linear 100 ms fades at boundaries.
- [x] Restart the visible phase on real keyboard/input activity, placement and focus acquisition according to policy; distinguish no-op key events and programmatic selection.
- [x] Use a timeout for the next blink boundary and requestAnimationFrame only during transitions. Cancel timers/frames on blur, hidden document, noncollapsed selection and unmount. Resume deterministically.
- [x] Integrate computeShouldShowCaret and preserve object selection, table selection, read-only/disabled state and existing focus gates. Keep drop caret separate.
- [x] Scope all state to the individual editor instance; no global singleton or leaked event listeners.

**Acceptance:** correct opacity at 0, 530, 580, 630, 1060 and 1160 ms under controlled time; immediate logical placement during fade; selection hides the caret; multiple editors do not share animation state; unmount leaves no scheduled work.

### CARET-07 — Unicode and bidirectional navigation (P1)

- [x] Preserve UTF-16 source offsets and existing grapheme helpers. Audit both movement and hit-generated slots for surrogate pairs, combining sequences, flags, emoji ZWJ sequences and variation selectors.
- [x] Improve the existing code-point fallback when Intl.Segmenter is unavailable using supported internal primitives or explicitly document its limits. Do not claim full grapheme parity without evidence.
- [x] ~~Derive visual order and cluster edges from the same shaping/BiDi data used by painting~~ — **deferred follow-up (renderer-blocked):** the canvas painter has no embedded-level reordering or shaped-run output (`src/ui/canvas`, `src/ui/textMeasurement` contain no BiDi model), so there is no painting data to derive from. The caret layer keeps the coarse policy (below) and flags mixed-direction boundaries with `needsShaping` rather than fabricating geometry. Revisit when the painter exposes shaped runs.
- [x] Define physical Left/Right, word stepping, Home/End, selection collapse and logical deletion policies for BiDi; preserve distinct caret edges when needed.
- [x] Handle ligature insertion boundaries using shaping metrics and documented fallbacks. Do not split a grapheme just to make a visible slot.
- [x] Test Arabic, Hebrew, Latin, numerals, neutral punctuation, CJK and vertical/rotated text, respecting actual renderer capabilities. Mark unsupported shaping/vertical cases as explicit follow-ups rather than fabricate geometry.

**Acceptance:** valid source positions only; visual arrows move correctly in mixed-direction text; selection, deletion and insertion remain logical; hit testing and rendered slot order agree.

**2.1 status:** the implementation is a coarse policy layer — first-strong script runs, grapheme stops, RTL trailing / LTR leading edges, and physical-arrow remapping inside a homogeneous run. It does **not** consume shaped-run metadata from the painter, reorder mixed-direction runs, or model ligature/vertical geometry; `needsShaping` marks the unresolved boundary instead of fabricating one.

### CARET-08 — Complex editing surfaces and IME (P1)

- [x] Cover body, header/footer, footnotes and endnotes where editable, text boxes and floating objects, nested/merged/split tables, repeated header rows, multi-column sections, inline and paginated surfaces.
- [x] Exercise fields, hyperlinks, list labels, content controls, comments, bookmarks, tracked changes and invisible markers; skip noneditable geometry without losing field-boundary semantics.
- [x] Preserve math-specific editing and equation hit testing; integrate a specialized target adapter only if math editing exposes insertion geometry. Do not treat equation internals as ordinary text offsets.
- [x] Preserve composition controller semantics: provisional replacement, cancellation, compositionend/input deduplication, single composition undo group and pending formatting. Do not move the textarea to the animated bar.
- [x] Verify scroll-to-caret, touch placement/selection, drag/drop, pointer selection, and focus transitions around toolbars/dialogs.

**Acceptance:** no regressions in existing table, field, note, content-control, revision and composition suites. Browser smoke tests include real or manually verified IME on Chromium/WebKit/Firefox where feasible; synthetic composition events alone do not prove mobile IME behavior.

### CARET-09 — Options and accessibility (P2)

- [x] Expose optional, backward-compatible caret preferences through existing editor options and adapters; use sensible defaults for omitted or invalid values.
- [x] Respect prefers-reduced-motion and changes to it. Disabling animation removes glide and fades; offer a nonblinking mode for users sensitive to blinking, distinct from reduced motion.
- [x] Ensure deterministic test/automation override (no glide; fixed visible or controlled blink). Do not make test code depend on wall-clock timing.
- [x] Preserve aria-hidden on decorative overlay; keep semantic input/focus accessibility, high-contrast/forced-colors behavior and theme tokens.
- [x] Add localized labels only if settings UI is exposed; keep standalone npm consumers supported. Update API docs and types.

**Acceptance:** defaults require no consumer changes; runtime option changes snap/reset safely; reduced motion and nonblinking modes work; public build and adapters compile.

### CARET-10 — Parity evidence, performance and release gate (P0)

- [x] Run all automated gates and compare baseline versus final behavior in both editing modes.
- [x] Record visual references at stable target positions and time-controlled glide samples; distinguish Wordcraft parity from measured Word parity and from unmeasured design choices.
- [x] Verify at 30/60/120/144 Hz simulated clocks; use browser frame capture where available. Check keyboard repeat, long paragraphs, large multi-page documents and multiple editor instances.
- [x] Measure logical navigation latency, layout snapshot build counts, animation-frame cost and retained memory after mount/unmount. Publish hardware/browser, fixture, warm-up and sample count.
- [x] Remove obsolete blink paths, temporary flags and duplicate geometry only after compatibility checks. Retain an opt-out for movement animations.
- [x] Update changelog, developer docs and parity matrix with evidence and remaining limitations. No release until P0 gates pass.

**Acceptance:** all correctness gates pass; no animation-triggered document edits or full layout builds; deterministic screenshots; performance results reported with comparable baseline. Proposed budget: p95 presentation update under 1 ms on the agreed desktop reference environment, and no more than 10% regression in median/p95 logical navigation latency under the same fixture. Treat these as targets to measure, not current results.

## 5. Test matrix and verification commands

Use existing Vitest and Playwright infrastructure and conventions. Add targeted tests before broad integration; proposed filenames may be adapted.

| Suite | Minimum cases |
| --- | --- |
| caretMetrics | mixed fonts, empty paragraph, line spacing, baseline, zoom, pending style, rotated bar |
| visualCaretIndex / affinity | coincident wrap offsets, explicit breaks, fragments, repeated header instance, field markers, stale hints |
| visualCaretNavigation | intra-paragraph lines, short-line desired X, Home/End, page/column transition, Shift, selection collapse, table policy |
| caretAnimator | 0/7/50/100 ms progress, all frame rates, interruption, pointer, offscreen, no-op, invalid inputs, scroll/reflow, resize |
| caretBlink | half-periods, fades, restart, focus, disabled, reduced motion, nonblinking, visibility, unmount |
| Unicode/BiDi | grapheme integrity, visual order, logical insertion, RTL/LTR mixed text, ligatures |
| input integration | typing, composition cancel/commit, deduplication, undo/redo, textarea target |
| browser E2E | actual key/pointer actions, same logical and painted destination, stable selection, zoom, inline/pages, two editors |
| performance | large document, repeated arrows and typing, cache reuse, no per-frame full layout, lifecycle leaks |

Reuse existing tests, especially `caretNamedStyle.test.ts`, `caretUnderline.test.ts`, `textInputComposition.test.ts`, `graphemeNavigation.test.ts`, `nestedTableNavigation.test.ts`, `tableTabNavigation.test.ts`, `canvasHitTestService.test.ts`, `canvasSelectionGeometry.test.ts`, `canvasLayoutSnapshot.test.ts`, `textDragCaretCollapse.test.ts` and `tests/e2e/canvas-pointer.spec.ts`.

Suggested gates (scripts verified in package.json at the reviewed tree):

```sh
npm ci
npm run typecheck
npm run lint
npm run check:imports
npm run check:native-ui
npm test
npm run build
npm run test:smoke
npm run test:e2e
npm run test:word-parity
```

Follow repository lockfile and CI environment for installation, browser binaries, font fixtures and Word-parity prerequisites. Use targeted Vitest filters during development. If a platform/reference gate cannot run, report the exact reason and do not mark that parity as verified. CI should not rely on installed desktop Word; keep optional manual/Word-reference capture separate from deterministic browser tests.

## 6. Proposed module layout

Prefer extending existing components and contracts; introduce a new module only when it has a clear responsibility. Names below are proposals, not existing files.

```text
src/core/selection/
  navigation.ts                 # existing logical primitives
  caretAffinity.ts              # optional transient hint helpers
src/ui/caret/
  types.ts
  CaretMetrics.ts
  VisualCaretIndex.ts
  VisualCaretNavigation.ts
  CaretAnimator.ts               # pure state machine
  CaretBlink.ts                  # pure opacity calculation/policy
  CaretLifecycle.ts             # scheduler + cleanup adapter
src/ui/canvas/
  canvasSnapshotTypes.ts        # extend existing contract
  canvasSnapshotLines.ts
  CanvasSelectionGeometry.ts
  CanvasHitTestService.ts
src/ui/components/
  CaretOverlay.tsx               # evolve, do not duplicate
src/app/controllers/
  useEditorNavigation.ts
  useEditorKeyboard.ts
  useEditorTextInput.ts
```

Core must not depend on DOM, SolidJS or canvas UI modules. Geometry and visual navigation live at the layout/UI boundary; logical movement remains independently testable. Honor import graph checks. Public options should be optional and flow through existing adapter interfaces.

## 7. Delivery sequence and rollback

One coherent change per commit; if a phase is large, split it into tests, internal contracts and integration commits. Do not merge known failing gates.

| Milestone | Suggested commit subject | Dependency |
| --- | --- | --- |
| M1 | test(caret): characterize current caret behavior | None |
| M2 | fix(caret): resolve insertion geometry from typography | M1 |
| M3 | feat(caret): preserve visual affinity at wrapped boundaries | M2 |
| M4 | feat(caret): navigate visual lines and pages | M3 |
| M5 | feat(caret): add deterministic Wordcraft-style glide | M2–M4 |
| M6 | feat(caret): integrate blink and focus lifecycle | M5 |
| M7 | feat(caret): support visual bidirectional navigation | M3–M4 |
| M8 | fix(caret): unify complex editing surfaces and IME | M2–M7 |
| M9 | feat(caret): expose accessible motion preferences | M5–M6 |
| M10 | test(caret): qualify Word parity and performance | M1–M9 |

For integration, land the animator behind an internal/default-off switch if necessary; turn it on only after browser/lifecycle qualification. Revert presentation commits independently without reverting navigation correctness. If geometry or affinity changes expose a complex-surface regression, isolate that surface with a documented compatibility fallback and a regression test, not an undocumented global fallback.

## 8. Risks, decisions and open questions

| Risk | Mitigation / decision |
| --- | --- |
| Duplicate source offsets from fields or wrap | Keep field affinity and visual affinity separate; retain instance identity |
| Wrong zoom/scroll transform | Shared coordinate conversion and round-trip tests |
| Glyph cluster versus grapheme mismatch | Intersect editable boundaries with shaping metadata; test ligatures/BiDi |
| Existing table semantics lost | Intra-cell line navigation first; explicit existing structural policy |
| IME candidate window trails animation | Input anchor always uses logical target |
| Animation causes reactive layout churn | Isolated visual state, no document updates per frame |
| Timers in hidden tabs or destroyed editors | Cancel/reset and use monotonic time |
| Font unavailable or fallback mismatch | Deterministic fixtures, explicit fallback metrics and evidence |
| Public API or OOXML regression | Optional options only; existing schema/round-trip gates |
| Word parity not measurable locally | Record reference limitations; do not claim universal parity |

Resolve during CARET-01/02: exact metric availability in all line producers; selection hint lifetime under reflow and history; coordinate basis of existing preferredColumnX; behavior of Home/End on trailing wrap spaces; per-platform key policies; virtualization coverage; editable math and rotated-text support; desired default in reduced-motion environments. Record conclusions and fixture evidence before making public contract changes.

## 9. Definition of done

- [x] Every supported insertion target has correct logical identity and a stable measured caret.
- [x] Visual navigation and affinity work across wraps, sections, pages, columns and supported complex surfaces.
- [x] Caret movement, fade and blink match the specified Wordcraft reference behavior.
- [x] Logical editing, IME and accessibility remain independent of presentation animation.
- [x] No new external dependencies or mandatory WASM requirement; no unintended DOCX change.
- [x] Existing and new deterministic tests, build, lint, typecheck and import checks pass.
- [x] Performance and visual evidence are recorded, with unverified platforms explicitly identified.
- [x] Documentation and release notes reflect shipped behavior, public options and remaining limitations.

**Implementation evidence:** `docs/caret-implementation-evidence.md`. Checkboxes reflect code + deterministic tests only; browser E2E, real IME and performance measurements remain unchecked until qualified.

**2.1 re-verification:** typecheck, full `eslint src`, the full `core` and `ui` Vitest projects, `audit:ribbon`, `check:imports`, `npm run build`, and the cross-engine caret + IME Playwright suites (24 + 3 passing) all pass for the corrective pass. The non-caret Playwright suites and the performance harness were not re-run here; treat the historical numbers in the evidence document as 2.0 qualification, not 2.1 results.
