# OX-021 — Native charts: execution and qualification plan

Baseline: main @ a862a8c271bd2b0c4ecf89e2287dec68270e716b. Status: B1/B2 PR CI and OOXML Compatibility passed; C1 draft.
The initial implementation introduces a bounded indexed chart-cache model.
It does not change the production importer, renderer, public APIs or OOXML
capability claims until integration and evidence are available.

## Design contracts

- Use the existing opaque source-backed representation and OPC closure.
  Never replace the source XML or embedded workbook merely by importing.
- Preserve sparse point indices, explicit nulls, zero, formula references,
  series identity/order and chart/axis/relationship identity. Do not zip
  independently filtered arrays. Unsupported chart families, combinations,
  multi-level categories and uncached references remain opaque.
- Resolve each chart through its owning story's relationships and each workbook
  through its chart part's relationships; no automatic network access.
- Keep chart model separate from immutable source provenance; chart commands
  commit atomically, with undo/redo and explicit deletion semantics.
- Share scene primitives between Canvas, hit testing and PDF. Use Object
  Interaction Engine 3.1 for object bounds, transforms, anchors and gestures.
- No workbook mutation until a source-preserving, transaction-safe adapter
  can update cache points and workbook cells consistently.

## Slices and exit gates

| Slice | Deliverable | Exit evidence |
| --- | --- | --- |
| B1 | Indexed cache parser and model | Sparse/invalid/alternate-prefix fixtures; no production wiring |
| B2 | Owning-story OPC resolver and typed projection adapter | Multiple charts, alternate paths, shared workbook, external target refusal |
| C | Shared deterministic chart geometry | Axes, scales, legends, labels, blank points, positive/negative values; measured fixtures |
| D | Canvas/PDF rendering | Same scene bounds and text; vector PDF and searchable labels |
| E | Object interaction integration | Inline/floating selection, resize, anchor, rotation, undo, cancellation across engines |
| F | Fresh chart creation and insertion UI | Valid chart XML, relationship closure and source-backed round trip |
| G | Data editor and atomic commands | Stable series identities, validation, keyboard navigation, undo/redo |
| H | Embedded workbook synchronization | Preserve unrelated XLSX parts; update values/caches atomically; reject unsupported formulas |
| I | Styles and contextual ribbon | Theme-aware colors, title/legend/axes editing, chart type changes |
| J | Conformance and qualification | OPC/SDK validator, mutation corpus, browser and PDF evidence; licensed Word oracle when available |

First support column/bar, line, pie/doughnut, area and scatter. Add stacking,
combination charts and other families only after explicit qualification.
The initial parser recognizes chart kinds but does not certify visual support.

## C1 implementation boundary

The pure layout module produces local-pixel rectangles, line segments,
markers and circular/annular sectors for clustered bars/columns, standard
lines, pie and single-series doughnut charts. A single geometry model can
be consumed by Canvas/PDF adapters later. Sparse indices, zero baselines,
negative Cartesian values, line gaps and finite numeric scales are covered
by new tests pending CI. Title, legend and category labels are semantic
data, not measured text layout. Auto scales are provisional; explicit axes,
tick formatting, theme styles, clipping, stacking, scatter/area and Word
fidelity remain unqualified. No production wiring or capability upgrade.

B2 PR CI and OOXML Compatibility passed on f6ebe19. Object Transform
Qualification still failed in WebKit because its frame sampler captured
two frames against a four-frame floor; do not waive that gate.

## C2 decorated layout (draft)

The new decoration adapter accepts shared text metrics and optional tick
formatting, reserves chart-local title/legend/axis cells, and requests the
same C1 geometry with measured plot bounds. It emits text boxes/baselines,
legend keys and grid/axis rules for both renderers. Long labels may be
ellipsized, with full text retained. Unsupported or cramped legend layouts
fail closed. This is still a pure module: no production Canvas/PDF wiring,
no Word visual parity claim, no full theme/axis formatting support.
Seven focused tests are added; CI qualification is pending.

## D1 read-only Canvas preview (draft)

C2 PR CI and OOXML Compatibility passed on 35505df; WebKit Object
Transform Qualification remains red. D1 wires the existing inline opaque
run painter to the decorated chart scene when the source inventory has
exactly one matching original fragment and signature. Ambiguous stories,
floating charts, external relationships and unsupported geometry retain the
placeholder. The preview uses a provisional palette and browser font
widths, not Word theme/style parity. Source XML and embedded workbooks
are unchanged. PDF remains on its existing path until D2. New unit tests
cover shared geometry, text baselines, doughnut arcs, state restoration
and conservative source identity. No capability claim is upgraded yet.

