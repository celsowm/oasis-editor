# Oasis Chart Engine 2.0 — execution plan

Status: partially implemented (see section 15); not fully qualified
Date: 2026-12-22
Audit baseline: main @ 067c6e8272841eb3aa60a7332481a318713d7618 (v0.0.524)
Track: OX-021 P–Y (continuation of [native chart execution](./ooxml-native-chart-execution.md))

## 1. Objective and scope

Make native charts first-class, interactive document objects, with reliable editing,
rendering and DOCX interoperability. Prioritize resizing, placement and selection
before adding chart families. Aim for functional parity with mainstream word
processors, including Word, while keeping the Oasis visual language and interaction
design. Do not reproduce a proprietary ribbon or inspector pixel for pixel.

Scope: authored native charts, eligible imported charts, ChartML, embedded XLSX data,
shared Canvas/PDF layout, the public command API and UI. Standalone spreadsheet
authoring, arbitrary external data retrieval, Office automation and universal
Word-exact visual fidelity are not goals. Unsupported content must remain preserved,
explicitly read-only or reported with a diagnostic.

## 2. Evidence at baseline

- `src/core/commands/nativeChartResize.ts` selects only
  `run.kind === "opaque" && run.opaque.objectKind === "chart"`. The gesture adapter
  in `src/app/controllers/nativeChartResizeAdapter.ts` also rejects authored
  `nativeChart` runs. This explains why an authored chart can be selected but has no
  resize handles. Fix eligibility and model mutation, not merely the overlay.
- `EditorNativeChartData` owns width, height and model. The authored serializer
  `src/export/docx/text/nativeChartRunXml.ts` passes `floating: undefined` to
  `buildDrawingContainerXml`; floating authored placement is not complete.
- `NativeChartDataDialog` already provides a bounded typed data draft; source-backed
  charts have fixed-shape constraints. Reuse it rather than build a second data engine.
- `nativeChartModel.ts`, `nativeChartLayout.ts`, `nativeChartDecorations.ts`,
  Canvas/PDF painters, object scene, and existing ChartML/embedded workbook patching
  constitute the starting architecture.
- Supported chart families are bar/column, line, pie, doughnut, area and scatter.
  Combinations and unhandled families may be opaque. Model/style commands do not
  imply complete end-user UI or source-backed mutation eligibility.
- Existing source-backed resize, anchor and data intents reject conflicting edits.
  Preserve these guards until a composed mutation path has proven atomic correctness.
- At the last functional commit (5714769348df2170db41b3bef24d2da7a611b98f), ten
  push workflows, including OOXML Compatibility, Build and Deploy Demo and Publish
  npm Package, completed successfully. That evidence is not qualification of this plan.

## 3. Architecture and invariants

```mermaid
graph TD
  A[NativeChartModel and placement] --> B[Chart layout]
  B --> C[Decorated chart scene]
  C --> D[Canvas painter]
  C --> E[PDF painter]
  C --> F[Element hit testing]
  F --> G[Object Interaction Engine 3.1]
  G --> H[Chart command transactions]
  I[Chart data editor] --> H
  J[Chart inspector] --> H
  H --> A
  A --> K[ChartML and workbook serialization]
  K --> L[DOCX package]
```

- One semantic source of truth and one layout/geometry pipeline for chart painting,
  selection and export. UI state (hover, selection, preview, dialogs) is transient
  and must not be serialized as document content.
- Reuse object scene, gesture/resize sessions, history, selection and placement
  infrastructure. Keep chart-specific mutation logic in typed adapters/commands.
- Distinguish authored chart mutation from source-backed patch planning; expose a
  common capability/eligibility interface without duplicating document models.
- Stable chart/run/series/point identity. The selection model must distinguish
  chart object selection from document text selection and chart element selection.
- Command-layer gates for protection, read-only, unsupported revision/SDT
  boundaries, finite dimensions, bounds, and malformed source. API and UI must
  obey the same policy.
- Preserve untouched relationships, binary parts, unknown markup, alternate
  content and workbook entries. Never silently regenerate an unsupported object.
