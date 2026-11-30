# OOXML remaining work — execution plan (2026-11-29)

This plan covers everything still open after OX-013 and OX-014 closed and
OX-012 slice A landed. Each slice ends with the repository gates
(`typecheck`, `lint`, Vitest, `check:imports`, ribbon/icon audits, OOXML
audit/evidence and `report --require-evidence`) and a CI run on `main`.
Core code and tests land before wiring/parity in separate commits.

## Priority order and dependencies

| # | Work item | Ticket | Depends on | Why first |
| - | - | - | - | - |
| 1 | Font-driven MATH constants/variants/assembly | OX-015 (new) | none | Directly answers the "why not STIX/Cambria MATH" gap; self-contained core parser |
| 2 | Word-authored math / layout oracle | OX-030 | 1 for font metrics | Highest-value evidence gap for all layout tickets |
| 3 | Content-control authoring UI + widgets + `w:customXml` | OX-012 continuation | OX-012 slice A | Completes the only open P1 ticket |
| 4 | DrawingML scene graph / charts / SmartArt / themes / protection | OX-020–024 | 2 for visual evidence | Large P2 track; needs an oracle for fidelity claims |
| 5 | Sections/pagination/tabs/notes/tables + typography | OX-031/032 | 2 | Same oracle dependency |

## 1. OX-015 — font-driven math (start now)

**Scope:** read the OpenType `MATH` table from an sfnt/woff2 face, use real
constants, italic corrections, top-accent attachments, size variants and glyph
assemblies in `MathLayoutOptions`, with the existing deterministic constants as
the documented fallback.

**Slices:**
- **A — pure parser + tests.** `src/core/math/mathTable.ts`: bounded,
  checked reader for `MATH` header, `MathConstants` (51 values),
  `MathVariants` (glyph assemblies and size variants), italic correction and
  top-accent arrays. Tests build synthetic `MATH` byte fixtures, exercise
  malformed/truncated tables and assert fail-closed behaviour. No font asset
  needed.
- **B — layout seam.** `MathLayoutOptions.mathTable?: MathTable`; fraction,
  radical, accent, script and delimiter geometry consult the table when
  present, otherwise `mathConstants.ts`. Constants are converted from font
  units to px with the face's `unitsPerEm`. Regression tests prove both paths.
- **C — bundling + backends.** Add an openly licensed math face (STIX Two Math
  or Latin Modern Math, OFL) to `src/export/pdf/fonts/assets`, register it in
  `officeFontAssets.ts`, parse its `MATH` table in the PDF path. Canvas keeps
  the CSS font stack because the browser cannot expose font tables.
- **D — qualification.** SDK/OPC corpus fixture with a font-driven equation,
  `extract-pdf-lines.mjs` geometry evidence and a seed row for `m:mathPr`.

**Acceptance:** no visual regression when no MATH font is bundled; with a
bundled math face, gaps/variants come from the font; unknown/malformed tables
fail closed to the current deterministic fallback.

**Progress:** all four slices landed — see
[ooxml-math-font-execution.md](./ooxml-math-font-execution.md). The bounded
parser reads the real OFL STIX Two Math MATH/cmap tables, font constants,
size variants, italic corrections, glyph assemblies and top-accent attachments
feed `MathLayout`, and glyph-id ops are emitted. Limits: glyph outlines are not
embedded and no licensed Word visual oracle exists (documented above).

## 2. OX-030 — Word/layout oracle

**Scope:** reproducible visual and pagination comparisons without claiming a
licensed Word runner where none exists.

**Slices:**
- **A — PDF geometry oracle.** Extend `pdf-size.yml` to emit a math PDF with
  several constructs, run `extract-pdf-lines.mjs`, assert page count, glyph
  text, rule positions and baseline order. This is self-consistency, not Word.
- **B — Word COM oracle runner.** Use `scripts/convert-docx-to-pdf.ps1` on a
  licensed Windows runner with `workflow_dispatch`; publish oracle PDFs and
  page/baseline measurements. Skip explicitly when the runner is absent —
  never convert skip to pass.
- **C — tolerance gate.** Baseline median line-baseline and p95 tolerances on
  controlled-font fixtures; no arbitrary screenshot thresholds. Wire as a
  separate workflow, not a mandatory PR gate until baselines are witnessed.

**Progress:** all three slices landed with honest limits.

- A: `scripts/extract-pdf-lines.mjs` exports `extractPdfPages()` with text
  baselines and stroked rules, resets the text matrix at `BT`;
  `scripts/ooxml/check-math-pdf-geometry.mjs` asserts a one-page math PDF with
  searchable glyphs, a horizontal fraction rule and ordered baselines
  (`pdf-size.yml`, 8 artifacts).
- B: `scripts/ooxml/word-oracle-runner.ps1` is the licensed-Word path and
  records `status: skipped` without Word (verified by dispatching
  `word-oracle.yml`: `REGDB_E_CLASSNOTREG`, no fidelity claim). The **active
  oracle is WordCraft** at the pinned catalog commit: `wordcraft-oracle.mjs`
  builds/uses `wordcraft-cli` and measures the corpus; `wordcraft-oracle.yml`
  checks out `storytold/wordcraft` at `bc0e51ee…`, builds the CLI and publishes
  the evidence. Measured locally: WordCraft 0.18.1, 14 documents, exact page
  counts against Oasis PDFs.
- C: `scripts/ooxml/check-pdf-baseline-tolerances.mjs` pins 0.5 pt median /
  1 pt p95 on two independent controlled-font exports. This is
  self-consistency, not Word agreement. Non-blocking `pdf-baseline.yml`.

## 3. OX-012 continuation

