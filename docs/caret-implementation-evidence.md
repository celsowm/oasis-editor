# Caret 2.0 / 2.1 — implementation evidence

**Status:** Caret 2.0 remains the default and only caret runtime. Caret 2.1 is a
corrective pass over the reviewed `4a28b9e` integration: it fixes slot identity,
affinity persistence, visual Home/End, PageUp/PageDown, table/column policy,
lifecycle/preferences wiring, real font vertical metrics and several overstated
claims. The architecture (logical target → resolved slot → painted bar) is
unchanged. Structural paragraph/table fallback remains only where no measured
visual slot exists (virtualized/unmeasured content).

**References:** Oasis `main` at this change; Wordcraft fork head
`cbfd38bf57428ec07556ad74ec9e7c0020f1e2d0` (the tree cited by
`docs/caret-wordcraft-parity-plan.md`). WordCraft is licensed MIT OR Apache-2.0
(`NOTICE`, `LICENSE-MIT`, `LICENSE-APACHE`); no WordCraft source, vendor artwork
or trademark asset was copied — only black-box measured behavior was
reimplemented as original TypeScript.

## Verification performed for 2.1

Run locally in this environment unless marked otherwise:

| Gate | Result |
| --- | --- |
| `npm run typecheck` | pass |
| `eslint src` (full) | clean |
| `npx vitest run --project core` | 373 files passed, 4 skipped; 2457 tests passed, 4 skipped |
| `npx vitest run --project ui` | 88 files, 467 tests passed |
| Caret suites (`tests/vitest/__tests__/caret`, `ui/caretTypographicSnapshot`) | 11 files, 64 tests passed |
| `npm run audit:ribbon`, `npm run check:imports` | pass (956 modules, 0 cycles) |
| `npm run build` | pass |
| `npx playwright test --config playwright.caret.config.ts` | 24 passed (Chromium, Firefox, WebKit) |
| IME composition E2E (`ime-composition.spec.ts`) | 3 passed (Chromium, Firefox, WebKit) |
| Full `npm run lint`, `npm run test:e2e` (non-caret) | not re-run in this pass |

The Caret 2.1 E2E run covers the new visual Home/End, PageUp/PageDown and
blur/focus lifecycle cases authored for this pass, plus the pre-existing wrapped
navigation, glide and blink specs, on all three engines. The IME spec uses each
engine's native composition pipeline. Native mobile keyboards remain
unverified. The non-caret Playwright suites and the performance harness were not
re-run here; the performance figures below are historical 2.0 qualification
numbers.

## CARET-01 — audit and baselines

Trace performed against the reviewed tree; no consumer was changed in a way
that alters legacy behavior.

| Concern | Oasis code | Finding |
| --- | --- | --- |
| Painting | `src/ui/components/CaretOverlay.tsx`, `src/styles/oasis-editor/surface.css:368`, `app-shell.css:509` | One `<span aria-hidden>` per caret; CSS `1.05s steps(1)` blink. Two call sites: `src/ui/OasisEditorEditor.tsx:581` and `src/ui/components/DropCaret.tsx:99` (fixed drop caret). Input anchor is a separate hidden textarea from `inputBox`. |
| Geometry | `src/ui/caretGeometry.ts`, `src/ui/canvas/CanvasSelectionGeometry.ts:126,477`, `canvasSnapshotWalkers.ts:224` | Slots derived from char rectangles; `28 px` fallback and `18 px` floor; spacing-before expansion at `CanvasSelectionGeometry.ts:157,439`. Snapshot lines originally had no baseline/ascent/descent; the painter reconstructs the baseline with `TEXT_BASELINE_RATIO = 0.8`. |
| Hit testing | `src/ui/canvas/CanvasHitTestService.ts:382,550` | Screen→content coordinates divided by zoom exactly once; field-boundary affinity inferred from click side only for a locally ordered single line. |
| Snapshot cache | `canvasLayoutSnapshotProvider.ts:60` | Cache key = surface identity + documentLayout identity + zoomFactor + rounded DOMRect signature. |
| Display/source offsets | `src/layoutProjection/fieldDisplayOffsetMap.ts` | `displayOffsetToSource` maps visual offsets back to source offsets; used by `canvasSnapshotLines.ts`. |
| Navigation | `src/app/controllers/useEditorNavigation.ts:251,385`, `useEditorKeyboard.ts:303,405` | `preferredColumnX` (desired X) retained through vertical block/table-cell navigation; Home/End paragraph/document level; PageUp/Down had no movement branch. |
| Visibility/IME | `src/ui/app/shouldShowCaret.ts`, `src/app/controllers/useEditorTextInput.ts` | Collapsed-selection and table-cell gates; composition preview committed in one undo group; input anchor never animated. |

## CARET-02 — typographic geometry

- `src/text/fonts/sfnt/SfntFontProgram.ts` exposes the parsed `hhea`
  ascent/descent in CSS px (`verticalMetricsPx`); `FontMetricsProvider` resolves
  the face for the run's family/bold/italic.