- No external relationship dereferencing, no macro execution, bounded parsing
  and no silent formula evaluation.

## 4. OX-021-P — Native resize and object selection (P0)

### P1 core

Extend `getResizableNativeChart`, `resizeSelectedNativeChart` and
`nativeChartResizeAdapter` to authored runs. Reuse the existing command/adapter
contract or introduce a discriminated resize target if necessary. Authored runs
update width/height immutably with source intent absent; source-backed runs retain
the validated patch plan. Check finite dimensions, min/max constraints, story,
protection, revision policy, no-op identity and undo/redo. Use the same page or
column width constraint for both eligible kinds.

### P2 wiring

Use `createResizeSession.ts`, `ResizeHandlesOverlay.tsx`, object scene and
selection-overlay rules. Display eight correctly centered handles, border only
(no text selection tint over the chart), direction-specific cursor and optional
aspect-ratio constraint. Reflow inline content on commit, preview without
per-pointer history commits, handle pointer capture/cancellation/Escape, scroll,
zoom, repeated selection, and restore selection after the transaction.
Expose a numeric width/height command through the public command API; use the
same bounds/transaction path as drag resize.

### P3 qualification

Tests: authored resize in core; existing opaque behavior unchanged; invalid,
locked, no-op and history cases; eight handles, aspect ratio, viewport scroll
and zoom 50/100/150/200% across Chromium, Firefox and WebKit. Export and reimport
compare CSS px/EMU conversions in `wp:extent`, verify the chart and its data
are still editable and all unrelated content survives. Include side/corner
drags, cancel and repeated resize. No regression in images, shapes or text boxes.

Acceptance: a chart inserted in a blank document immediately supports resize
and has a clean selection frame. A resize survives undo/redo and DOCX reopen.

## 5. OX-021-Q — Placement, movement and wrapping (P0)

Add discriminated inline/floating placement for authored chart data and reuse
shared anchor semantics; preserve existing JSON imports with a deliberate
migration/default-inline policy. Support numeric positions and dimensions,
paragraph-relative anchors, page/column/margin origins, wrap distances,
overlap, z-order and safe movement. Reuse floating layout, hit testing,
paragraph anchoring and `buildDrawingContainerXml`.

Deliver safe modes incrementally: inline, square, top-and-bottom, in-front and
behind; qualify tight/through polygons separately using shared contour logic.
Do not advertise a mode that lacks pagination or import/export support.
Serialize `wp:inline`, `wp:anchor`, positionH/positionV, proper wrap and
extent metadata. Keep chart relationships valid across stories. Add keyboard
and pointer movement, anchor marker, cancel, undo/redo, overlay and layout
controls; test page/column changes, tables, text reflow, scroll, zoom, multi-page
documents and reimport. Gate unsupported stories rather than losing content.

Acceptance: authored and eligible imported charts can be moved and positioned
without corrupting adjacent text or their ChartML/workbook graph.

## 6. OX-021-R — Chart design, palettes and quick layouts (P1)

Create declarative style, palette and layout preset registries (stable IDs,
applicability by chart family, localized labels). Theme-linked colors/fonts,
chart/plot fills, outline, gridlines, legend placement, title, data-label
presentation and per-series style. Use existing style-resolution seams and
shared layout. Generate live gallery thumbnails from the renderer with bounded
size/cache; no static screenshot gallery or independent rendering engine.

Expose an Oasis-native contextual design surface for chart type, elements,
quick layouts, colors, styles and data operations. Keep preview separate from
apply, preserve the selected data and commit one history entry. Resolve
accent colors on theme changes; preserve direct formatting and unknown style
parts. Schema-appropriate canonical ChartML and localized source-backed patches
are required before claiming interoperability. Add ribbon catalog, translations,
keyboard access and icon inventory updates.

## 7. OX-021-S — Data grid and workbook evolution (P1)

Extend `NativeChartDataDialog.tsx`, `nativeChartData.ts`,
`nativeChartDataEdit.ts` and `nativeChartWorkbook.ts`.