## D2 vector PDF preview (draft)

D1 PR CI, PDF regression and OOXML Compatibility passed on 4e4e066.
Object Transform Qualification remains red. D2 wires the existing PDF
opaque-fragment path to the same decorated scene and preview palette as
Canvas. Rectangles, lines, markers and sectors use the native PDF writer;
circular paths use cubic Bezier segments with opposite winding for holes.
Text uses PDF font resources and shared baseline coordinates. Both backends
now request chart metrics from the existing font metrics provider, with
provisional Arial/Arimo font selection and a deterministic missing-glyph
fallback. No measured cross-backend or Word visual parity is claimed.
The same conservative inline identity checks apply to PDF. Font embedding,
complex-script shaping, style fidelity and browser/PDF integration evidence
still require qualification. Original chart XML and workbooks remain intact.

## E1 object-frame mutation planner (draft)

D2 PR CI, OOXML Compatibility and PDF Size/Reader Regression passed on
98ea351; Object Transform Qualification is still red. The shared object
scene currently admits images/text boxes only. Do not pretend a chart is
an image or expose a handle that cannot persist its operation.

E1 plans an extent-only resize of a uniquely identified main-story inline
chart from the existing ObjectFrame contract. It quantizes logical CSS
pixels to EMU, honors resize/aspect locks, and reverse-projects the two
attributes to prove the original expanded-name signature is recoverable.
The chart part, workbook and relationship closure stay untouched.
No source state is modified. Four focused tests cover the planner.

E2 must introduce a narrowly scoped source-backed mutation intent and
export audit (reject unrelated markup/part changes, stale identity,
duplicate intents and unauthorized moves). E3 must register chart
placements in the existing object scene with explicit capability gates
for selection and resize, route gestures through existing history and
preview transactions, and prove save/reopen plus undo/redo. E4 must
separately qualify anchored placement, wrap and rotation semantics; do
not write an unsupported a:xfrm into a chart graphic frame. No editor
resize handle or mutation command is enabled by E1 alone.

## E2 source-backed resize transaction (draft)

E1 passed PR CI and OOXML Compatibility on 85df11c. E2 keeps the
original run XML/signature and stores changed layout dimensions plus one
immutable resize intent in the document. The command supports repeated
resizes of that same selected main-story chart only. Export re-derives
the plan from the original inventory, verifies model identity and
dimensions, runs the normal opaque audit, patches only the two extent
attributes on the actual OPC story, and re-audits the exact expected
signature and dependency bytes. Conflicting opaque operations fail closed.
The fixture exercises export/reimport and stale-intent rejection; CI
and history/gesture qualification remain pending. Same-paragraph
reordering relative to ordinary text is not independently audited.
No UI controls are enabled yet.

## E3a chart scene and selection (draft)

E2 is already present on a53f847; PR CI and OOXML Compatibility passed.
E3a registers supported, uniquely resolved main-story inline chart
occurrences as a distinct chart kind in the canonical object scene.
The collector uses the existing inline rectangle, paragraph border
insets and exact layout slot. The pointer path hit-tests chart bounds
and selects its replacement character without starting an image drag.
Table-cell, field-display remapped and anchored placements remain
outside this slice. There is no resize handle, floating gesture, or
rotation yet; E3b must connect the qualified E2 command to history
and preview transactions with explicit capability gates. Three scene
tests are added; browser qualification remains pending.

## E3b inline resize handles (draft)

E3a PR CI and OOXML Compatibility passed on 1cb0751; WebKit Object
Transform Qualification remains red. E3b reuses the editor-scoped shared
resize session, preview store, canonical frame solver and undo transaction.
The chart adapter validates candidate dimensions against the source-backed
E1 planner before preview and commits through E2. Rejected writes do not
create history entries in the preview commit path. The existing handle
overlay is reused without rotation or body-drag callbacks. Inline reflow
on commit is intentional. Aspect-locked invalid candidates are refused
rather than persisted. One pending chart resize intent remains the E2
limit. Browser gesture, visual parity and save/reopen qualification are
pending; no capability registry upgrade is made.

## E4a floating chart placement planner (draft)

The E3b CI was still running when this slice started. E4a adds a strict
reader for explicit-offset anchors and a source-backed inline-to-anchor
planner. Supported reference spaces are column/page/margin horizontally
and paragraph/page/margin vertically. Supported rectangular wrapping is
square (both sides), top-and-bottom, in front and behind text. Distances,
z-order, lock and overlap are represented explicitly. The conversion
preserves the existing extent, docPr, graphic-frame properties and chart
relationship; reverse projection proves the original fragment signature.
Unknown container extensions, ambiguous identities, locked movement,
non-finite offsets, polygon wrap and alignment anchors are not guessed.

