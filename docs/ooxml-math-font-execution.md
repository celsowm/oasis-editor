# OX-015 — font-driven math execution

## Slices A+B — bounded MATH table parser and layout seam (2026-11-29)

`src/core/math/mathTable.ts` reads the OpenType `MATH` table (version 1.0)
from raw font bytes:

- all 32 `MathConstants` fields (script percent scale-downs, axis height,
  fraction/radical/overbar rules, display-operator minimum, etc.),
- italic-correction and top-accent-attachment value maps from `MathGlyphInfo`,
- `MathVariants` size variants and glyph assemblies (top/middle/extender parts)
  from `MathVariants`, including `minConnectorOverlap`.

Every read is bounds-checked; unknown versions, truncated tables, bad offsets
and malformed coverage/value maps return `undefined`. `mathConstantsFromTable`
converts font units into the em ratios consumed by `MathLayout`, and
`mathTableFromConstants` builds a synthetic table for tests.

`src/core/math/mathLayout.ts` gained `mathTable` and `glyphIdForChar` options:

- font constants override the deterministic `mathConstants.ts` values,
  with explicit `constants` overrides applied last;
- a tall delimiter prefers a real font size variant (scaled glyph) before the
  Unicode assembly fallback;
- superscript placement adds the font's italic correction for the base's
  last glyph.

Glyph assemblies and top-accent attachments are parsed and available in the
table model but are **not yet painted**: the glyph/rule op tree carries text,
not glyph ids, so Canvas/PDF cannot draw assembly parts until a glyph-id op is
introduced. This is the explicit boundary of slices A+B.

### Evidence

- `tests/vitest/__tests__/core/mathTable.test.ts` — synthetic table with
  constants, italic correction, top-accent attachment and a two-part assembly;
  fail-closed tests for version, truncation and out-of-range offsets.
- `tests/vitest/__tests__/core/mathLayout.test.ts` — font constants drive the
  fraction rule thickness, a font size variant scales a delimiter, and an
  italic correction shifts a superscript.
- Gates: typecheck, full Vitest, import graph, ribbon/icon audits and OOXML
  audit/evidence pass.

### Remaining

- **C:** bundle an openly licensed math face (STIX Two Math / Latin Modern
  Math), register it in `officeFontAssets.ts`, parse its `MATH` table in the
  PDF path; Canvas keeps the CSS font stack.
- **D:** support glyph-id ops so assemblies and top-accent attachments can be
  painted, then qualify with an SDK/OPC fixture and `extract-pdf-lines.mjs`.