- Keyboard cell navigation, rectangular selection, TSV/CSV paste, insert/delete
  rows/columns, reorder series, transpose row/column interpretation, category
  selection, numbers/dates/percent formatting, validation and rich accessibility.
- Live preview on a bounded draft, Apply/Cancel, one atomic history step, no
  source package mutation while editing; reject invalid values with diagnostics.
- Preserve series indices/order and cache index positions. Synchronize chart
  caches, direct referenced cells and XLSX metadata atomically.
- Expand imported charts from fixed-shape-only through explicitly qualified
  range/series resizing. Reject ambiguous/shared workbooks, unsupported external
  links, formulas and conflicting operations until supported, never invent data.
- No standalone Excel clone or arbitrary formula engine.

Acceptance: new charts have editable data and series, pasted and transposed
datasets render immediately, reimport preserves their values and references,
and eligible imported charts save updated cache/workbook data without repair.

## 8. OX-021-T — Internal element selection (P1)

Extend `DecoratedChartScene` with stable semantic IDs, role, bounds and precise
hit regions, z-order and text geometry. Chart area, plot area, title, legend,
category/value axis, series, data point, data label, gridline and trendline
are separate element kinds. Support hit testing for bars, lines, points,
pie wedges and other supported primitives; avoid treating an entire chart
as one text range. Reuse a spatial index only if profiling justifies it.

First click selects chart; a subsequent click selects the element, double click
opens the appropriate editor, Escape walks back to object selection; explicit
keyboard/list selection alternative. Distinguish object resize from plot-area
resize. Resolve transforms across zoom/page/scroll and respect clipping.
Selection geometry comes from the same scene as Canvas/PDF, not a parallel DOM
chart. Tests cover identifying individual points, overlapping shapes, different
families and selecting after undo/redo or reflow.

## 9. OX-021-U — Contextual formatting inspector (P1)

Build a visually Oasis-native inspector with element-specific controls and
shared typed property commands:

| Element | Properties |
| --- | --- |
| Chart area | Fill, outline, dimensions, placement |
| Plot area | Position, size, background, outline |
| Series/point | Fill, line, transparency, markers, gap/overlap where applicable |
| Title/legend | Text, font, color, alignment, placement |
| Axis | Scale, bounds, major/minor units, formats, tick labels |
| Gridlines | Visibility, stroke, width |
| Data labels | Content, format, position, visibility |

Start with model fields already supported; expand parsers/serializers and
preservation as controls land. Preview changes, validate and commit atomically.
Do not enable properties for unsupported chart types/element roles. Accessibility,
internationalization, responsive layout, keyboard shortcuts and read-only state
are acceptance criteria. Add theme/direct-style precedence tests.

## 10. OX-021-V — Advanced chart semantics (P2)

Secondary axes; date axes; logarithmic scale; numeric bounds; explicit major/minor
steps; multi-level categories; category/series filtering; trendlines; error bars;
additional label options. Each slice must connect semantic model, parsing, layout,
commands, UI, Canvas/PDF and export. Preserve unknown elements. Reject invalid log
values or inconsistent axis/series combinations. Keep date serial/calendar
semantics and number formats deterministic. Test missing values, mixed positive/
negative values, zero, range extremes, locale formats and axis associations.

## 11. OX-021-W — More chart families (P2)

Extend by vertical slices, not by adding placeholder gallery tiles:

1. Radar and bubble.
2. Combined charts and secondary-axis combinations (depends on V).
3. Stock and surface, with explicit handling of unimplemented geometry/3D.
4. Histogram/Pareto, waterfall, treemap and other modern chart extensions.

For each, verify its actual schema/profile (traditional ChartML versus Microsoft
extensions), capabilities, fallback, data shape, rendering, export and Word
reopen. An unsupported family remains preserved and visible as a faithful preview
or explicit placeholder, never a knowingly inaccurate editable projection.

## 12. OX-021-X — Preservation and shared render hardening (P2)