This is a planning/read layer only. E4b needs a source mutation intent
and export audit, floating layout and shared scene/painter integration.
No anchor UI, production floating rendering, or rotation is enabled by
E4a. Do not insert picture-style a:xfrm into a chart graphic frame.
Four focused tests are added; OOXML SDK and browser qualification remain
pending.

## E4b1 source-backed anchor export transaction (draft)

All 11 E4a workflows passed on bdd6b23, including Object Transform.
E4b1 adds a single pending anchor intent, re-derives the conversion
from the original package on export, checks identity and conflicts,
audits all original opaque objects before mutation and all expected
objects/closures afterward. The original run and chart/workbook parts
remain unchanged in memory. The existing same-owner chart replacement
audit is reused; resize and anchor intents are mutually exclusive.
The integration test exercises DOCX export/reimport and rejects stale
identity and invalid offsets. The command is intentionally not
registered in the ribbon or interaction runtime: before E4b2, the
editor does not lay out or paint anchored charts correctly. No visual
floating behavior or rotation is claimed.

## E4b2a floating chart layout projection (draft)

E4b1 OOXML and PDF workflows passed; Object Transform failed again and
PR CI was still running at the time of this commit. This slice resolves
imported, uniquely owned main-story chart anchors into a typed chart
projection and the canonical placed-object scene. Explicit page, margin,
column and paragraph origins avoid conflating multi-column geometry.
The same scene entry produces paragraph-local wrap exclusions including
distances and full-width blocking, and deterministic front/behind layer
ordering. Tests exercise the actual line-flow solver and provenance.

The projection is not yet wired to the production paginator or painters.
E4b2b must qualify the zero-advance anchor token, page/column-wide wrap
propagation, the shared placement in both Canvas and PDF, and the pending
anchor intent. Collision handling for non-overlap and cross-story/table
placements is still open. Do not expose the anchor command until those
paths are qualified. No rotation or native Word visual parity claim.

## E4b2b1 production body paragraph integration (draft)

E4b2a OOXML Compatibility and PDF regressions passed; PR CI was
running at the start of this slice. Fix the paginated fragment path
which omitted opaque data during construction and slicing. Qualify a
narrow imported anchor subset: top-level single-column body paragraphs,
explicit column/paragraph offsets, rectangular square wrap, allowOverlap,
one chart per paragraph, nonnegative expanded origin and enough width.
Only qualified derived fragments become zero-advance anchor tokens.
The existing paragraph exclusion collector and track propagate chart
exclusions; stale measured geometry is bypassed while chart flow applies.
Canvas and PDF consume the same shared paragraph chart paint projection.
Unsupported placements keep the opaque fallback rather than silently
dropping their objects. Pending conversion, page-wide ordering/collision
and cross-page or multicolumn visual fidelity are not qualified; no
anchor controls enabled. Browser and PDF rendering qualification pending.

## E4b2b2a chart block-list paint layers (draft)

On 036b86c, typecheck, unit tests, OOXML Compatibility and application
build passed; browser workflows were still running. Expand the eligible
single-column imported chart subset to front/behind text. Collect all
chart paint entries before painting each body block list, sort by
relativeHeight and source ordinal, paint behind entries before text
and front entries after text. Canvas and PDF share the collection.
This provides chart-to-chart ordering, not global interleaving with
images, text boxes, headers or watermarks. The PDF chart paragraph
uses the same spacing-before origin as Canvas. Regression tests cover
both non-excluding layers and ordering across blocks.

Top-and-bottom remains gated: segment height currently sums line
heights rather than preserving vertical gaps, and first-segment
rebasing may discard forcedTop. Page-relative offsets, multiple
columns, collision handling, pending intents and browser parity
remain open. Do not enable anchor UI yet.

## E4b2b2b vertical exclusion and segment span (draft)

The 0bff8b7 CI was running at implementation time. The previous
036b86c run had nine successful workflows and Object Transform failed.
The composer now consumes forcedTop on both initial and later bands,
recomputing after each blocking exclusion with a monotonic bound.
Segment height uses visual span instead of summing bands; first
segments retain their leading gap and continuation segments rebase
vertical caret/baseline coordinates. Tests cover stacked exclusions,
empty paragraphs, shared bands, and an imported chart round trip.

