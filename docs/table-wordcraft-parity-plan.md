# Table parity plan — Oasis vs WordCraft

Status: proposed. Baseline: Oasis `main` at `4695fbbd`; WordCraft fork head
`cbfd38bf` (`/Users/celso/dev/wordcraft`). WordCraft is MIT OR Apache-2.0; as
with the caret work, only black-box observed behavior is reimplemented as
original TypeScript — no Rust source is translated or copied.

**Source of truth.** Table parity status lives in the existing
`docs/ribbon-parity-matrix.md` and `scripts/ribbon-parity/features.json`,
checked by `npm run audit:ribbon`. This plan does not create a parallel evidence
file: every phase updates those rows (Status / Exposure / Semantics /
Persistence) and their notes, in the same commit as the change they certify.

## 1. Current state (from the matrix and code, 2026-12-03)

### 1.1 Command coverage

| Matrix state | Features |
| --- | --- |
| **missing** | `insert.quickTables` (`table.quick`), `table.direction` (`table.rtl`), `table.newStyle`, `table.modifyStyle`, `table.deleteStyle`, `table.eraser` |
| **core-only** (no Ribbon/menu path) | `table.formula`, `table.deleteCells`, `table.selectCell`, `table.selectRow`, `table.selectColumn`, `table.selectTable` |
| **menu-only** | `table.properties`, `table.rowHeight`, `table.columnWidth`, `table.textDirection`, `table.cellMargins` |
| **ui-only** | `table.altText` (Table Properties dialog; no command) |
| **partial** | insert, merge/split, rows/columns, split table, AutoFit, distribute, repeat header, sort, to-text, look flags, style gallery, shading, borders, border painter, cell align, gridlines |

Semantics is at best `partial` on every table row; **Persistence (DOCX
round-trip) is `unverified` on every row** except the `not-applicable` ones.

### 1.2 Engine findings (code inspection, not yet executed)

| Area | WordCraft | Oasis | Status |
| --- | --- | --- | --- |
| AutoFit to contents | `measure_table_columns` + `autofit_widths` measure min/max content | `setActiveTableAutoFit` only sets `layout` + width; no table AutoFit in `layoutProjection/`, `ui/canvas/`, `core/tableLayout.ts` | **confirmed gap** |
| Size limits | `MAX_ROWS = 32_767`, `MAX_COLS = 63` | none (only `GridPicker` 10×10 default) | **confirmed gap** |
| Table RTL | `table.rtl` command | `bidiVisual` imported and rendered (`tableLayout.ts:79`, `prepareCells.ts:200`), no command | **command gap** |
| Nested tables | `layout_table(depth)` | supported, extensive tests (`nestedTable*.test.ts`, `docxNestedTableRoundTrip`, `tableGeometryNested`) | parity; `unsupported:nested-table` tag likely stale |
| Resize drag | `table_resize.rs`: neighbour/table share, selection-limited, row height, re-grid | `useEditorTableResize` + `tableResize/*` (~1050 lines); tests `resizeGeometry`, `tableCornerResize` | **unverified** |
| Row split across pages | `split_row` at line boundary | `tableRowSlicing.ts`, `tablePagination.ts`; test `noteTablePagination` | **unverified** |

## 2. Oracle

Expected behavior comes, in order of authority, from:

1. **ECMA-376 / Word documented behavior** (limits, AutoFit algorithm intent,
   `bidiVisual`, `tblLook`).
2. **WordCraft run as a black box**: the built `target/release/wordcraft-cli`
   via its control protocol (`docs/control-protocol.md`) — load a DOCX, run a
   command, read back layout/DOCX. Observed outputs, not Rust source, become
   fixture expectations.
3. Existing Oasis tests, where 1 and 2 are silent.

Where Word and WordCraft differ, follow Word and record "differs-by-design" in
the matrix note. If `wordcraft-cli` cannot be driven for a scenario, the
fixture cites the ECMA-376 clause instead and says so.

## 3. Principles

- No behavior change without a failing characterization test first.
- Core command + tests in one commit; Ribbon/UI wiring in a later commit
  (AGENTS.md). Matrix/`features.json` update travels with the commit that
  earns it.
