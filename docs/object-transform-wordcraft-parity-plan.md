# Object Transform 2.0 — Wordcraft-inspired floating object architecture

**Status:** Proposed implementation plan; no runtime changes in this document.  
**Target:** Oasis Editor / main  
**Date:** 2026-12-08  
**Reference baselines:** Oasis `c2cf45d55c75f911b4431e9efd70ed1da7afcca6`; Wordcraft `e32a8dcfa5a77100289dddd446e6613751719e32`.  
**Local reference checkout:** WordCraft fork at `/Users/celso/dev/wordcraft`, head `cbfd38bf57428ec07556ad74ec9e7c0020f1e2d0` (verified 2026-12-08), with the CLI built at `/Users/celso/dev/wordcraft/target/release/wordcraft-cli`. The upstream pin above is not in the fork's history; the file links below resolve to that upstream revision, while the fork has refactored paths — use the fork equivalents in §2.  
**Scope:** Selection geometry, object manipulation, placement, anchors, text wrapping, snapping, pagination, OOXML fidelity and qualification.

## 1. Decision and objectives

Treat drawing manipulation as an architectural subsystem, not a collection of CSS fixes. The owner has authorized substantial refactoring. Prefer a clean replacement of the inconsistent gesture/geometry paths over preserving incidental implementation details. Keep the existing document model, layout projection, Canvas renderer and SolidJS application unless evidence demonstrates that a specific boundary must change. Implement independently in TypeScript; Rust/WASM is not a prerequisite. Wordcraft is a behavioral and architectural reference, not code to copy. Review licenses before reusing any third-party code.

The editor must provide Word-like manipulation of images, shapes and text boxes in both Pages and Inline shells wherever those features are supported. Inline drawings must remain inline unless explicitly converted. Floating drawings must be independently movable, with stable document anchors and layout semantics. All visual controls, hit tests, previews, wrapping and serialization must derive from the same geometry contract.

Success is measured by geometric invariants and browser interaction tests, not by a visually convincing screenshot alone. Do not claim full Microsoft Word parity until measured. Wordcraft itself has limitations, including text-box rotation preview and restrictions on moving some cell objects; document intentional differences.

### Release requirements

- Eight resize handles and rotation knob stay attached to the transformed frame at every angle, zoom and scroll position; resize cursors reflect actual screen directions.
- A rotated object's resize follows its local axes; the opposite handle/edge remains fixed when the object is freely positioned. Images preserve aspect ratio at corners by default; side handles and modifier policies are explicitly characterized. Shape and text-box free resize remains available.
- Rotation starts at the current angle without jumping; smooth fractional angles, Shift snapping (15 degrees), continuous crossing of 0/360 and cancellation.
- Floating drag preserves the exact grabbed point, dimensions, angle and appearance, including across pages. Inline drag shows an insertion caret and retains inline semantics.
- Switching anchoring reference or Move with Text / Fix Position on Page does not teleport a drawing. Anchor ownership, reference frame and visual position are distinct.
- Rotated text wrapping uses transformed bounds or contours; layout converges deterministically across page breaks.
- A complete gesture creates exactly one undo entry if changed, zero if canceled or unchanged. Import/export, PDF output, selection and text editing remain coherent.
- No public API break without an explicit compatibility decision and migration notes. Remove superseded gesture and geometry implementations once the new path qualifies.

## 2. Baseline findings and source evidence

The following findings are based on source inspection, not a live browser benchmark. Pin references so future changes do not invalidate the diagnosis.