Enable only the bounded anchor-only top-and-bottom chart subset:
column/paragraph explicit offsets, single-column body, exclusion
starting at paragraph top and conservative page-height allowance.
Complex mixed-text/split anchors remain opaque. This is not a general
page-relative exclusion solver or cross-page recomposition. Full
regression qualification and browser/PDF visual evidence are pending.

## E4b3a physical-page chart layers and explicit reference origins (draft)

All eleven workflows passed on 4effd39, including Object Transform.
Collect the chart scene once per physical page, sorting across column
tracks. Both Canvas and PDF suppress their per-block-list chart pass
when the page owns the layers. Page origin, static margin origin,
column origin and paragraph origin remain separate; the body top may
be displaced by header content. Enable explicit page/margin/column
and page/margin/paragraph offsets for front/behind imported body
charts, including multi-column pages. The rectangular non-excluding
subset requires allowOverlap and conservative bounds. Existing local
square and anchor-only top-and-bottom eligibility remains unchanged.
Tests exercise reopened anchors, cross-column ordering and distinct
reference origins.

Excluding page-relative and multi-column anchors still require
page-local recomposition and wrap propagation. The cross-column
test uses derived layout blocks, not a Word visual comparison.
Global ordering against other drawing kinds, pending anchor intent,
collision handling and interactive anchor controls remain open.
New browser/PDF qualification pending.

## E4b3b bounded cross-column square exclusions (draft)

Ten E4b3a workflows had passed, including Object Transform; PR CI
was still running. For fixed page/margin square anchors in an isolated
equal-width column section, derive track-local exclusions from the
physical-page chart rectangle, seed the second track pass, and verify
that anchor identities survive and text spans clear the exclusions.
Accept only one physical page, no balancing, no split paragraphs,
no tables or reservations, and no mirrored margins/header/footer/note
dependencies. If the postcondition fails, remove the derived fixed
chart projection and rerun the ordinary opaque layout. No local
paragraph-relative exclusion is registered for fixed page anchors.
The test exercises actual column pagination and an explicit fallback.

This is deliberately not general cross-page reflow. Page membership
changes, unequal columns, wrap collision solving and combined drawing
layers remain unqualified. Pending anchor conversion and UI controls
remain disabled. New CI and visual qualification pending.

## E4c1 floating chart hit testing and selection outline (draft)

E4b3b completed ten of eleven workflows; the WebKit Object Transform
job failed resize p95 (228 ms vs 100 ms) and a rotation geometry
assertion (70 vs 2.5). Chromium/Firefox and PR CI passed. No threshold
was relaxed. Chart-only page traversal now exits early when the source
inventory contains no anchored chart, reducing unrelated work; this
is not proof of a fix for the WebKit failures.

The canvas snapshot collects floating chart placements from the same
physical-page scene used by the painters, translating once into
screen-anchored unscaled space. Front charts win body drawing hits;
behind charts require Alt/pierce. Page-relative charts in margins
select their source main-story run. A selected qualified anchor shows
a noninteractive outline, without resize/rotate/drag handles.
Tests exercise imported front/behind chart hits at 150% zoom and
the exact one-character selection range. Visual browser qualification,
anchor marker, move/resize authorization and pending-intent preview
remain open.

## E4c2 floating chart anchor marker (draft)

E4c1 completed all eleven workflows, including WebKit Object Transform.
Reuse the existing canvas selection geometry and anchor glyph for
qualified floating charts. Resolve the exact one-character selected
run and its painted page/column occurrence; use the owner paragraph's
first line, not the chart frame. Hide the marker if the owning segment
is absent. Read the actual locked state from the original anchor XML.
A distinct chart marker class/data attribute identifies the object,
and the existing marker controller is explicitly disabled for charts
until chart reanchor transactions are implemented. Unlocked markers
remain display-only and must not show a false lock glyph.
Round-trip tests cover locked/unlocked, stale owner, collapsed selection,
and missing scene entries. New CI and browser visual evidence pending.

## E4c3a same-owner chart movement transaction (draft)

E4c2 PR CI and OOXML passed; nine of eleven workflows were green.
Proofing WASM failed dependency installation (exit 100); WebKit
Object Transform resize p95 was 112 ms against the unchanged 100 ms
bound. Implement a source-backed movement planner that changes only
explicit positionH/positionV posOffset text nodes, reverse-proves the
original signature, rejects noMove locks, ambiguous inventory,
invalid offsets and changes to other anchor properties. Anchor locked
is an ownership lock, not a geometry lock. Existing anchor intent
and preservation audit re-derive the edit during export. Repeated
moves replace the intent; returning to the original position cancels
it. Tests cover preservation, repeat edits, cloned history state,
reimport and tampered intent. No drag or live layout preview yet;
the original model remains immutable and full UI undo/redo is not
qualified. New CI pending.

