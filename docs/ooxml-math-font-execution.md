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

## Slices C+D — bundled OFL font, glyph-id ops and qualification (2026-11-29)

`scripts/ooxml/extract-stix-math-tables.mjs` derives two small binary assets
from the OFL STIX Two Math face: `STIXTwoMath-MATH.bin` (27 KB) and
`STIXTwoMath-cmap.bin` (21 KB), with the full OFL notice in
`OFL-STIXTwoMath.txt`. Only tables — not glyph outlines — are bundled: the face
is CFF while our PDF subsetter embeds TrueType outlines, so shipping the 819 KB
OTF would add weight without making it embeddable. Canvas keeps its CSS font
stack; PDF keeps the resolved fallback face.

`src/core/math/mathTable.ts` was corrected against the OpenType 1.9 layout
(confirmed with the WordCraft reference parser): 51 four-byte MathValueRecords,
Coverage formats 1 and 2, MathGlyphConstruction assembly offsets and
four-byte variant records. It now parses the **real** STIX table. A bounded
`src/core/math/cmap.ts` reads Unicode subtables 4/12 so glyph ids can be
resolved and reversed. `src/export/pdf/fonts/mathFont.ts` supplies
`mathTable`, `glyphIdForChar` and `charForGlyphId` to `drawMathExpressionToPdf`;
anything malformed fails closed to `mathConstants.ts`.

`MathGlyphOp.glyphId` now carries font glyph ids. `MathLayout` emits them for
font size variants, glyph-assembly parts (top/extender/bottom with connector
overlap) and top-accent attachments. Backends still paint the retained `text`
because no CFF outline embedding exists; the geometry and glyph identity are
font-driven and testable.

### Evidence

- `tests/vitest/__tests__/ooxml/mathFontAssets.test.ts` — real MATH constants,
  889 italic corrections, 2652 accent attachments, 165 constructions and cmap
  round-trip; malformed version/table fails closed.
- `tests/vitest/__tests__/core/mathTable.test.ts` — real OpenType record layout
  with synthetic fixtures; `mathLayout.test.ts` — font constants, size variants,
  italic corrections, assembly glyph-id ops and accent attachment offsets.
- `tests/vitest/__tests__/export/mathPdfGeometry.test.ts` plus
  `scripts/ooxml/check-math-pdf-geometry.mjs` — one-page math PDF with
  searchable glyphs, a horizontal fraction rule and ordered baselines
  (OX-030 slice A self-consistency oracle, wired into `pdf-size.yml`).
- Extended validation corpus gained `math-font-driven.docx` (14 packages, zero
  SDK/OPC diagnostics in CI). Seed row `m:mathPr` records exact case evidence.

### Remaining / limits

- No licensed Word visual oracle; PDF geometry is self-consistency only.
- Glyph outlines are not embedded, so assembly/accent glyphs use fallback text
  while their ids and geometry come from the font. CFF embedding would need a
  separate TrueType-converted math asset and a security/licensing review.