| ID | Oasis baseline | Observed gap |
| --- | --- | --- |
| OT-B01 | [ResizeHandlesOverlay.tsx](https://github.com/celsowm/oasis-editor/blob/c2cf45d55c75f911b4431e9efd70ed1da7afcca6/src/ui/overlays/ResizeHandlesOverlay.tsx) and [surface.css](https://github.com/celsowm/oasis-editor/blob/c2cf45d55c75f911b4431e9efd70ed1da7afcca6/src/styles/oasis-editor/surface.css#L651-L697) | Overlay rotates, but cursors are static compass directions. |
| OT-B02 | [createResizeSession.ts](https://github.com/celsowm/oasis-editor/blob/c2cf45d55c75f911b4431e9efd70ed1da7afcca6/src/app/controllers/createResizeSession.ts), [resizeGeometry.ts](https://github.com/celsowm/oasis-editor/blob/c2cf45d55c75f911b4431e9efd70ed1da7afcca6/src/ui/resizeGeometry.ts) | Pointer deltas are divided by zoom but not inverse-rotated; result contains size only. |
| OT-B03 | [image.ts](https://github.com/celsowm/oasis-editor/blob/c2cf45d55c75f911b4431e9efd70ed1da7afcca6/src/core/commands/image.ts#L101-L110), [textBox.ts](https://github.com/celsowm/oasis-editor/blob/c2cf45d55c75f911b4431e9efd70ed1da7afcca6/src/core/commands/textBox.ts) | Image resizing patches dimensions only; text boxes compensate west/north offsets in unrotated axes, not a shared rotated geometry. |
| OT-B04 | [createRotateSession.ts](https://github.com/celsowm/oasis-editor/blob/c2cf45d55c75f911b4431e9efd70ed1da7afcca6/src/app/controllers/createRotateSession.ts) | Rotation uses absolute pointer bearing and DOM bounding-box center, not captured initial angular offset. Each move applies document state; pointer cancel shares release path. |
| OT-B05 | [useEditorImageOperations.ts](https://github.com/celsowm/oasis-editor/blob/c2cf45d55c75f911b4431e9efd70ed1da7afcca6/src/app/controllers/useEditorImageOperations.ts#L261-L333), [EditorDragLayers.tsx](https://github.com/celsowm/oasis-editor/blob/c2cf45d55c75f911b4431e9efd70ed1da7afcca6/src/ui/app/EditorDragLayers.tsx#L75-L90) | Image drag resolves a text insertion position, then moves the run; ghost does not explicitly retain rotation. No separate free-placement path in this controller. |
| OT-B06 | [floatingLayout.ts](https://github.com/celsowm/oasis-editor/blob/c2cf45d55c75f911b4431e9efd70ed1da7afcca6/src/core/commands/floatingLayout.ts#L87-L104) | Reference toggles without rebasing offsets; position can jump. |
| OT-B07 | [floatingObjects.ts](https://github.com/celsowm/oasis-editor/blob/c2cf45d55c75f911b4431e9efd70ed1da7afcca6/src/layoutProjection/floatingObjects.ts) | Paragraph exclusion path uses unrotated rect; explicit Tight/Through image contour is disabled if rotated. Audit all other exclusion paths before generalizing. |
| OT-B08 | [CanvasSelectionGeometry.ts](https://github.com/celsowm/oasis-editor/blob/c2cf45d55c75f911b4431e9efd70ed1da7afcca6/src/ui/canvas/CanvasSelectionGeometry.ts) | Selection finds objects via paragraph/offset; repeated page instances require explicit instance identity and tests. |

Wordcraft reference:

- [objects.rs: TransformBox and commit](https://github.com/storytold/wordcraft/blob/e32a8dcfa5a77100289dddd446e6613751719e32/crates/ui-egui/src/objects.rs#L1146-L1228): passes a transformed quad and pivot, recovers size/center/angle, commits bounds or rotation.
- [objects.rs: object gestures](https://github.com/storytold/wordcraft/blob/e32a8dcfa5a77100289dddd446e6613751719e32/crates/ui-egui/src/objects.rs#L601-L728): drag preview, alignment guides, inline drop insertion, cancel.
- [arrange.rs](https://github.com/storytold/wordcraft/blob/e32a8dcfa5a77100289dddd446e6613751719e32/crates/engine/src/cmd/objects/arrange.rs): placement and reanchoring, alignment-to-offset conversion, preserving position when changing anchor reference.
- [float.rs](https://github.com/storytold/wordcraft/blob/e32a8dcfa5a77100289dddd446e6613751719e32/crates/doc/src/para/float.rs): unrotated frame, separate spin, placement references and contours.
- [floats.rs](https://github.com/storytold/wordcraft/blob/e32a8dcfa5a77100289dddd446e6613751719e32/crates/layout/src/floats.rs): rotated bounds, contour exclusions, anchor lines and bounded rewrap passes.

Fork equivalents in `/Users/celso/dev/wordcraft` at `cbfd38bf` (verified 2026-12-08):

| Upstream reference | Local fork path | Contents to inspect |
| --- | --- | --- |
| `ui-egui/src/objects.rs` (TransformBox, commit) | `crates/ui-egui/src/objects.rs` | `ObjectDrag`, `paint_end_drag`, drag/turn preview and inline drop |
| same file (handles) | `crates/ui-egui/src/frame.rs` | `handle_at`, `rotate_handle_at`, `paint`, `paint_turning` |
| `engine/src/cmd/objects/arrange.rs` | `crates/engine/src/cmd/objects.rs` | `bounds`, `move_object`, `move_with_text`, `unalign`, grouping |
| `doc/src/para/float.rs` | `crates/doc/src/para.rs` | `Float`, `Anchor`, `FloatAlign`, `spin` |
| `doc/src/para/float.rs` (wrap polygon) | `crates/doc/src/wrap.rs` | `WrapPolygon`, `shape_outline`, `alpha_outline` |
| `layout/src/floats.rs` | `crates/layout/src/lib.rs`, `crates/layout/src/para.rs`, `crates/layout/src/contour.rs` | `float_rect`, `wrap_area`, `Exclusion`, `Contour`, `contour_area` |

The fork no longer contains a `TransformBox` type; characterize the `ObjectDrag` gesture behavior from actual builds rather than assuming the upstream call-site details apply unchanged.

## 3. Target architecture

Proposed module paths are indicative; follow the current import-boundary checks and adapt after surveying existing types. Core geometry must be usable from layout and export without importing UI or browser APIs.

```text
core/geometry/objectTransform.ts    pure points, affine maps, quads, bounds
core/geometry/objectResize.ts       local-axis resizing, constraints, cursor vectors
core/geometry/objectContour.ts      transformed wrap contours and intersections
core/commands/objectPlacement.ts   atomic object mutations, anchor ownership
layoutProjection/objectScene.ts    canonical placed geometry and instance identity
layoutProjection/anchorResolver.ts forward/inverse placement and reanchoring
app/controllers/objectTransform/  gesture machine, policies, draft transaction
ui/overlays/ObjectTransformOverlay.tsx  frame/handles/anchor/guides
ui/canvas/                        draw + preview + inverse hit testing
import/docx/ and export/           loss-aware OOXML and PDF adapters
```

Dependency direction: pure geometry <- model/commands and layout <- scene projection <- app gesture orchestration <- UI. Import/export and PDF use the pure geometry contract or canonical scene; no dependency on DOM overlay measurements. Avoid separate independent image and text-box solvers; use capability adapters for type-specific behavior. Tables retain their specialized controllers; charts/SmartArt and opaque drawings can be size-only or read-only according to existing capability.

### 3.1 Geometry contract

Use document logical CSS pixels (96 dpi, Y down) for geometry, with explicit point/EMU conversions at boundaries; 1 px = 9525 EMU at 96 dpi. Define distinct point spaces (object local, page, surface, client) in types or branded wrappers. Do not confuse screen zoom with document units. Use finite double precision values internally. Quantize only when persistence requires it; never accumulate rounded deltas.

Suggested types:

```ts
type Vec2 = Readonly<{ x: number; y: number }>;
type Quad = readonly [Vec2, Vec2, Vec2, Vec2];
type Frame = Readonly<{
  center: Vec2; width: number; height: number; rotationDeg: number;
  flipX: boolean; flipY: boolean;
}>;
type PlacedObject = Readonly<{
  objectId: string; instanceId: string; pageId: string;
  frame: Frame; quad: Quad; bounds: Rect;
  anchor: ResolvedAnchor; capabilities: ObjectCapabilities;
}>;
```

A stable logical object identifier must survive edits/reanchoring; use existing run identity if valid or introduce an internal ID with migration and cloning rules. A placed instance distinguishes header/footer repetitions, page/column/cell and story context; do not persist ephemeral page indexes as document ownership. Verify copy/paste, duplicate and undo preserve uniqueness. Keep the unrotated frame for OOXML. Never persist the axis-aligned envelope as intrinsic dimensions.

Let C be center, R the clockwise rotation in Y-down coordinates, q a centered local point. Forward mapping is p = C + R q; inverse q = R^T (p - C). For content flips compose reflection locally; define frame handles in consistent geometric order independently of image content mirroring. Derive the quad from four local corners, the eight handles from corners/edge midpoints, rotation knob along local north with a screen-constant offset, and AABB from extrema. Derive canvas draw, hit-test, guides and wrapping from these helpers. Keep explicit viewport transforms for scroll, zoom and devicePixelRatio; DPR affects rasterization only, not pointer geometry.

### 3.2 Resize solver

At pointer-down capture original frame, pointer, selected handle, inverse view transform, capability policy, min/max constraints, original anchor and stationary opposite feature. On movement project page-space delta onto local axes using inverse rotation. Solve candidate width/height, applying ratio locks and bounds coherently. For a handle sign vector s = (sx, sy), sx/sy in {-1,0,1}, preserve the opposite feature by shifting center by R(sx * deltaWidth / 2, sy * deltaHeight / 2), adjusted when aspect coupling changes an inactive dimension symmetrically. Compute from the initial frame every time, not from the previous preview. For corners, use projection onto the aspect-constrained diagonal when locked; choose a deterministic policy and test it. Do not independently clamp width/height and accidentally violate aspect ratio.

Free floating objects preserve the opposite corner or midpoint; inline objects resize in text flow and need not preserve world position. Aligned floats require an explicit decision: preserve alignment for numeric formatting commands, materialize the relevant alignment as an offset during direct manipulation when the fixed-edge invariant requires it. Keep imported align semantics otherwise. Minimum-size behavior clamps without flipping by default; future crossing/flip behavior is optional and must be deliberate. Avoid the paragraph width limit for free floats unless applicable to their placement policy.

Cursor orientation: map the active local movement axis into screen space; quantize modulo 180 degrees into the four CSS resize cursor classes. Compute corner direction consistently with the actual solver. Visible handles remain round, screen-constant, touch-friendly; hit regions may exceed the drawn circles and must resolve overlaps deterministically. Rotation knob, crop controls, connectors and text editing have distinct priorities.

### 3.3 Rotation solver

Capture initial pointer bearing relative to actual geometric pivot, initial angle, and current unwrapped bearing. Use initialAngle + accumulated shortest signed bearing changes. Handle pivot-near singularity with a small dead zone. Shift snaps to 15-degree increments; releasing Shift resumes continuous gesture without a stale modifier state. Normalize on commit; maintain fractional precision. Audit existing rounding in image.ts and textBox.ts; DrawingML rot is in 1/60000 degree units. Keep intentional numeric/ribbon rounding separate from gesture fidelity. Rotation changes neither intrinsic dimensions nor center unless a documented layout restriction requires it.

### 3.4 Rendering and hit testing

Build one scene record per placed object. Canvas paints the frame/content transform from it, DOM or SVG overlays project the same quad, and hit testing inverse-transforms the pointer into local geometry. Use actual shape paths where appropriate, with a documented fallback for opaque drawings. Behind-text objects must not steal ordinary text clicks; allow selection through the selection pane or explicit drag behavior. Respect z-order, clipping, page boundaries and text-box inner caret. Overlay must not cover the entire page with an interactive invisible rectangle. Stable handle size at 50%, 100%, 200% zoom and DPR 1/2; accessible names and keyboard support through appropriate editor controls.

## 4. Gesture lifecycle and transactions

Create a unified session state machine: Idle -> Armed -> Dragging/Resizing/Rotating -> Committed or Canceled. Separate selection from document mutation. Capture pointer ID, initial immutable geometry, revision and grabbed point. Support mouse, pen, touch, drag threshold, pointer capture, lost capture, pointercancel, Escape, blur, unmount and read-only transitions. Ignore unrelated pointers. If document revision changes incompatibly, cancel or explicitly rebase; never write a stale snapshot over unrelated edits.

Keep draft geometry in transient state and schedule preview painting at most once per animation frame. Do not clone or recompose the full document on every move. Prefer the Wordcraft pattern: isolated object preview, original suppressed during active move/turn, one commit and relayout on release. Resize may use live scaled pixels or an outline; the committed render must match the preview geometry. Optional throttled wrap preview may use a disposable layout draft, never the canonical history. Ensure text boxes, crops, effects, opacity and rotation match the real painter where supported; explicitly document outline-only fallback for complex content until implemented.

A single semantic command must atomically apply bounds, rotation and any anchor relocation. No-op epsilon and equality checks avoid phantom history; cancellation restores selection/visuals without changing document state or dirty flags. Undo/redo restores full placement and content semantics. Ensure keyboard nudge, ribbon size/rotation, numeric dialogs and programmatic APIs use the same semantic commands. Reuse existing history facilities instead of introducing a parallel undo stack.

## 5. Floating placement and anchor engine

Distinguish (a) owner story/paragraph/run position, (b) horizontal and vertical reference area, (c) offsets or alignment, (d) resolved page-space unrotated frame, and (e) anchor metadata such as lock, overlap, layoutInCell, stacking and distances. A page-relative drawing can still have a paragraph owner in OOXML. Fix Position on Page does not necessarily guarantee permanent absolute page number after arbitrary pagination.

Forward resolver: resolve the reference origin and available extent from the actual page section, columns, paragraph, character, line, cell and margins; include mirrored inside/outside margins, repeated headers and footers. Then apply alignment or offset, relative size when supported, and placement restrictions. Reverse resolver: given a desired frame and target reference, compute offsets from that reference, with explicit align-to-offset conversion if requested. Round-trip forward(reverse(frame)) should return the same position within tolerance. Preserve unknown/unmodified OOXML fields.

For Move with Text / Fix Position on Page capture the currently resolved frame, change reference, clear incompatible alignment when materializing offset, and calculate the new offset from the new origin. For example yPage = paragraphY + oldOffset; newParagraphOffset = yPage - paragraphY. Re-run layout and verify position; account for anchor changes caused by wrapping with bounded correction, not infinite retries. Use the actual selected page instance.

For floating drag, use page-space target position = pointer minus grabbed vector; a rotated object retains its grabbed local point. Resolve target page under pointer, allow legal page overflow, and use consistent autoscroll. Choose nearest valid anchoring paragraph on target page, preferring a stable same-page owner when policy allows; respect locked anchor and story/cell constraints. Reanchor and rebase offsets as one command. Cross-page moves require bounded settle passes and explicit fallback on empty page or unstable pagination. Never silently convert a floating object into inline. Inline drag remains a text insertion operation with caret and source/target offset handling.

Visual anchor marker appears when a floating drawing is selected; indicate actual owner paragraph in the correct story/page. Show lock state if available. Drag-to-reanchor is a dedicated affordance, not ordinary object movement: preserve visual position while changing owner when legal. Locked anchor blocks reassignment, not necessarily geometry movement within the permitted context. Include keyboard accessible placement controls and localized strings. Decide exact marker visibility and style after reference characterization.

## 6. Text wrapping, pagination and drawing order

One wrap-geometry pipeline takes resolved frame, rotation/flips, wrap mode, distances, effect extents, contour and side preference. Square uses rotated AABB plus margins; Top and Bottom blocks appropriate vertical span across column; Behind/In Front does not exclude text. Tight/Through transforms normalized local polygon points with scale/reflection/rotation/translation, retaining contour rather than disabling it. Implement robust scanline intersection and polygon validity handling (malformed/degenerate outlines fall back deterministically); support wrap-side rules and preserve through holes when representable. Audit effect extents versus intrinsic rotation overhang to avoid double-counting imported OOXML extents. Keep original contour coordinates for export.

Apply exclusion consistently across paragraphs, columns and page breaks, including floats above their anchor paragraph and anchors on later lines. Audit existing preliminary paragraph composition and page-level exclusion paths. Introduce a bounded reflow strategy with stable ordering, explicit convergence criteria and diagnostics for oscillations. Compare with Wordcraft early/late float handling; do not blindly copy its pass count. On nonconvergence, choose a deterministic documented placement and report it. Test overlapping floats, keep-with-next, page breaks, tables, footers and mirrored margins. Maintain behind/front layer ordering for Canvas and PDF; placement and wrapping are separate from stacking.

## 7. Smart guides and user experience

Once placement correctness is established, add page/margin/column edges and center guides; other visible floating objects contribute edge and center candidates using a documented rotated-bounds policy. Snap threshold and hysteresis in client pixels; Alt bypasses snapping; never accumulate snap deltas. Shift-constrained movement locks the chosen dominant screen/page axis only after drag threshold. Show guide lines in a noninteractive transient layer. Optional resize snapping follows the local solver without breaking fixed-edge or aspect invariants. Avoid guide jitter, self-snapping, and snapping against the wrong page instance.

Characterize keyboard arrows and modifier increments against Wordcraft/Word before choosing defaults. Preserve crop mode, context menus, layout options, ribbon gating, selection pane, copy/paste and text-box inner editing. Ensure dark/light themes and PT-BR/EN labels. Prefer native CSS cursor values and SolidJS overlays; use SVG for transformed geometry if it simplifies maintainability, not a mandatory renderer rewrite.

## 8. OOXML and public API compatibility

Inspect import/export and preservation layers before changing model types: drawingAnchorLayout.ts, drawingImage.ts, textBox.ts, imageRunXml.ts, textBoxRunXml.ts, drawingContainerXml.ts, drawingSceneInventory.ts and drawingSceneProjection.ts. Preserve wp:anchor / wp:inline, positionH/V relativeFrom, posOffset / align, simplePos where applicable, wp:extent, effectExtent, dist*, wrapPolygon, wrapText, behindDoc, relativeHeight, allowOverlap, locked, layoutInCell, relative size and a:xfrm rotation/flips. Respect unsupported or opaque drawing payloads and preserve untouched XML. Do not blindly rewrite all imported drawing metadata during one user operation; update authoritative edited fields and invalidate conflicting preservation fragments only as necessary. Verify shape/group child transforms are not confused with parent frame; defer editing unsupported nested objects with clear capability gates, not destructive approximations.

Add internal setObjectBounds / setObjectRotation / moveFloatingObject / reanchorObject APIs, with existing image/text-box and ribbon methods delegating. New names are proposals, not existing exports. Record compatibility for host integrations, serialization versions, copy/paste, HTML, PDF and public adapter builds. Compare semantic XML (normalized units/values) and rendered geometry after DOCX save/reload. Validate OOXML with existing registry/evidence tooling. Test opening existing saved documents with no edits and exporting after one isolated transform.

## 9. Implementation sequence and work packages

Each phase is independently reviewable, ships only behind an internal temporary rollout switch if integration is incomplete, and records evidence in a companion docs/object-transform-implementation-evidence.md. Never maintain two permanent object editing engines. The switch is removed after qualification.

| Phase | Deliverables | Exit gate |
| --- | --- | --- |
| OT-00 Characterization | Build pinned references; reproduce OT-B01..08; collect fixtures, browser traces, screenshots, geometry manifests; inventory actual runtime paths and model constraints. | Repro tests fail for known defects; baseline recorded; no unmeasured parity claims. |
| OT-01 Pure geometry | Coordinate spaces, frame/quad/bounds, inverse mapping, local resize, cursor angle, rotation delta, contour helpers. | Deterministic numeric and seeded property tests; no browser dependencies; zero import cycles. |
| OT-02 Scene + overlay | Canonical placed geometry and identity; dynamic handles/cursors; knob; shared hit testing; zoom/DPR correctness. | Overlay and canvas agree; no incorrect repeated-instance selection; crop/inline regression tests. |
| OT-03 Atomic transforms | Common gesture state, transient preview, cancel/no-op, one undo; image/shape/text-box resize and rotation; numeric command adapters. | Fixed-opposite-feature and angle invariants; undo/redo and cancellation E2E pass. |
| OT-04 Placement + anchors | Forward/inverse resolver; free floating drag, cross-page moves, reference switch, marker/reanchor; lock and story restrictions. | No jump; grabbed point preserved; document ownership valid; round-trip placement fixtures. |
| OT-05 Wrap + pagination | Rotated AABB/contours, exclusions across paragraphs, early/late floats, bounded reflow, PDF parity. | No text overlap beyond policy; deterministic page counts/layout; no hangs. |
| OT-06 Guides + polish | Snapping, nudge, autoscroll, touch/pen, accessibility, modifiers, theme/zoom polish, supported group/connector adapters if warranted. | Characterization matrix and browser coverage pass; no scope creep into unsupported object edits. |
| OT-07 Qualification + cleanup | DOCX fixtures, Wordcraft differential oracle, visual/perf gates, public API checks, delete obsolete sessions/CSS paths, docs/changelog. | All mandatory gates green, legacy runtime removed, evidence published. |

Dependencies: OT-01 before OT-02/03; OT-02 and OT-03 before OT-04; OT-04 before OT-05; OT-06 after stable geometry and placement; OT-07 cannot be marked done while mandatory fixture failures remain. Tests accompany every phase. Begin with OT-00 plus OT-01; do not implement cosmetic cursor changes alone and call the issue fixed.

## 10. Test and acceptance matrix

Use Vitest for pure geometry and core/layout behavior, Playwright for actual pointer gestures. Reuse tests/vitest/__tests__/ui/resizeGeometry.test.ts, core/imageRotate.test.ts, core/floatingLayout.test.ts, tests/e2e/canvas-pointer.spec.ts and touch-input.touch.spec.ts as regression starting points. Add focused objectTransform, objectPlacement, objectWrapping suites and a proposed browser qualification config. Avoid asserting only CSS classes: read numeric frame/handle positions and compare rendered pixels or geometric manifests.

| Test family | Required cases and result |
| --- | --- |
| Geometry | Angles 0, 15, 22.5, 45, 89, 90, 135, 180, 270, 359.9; all eight handles; non-square boxes; forward/inverse round trip; negative deltas, min clamp, aspect locks, flips; finite outputs. |
| Resize | Opposite corners/midpoints fixed for floating draws at every angle; horizontal/vertical/local drag; pointer offset; inline policy; aligned anchor materialization; no accumulated rounding over 100 updates. |
| Rotate | Start from 0 and nonzero angle, off-center handle click, full revolution, wrap around 360, Shift press/release, pivot dead zone, cancellation, repeated rotations. |
| View | 50/75/100/125/150/200% zoom, DPR 1/2, scroll and page offset; Pages and Inline shells; fullscreen/embedded hosts; selection during resize. |
| Move | Inline vs float, same paragraph/page, cross-page, empty targets, page boundary, rotated grab point, overlapping objects, behind text, autoscroll, reanchor and locked anchor. |
| Anchor | Page/margin/column/character/paragraph/line refs; left/right/center alignment; mirrored margins; header/footer repeats; table cells; toggles without jumps; insert/delete preceding text and repagination. |
| Wrap | None/behind/front, square, tight, through, top-bottom; asymmetric distances; rotated explicit contour; effect extent; multiple floats, prior paragraphs, page-split anchor and oscillation fixture. |
| Transaction | Pointerup, cancel, Escape, lost capture, blur/unmount, unrelated pointer, no-op, undo/redo, read-only changes, concurrent revision and dirty-state checks. |
| Integration | Ribbon numeric resize/rotate, crop, drag/drop, textbox caret, selection pane, keyboard and touch, PDF, OOXML round-trip, host adapters, dark/light themes. |

Initial proposed numerical gates (calibrate in OT-00, record any changes): pure affine round trip and fixed feature error <= 1e-6 logical px for ordinary finite fixtures; committed position error <= 0.5 logical px plus documented format quantization; overlay handle center vs scene <= 1 client px; angle error <= 0.1 degrees for simulated drag; relative aspect error <= 0.1% after serialization except where minimum-size policy makes it impossible. No NaN, infinite loops or unexpected history entries. Use seeded randomized tests across valid sizes, angles and coordinates.

Create synthetic DOCX fixtures plus small real-world fixtures with permission/provenance. Pin Wordcraft reference and extend existing Wordcraft oracle infrastructure to compare unrotated frame, rotated quad, anchor origin, wrap/line count and page placement where reference output supports it. If the headless CLI lacks object geometry, add an independent characterization harness or document that limitation; do not fabricate measurements. Optional Microsoft Word oracle validates behavior where available. Capture screenshots/traces with fixed fonts, browser version, DPR and viewport. Treat pixel comparisons as supplements to numeric assertions. Run Chromium, Firefox and WebKit including touch/mobile as supported by CI.

## 11. Performance and CI

Baseline representative 1/20/100-page documents, 1/25/100 floating objects, rotated text boxes and many contour vertices. Instrument pointer event -> preview paint, full-layout count, transaction count, long tasks, peak memory and p50/p95 frame time. Proposed target: p95 preview processing within 16.7 ms on a documented reference desktop, no canonical full relayout per pointermove, at most one preview update per animation frame, and one semantic commit per gesture. Initial budgets are targets, not measured results; report actual hardware and variance. Profile Safari/WebKit separately. Dispose preview surfaces, event listeners, pointer capture and RAF callbacks on every terminal path.

Existing commands to run (verified in package.json at baseline):

```sh
npm ci
npm run typecheck
npm run lint
npm run check:imports
npm run check:native-ui
npm test
npm run build
npm run test:e2e
npm run ooxml:audit
npm run test:word-parity
```

Add dedicated proposed object-transform Playwright config/script and CI workflow after the first fixtures exist. Trigger on geometry, layout, canvas, overlay, gesture, OOXML, model and style changes. Reuse existing .github/workflows/wordcraft-oracle.yml where appropriate; existing oracle measures page/line counts, not full gesture parity. Publish traces, screenshots, geometry JSON, fixture metadata and perf results as CI artifacts even on failure. Do not loosen unrelated CI thresholds or regenerate golden files without explaining the semantic change. Test public library build and demo/Pages deployment separately from unit tests. Report CI state for the exact implementation commit.

## 12. Risks and rollout decisions

| Risk | Mitigation |
| --- | --- |
| Coordinate spaces diverge across Canvas, DOM, PDF | One pure math contract; explicit conversions; cross-renderer invariant tests. |
| Reanchor causes text wrap/pagination feedback loop | Bounded layout correction, deterministic fallback, diagnostics and regression fixtures. |
| Document model compatibility or XML preservation regressions | Adapters and semantic round-trip fixtures before deletion of legacy paths. |
| Preview hides original incorrectly or leaves ghost | Isolated preview, instance-specific suppression and cleanup tests. |
| Accessibility and touch regressions | Separate visual hit target, keyboard controls, focus and touch suites. |
| Scope expands into arbitrary grouping/SmartArt editing | Capability matrix; maintain fidelity and size-only/read-only behavior for unsupported objects. |
| Refactor lands partially and becomes permanent dual engine | Temporary switch only, owner and removal gate in OT-07; keep each change independently revertible. |

Decisions made by this plan: TypeScript-first; central affine geometry; page-space canonical frame; preview-first transactional gestures; independently implemented Wordcraft-inspired behavior; staged migration; no external runtime dependency unless justified. Exact cursor policy, shape/connector capability and reference-specific layout tolerances require OT-00 characterization. Broad refactoring permission is not permission to break public contracts or discard unsupported OOXML.

## 13. Definition of done

- [ ] OT-B01 through OT-B08 have reproducible tests and passing evidence or an explicitly accepted documented limitation.
- [ ] All mandatory geometry, placement, wrap, cancellation and history invariants pass.
- [ ] All supported drawing kinds consume the same geometry and gesture infrastructure; no second active resize/rotation solver.
- [ ] Screenshots/video or traces show rotated manipulation, anchor toggles, cross-page drag and text reflow; numerical manifests corroborate them.
- [ ] Core, browser, OOXML and public build gates pass on the exact release commit.
- [ ] Performance compared with baseline; any regression evaluated and documented.
- [ ] Temporary switches and replaced controllers removed; documentation and API compatibility notes updated.
- [ ] Evidence document links commits, fixtures, CI runs, measurements, remaining limitations and follow-up work.

Do not mark a phase completed merely because its code compiles. The implementation evidence must distinguish code inspection, unit verification, browser verification, cross-editor characterization and measured performance.