## Required regression corpus

Sparse and reordered cache points; empty versus zero; malformed or duplicate
indices; multiple chart references in a story; chart relationship paths that
are not conventional; shared workbook and style parts; unsupported chart
families; existing opaque clipboard fixtures; source-backed unrelated edits;
create/edit/export/reimport; cross-story copy; external links never fetched.
Use licensed or synthetic fixtures, never institutional documents.

Before merging run the AGENTS.md gates, plus check:imports, OOXML audit,
evidence and report --require-evidence. Keep capability statuses unchanged
until the relevant production path is exercised. Per-slice draft notes above
remain in place until their own qualification evidence is recorded.

## E4c3b interactive floating chart movement (qualified; CI green)

E4c3a staged the source-backed movement transaction but left it unreachable.
This slice is the interaction half: pressing a qualified floating chart arms
a same-owner move gesture, and dropping it commits that transaction once.

The gesture reuses the Engine 3.0 transient preview: while the pointer is
down, only the total page-space delta is recorded in the editor-scoped drag
preview store. Canvas chart layers use `applyChartPaintPreview`, and the
selected floating-chart outline reads the same delta. Pointer capture keeps
the gesture attached if the pointer leaves the chart. Canonical state and
history stay untouched during preview. Pointerup computes the new explicit
offsets from the anchor read at gesture start, clears the preview before the
single committing write (mirroring the floating image drag commit order) and
records one history entry. Escape, pointercancel, a lost capture and a window
blur cancel with no canonical write.

For the commit to be visible without a save/reopen round trip,
`collectBodyFloatingCharts` now projects a matching staged
`nativeChartAnchorIntent` placement, so a moved chart repaints at its new
offsets while the run fragment and the chart/workbook parts stay immutable
(the export layer still re-derives the plan from the original package).
Re-export and re-import keep producing the moved anchor (covered by the
E4c3a corpus).

Floating layout, wrapping and page/margin reference origins stay as
qualified in E4b/E4b3b: the gesture only changes `wp:posOffset` text, so a
move never invents a new reference space. Deliberately not in this slice:
cross-page reanchoring (that changes the owner paragraph, not the geometry),
snapping, autoscroll, rotation, live wrap reflow during preview, and full
UI undo/redo qualification beyond the single gesture entry (undo itself
remains ordinary history). Touch keeps press-to-select only; a finger's press
resolves on pointerup, where no move/up pair can follow. Browser visual
qualification and CI are pending; no capability registry upgrade is made.

Local qualification for E4c3b: `npm run typecheck`, `npm run lint`,
`npx vitest run --project core` (2,954 passed, 4 skipped), the complete UI suite (120 files, 691 passed), and the chart OOXML suite
(31 passed), `npm run check:imports`
(1,036 modules, zero cycles), `npm run audit:ribbon`, `npm run ooxml:audit`,
`npm run ooxml:evidence`, and `npm run ooxml:report -- --evidence
test-results/ooxml/vitest.json --require-evidence` all passed.

`4fa2915` adds no-behavior-change hot-path guards so Canvas hit testing,
snapshot building and painting skip chart scene collection entirely when a
document has no opaque source objects. All 28 PR checks passed on the
resulting head: every workflow, Chromium, Firefox and WebKit Object Transform
Qualification (after rerunning runner-timing flakes without changing any test
threshold), OOXML evidential audits and the chart browser suites. This
qualifies the committed feature and workflows; manual visual review and Word
visual parity remain unclaimed.

## C3/D3 preview breadth (draft; unqualified)

This slice extends the existing pure chart projection and shared preview
scene; the source-backed XML/workbook path, importer, capability registry and
qualified E-series interactions are unchanged.

- `nativeChartModel` now reads bounded `c:numFmt` codes from the matching value
  axis (the y axis for scatter), series fallback and chart-type `c:dLbls`
  (`showVal`, `dLblPos`, delete, label `numFmt`), plus `c:firstSliceAng`,
  `c:holeSize`, `c:varyColors` and `c:scatterStyle`. Combination charts,
  unknown families, duplicate identities, malformed caches and out-of-range
  values remain opaque. Scatter axes are resolved from the group's own axis
  identifiers rather than assuming a single value axis.