Compose source-backed resize, anchor, data and format edits only after building
an atomic mutation plan with source identity, conflict checks and authorized
part changes. Establish rollback and undo semantics; unrelated object graphs
and binary dependencies must survive. Audit copy/paste, relocate, delete,
shared embedded data and relationships across source-backed and authored targets.
Three consecutive edit/export/reimport cycles; compare XML meaning, relationships,
workbook caches and dimensions, not ZIP bytes alone.

Single decorated scene for Canvas/PDF, including style, fonts, plot and legend
geometry, clipping, labels and vector rendering. Compare controlled geometry
and performance; do not claim Word-exact rendering without measurements.

## 13. OX-021-Y — Qualification and release (P2, ongoing per slice)

- Core unit tests: commands, typed model, validation, no-op, locks, undo/redo,
  clone/migration; exact existing test file/case references.
- UI/browser: selection, eight handles, hover cursor, drag/cancel, keyboard
  navigation, data paste, inspector, zoom 50–200%, scroll and placement across
  Chromium, Firefox and WebKit; screenshots at defined viewports.
- OOXML: independent OPC/SDK validation positive/negative corpus, authored and
  imported charts, relationship closure and three-cycle mutation tests.
- PDF: vector chart geometry, labels, dimensions, clipping and style consistency.
- Word: Word Online open/repair runner where available; licensed desktop runner
  for editable chart round-trip and Word visual claims. Log unavailable as skipped,
  not pass. Use redistributable/generative fixtures and pinned references.
- Performance: measure existing baseline first; no chart scene work for pages
  without charts, no per-pointer history commits, bounded gallery and data
  rendering; report p50/p95 within agreed measured tolerances.
- Update capability evidence rows only for exact passing cases; do not treat
  a successful schema validator as proof of visual or editing fidelity.

## 14. Delivery sequence and gates

| Slice | Priority | Preliminary engineering effort |
| --- | --- | --- |
| P — resize | P0 | 2 working days |
| Q — placement | P0 | 4 working days |
| R — design styles | P1 | 5 working days |
| S — data grid | P1 | 6 working days |
| T — internal selection | P1 | 5 working days |
| U — inspector | P1 | 7 working days |
| V — advanced axes/filtering | P2 | 5 working days |
| W — new families | P2 | 10 working days |
| X/Y — shared fidelity and qualification | P2 | 5 working days |

Total: 49 preliminary working days, not a promise. Re-estimate after P/Q,
after the source-backed composition spike and after advanced chart schema
qualification. X/Y evidence work also runs within each slice. Finer decomposition
of difficult chart families may extend the estimate. P/Q are the first milestone.

Follow AGENTS.md: SOLID code, core + tests before wiring/parity commits, top-level
type-only imports, pass repository gates and wait for Build and Deploy and Publish
for the current main head before the next push. Do not bypass stale ribbon/icon
inventory failures. For implementation slices run:

```sh
npm run typecheck
npm run lint
npm test
npm run check:imports
npm run audit:ribbon
npm run audit:ribbon:icons
npm run ooxml:audit
npm run ooxml:evidence
npm run ooxml:report -- --evidence test-results/ooxml/vitest.json --require-evidence
```

Use the existing CI baseline gate and browser/validator workflows as applicable;
review any capability regression. After implementation commits, record final
commit, tests, CI links, skipped evidence and residual limitations.

Suggested opening commits:

```
feat(charts): support authored native chart resizing (OX-021-P)
feat(ui): integrate native charts with object interaction engine
test(charts): qualify authored resize across browsers and OOXML round-trip
```

**Start with P, not new chart families.** No change in this document itself
implements a feature or certifies compatibility.

## 15. Execution status (2026-12-22)

Evidence recorded per slice. "Done" means implemented, unit-tested and, where
a UI exists, driven once in Chromium. It does not mean qualified for Word
visual fidelity.