**Progress:** all four slices landed — see
[ooxml-content-controls-execution.md](./ooxml-content-controls-execution.md).
The ribbon authoring tile/panel has browser qualification; descriptive
picture/group/widget metadata and bounded glossary docPart resolution are
evidenced; typed `w:customXml`/`w:customXmlPr` wrappers round-trip with unknown
attribute preservation; divergent binding aliases follow a documented
`fail-closed` default or `document-order` opt-in. Word open/save evidence and
a building-block gallery UI remain absent.

**Slices:**
- **A — authoring UI.** Ribbon/menu tile and dialog for `insertContentControl`
  with subtype picker; catalog row plus `audit:ribbon:write`, browser
  qualification script for insert/edit/lock.
- **B — widget editing.** Editable picture/group/building-block widgets and
  glossary resolution; capability rows for the newly evidenced dimensions.
- **C — `w:customXml` wrappers.** Typed import/export of `w:customXml` and
  `w:customXmlPr` with preservation of unknown attributes.
- **D — conflict policy.** Replace the conservative single-value write with a
  documented resolution/validation policy and tests for divergent aliases.

## 4–5. P2 track (OX-020–024, OX-031/032)

Defer typed projection and fidelity claims until a **measured** Word oracle
exists. Slice A (preservation-first inventory) landed:
`src/ooxml/word/drawingSceneInventory.ts` classifies DrawingML objects
(image/shape/textBox/group/connector/chart/diagram/ink/embedded/vml), records
EMU geometry, transforms, relationship IDs and expanded-name signatures, and
marks only already-typed paths as editable. Three exact Vitest cases and seed
rows (`drawing`, `grpSp`, `cxnSp`) evidence the static inventory; render/edit/
export remain `missing`. The rest of OX-020–024 and OX-031/032 stays blocked
on licensed Word measurements; OX-030 slice B now provides the runner that
P2 now runs under **WordCraft oracle evidence** (OX-030 A/B), not licensed
Word. Per-line geometry comes from a small helper added to the local WordCraft
checkout (`crates/layout/examples/dump_geometry.rs`, run via `cargo run
--release -p wordcraft-layout --example dump_geometry -- <file.docx>`), which
emits page-space line tops/baselines/extents and is recorded in `oracle.json`
when present. The pinned CI checkout does not contain that helper, so CI keeps
page/line measurements while the geometry baselines are pinned in
`tests/fixtures/wordcraft-section-baselines.json`.

Landed slices:

- OX-020 A/B: `drawingSceneInventory.ts` (static kinds/geometry/rIds/signatures)
  and `drawingSceneProjection.ts` (typed transforms, preset geometry, solid
  fill/outline, picture crop/blip, nested groups, connectors, text boxes;
  chart/diagram stay opaque). Both fail closed.
- OX-021/022 A: `chartDiagramProjection.ts` resolves story relationship ids and
  projects cached chart kind/title/series (categories and values separated)
  plus SmartArt node texts. It is read-only and fails closed; no workbook
  synchronization, chart editing or SmartArt layout algorithm is claimed.
- OX-023 A: `themeSourceOverlay.ts` patches only edited theme colors/fonts onto
  the imported source, leaving unknown effects verbatim; unchanged themes stay
  byte-for-byte.
- OX-024 A: enforced `comments` protection now blocks body edits alongside
  `readOnly`; `trackedChanges` is explicitly listed as unenforced.
- OX-031 A–D (complete): `resolveSectionStartPageIndex()` makes `evenPage`/
  `oddPage` section breaks insert parity filler pages; `continuous` reuses the
  opening page and keeps its section index; `nextColumn` matches `nextPage`
  for single- and multi-column sections (WordCraft 0.18.1 measured both).
  Display PAGE numbering is derived for `nextPage`/`evenPage`/`oddPage`/
  `nextColumn` breaks and honours `w:pgNumType w:start`; `continuous` stays
  conservative because it shares a physical page. WordCraft measured 1/2/2/3
  pages for continuous/nextPage/evenPage/oddPage fixtures; the pinned baseline
  JSON records page numbers, section indices and line tops, with exact Vitest
  cases. Column balancing (`columnFlow.ts`) and hard `w:br type="column"`
  in-page flow are covered by `docxImport.columns` and
  `layoutProjection.columnBreak` cases. Slice C fixed footnote attribution in
  split tables: `footnotePagination.ts` now slices a table segment via
  `buildSegmentTable` before collecting references, so a footnote in a later
  row is no longer duplicated onto every page the table spans, while a
  footnote in a repeated header row is still present on every continued page.
- OX-032 A: `graphemeNavigation.ts` uses `Intl.Segmenter` (code-point fallback)
  to keep caret movement out of surrogate pairs, combining marks and emoji ZWJ
  clusters; `moveFocusHorizontally` uses it.

OX-031 is closed: section-break parity/page placement, `nextColumn`
placement, column balancing and in-page column breaks, display numbering, and
notes/tables pagination interactions all have WordCraft-pinned evidence and
exact Vitest cases. Remaining work belongs to other tickets: full DrawingML
effects and VML mapping, theme-dependent content updates, embedded fonts,
signatures and encryption (OX-023/024), and bidi/CJK shaping (OX-032). Those
need measured line/baseline deltas from WordCraft's Rust layout API — its CLI
exposes only page/line counts today.

## Cross-cutting rules

- Evidence uses exact Vitest case names in `seed.json`; never claim a
  dimension that is still in `missing`.
- Canonical export must stay schema-valid (shared-math.xsd / wml.xsd);
  non-schema properties are preserved by the source-backed path only.
- Fail closed on unknown or malformed input; keep `raw` / `unknownPr` data.
- WAIT for Build/Deploy and Publish on the current `main` head before the next
  push, per `AGENTS.md`.