- Imported content is never rewritten to satisfy editing limits.
- Unsupported cases are reported, not faked.

## 4. Phases

### T0 — Baseline and oracle harness (P0)

- [ ] Script `scripts/wordcraft-oracle/` that drives `wordcraft-cli` on a DOCX
      fixture plus a command list and dumps column widths, row heights and
      page breaks as JSON. Kept out of the shipped bundle.
- [ ] Inventory WordCraft table scenarios: the 21 table-named tests in
      `crates/layout/src/tests.rs`, the 12 in `engine/src/cmd/table_resize.rs`,
      and table cases in `engine/src/tests.rs`. Classify each as T2/T5/T6 input
      or out of scope.
- [ ] Record the current green baseline of all table suites (`grep -l table`
      over `tests/vitest/__tests__`, plus `npm run test:word-parity`).

**Acceptance:** oracle reproduces at least one AutoFit and one row-split case
end to end; scenario inventory committed as a table in this plan's appendix.

### T1 — Editing size limits (P0, parallel with T0)

- [ ] `MAX_TABLE_ROWS = 32767`, `MAX_TABLE_COLUMNS = 63` in
      `src/core/commands/table/tableCommandUtils.ts`.
- [ ] Enforce in insert table, insert row/column, split cell, split table,
      text→table and paste-into-table. Over-limit requests return the
      unchanged state and `canExecute` reports false.
- [ ] **Import is exempt:** DOCX/HTML tables over the limit load and round-trip
      unchanged; only further growth is blocked.
- [ ] Tests: limit and limit+1 for each command, nested table, tracked changes,
      over-limit import still editable within its size.

**Acceptance:** no editing command grows a table past the limits; over-limit
imports survive round-trip.

### T2 — Content-measured AutoFit (P1)

- [ ] Specify from ECMA-376 + oracle: `contents` sizes each column between min
      (longest unbreakable segment + margins) and max (unwrapped) content width,
      then fits to available width; `window` spans available width; `fixed`
      keeps the grid. Account for `gridSpan`, nested tables, cell margins,
      explicit preferred widths, `bidiVisual` column order.
- [ ] Pure function in `src/core/` over a measurement interface; canvas
      supplies the measurer. Extend `tableAutoFit.test.ts`.
- [ ] Runs **only when the user invokes AutoFit**; it writes the resulting grid
      into the model. Layout never recomputes widths on load, so existing
      documents never reflow.
- [ ] Persistence: export writes `tblLayout`, `tblW` and the new `tblGrid`;
      re-import yields identical widths.

**Acceptance:** AutoFit→Contents is deterministic and idempotent; oracle
fixtures match within 1 px; matrix `table.autoFit` Semantics → `verified`.

### T3 — Missing commands (P1)

Each item: core command + tests commit, then wiring commit with matrix update.

- [ ] `table.rtl` → toggle `bidiVisual` (track-changes aware); Ribbon in Table
      Layout. Rendering already exists.
- [ ] `table.altText` → command over `tblCaption`/`tblDescription` (already
      preserved by `tableSourcePropertiesXml.ts`); dialog dispatches it.
- [ ] Table style management: `table.newStyle`, `table.modifyStyle`,
      `table.deleteStyle` over the existing `tableStyleResolver.ts`; deleting a
      style in use falls back to `TableGrid`/`TableNormal`.
- [ ] `insert.quickTables`: a small built-in gallery (calendar, tabular list,
      matrix) built from existing insert + style commands; no new layout code.
- [ ] `table.eraser`: pointer mode that merges across the clicked internal
      border (reusing merge) or removes an outer border; Esc exits.

**Acceptance:** all six matrix rows leave `missing`; each has core tests and at
least one e2e for the pointer-driven ones (eraser).

### T4 — Exposure for core-only / menu-only commands (P2)

- [ ] Ribbon entries for Select (cell/row/column/table), Delete Cells, Formula
      in Table Layout, matching WordCraft placement.
- [ ] Inline Table Layout controls for row height, column width, cell margins,
      text direction (menu path stays).
- [ ] Run `npm run audit:ribbon:icons:write` in the same commit as any
      toolbar/ribbon file change (AGENTS.md).