| Slice | State | Commits |
| --- | --- | --- |
| P resize | core and wiring done; browser matrix not run | ba305a2d, ff62d823 |
| Q placement | core and wiring done (inline, square, top-and-bottom, front, behind); undo/redo, table and multi-page cases not tested | 83a4b56e, 74bfb0b6 |
| R design | registry, command, ribbon gallery (quick layout, colors, styles) | 5ab56ba1, 5ad978d8, 5e4a876b, b0788ec6 |
| S data grid | paste TSV/CSV, transpose, series reorder core; paste, transpose and Edit Data ribbon button wired. Rectangular selection, insert/delete rows and columns, number formats and imported-chart range resizing are not done | 9cc5d852, 5110ddf3 |
| T selection | element model, hit testing and a transient overlay for authored inline charts. Keyboard/list alternative, double-click editor and imported/floating charts are not done | 4ad840cd, a28f1947 |
| U inspector | chart area fill, direct series colour, title text, value-axis range, legend position, gridlines. Plot-area and per-point formatting are not done | dc9105f8, 5e8912dd, 8482e0cb |
| V axes and series | value-axis min/max/major unit, logarithmic axis, linear trendline, fixed-value error bars, date-coded category labels and proportional line-chart spacing on `c:dateAx` (one-day base unit only; `baseTimeUnit` not read). Secondary axes, multi-level categories and filtering are not done; families outside the allowlisted combos in W still need a broader multi-group chart model | 947d7615, c86df485, 5f611f2f, b3202b9b, 1780f77d |
| W new families | clustered or stacked column + line combo sharing the primary axes (`plotAs: "line"` series overlay the stack; source-backed data edits update base and line series caches and workbook columns in place). Secondary-value-axis combos are projected too (own scale, right-hand tick labels; line series only, `secondaryAxis` min/max/majorUnit/log/format read). Horizontal bar + line combos project with the line on the shared primary axes or a secondary value axis (secondary tick labels sit along the top edge). Standard, stacked and percent-stacked area + line combos fill area bands under the line overlay; their line may use the primary or a secondary value axis. Percent-stacked bar/area combos normalize the base series on the 0..1 axis while the line stays raw (clipped on the primary axis, or scaled on the secondary axis). Other combinations are not done. Radar (standard/marker/filled) is projected import-only: spokes, rings, category labels, one polygon per series; authoring cannot create it. Bubble is projected import-only too: scatter geometry with area-proportional circles (provisional max radius), no connecting lines. Stock (HLC 3-series / OHLC 4-series) is projected import-only with high-low wicks, close ticks or open-close bodies; series roles resolve from names or the Open-High-Low-Close fallback. Waterfall is projected import-only from its `cx:chartSpace` chartEx part (one `cx:series`, cached category/value dimensions, subtotal indices from `layoutPr`, value-axis scale/format, title/legend/data labels): subtotal bars reset at zero, deltas accumulate from the running total (negatives downward), with source-backed data edits, authoring, resize/anchor mutation and opaque transfer explicitly rejected; unsupported series color overrides, point overrides, connector lines and non-value data labels keep the part opaque; chartEx `mc:AlternateContent` keeps one chart object with all branches preserved. Funnel is projected import-only from the same chartEx pipeline: one series with a single category axis, centered horizontal bars in source row order whose width is proportional to the value, category labels and value data labels; negative values stay unsupported, and data edits, authoring, geometry mutation and opaque transfer are rejected. Histogram is projected import-only from the same chartEx pipeline (`layoutId="clusteredColumn"` with `cx:layoutPr/cx:binning`): numeric-only raw values binned by `binCount` or `binSize` (automatic Scott width when neither), right/left interval closure, optional numeric underflow/overflow cutoff bins (`auto` ignored), contiguous columns with interval labels and value data labels, value-axis scale/format, title/legend; category dimensions, missing axes, unknown/conflicting binning properties and constant/empty/over-limit data stay opaque or unsupported, and data edits, authoring, geometry mutation and opaque transfer are rejected. Pareto is projected import-only from the same chartEx pipeline (`clusteredColumn` + `paretoLine`): categories with `cx:aggregation` (or no binning when a category dimension exists) sum stably per category text with negative sums omitted, or raw values are binned by `cx:binning` (automatic Scott width when neither), then columns sort largest first with ties stable; a line joins cumulative shares at column centres against the secondary percentage axis (0%–100% default, own scale/format, hidden axis hides labels), columns use the category-axis gap width (default 1/3, clamped 0..5) and skip zero-height bars, and the legend lists columns only; missing/extra/ambiguous axes, wrong owners, unknown line-series content, non-percentage units, conflicting layout properties and zero-total/empty/over-limit data stay opaque or unsupported, and data edits, authoring, geometry mutation and opaque transfer are rejected. Box-and-whisker is projected import-only from the same chartEx pipeline (`layoutId="boxWhisker"`, multiple series allowed): cached category/value pairs grouped by category text in first-seen order, exclusive (`(n+1)q`, default) or inclusive (`(n-1)q+1`) quartiles, median and mean, whiskers at the furthest values within 1.5 box heights, outliers and optional inner points as 3.12 pt diamonds, a 6 pt mean x mark and optional mean line, per-series `layoutPr` visibility/statistics and `formatIdx` palette slots, series fill/outline overrides including `noFill`, category-axis gap width (default 1/3, clamped 0..5), side-by-side multi-series boxes, right-side per-series value labels, value-axis scale/format, title/legend/axes; unsupported label positions/content/overrides, conflicting layout properties, malformed series styles and ambiguous/unknown axes stay opaque, and data edits, authoring, geometry mutation and opaque transfer are rejected. Surface and 3D chart families are explicitly opaque (`unsupported-3d-or-surface-chart`); Treemap is projected import-only from a single ChartEx series with cached `cat` levels (leaf first, sparse parent names carried forward) and numeric `size` points. The preview partitions the plot by weight, uses one colour per outer group, and supports category/value labels and parent banners or overlapping labels. The preview bounds are 512 points and eight levels. Source XML is preserved. Sunburst is projected import-only from the same ChartEx hierarchy reader: one series with cached `cat` levels (leaf first, sparse parent names carried forward) and numeric `size` points, drawn as concentric rings from inner parents to outer leaves with proportional angular weights, one colour per outer group, category/value labels and a top-level legend, and no axes or `layoutPr`. Ragged hierarchies are supported; ambiguous parent/leaf overlaps, negative sizes, missing categories, empty data and malformed or over-limit hierarchies stay unsupported or opaque, and data edits, authoring, geometry mutation and opaque transfer are rejected. Region maps remain unsupported. | 7fb057eb, 96e5c131, 9a910d4a, 7e0d662f, 2c1b7cf2, e8ab40f3, 8c4826b6, 9f9c4774, 4bd9d118, a0c75bf6, e69334c3, a197b649, c6cc2a46, d1be2227, 75fd1d74, (this commit) |
| X composition | not started | |
| Y qualification | partial, below | |

