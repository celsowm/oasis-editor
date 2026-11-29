# OX-014 qualification record — mathematical layout and editing

Status: **closed under the approved evidence scope** (2026-11-29). This record
does not claim Microsoft Word-exact layout, a licensed Word open/save oracle,
or font-driven OpenType MATH fidelity.

## Approved decisions

- **Evidence gate.** The independent Open XML SDK/OPC validator corpus and
  deterministic unit evidence for shared layout, OMML round-trip and structured
  editing replace a licensed Word visual oracle as the final automated
  compatibility gate for this ticket. This is the same evidence class approved
  for OX-013.
- **Schema-valid canonical export.** OMML emitted from the editor follows
  `shared-math.xsd` child order and context. Properties with no valid element
  in a context (`m:mathPr` inside `m:oMath`, matrix `m:jc`, `m:minSz`,
  accent `m:pos`, etc.) stay in the model and are preserved by the
  source-backed export path, but are not emitted into canonical OMML.
- **Deterministic MATH fallbacks.** Constants, variants and delimiter assembly
  are modelled on the WordCraft Rust reference; no licensed font MATH table is
  read. This is the documented boundary, not an unstated gap.
- **Editing scope.** Structured cursor/selection, templates, deletion,
  clipboard (OMML + linear + plain) and accessible text are qualified at the
  core level and wired into the Equation dialog. In-canvas glyph caret editing
  is out of scope.

## Delivered capability

- One `MathLayout` op tree for Canvas and PDF: fractions, scripts/pre-scripts,
  radicals, delimiters with Unicode assembly, accents/bars, n-ary operators,
  limits, matrices and equation arrays.
- OMML parser/exporter for `m:eqArr` (including `&` column splits and `#`
  numbering), `m:sPre`, `m:bar`, delimiter/accent/n-ary/border/phantom options,
  run `m:scr`/`m:sty`, and display `m:oMathParaPr/m:jc`. Unknown `m:*Pr`
  children and unknown elements are retained.
- Structured editing primitives (`src/core/math/mathEditing.ts`): flat slot
  navigation, insertion templates, text insertion/deletion, copy/paste, undo
  history and a spoken representation. The Equation dialog exposes them.

## Evidence

- Required local gates: `typecheck`, full Vitest, `check:imports`,
  `audit:ribbon`, `audit:ribbon:icons`, `ooxml:audit`, `ooxml:evidence` and
  `report --require-evidence --baseline ... --compact` all pass.
- Unit evidence: `core/mathLayout.test.ts`, `core/mathVariants.test.ts`,
  `core/delimiterAssembly.test.ts`, `core/mathEditing.test.ts`,
  `core/mathPainter.test.ts`, `export/pdfMath.test.ts` and
  `import/docxImport.omml.test.ts`.
- Validator evidence: `extendedValidationCorpus.test.ts` now generates
  `equation.docx` (simple fraction), `math-constructs.docx` (every construct
  family), `math-nested.docx` (delimiter/matrix/fraction/integral nesting) and
  `math-fresh.docx` (canonical export from a fresh model). The .NET 8
  `DocumentFormat.OpenXml 3.3.0` validator targets Office2021;
  `check-extended-validator-corpus.mjs` pins the thirteen-package inventory
  and requires **zero** SDK/OPC diagnostics. This is not a Strict conformance
  certificate or a Word repair-dialog assertion.
- Capability seed rows for `m:d`, `m:nary`, `m:m`, `m:eqArr`, `m:sPre`,
  `m:borderBox` and the extended `m:f` row carry import/export/render/edit/
  preserve evidence with recorded limitations.

## Residual limitations (accepted, not hidden)

- No licensed Word visual oracle, no Word open/save/repair assertion and no
  exact layout or pagination image comparison.
- No font-driven OpenType MATH table: constants, variants and assembly are
  deterministic em-fraction fallbacks.
- Non-schema properties are read into the model and preserved only through the
  source-backed export path; canonical export intentionally omits them.
- Equation-array per-column justification, equation numbering display,
  `m:brk`/display wrapping, per-cell matrix justification tables and control/
  math property authoring remain unimplemented.
- In-canvas glyph caret editing is not provided; editing happens in the
  Equation dialog's structured view.