- `nativeChartNumberFormat` is a deterministic locale-independent subset for
  decimal/grouping/percent/currency-literal/scientific codes with up to three
  sections; malformed or unsupported codes fall back to four significant
  digits. It is a preview formatter, not a full Excel number-format engine.
- `nativeChartLayout` adds preview geometry for stacked and percent-stacked
  bar/column, line and area charts, filled area polygons with gap splitting,
  independent x/y scatter scales and scatter style markers/lines, and radial
  first-slice rotation/doughnut hole size. Scatter `smooth*` styles draw
  straight segments in preview. Stacked percent labels keep the original raw
  values, and an implicit axis percent format is never applied to those raw
  labels.
- Decorations measure data-label cells with tick/category/legend text and fail
  closed on invalid metrics; labels outside chart bounds are omitted. Canvas
  and vector PDF paint filled area polygons and use the same text runs; data
  labels marked inside are painted in contrast white. The preview still uses
  provisional fonts, palette and auto ticks, does not apply theme or per-point
  colours (`varyColors` is parsed only), and does not implement axis min/max,
  trendlines, error bars, per-point overrides, data-label shapes or full
  multi-level categories.

Focused tests cover number-format sections and fallbacks, new chart-model
fields, stacked/percent/area/scatter geometry, formatted ticks and raw stacked
labels, scatter x ticks and shared Canvas/PDF polygon and data-label output.
No Word visual parity, encoding, or new capability status is claimed; CI and
visual qualification remain pending.

## F authored chart creation and ChartML export (draft; unqualified)

This slice adds creation of new authored inline charts without changing the
qualified source-backed B–E4c3b path. A chart is stored as a non-opaque
`nativeChart` run carrying `EditorNativeChartData` (`width`, `height` and a
`NativeChartModel`), so the source package/XML/workbook remain immutable and
existing opaque charts keep their qualified projection and interaction
contracts.

- `insertNativeChartAtSelection` creates literal-cache defaults for column,
  line, area, pie, doughnut and scatter families, with bounded extents
  (default 480×288 px, clamped to 120×100…4096) and rejects locked documents
  and protected field selections. Unknown kinds fall back to a column chart.
- The ChartML serializer emits `c:strLit`/`c:numLit` caches only (no
  `c:f`/`externalData` workbook relationship), schema-ordered chart groups,
  series, title/legend/data labels and axes for supported families. DOCX export
  allocates `word/charts/chartN.xml` parts, chart relationships
  (`rIdOasisChartN`), content-type overrides and drawing references; generated
  paths and relationship IDs avoid source-package collisions.
- Canvas and vector PDF paint authored charts through the shared
  `layoutDecoratedChart`/chart scene pipeline with the same paragraph/slot
  geometry as inline images. Horizontal table-cell placements participate in
  snapshot geometry and hit testing with `tableCellKey`; narrow cells scale
  authored charts with image fitting. Authored charts show a read-only selection
  frame and exclude link ranges like images.

Deliberately limited in F: no embedded workbook or data editor (slice H), no
theme/style-aware contextual ribbon (slice I), no resize/rotate/drag handles for
authored charts, no authored-chart clipboard copy/cut (`unsupported` result),
and authored placements in vertical table cells or headers/footers are not
admitted. Re-import of an exported DOCX presents generated charts through the
existing opaque source-backed path, so the authored model does not survive a
round trip. No Word visual parity, new capability status or qualification claim
is made by this draft; CI and visual review remain pending.

## G authored chart data editor and atomic commands (draft; unqualified)

This slice adds data editing for authored `nativeChart` runs while leaving
source-backed opaque charts immutable and preserving the F authored-chart
contracts. Edits never touch the source package, XML or workbook.

- `src/core/commands/nativeChartData.ts` defines an editable draft
  (`kind`, `pointCount`, per-series `index`/`order`/`name`/numeric text and
  categories or x values) plus immutable mutators for series/point addition and
  removal, names, categories and values. `createNativeChartDataDraft` is
  lossless for authored caches (blank cells remain `null`/empty points) and
  keeps series identities stable across row/column changes.
- `parseNativeChartDataDraft` validates kind, limits, unique series
  identities, shapes, finite Excel-style decimal numbers and formula absence,
  returning structured errors instead of partial updates. Formula-backed
  series remain rejected as `unsupported-formula`; only caches that originally
  existed or received data are materialized, so unchanged drafts rebuild to an
  equal model.
