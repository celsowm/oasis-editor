# OX-014 — shared math layout and editing execution

## Slice A — shared op tree for Canvas and PDF (2026-11-29)

The first slice introduced a pure `src/core/math/mathLayout.ts` that projects
an `EditorMathExpression` into glyph runs and rules in one baseline-relative
coordinate space. Both backends consume the same tree:

- Canvas: `src/ui/math/mathPainter.ts` builds the layout once for measurement
  and painting.
- PDF: `src/export/pdf/draw/drawMath.ts` walks the same ops through
  `OasisPdfWriter.drawText`/`drawLine` with the shared px→pt transform.
- A layout bug found during this work was fixed: `paragraphPagination` dropped
  `fragment.math` when creating and slicing line fragments, so math painted as
  the U+FFFC placeholder in both backends.

## Slice B — geometric layout, MATH constants and variants (2026-11-29)

`mathLayout.ts` now lays out every supported construct geometrically instead
of using a linear-text fallback:

- **Fractions** use numerator/denominator boxes, a rule on the shared axis and
  `fractionType` support (`bar`/`noBar`/`skew`/`linear`).
- **Scripts** place sub/superscripts above/below the baseline and support
  pre-scripts (`m:sPre`) before the base.
- **Radicals** place a degree, a sign and an overbar rule.
- **Delimiters** centre separators between children and grow the begin/end
  glyphs. `src/core/math/delimiterAssembly.ts` assembles tall parentheses,
  brackets and braces from Unicode top/extender/bottom pieces; characters
  without an assembly use a scaled single glyph. `grow: false` keeps plain
  glyphs.
- **Accents** render bar-like accents as rules and other accents as centred
  glyphs, with `m:pos` top/bottom support. `m:bar` is a dedicated rule node.
- **n-ary operators** scale display operators, honour `limLoc` (`undOvr` vs
  `subSup`) and `subHide`/`supHide`, and place limits under/over or to the side.
- **Limits** (`m:limLow`/`m:limUpp`) stack a script-sized limit above/below the
  base.
- **Matrices** share column widths and row heights with centred default
  alignment; `m:eqArr` stacks rows with `defJc`/`minDist`/`maxDist`/`useJust`.
- **Boxes** honour border sides, strike rules and phantom zero flags.

`src/core/math/mathConstants.ts` holds deterministic em-fraction stand-ins for
the OpenType MATH constants, modelled on the fallback table in the WordCraft
Rust reference (`crates/layout/src/math/state.rs`) and overridable per layout.
`src/core/math/mathVariants.ts` maps OMML run styles to Unicode Mathematical
Alphanumeric Symbols, including the ranges interrupted by code points such as
ℎ, ℛ and ℝ. The Rust checkout was used as a reference for constant values,
assembly shape and element semantics; no Rust code was copied.

## Slice C — OMML parser/exporter expansion (2026-11-29)

`src/import/docx/math.ts` and `src/export/docx/text/mathXml.ts` now round-trip:

- `m:eqArr`, `m:sPre`, `m:bar`, matrix `m:jc`, delimiter `begChr`/`endChr`/
  `sepChr`/`grow`/`minSz`/`maxSz`/`loc`/`align`,
  accent/group-character `chr`/`pos`, `m:radPr/degHide`, `m:fPr/type`,
  `m:naryPr/limLoc`/`subHide`/`supHide`, `m:borderBoxPr` sides and strikes,
  `m:phantPr` show/zero flags, and run `m:sty`/`m:scr`.
- Unrecognised children of any touched `m:*Pr` are captured as `unknownPr` and
  emitted again on export, so unsupported properties survive a no-op
  import/export. Truly unknown elements keep the existing `raw` fallback.
- The linear grammar accepts `█(...)` equation arrays, `\bar`/`\underline`,
  `\matrix{...}` and pre-scripts (`_a^b▒{x}`).

## Slice D — structured editing primitives (2026-11-29)

`src/core/math/mathEditing.ts` adds a path-based cursor/selection over a
flattened slot list:

- `MathPath` addresses nested node lists (`[0, "numerator", 1]`).
- `flattenMathNodes`, `moveCursor`, `cursorFromLinearOffset` and
  `linearOffsetFromCursor` provide navigation shared by text and structure
  views.
- `MATH_TEMPLATES` inserts structured fraction/radical/script/n-ary/
  delimiter/matrix/equation-array/bar/accent/box nodes at the caret, splitting
  a text slot when needed. `insertText`, `deleteRange`, `copyRange` and
  `pasteClipboard` complete the editing layer; `createMathEditHistory` with
  undo/redo commits immutable expression snapshots.
- `mathAccessibleText`/`mathAccessibleLabel` produce a spoken representation
  ("fraction a over b", "sum from i=1 to n of i").
- The Equation Dialog wires these in: a structure palette inserts templates, a
  selectable structure list drives the cursor, delete/copy/paste buttons act on
  the selection, and the preview carries an accessible spoken line.

## Schema-valid canonical export (qualification fix)

Checking the OMML against `shared-math.xsd` exposed properties that had no
valid element in their context. Canonical export now follows the schema:
`m:mathPr` is not emitted inside `m:oMath` (it is document-level), `eqArrPr`
uses `maxDist`/`rSp`, `dPr` uses beg/sep/end/grow order, `sPre` uses sub/sup/e,
matrix `mPr` omits `m:jc`, accents omit `m:pos` (only `groupChr` has it), run
properties emit one of `m:scr`/`m:sty`, and borderBox uses the `hide*`/`strike*`
element names. Non-schema values remain in the model and are preserved by the
source-backed export path. The extended SDK validator corpus now includes
`math-constructs.docx`, `math-nested.docx` and `math-fresh.docx`.

## Remaining limits (accepted at closure)

- No licensed font MATH table: constants, variants and assembly are
  deterministic fallbacks, not font-driven.
- No Word visual oracle or pagination/image comparison; evidence is import,
  export, render and edit unit evidence plus SDK/OPC validation.
- Equation-array per-column justification, equation numbering display,
  `m:brk`/display wrapping and per-cell matrix justification tables are not
  emitted into canonical OMML.
- In-canvas glyph caret editing is not provided; the Equation dialog owns
  structured editing.

## Evidence

- `tests/vitest/__tests__/core/mathLayout.test.ts` — geometry for every
  construct family, variant application and constant overrides.
- `tests/vitest/__tests__/core/mathVariants.test.ts` and
  `delimiterAssembly.test.ts` — Unicode variants and delimiter assembly.
- `tests/vitest/__tests__/core/mathEditing.test.ts` — cursor, templates,
  clipboard, deletion, accessible text and undo/redo.
- `tests/vitest/__tests__/core/mathPainter.test.ts` and
  `tests/vitest/__tests__/export/pdfMath.test.ts` — the two backends still
  consume the same op tree.
- `tests/vitest/__tests__/import/docxImport.omml.test.ts` — new OMML elements,
  properties and unknown-property round-trip.
- `src/ooxml/capabilities/seed.json` — evidenced rows for `m:d`, `m:nary`,
  `m:m`, `m:eqArr`, `m:sPre`, `m:borderBox` and the extended `m:f` row.
- Gates: typecheck, full Vitest, import graph, ribbon/icon audits, OOXML
  audit/evidence and `report --require-evidence` pass.