### Qualification evidence

- Repository gates before each push: typecheck, lint (no errors), the full
  vitest suite, import graph, native-element guard, ribbon audit and icon
  inventory. All passed for the commits above.
- CI on the pushed heads: Build and Deploy Demo, Publish npm Package, OOXML
  Compatibility and the Chromium browser workflows completed successfully for
  the heads before 8482e0cb. Heads from a28f1947 onward were not all confirmed
  when this section was written.
- Word for the web (Safari, signed-in account), measured with
  `scripts/ooxml/word-oracle-safari.mjs`: 10 generated charts (resized, two
  floating wraps, fixed and logarithmic axis, trendline, error bars, area fill,
  series colour, warm palette with quick layout) all opened with no repair
  prompt. This is an open/no-repair result only. Rendering fidelity and
  editable-chart round-trip in desktop Word were not measured.
- The oracle's screenshots were full-screen captures and are not evidence of
  chart rendering; they were discarded and the runner now takes them only when
  `WORD_ORACLE_SCREENSHOTS=1`.

### Skipped or not run

- Zoom 50/100/150/200% matrix for the chart UI. Firefox and WebKit ran only
  `tests/e2e/native-chart-authoring.spec.ts` (insert, inner-element overlay,
  inspector, Escape), against the Vite dev server; edit/undo through the
  inspector is covered in Chromium and unit tests only.
- Independent OPC/SDK validation of the new corpus beyond the existing gates.
- Licensed desktop Word runner.
- Three-cycle edit/export/reimport mutation tests for imported charts.

