# Object Transform 2.0 — implementation evidence

Companion to [object-transform-wordcraft-parity-plan.md](./object-transform-wordcraft-parity-plan.md).
Records only verified evidence, separated by kind: **code inspection**, **unit
verification**, **browser verification** (none yet) and **measured performance**
(none yet). Nothing here claims Word parity.

## Baseline

| Item | Value |
| --- | --- |
| Oasis plan pin | `c2cf45d55c75f911b4431e9efd70ed1da7afcca6` |
| Wordcraft reference | `e32a8dcfa5a77100289dddd446e6613751719e32` |
| Characterization method | read-only source inspection + unit tests; no live browser benchmark |
| Scope landed | OT-00 (characterization) and OT-01 (pure geometry) only |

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
| OT-B01 | Handle cursors are static compass directions; overlay rotation does not change them | `tests/vitest/__tests__/ui/objectTransformBaseline.test.tsx` → "rotates the handle cursor with the frame" | `it.fails` |
| OT-B02 | Resize geometry has no rotation input; page-space delta is treated as unrotated | `tests/vitest/__tests__/core/objectTransformBaseline.test.ts` → "treats the page-space delta as if the object were unrotated" | characterization (passing); correct behavior pinned in `objectResize.test.ts` |
| OT-B03 | Image and text-box resize round to integer pixels inside the document model | core baseline → "keeps fractional image/text-box dimensions" | `it.fails` (2 tests) |
| OT-B04 | Rotation jumps to the absolute pointer bearing; `pointercancel` commits an undo entry | UI baseline → "cancels without pushing an undo entry", "starts from the current angle…" | `it.fails` (2 tests) |
| OT-B05 | Image drag ghost renders without the object's rotation | UI baseline → "applies the dragged image rotation to the ghost" | `it.fails` |
| OT-B06 | Switching `positionV.relativeFrom` paragraph → page teleports the object by the paragraph offset | core baseline → "preserves the resolved position when switching paragraph → page" | `it.fails` |
| OT-B07 | Tight/through wrap contour is disabled when `image.rotation` is set | core baseline → "keeps the wrap polygon when the image is rotated" | `it.fails` |
| OT-B08 | Object selection matches by paragraph id + offsets only, returning the first repeated page instance | UI baseline → "selects the instance indicated by the visual hint" | `it.fails` |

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

## Gates run for this slice

```text
npm run typecheck     OK
eslint src/core/geometry   OK (0 errors, 0 warnings)
npx vitest run --project core   410 files passed, 2735 passed, 4 expected fail, 4 skipped
npx vitest run --project ui     102 files passed, 573 passed, 5 expected fail
node scripts/check-import-graph.mjs   OK — 1002 modules, 0 cycles, no core→ui edges
npm run audit:ribbon   OK — 551 crosswalk features against 522 pinned entries
```

No browser or performance evidence was produced; the plan's performance targets
remain unmeasured.

## Next

1. OT-02: canonical placed-object scene + instance identity; overlay and canvas
   consume `objectTransform`/`objectResize`; remove the B01/B08 markers.
2. OT-03: unified gesture state machine with transient preview and single
   commit; remove the B03/B04 markers.
3. OT-04/OT-05: forward/inverse anchor resolver (B06), rotated exclusions and
   contour wrapping (B07), bounded reflow.