- `updateSelectedNativeChartData` requires a selected authored chart in the
  main story of an unlocked document with no protected field, clones the
  affected paragraph/unchanged runs, preserves extent/selection and returns the
  identical state for invalid, unchanged or ineligible requests. The command
  `updateNativeChartData` commits through one transactional `applyTransactionalState`
  call so undo/redo records one entry and no phantom entry for no-ops.
- `openNativeChartData` is enabled only for an eligible selected authored chart
  (read-only documents stay gated) and is denied repeat-last-action. Builtin
  command names and typed payloads are registered, and the capability flows
  through `buildEssentialsDocument`.
- `NativeChartDataDialog` edits a local draft with `parseNativeChartDataDraft`
  validation, inline invalid-number errors, a non-scatter category×series grid
  or scatter per-series X/Y columns, editable series names, add/remove series
  and points, and Arrow/Enter keyboard navigation. Apply is disabled while
  unchanged or invalid; Cancel/Escape/overlay behavior follows the shared
  `Dialog` contract. Double-clicking an editable authored chart selects the run
  and opens the dialog; source-backed charts keep their select/move behavior.

Deliberately limited in G: no source-backed chart or header/footer chart editing
(slice H), no embedded workbook/XLSX synchronization (slice H), no style/theme
editing or chart-type changes (slice I), no formula editing, and no browser/PDF
qualification of the new editor. Authored chart data edits only update the
in-document `nativeChart` model; generated ChartML export continues to write
literal caches without `externalData`. No Word visual parity, capability
registry upgrade or qualification claim is made by this draft; CI and visual
review remain pending.

## H source-backed chart data and embedded workbook synchronization (draft; unqualified)

This slice extends the G data editor to supported source-backed opaque charts
without changing the qualified B–E4c3b source-backed interactions or F/G
authored-chart behavior. The captured DOCX/XLSX source package remains
immutable in memory; pending edits are staged on
`EditorDocument.nativeChartDataIntent` and re-derived from the original source
at export time.

- `nativeChartWorkbook.ts` reads the bounded base64-encoded XLSX package,
  resolves workbook/sheet relationships, parses only direct one-sheet cell or
  one-dimensional contiguous range formulas (`Sheet1!$B$2:$B$5`, optional `$`,
  quoted names), rejects functions, external workbook prefixes, 2-D ranges and
  malformed references, and patches sheet XML cells/rows (new cells/rows,
  inline strings, numbers and blank clears). Formula cells fail closed. Raw
  ZIP replacement rewrites only the changed sheet entries, preserving
  untouched entries' compressed bytes, metadata and central directory order.
- `nativeChartDataEdit.ts` re-projects a chart edit from the original model,
  sorts series DOM nodes by `order`, validates supported `strRef`/`numRef` and
  literal caches, updates chart caches and referenced workbook cells
  atomically, rejects changed chart metadata/series identities/point counts,
  numeric category caches, unsupported formulas, shared workbooks and changed
  extra fields, then verifies the patched chart re-projects to the requested
  data. Supported bar/area + line combos bind each `<c:ser>` inside its own
  chart group, preserve `plotAs`/`secondary` roles and secondary-axis
  metadata across previews, and update both base and line caches plus their
  referenced workbook columns while leaving group wrappers and axes intact.
- `updateSelectedNativeChartData` accepts supported source-backed opaque charts
  in the main story of an editable, unprotected document, stages a validated
  intent with target identity and never mutates the source package. Reverting
  to original data clears the intent; ineligible charts stay read-only.
  Resize, anchor, delete, relocation and opaque-transfer commands and their
  export validators reject conflicting data intents, and export re-validates
  target identity, paragraph/run location and intent freshness.
- `applyNativeChartData` audits the ordinary source-preserving export before
  patching, confirms the target chart/workbook parts still match the immutable
  source, rewrites only the chart XML and modified XLSX entries, and the final
  `auditOpaqueObjectPreservation` accepts a narrowly scoped data authorization:
  only the identified chart and (when present) its workbook part may differ
  while all relationships, other closure parts and other opaque objects remain
  preserved. Combined data/deletion/relocation/resize/anchor intents fail.
- `NativeChartDataDialog` opens for supported source-backed charts with
  fixed-shape editing (no add/remove series or points), source-specific help
  text and source-backed parsing (`allowSourceFormulas`, `lockShape`). Canvas
  and vector PDF preview overlay the pending intent through
  `resolveNativeChartPreviewModel` without touching the source package.

