# OX-014 — shared math layout execution

## Slice A — shared op tree for Canvas and PDF (2026-11-29)

The first slice introduces a pure `src/core/math/mathLayout.ts` that projects
an `EditorMathExpression` into glyph runs and rules in one baseline-relative
coordinate space. Both backends consume the same tree:

- Canvas: `src/ui/math/mathPainter.ts` now builds the layout once for
  measurement and painting instead of keeping private arithmetic in two
  helpers. `mathDisplayText` and `mathNodeText` remain for dialogs/fallbacks.
- PDF: new `src/export/pdf/draw/drawMath.ts` walks the same ops through
  `OasisPdfWriter.drawText`/`drawLine` with the shared px→pt transform.
- A layout bug found during this work is fixed: `paragraphPagination` dropped
  `fragment.math` both when creating fragments and when slicing them to line
  ranges, so the existing math paint branches were unreachable in Canvas and
  PDF. The math atom was being painted as the U+FFFC placeholder text.

### Covered now

- Fractions: glyph runs for numerator/denominator plus a real rule op;
  `bar === false` omits the rule.
- Scripts: superscript/subscript glyphs placed above/below the shared baseline.
- Radicals: radical glyph, overbar rule and radicand glyphs.
- `group`/`box`, `text` and `raw`: flat glyph runs; unknown OMML keeps its
  fallback text and source XML untouched.
- Delimiter, accent, n-ary, limit and matrix still use one deterministic
  linear-text glyph run per node (a shared fallback, not two divergent
  renderers).

### Explicitly not in this slice

- OpenType MATH constants, glyph variants/assembly and stretched delimiters.
- eqArr, pre-scripts, border/phantom properties, n-ary option attributes and
  control/run/math property expansion.
- Structured math cursor/selection, insertion templates, clipboard and
  accessible representation changes.
- Word visual oracle or exact layout comparison. The pinned WordCraft Rust
  sources are a useful future reference for math command semantics, but no
  Rust code was copied into this slice.

### Evidence

- `tests/vitest/__tests__/core/mathLayout.test.ts` — fraction rule and
  baselines, bar-less fraction, script placement, unknown-OMML fallback.
- `tests/vitest/__tests__/core/mathPainter.test.ts` — Canvas backend paints
  glyphs and a rule from the shared ops.
- `tests/vitest/__tests__/export/pdfMath.test.ts` — PDF export paints the same
  fraction glyphs and rule through `OasisPdfWriter`.
- `src/ooxml/capabilities/seed.json` row `m:f` now carries import/export/render
  evidence with the remaining edit/visual limitations recorded.
- Gates: typecheck, full Vitest (2726 passed / 3 skipped), import graph, ribbon
  and icon audits, OOXML audit/evidence and `report --require-evidence` pass.
