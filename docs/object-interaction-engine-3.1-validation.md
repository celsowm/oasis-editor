# Object Interaction Engine 3.1 — validation report

Evidence for [object-interaction-engine-3.1-hardening.md](./object-interaction-engine-3.1-hardening.md).
Every number below was measured in this session on `celsowm/oasis-editor`
starting from base `a32ac48e` (release 0.0.514). Nothing is claimed beyond
what was executed; blockers are stated exactly.

## 1. Tested state

- Head before push: the six 3.1 commits on `a32ac48e`
  (`89687d33` CI coverage, `3d73c46c` pointercancel/history,
  `a79cfd1b` coordinator, `72a1626f` disposal, `7fe27a93` diagnostics/hook,
  `d005c37b` browser suites, `5e2e9117` zoom sizing + anchor feedback).
- Browser matrix executed locally in full; CI-for-final-head URLs are
  appended in the closing docs commit.

## 2. Commands and results (local gates)

| Command | Result |
| --- | --- |
| `npm run typecheck` | OK (0 errors) |
| `npx eslint` on all changed `src`/`site` files since base | clean (0 errors; `--fix` applied to changed files only) |
| `npx vitest run --project ui` | **118 files / 681 tests passed** |
| `npx vitest run --project core` | **2886 passed, 4 skipped** (427 files) |
| `node scripts/check-import-graph.mjs` | OK — 1017 modules, 0 cycles, no core→ui edges |
| `npm run audit:ribbon` | OK (551 crosswalk / 522 pinned; no ribbon files touched) |
| `npm run build` (lib + app + adapters) | OK |
| `VITE_OASIS_CANVAS_DEBUG=1 npm run build:app` (e2e requirement) | OK |

## 3. Browser suites (Playwright, local)

| Suite | Chromium | Firefox | WebKit |
| --- | --- | --- | --- |
| CI-equivalent combined run: `object-transform*` (6 files) + `object-interaction` + `object-interaction-hardening` + `object-interaction-triangle` + `object-interaction-two-editors` (desktop) + both `.touch` suites (touch) | **81 passed** | — | — |
| `object-interaction` + `object-interaction-hardening` + `object-interaction-triangle` + `object-interaction-two-editors` | — | **53 passed** | **53 passed** |
| New-unit coverage for the defects: coordinator (4), resize secondary-pointer + phantom-history + coordinator rejection (3), rotate secondary + phantom (2), crop secondary (1), anchor cancel/Escape/invalid-cursor (3), cursor host-preservation (1) | in UI vitest above | | |

New suites by section:

- §6 frame sampler: overlay **never missing** during resize (33 frames,
  0 missing) and rotation (29 frames, 0 missing).
- §7 triangle: ribbon Insert Shapes → triangle → snapshot-oracle handle
  precision → rotate 30° → SE resize ending over text (cursor/anchor/
  overlay owned throughout) → undo/redo restore. Rectangle (resize+undo)
  and ellipse (select+controls) at representative depth. Shapes are
  floating text-box runs in this model, so the text-box pipeline is
  exercised by construction.
- §8 oracle: see §4.
- §9 zoom sizing: see §4.
- §10 two editors: same-fixture twin mount; cross-editor resize/rotate
  leave the other overlay pixel-identical (≤1px assertions pass at 0);
  dispose-mid-rotate releases the cursor rule (poll-confirmed) and the
  survivor stays operational; remount clean.
- §14 page ≥2: object on page index 3, mid-resize SE tracks pointer ≤2px,
  painted border geometry verified by screenshot scan (all four edges);
  scroll-during-resize: handle tracks pointer+scroll shift exactly
  (1092.0/−169.6 vs expected 1092.0/−169.6).
- §15 inline: mid-resize overlay 235×120 vs 180×90 start (preview live),
  commit +10s, undo restores.
- §16 dark: painted border rectangle + anchor badge pixels + owned cursor
  verified in dark theme; screenshots in evidence dir.
- §17 anchor: invalid destination → badge `invalid` + computed cursor
  `not-allowed`; valid → `valid` + grabbing; Escape → no commit, entry
  paragraph unchanged; unit test pins cursor stack transitions.
- §18 invalidation: zoom 100→150 mid-resize ⇒ safe cancellation
  (`committed=false`, width restored to 180, cursor rule gone,
  `activeMode=null`, selection coherent). No partial commit, no leak.
- §3/§4 multi-touch (CDP trusted): secondary touch move + synthetic
  `pointercancel` (captured pointerId) cannot steer/cancel/commit the
  primary resize (final width = primary delta +70 exactly, one undo
  restores); secondary knob press during resize rejected (rotation 0).

## 4. Geometry measurements