**Acceptance:** Exposure → `partial` or better for every table row.

### T5 — Behavioral audits: resize drag and row splitting (P1)

- [ ] Resize: port T0 scenarios into `resizeGeometry.test.ts` /
      `tableCornerResize.test.ts` — neighbour trade, modifier share across
      columns, left-edge move, selection-limited drag, row-height drag, minimum
      widths, available-width cap. Single undo step per drag.
- [ ] Row splitting: fixtures for row taller than a page, multi-line cell split,
      image in cell, nested table in a splitting row, `cantSplit`, repeated
      headers, tracked row insertion. Extend `noteTablePagination` and
      pagination suites.
- [ ] Fix failures in `tableResize/*`, `tableRowSlicing.ts`,
      `tablePagination.ts`.

**Acceptance:** each scenario passes or is recorded as differs-by-design;
`test:word-parity` stays green.

### T6 — Grid invariants and diagnostics (P2)

- [ ] Seeded generator (no new dependency) applying 500 random
      merge/split/insert/delete sequences; assert invariants after each step:
      rows cover the same grid width, `gridSpan`/`vMerge` consistent, widths sum
      to table width, undo restores the exact prior document.
- [ ] Audit `CanvasUnsupportedReason` (`v-span`, `v-merge`, `nested-table`):
      drop tags for cases that render (expected: nested); keep and document the
      rest.

**Acceptance:** invariants hold; `unsupportedRegions` lists only genuinely
unrendered cases.

### T7 — Verification pass (P0, closing)

- [ ] For every table row, flip Semantics/Persistence from `unverified` to
      `verified` only with a cited test: DOCX import → edit → export → re-import
      for persistence, e2e in Chromium/Firefox/WebKit for pointer/visual items.
- [ ] Update matrix notes with remaining limitations.

**Acceptance:** `npm run audit:ribbon` passes; no table row is `unverified`
without a written reason.

### T7 Word pilot (Word on the web, Safari, 2026-12-04)

Driven by GUI scripting against a blank scratch document, results read from
window screenshots only (the document frame is cross-origin and the
accessibility tree does not expose its content). Two scenarios:

- Insert Table 3x3: Word inserts a full-width table with three equal columns and
  TableGrid-style borders; Oasis inserts 100% width with equal columns. Match.
- Tab in the last cell: Word appends a fourth row and puts the caret in its
  first cell; Oasis does the same (`tests/e2e/table-undo.spec.ts`). Match.

These do not change any Semantics rating: they confirm two behaviors, not the
50 `partial` rows, which keep their written reasons. A fuller pass needs a
purpose-built harness and cannot verify exact widths or DOCX properties from
screenshots.

## 5. Ordering

| Phase | Priority | Size | Depends on |
| --- | --- | --- | --- |
| T0 | P0 | M | — |
| T1 | P0 | S | — |
| T2 | P1 | L | T0 |
| T3 | P1 | L | — (eraser after T0 for oracle) |
| T4 | P2 | M | T3 for shared Ribbon edits |
| T5 | P1 | M | T0 |
| T6 | P2 | S | — |
| T7 | P0 | M | all |

## 6. Gates (every push)

`npm run typecheck`, `npm run lint`, non-UI vitest, `npx vitest run --project
ui`, `npm run audit:ribbon` (+ `audit:ribbon:icons` when toolbar files change),
`npm run test:word-parity` for T2/T5, then `git pull --rebase`; wait for Build
and Deploy + Publish on the current `main` head before pushing.

## 7. Risks

- AutoFit writing grids could surprise users → only on explicit command, single
  undo step.
- Driving `wordcraft-cli` may not cover every scenario → fall back to ECMA-376
  citation, stated per fixture.
- Ribbon changes invalidate the icon inventory → regenerate in the same commit.

## 8. Out of scope

- BiDi **text** layout and caret inside cells (renderer has no shaped-run model;
  see `caret-wordcraft-parity-plan.md` CARET-07). Table column order RTL
  (`bidiVisual`) is in scope via T3.
- Draw Table and spreadsheet insertion (separate WordCraft tasks per matrix
  note 52).
