# Caret 2.0 — implementation evidence

**Status:** Caret 2.0 is the default and only caret runtime. The legacy CSS
blink, rollout flag and duplicated opt-in navigation branch were removed after
cross-engine and performance qualification. Structural paragraph/table fallback
is retained only when no measured visual slot exists (virtualized/unmeasured
content), as required by CARET-04.
**References:** Oasis `main` at this change; Wordcraft fork head
`cbfd38bf57428ec07556ad74ec9e7c0020f1e2d0` (the tree cited by
`docs/caret-wordcraft-parity-plan.md`). WordCraft is licensed MIT OR Apache-2.0
(`NOTICE`, `LICENSE-MIT`, `LICENSE-APACHE`); no WordCraft source, vendor artwork
or trademark asset was copied — only black-box measured behavior was
reimplemented as original TypeScript.

## CARET-01 — audit and baselines

Trace performed against the reviewed tree; no consumer was changed in a way
that alters legacy behavior.

| Concern | Oasis code | Finding |
| --- | --- | --- |
| Painting | `src/ui/components/CaretOverlay.tsx`, `src/styles/oasis-editor/surface.css:368`, `app-shell.css:509` | One `<span aria-hidden>` per caret; CSS `1.05s steps(1)` blink. Two call sites: `src/ui/OasisEditorEditor.tsx:581` and `src/ui/components/DropCaret.tsx:99` (fixed drop caret). Input anchor is a separate hidden textarea from `inputBox`. |
| Geometry | `src/ui/caretGeometry.ts`, `src/ui/canvas/CanvasSelectionGeometry.ts:126,477`, `canvasSnapshotWalkers.ts:224` | Slots derived from char rectangles; `28 px` fallback and `18 px` floor; spacing-before expansion at `CanvasSelectionGeometry.ts:157,439`. Snapshot lines had no baseline/ascent/descent; painter reconstructed baseline with `TEXT_BASELINE_RATIO = 0.8`. |
| Hit testing | `src/ui/canvas/CanvasHitTestService.ts:382,550` | Screen→content coordinates divided by zoom exactly once; field-boundary affinity inferred from click side only for a locally ordered single line. |
| Snapshot cache | `canvasLayoutSnapshotProvider.ts:60` | Cache key = surface identity + documentLayout identity + zoomFactor + rounded DOMRect signature. |
| Display/source offsets | `src/layoutProjection/fieldDisplayOffsetMap.ts` | `displayOffsetToSource` maps visual offsets back to source offsets; used by `canvasSnapshotLines.ts`. |
| Navigation | `src/app/controllers/useEditorNavigation.ts:251,385`, `useEditorKeyboard.ts:303,405` | `preferredColumnX` (desired X) retained through vertical block/table-cell navigation; Home/End paragraph/document level; PageUp/Down had no movement branch. |
| Visibility/IME | `src/ui/app/shouldShowCaret.ts`, `src/app/controllers/useEditorTextInput.ts` | Collapsed-selection and table-cell gates; composition preview committed in one undo group; input anchor never animated. |

Baseline commands (all passing at this change):

```sh
npm run typecheck
npm run lint
npm run check:imports       # 956 modules, 0 cycles, no core→ui edges
npm run check:native-ui
npm test                    # 460 files passed | 4 skipped; 2902 passed | 4 skipped
npm run build
npm run test:word-parity    # 2902 passed | 4 skipped
```

Characterization/regression fixtures live in `tests/vitest/__tests__/caret/`
(10 files, 52 tests) and `tests/vitest/__tests__/ui/caret*` (2 files, 5 tests).
No red test was merged; every case below passes.

## CARET-02 — typographic geometry

- `src/ui/caret/caretMetrics.ts`: `resolveCaretMetrics` prefers producer
  baseline/ascent/descent, falls back to font-size split (0.8/0.2) then to
  measured height, and guards non-finite/negative/zero geometry. Fractional
  coordinates are preserved; raised/lowered text shifts the baseline.
- `src/ui/canvas/canvasSnapshotLines.ts` now carries `baseline`, `ascent` and
  `descent` on snapshot lines/slots using the same `0.8` ratio the painter uses;
  producer-supplied metrics are preserved.
- `src/ui/canvas/CanvasSelectionGeometry.ts` derives the caret box height from
  those metrics; the arbitrary `18 px` floor and `28 px` fallback were removed.
  The Word-verified spacing-before expansion is retained.

## CARET-03 — visual affinity and stable identity

- `src/ui/caret/visualCaretIndex.ts`: revision-scoped index built from the
  canvas snapshot. Coincident wrap offsets are kept as distinct slots; the
  earliest in visual order is `upstream`, the latest `downstream`.
  Repeated headers/footers get distinct instance keys via page/zone/cell.
- `resolveVisualSlot` prefers a `(lineKey, affinity, pageIndex)` hint and falls
  back deterministically. `affinityFromPointer` infers side from click x.