Deliberately limited in H: no formula editing, chart-type/style/theme changes
or series/point count changes; no 2-D ranges, multi-sheet ranges, shared
workbooks, external workbook links, encrypted/zip64 workbooks, pivot charts or
unsupported chart families; only main-story inline charts are eligible. The
dialog and preview path are covered by unit/UI tests and synthetic
DOCX/XLSX round trips, not by Word visual parity, browser qualification,
capability registry upgrade or CI claims; qualification remains pending.

## I chart style/theme-aware rendering and contextual ribbon (draft; unqualified)

This slice extends authored charts with style/theme-aware rendering and a
contextual Chart Design ribbon, without changing the qualified source-backed
B–E4c3b path or F/G/H authored-chart behavior.

- `NativeChartModel` gains an optional `style` field (`chartStyle`,
  `useThemeColors`, `useThemeFonts`, title/legend/axes visibility, gridlines,
  `seriesColors`) and `ChartSeriesModel` gains `seriesColor`. The parser reads
  `c:chartStyle`, `c:autoTitleDeleted`, legend `c:delete`, axis `c:delete`/`c:title`,
  `c:majorGridlines`, and series `c:spPr/c:solidFill/c:srgbClr`.
- The ChartML serializer emits `c:chartStyle`, per-series `c:spPr`, axis
  delete/title, legend delete, title `autoTitleDeleted`, and visibility-aware
  axes.
- `resolveChartStyle()` resolves series colors from theme accent slots
  (`accent1`…`accent6`) when `useThemeColors` is set, and theme major/minor
  fonts when `useThemeFonts` is set, with fixed fallbacks (#4472c4 palette,
  Arial, `#1e293b` text, `#e2e8f0` grid, `#64748b` axis, `#ffffff` paper).
- `ResolvedChartStyle` is carried on `DecoratedChartScene.style` and threaded
  through Canvas (`canvasNativeChartPainter.ts`) and PDF
  (`drawNativeChart.ts`) painters, as well as floating chart collectors
  (`floatingNativeCharts.ts`), so canvas and PDF use resolved theme colors.
- `nativeChartDataModelEqual` compares all metadata/style fields so unchanged
  Applies are no-ops.
- `updateSelectedNativeChartProperties` atomically updates authored chart
  model-level properties (title, legend, axes, style, chart type) with one
  history step, no-op identity, and source-backed rejection. Chart-type
  conversion supports cartesian↔cartesian and radial↔radial; scatter is
  isolated.
- Commands registered: `updateNativeChartProperties`, `chartType`,
  `toggleChartTitle`, `toggleChartLegend`, `toggleChartCategoryAxis`,
  `toggleChartValueAxis`, `toggleChartDataLabels`. The `chartDesign` contextual
  tab is gated by `chartContext`; `chartContext` is added to read-only safe
  commands and the repeat denylist.
- Ribbon wiring: `chartDesign` tab added to `RIBBON_TABS`/`CONTEXTUAL_TABS`,
  `Toolbar.tsx` tab priority, group labels/order/resize defaults, static items,
  en/pt-BR translations, `ChartTypeGallery.tsx`, icon inventory updated via
  `audit:ribbon:icons:write`.

Deliberately limited in I: no Word visual parity claim, no capability-registry
upgrade, no browser qualification. Theme-aware preview is covered by unit/UI
tests and synthetic DOCX export; visual review remains pending.

## J conformance and qualification (draft; unqualified)

This slice extends OOXML conformance validation to authored and source-backed
chart packages, without changing editor semantics.

- OPC/SDK validator (`tools/ooxml-validator/Program.cs`) validates DOCX ZIP
  structure, content types, relationship ownership/targets, and SDK
  schema/semantics (DocumentFormat.OpenXml 3.3.0, Office2021) for chart
  parts.
- Validation corpus extended with chart fixtures:
  - Positive: `chart-authored.docx` (exported authored ChartML),
    `chart-source-backed.docx` (source-backed chart round trip) — both must
    have zero OPC/SDK diagnostics.
  - Negative: `chart-malformed.docx` (malformed ChartML) — must trigger SDK
    Schema diagnostics.
- Extended corpus extended with `chart-authored.docx` and
  `chart-source-backed.docx`.
- Corpus checks (`check-validator-corpus.mjs`,
  `check-extended-validator-corpus.mjs`) updated for exact chart basenames.
- Evidence pipeline (`run-evidence.mjs`, `report.mjs`) collects vitest results
  and builds the capability report.

Word oracle: A licensed Microsoft Word instance was not available in this
environment, so Word open/repair validation is explicitly **skipped** and is
never recorded as a pass. Browser qualification is also not claimed.
Qualification remains pending for OX-021 slice J.