- `src/ui/textMeasurement/layoutLine.ts` + `composer.ts` attach
  `baseline`/`ascent`/`descent` to layout lines and every caret slot, resolved
  from the nearest styled character at the slot offset (falling back to the
  closest preceding styled run for inline-object placeholders).
- `src/ui/canvas/canvasSnapshotLines.ts` carries those metrics into the snapshot
  and only falls back to the deterministic `0.8/0.2` split when the producer has
  no metrics. `resolveCaretMetrics` still guards non-finite/negative/zero
  geometry and preserves fractional coordinates.
- **Remaining approximation:** the painted baseline still comes from the shared
  `TEXT_BASELINE_RATIO = 0.8` used by the painter/PDF exporter. The caret bar now
  spans the face's real ascent+descent but is anchored at that shared baseline.
  Aligning the baseline itself to per-face metrics is not part of 2.1.
- **Remaining fallback:** CJK/emoji/remote faces without a parsed metric face
  keep `0.8/0.2`. No claim is made that every font resolves to real metrics.

## CARET-03 — visual affinity and stable identity

- `src/ui/caret/visualCaretIndex.ts` keys lines by paragraph + fragment instance
  (page, zone, column index, table cell and the fragment ordinal), so repeated
  headers/footers and same-page column fragments never collide.
- Coincident wrap offsets remain distinct slots. `upstream`/`downstream` labels
  are assigned per fragment instance, not per paragraph id, so repeated header
  instances cannot consume each other's affinity.
- `useEditorNavigation` reads the resolved hint (`lineKey`, affinity, page,
  column, table cell, top, visual edge) from the layout controller, which owns
  it across layout re-syncs and drops it when the logical focus leaves the
  paragraph. `resolveVisualSlot` prefers the valid line/page/column/top hint and
  never escapes the hinted paragraph, and `CanvasSelectionGeometry` uses the same
  page/column/cell occurrence so the painted caret does not jump to the first
  repeated instance.
- `affinityFromPointer` remains a pointer-side inference for a single locally
  ordered line; pointer hit testing does not yet emit a shaped-run edge.

## CARET-04 — visual navigation

- `src/ui/caret/visualCaretNavigation.ts`: `moveVisualVertical` moves within the
  current fragment first, then the next line in visual order, and rejects
  cross-zone/cell transitions so the structural/table fallback owns them.
  `goalX` is returned and retained across short lines.
- `visualLineBoundary` implements Home/End on the current visual line, including
  RTL edge selection; `useEditorNavigation.moveSelectionToParagraphBoundary`
  uses it and falls back to paragraph boundaries only for unmeasured content.
- `moveVisualPage` moves by roughly one viewport of visual lines, prefers the
  current column/cell, scrolls the viewport after the logical selection is set,
  and never falls back to a line behind the caret.
- Non-Shift Up/Down collapse an existing selection through the core directional
  movement when the visual path declines, instead of moving from the focus.
- Logical movement primitives (`src/core/selection/navigation.ts`) and existing
  table/word/keyboard suites remain unchanged and green.

## CARET-05 — glide

- `src/ui/caret/caretTiming.ts`: 100 ms glide, 100 ms fade, cubic-bezier
  `3s^(2/3)-2s` (`ease(0.5)≈0.8899`), 0.5 px dead zone, 48 px offscreen slack.
- `src/ui/caret/CaretAnimator.ts`: pure state machine. Rapid key moves start
  from the previous *heading* target; pointer/programmatic/IME moves are
  immediate; view/document changes, hidden/offscreen carets and backward clocks
  cancel or land exactly; scroll translates an active glide. Logical target is
  available synchronously and never read from painted geometry.
- `src/ui/caret/CaretPresentationAdapter.ts`: injected-clock/RAF adapter that
  schedules frames only while motion is active and cancels on dispose.
- **View key:** `useEditorLayout` now derives it from zoom, viewport size, page
  geometry/margins/columns and document identity. Content reflow is
  deliberately excluded, because typing legitimately rebuilds the layout while
  moving the caret (see plan §3); including the whole layout object would
  disable typing glides.

## CARET-06 — blink and lifecycle

- `src/ui/caret/CaretBlink.ts`: WordCraft reference cycle — fully on for 530 ms,
  fade out 530→630 ms, off, fade in 1060→1160 ms; hard blink when fades are
  disabled; non-finite clocks resolve to fully on.
- `src/ui/caret/CaretPresentation.ts`: composes glide/fade with blink, restarts
  the visible phase only on real keyboard/typing/pointer/composition activity,
  and hides via `suppress()` without touching the logical target.
- `CaretPresentationAdapter.hide()` suppresses presentation and stops the
  scheduler; the next `place()` resumes from the fresh logical target.
- `useEditorLayout` now hides the painted caret on window blur and
  `document.hidden`, and re-places on focus/visibility return. Non-collapsed
  selections, resolved-review modes and missing surfaces already hide it.