Independent oracle = snapshot entry center/dims/rotation (never the
overlay's own rect). Budget 0.5 CSS px.

| Matrix | Max error (Chromium) |
| --- | --- |
| Rotations 0,1,15,30,45,60,89,90,135,179,180,225,270,315,359,−45° (16 values) | **0.000px at every angle** |
| Sizes 30×30, 400×36, 36×300 at 0° and 45° | **0.000px** |
| Zoom 50,70,90,130,170,200% (reachable product steps; self-consistent overlay oracle + painted-border scan at 50/200) | **0.000px** centers; knob-asymmetry counter-scale exact (below) |
| DPR 1.25, 1.5, 3.0 (snapshot oracle) | **0.000px** (DPR 1/2 covered in 3.0) |
| Playwright WebKit (same suites) | all precision tests green within the same 0.5px budget |
| **Real Safari 27.0.1** (osascript-driven, DPR 2, synthetic events): centers at zoom 100/50/200 | **0.00px** at all three zooms |

The 3.0 report's ≤1px rotated/zoom tolerance was test-method noise
(overlay-rect-derived expectations + drag-readback rotation). With a
snapshot oracle the measured error is 0.000px in Chromium and real
Safari, so the 0.5px budget holds with full margin and no browser
exception needed documenting.

Handle client size after §9 counter-scaling (measured, both Chromium
and real Safari agree): **21.00px @50% zoom, 28.00px @100%, 28.00px
@200%**; anchor badge 16.50px @50%, 22.00px @100/200%.

## 5. Performance (§21, measured, headless rAF)

Frame sampler during gestures (image, 180×90, small document):

| Gesture | Frames | Missing | Median | p95 |
| --- | --- | --- | --- | --- |
| Resize (8 sampled steps, Alt) | 67 | 0 | 16.70ms | 17.70ms |
| Rotate (8 sampled steps, Alt) | 66 | 0 | 16.70ms | 17.60ms |

Headless Chromium rAF is vsync-emulated; medians at the 60Hz frame
budget indicate no per-move jank beyond repaint cadence on this machine.
( CI WebKit starves rAF — the sampler asserts zero missing frames among
sampled frames with a non-vacuity floor of 4, and bounds p95 only where
rAF cadence is representative; locally WebKit sampled 52 frames,
p95 30–32ms.)
No canonical writes occur during preview (store-only moves, verified by
unit suites); exactly one commit write per completed gesture.

## 6. Real Safari classification (§12)

Three distinct evidence classes, never conflated:

1. **Playwright WebKit**: 53/53 in §3 (not Safari).
2. **Real Safari 27.0.1, synthetic events (osascript JS)**: 3.1
   counter-scaling + center precision re-measured this session at zoom
   100/50/200 (0.00px, handle widths above; screenshot
   `safari-zoom200.png`). Genuine Safari layout/CSS/cursor rendering;
   events untrusted, so capture *retargeting* is not proven here.
3. **Real Safari trusted input**: **blocked**. `safaridriver` session
   creation still times out at exactly 30s (re-probed 2026-12-11,
   `--diagnose` log: POST → 500 at +30s, no connection). Correction to
   the 3.0 report: the "Allow Remote Automation" setting **is** enabled
   (`AllowRemoteAutomation=true` since 2026-10-27, verified in
   `~/Library/WebDriver/com.apple.Safari.plist`, post-dating which Safari
   was relaunched). The missing step is the authenticated one-time
   `safaridriver --enable` (tty password prompt; it refuses EOF input,
   exit 1 — the assistant cannot enter the user's password). Exact
   manual step for the user: run `safaridriver --enable` in Terminal,
   type the Mac password, then any agent can redo trusted-input drag
   qualification. No security settings were bypassed.

## 7. Evidence

`docs/object-interaction-evidence-3.1/`: `dark-selected.png`,
`dark-mid-resize.png`, `triangle-selected.png`, `triangle-mid-resize.png`,
`ellipse-selected.png`, `page2-mid-resize.png`, `safari-zoom200.png`
(real Safari 27 at 200% zoom: restrained 28px handles, gap-free stem).

## 8. CI and deployment

- Implementation head `4ba8d42f` (first 3.1 push): 9/10 workflows green;
  Object Transform Qualification failed on WebKit only (frame-sampler
  rAF starvation + poke-before-load flake — test-methodology bugs,
  fixed in `4fc25d1f`). All other workflows succeeded, including Build
  and Deploy Demo and Publish (v0.0.515).
- Final head `4fc25d1f` (after rebase onto the v0.0.515 release commit):
  - Object Transform Qualification — **success**:
    https://github.com/celsowm/oasis-editor/actions/runs/48829389445
    (Chromium desktop+touch and Firefox/WebKit jobs execute the new
    interaction/hardening/triangle/two-editor suites per §3.)
  - Build and Deploy Demo — **success**:
    https://github.com/celsowm/oasis-editor/actions/runs/48829389452
    (public playground serves the 3.1 build)
  - Publish npm Package — **success**:
    https://github.com/celsowm/oasis-editor/actions/runs/48829389527
    (`oasis-editor@0.0.516` verified live as `latest` via
    `npm view oasis-editor dist-tags.latest`)
  - Also green on this head: Caret 2.0 Qualification, OOXML
    Compatibility, Proofing WASM Qualification. (Ribbon/Style-Gallery/
    Chart-Clipboard workflows path-filtered out: this push touched only
    tests/docs.)
- This closing docs commit is `[skip ci]` by design (it only records the
  results above); the implementation head it documents is `4fc25d1f`.

## 9. Known limitations carried forward

- Safari trusted-input pending the `--enable` step (§6).
- Zoom 75/125/175 unreachable via the product control (step 10) — matrix
  covers the reachable set (hardening §5).
- Perf numbers are headless/single-machine (§5).
- Snapshot entries are build-time coordinates: the debug snapshot does
  not move with scroll until the next layout sync (hit-test/scroll sync
  rebuilds it). Test helpers account for this (poke-to-rebuild); the
  editor's own overlay uses live syncs and is unaffected (scroll-during-
  resize measurements exact).
- Crop interrupted by disposal retains last per-move crop without
  history (pre-existing stop semantics).