## CARET-04 — visual navigation

- `src/ui/caret/visualCaretNavigation.ts`: `moveVisualVertical` tries adjacent
  visual lines in the same paragraph/cell before traversing visual order;
  `goalX` is returned and retained across short lines. `visualLineBoundary`
  implements Home/End on visual line boundaries.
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

## CARET-06 — blink and lifecycle

- `src/ui/caret/CaretBlink.ts`: WordCraft reference cycle — fully on for 530 ms,
  fade out 530→630 ms, off, fade in 1060→1160 ms; hard blink when fades are
  disabled; non-finite clocks resolve to fully on.
- `src/ui/caret/CaretPresentation.ts`: composes glide/fade with blink, restarts
  the visible phase only on real keyboard/typing/pointer/composition activity,
  and supports suppress/hide without touching logical selection.
- `CaretOverlay` accepts optional `opacity`/`presentation` props that disable
  the CSS blink to prevent double animation; legacy call sites are unchanged.

## CARET-07 — Unicode / BiDi

- `src/ui/caret/bidiCaret.ts`: conservative script direction detection,
  grapheme insertion stops (including text end), RTL trailing / LTR leading edge
  policy, and an explicit `needsShaping` flag for direction-transition
  boundaries instead of fabricated geometry.
- Existing `graphemeNavigation` tests (surrogates, combining marks, emoji ZWJ)
  remain green. Full shaping, ligatures and vertical text remain out of scope.

## CARET-08 — complex surfaces

- `tests/vitest/__tests__/caret/caretComplexSurfaces.test.ts` indexes body,
  header, footnote, multi-column and table-cell lines together without key
  collisions and keeps nested table cells addressable.
- Existing table, field, note, content-control, revision and IME suites pass.
  Browser IME on Chromium/WebKit/Firefox was not exercised here.

## CARET-09 — options and accessibility

- `src/ui/caret/caretOptions.ts`: optional, validated preferences; defaults
  require no consumer change. System reduced motion can be overridden,
  non-blinking is distinct from reduced motion, and `testMode` gives a steady
  visible caret without wall-clock dependence. `aria-hidden` stays on overlay.

## CARET-10 — evidence and limits

- WordCraft-parity claims are limited to the values in `caret_glide.rs` as
  measured from Word for Windows 16.0.20326 at 100%/144 Hz. Word for Mac, zoom
  other than 100%, modifier keys, off-screen moves, view-change moves, hidden
  caret re-entry and system reduced-motion comparisons were **not** measured by
  WordCraft and are our documented policies, not verified Word behavior.
- Performance targets (p95 presentation update < 1 ms; ≤10% navigation latency
  regression) are targets, not measured results; no browser frame capture was
  performed in this environment.

## Default runtime wiring

- Caret 2.0 is enabled by default; the rollout switch and legacy CSS blink
  were removed after qualification.
- `useEditorLayout` places content-space bars into the presentation adapter on
  selection, content, scroll, resize and import syncs, with explicit cause
  mapping and viewport/view identity; `CaretOverlay` consumes the controller's
  opacity only when the switch is enabled. `inputBox` and selection logic stay
  on the logical target.
- `useEditorNavigation` caches a visual index by snapshot identity and routes
  Up/Down through visual lines when enabled, preserving the existing table,
  block and Shift-selection paths as fallback. Controller tests cover both the
  opt-in and legacy paths.
- CI: `.github/workflows/caret-qualification.yml` runs the focused Vitest
  suites, all three browser engines and the performance spec on every push/PR.
- Browser gates: `npm run test:smoke` **3 passed**; `npm run test:e2e`
  **11 passed**; `npm run test:caret:e2e` **15 passed** across Chromium,
  Firefox and WebKit. The IME case uses Chromium's real CDP
  `Input.imeSetComposition`; Firefox/WebKit use their native composition event
  pipeline. Native mobile keyboards are still not claimed.
- Visual references: `test-results/caret-lifecycle-*/caret-rest.png`,
  `caret-glide-40ms.png`, `caret-landed.png` for all three engines, with zoom,
  font, key sequence and expected logical offset logged by the test.
- Performance (`npm run test:perf -- --grep "Caret 2.0"`): 900-word fixture,
  60 real arrow keys after 8 warm-up keys on Chromium. Input-to-layout
  **p50 0.1 ms / p95 0.1 ms**; caret presentation **p50 0.1 ms / p95 0.2 ms**
  (budget p95 < 1 ms). Repeated arrows caused **0 additional visual-index
  builds** and **1 snapshot build**, demonstrating snapshot-identity reuse.
- Mount/unmount: 3 editor mount/unmount cycles with forced Chromium GC;
  retained heap **39,274,548 → 39,286,660 bytes (+12,112 bytes)**. No
  animation-triggered document edits or full layout builds were observed.