- `CaretOverlay` accepts optional `opacity`/`presentation` props that disable
  the CSS blink to prevent double animation; legacy call sites are unchanged.

## CARET-07 — Unicode / BiDi

- `src/ui/caret/bidiCaret.ts`: conservative first-strong script detection,
  grapheme insertion stops (including text end), RTL trailing / LTR leading edge
  policy, a coarse `bidiRunsForText` splitter and a `logicalHorizontalDirection`
  mapping used by ArrowLeft/ArrowRight inside a homogeneous run.
- **Not implemented / not claimed:** full Unicode BiDi reordering, shaped-run
  metadata from the painter, ligature insertion geometry, or vertical/rotated
  text. At a direction-transition boundary the physical arrows keep conventional
  logical movement, and `bidiCaretEdge` reports `needsShaping` instead of
  fabricating an edge. This is a coarse policy layer, not parity with a shaping
  engine.
- Existing `graphemeNavigation` tests (surrogates, combining marks, emoji ZWJ)
  remain green.

## CARET-08 — complex surfaces

- `tests/vitest/__tests__/caret/caretComplexSurfaces.test.ts` indexes body,
  header, footnote, multi-column and table-cell lines together without key
  collisions and keeps nested table cells addressable.
- Vertical movement never joins different table cells or editing stories;
  column/page transitions stay inside the current story.
- Existing table, field, note, content-control, revision and IME suites pass.
  Browser IME on Chromium/WebKit/Firefox was **not** exercised in the 2.1 pass;
  no native mobile IME claim is made.

## CARET-09 — options and accessibility

- `src/ui/caret/caretOptions.ts`: optional, validated preferences; defaults
  require no consumer change. System reduced motion can be overridden,
  non-blinking is distinct from reduced motion, and `testMode` gives a steady
  visible caret without wall-clock dependence.
- Preferences flow from `OasisEditorAppUiProps.caret` (and the runtime
  `OasisEditorUiState.caret` patch) through the document runtime into
  `useEditorLayout`. `prefers-reduced-motion` is observed live; a preference or
  OS change rebuilds the pure presentation controller and re-places the caret.
- `aria-hidden` stays on the overlay; the input/focus accessibility path is
  unchanged. No settings UI or localized labels were added.

## CARET-10 — evidence and limits

- WordCraft-parity claims are limited to the values in `caret_glide.rs` as
  measured from Word for Windows 16.0.20326 at 100%/144 Hz. Word for Mac, zoom
  other than 100%, modifier keys, off-screen moves, view-change moves, hidden
  caret re-entry and system reduced-motion comparisons were **not** measured by
  WordCraft and remain our documented policies, not verified Word behavior.
- Performance targets (p95 presentation update < 1 ms; ≤10% navigation latency
  regression) are targets. The earlier run reported input-to-layout p50/p95
  0.1 ms and presentation p50 0.1 ms / p95 0.2 ms on Chromium; those numbers
  are historical and were not re-measured for 2.1.

## Default runtime wiring

- Caret 2.0 is enabled by default; the rollout switch and legacy CSS blink were
  removed after qualification.
- `useEditorLayout` places content-space bars into the presentation adapter on
  selection, content, scroll, resize and import syncs, with explicit cause
  mapping, a viewport-aware `onscreen` check and a page-geometry view key.
  `CaretOverlay` consumes the controller's opacity. `inputBox` and selection
  logic stay on the logical target.
- `useEditorNavigation` caches a visual index by snapshot identity and routes
  Up/Down, Home/End and PageUp/PageDown through visual geometry when measured,
  preserving table/block/Shift-selection paths as fallback.
- CI: `.github/workflows/caret-qualification.yml` runs the focused Vitest
  suites, all three browser engines and the performance spec on every push/PR.
- Browser gates: the Caret 2.1 pass ran `npx playwright test --config
  playwright.caret.config.ts` to **24 passed** and the IME spec to **3 passed**
  across Chromium, Firefox and WebKit. The IME case uses each engine's native
  composition pipeline. Native mobile keyboards are still not claimed.
- Historical visual references: `test-results/caret-lifecycle-*/caret-rest.png`,
  `caret-glide-40ms.png`, `caret-landed.png` for all three engines, with zoom,
  font, key sequence and expected logical offset logged by the test.
- Historical performance (`npm run test:perf -- --grep "Caret 2.0"`): 900-word
  fixture, 60 real arrow keys after 8 warm-up keys on Chromium. Input-to-layout
  p50 0.1 ms / p95 0.1 ms; caret presentation p50 0.1 ms / p95 0.2 ms. Repeated
  arrows caused 0 additional visual-index builds and 1 snapshot build.
- Historical mount/unmount: 3 editor mount/unmount cycles with forced Chromium
  GC; retained heap 39,274,548 → 39,286,660 bytes (+12,112 bytes). No
  animation-triggered document edits or full layout builds were observed.
