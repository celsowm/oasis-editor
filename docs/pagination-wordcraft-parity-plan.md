# Pagination parity plan — Oasis vs WordCraft

Status: proposed. Baseline: Oasis `main` at `bb0aeffb`; WordCraft fork at
`/Users/celso/dev/wordcraft` (`docs/layout-parity.md`, `crates/layout`).
WordCraft is MIT OR Apache-2.0; as with the caret and table work, only
black-box observed behavior is reimplemented as original TypeScript. No Rust
source is translated or copied.

BiDi text layout and vertical text are out of scope (see section 8).

## 1. Current state (code and test reading, 2026-12-04)

This comparison comes from reading `src/layoutProjection/*`, the importers and
the tests on both sides. **Nothing was executed against WordCraft yet**, so
every "gap" below is a hypothesis that phase P0 must confirm or refute.

| Area | WordCraft | Oasis (as read) |
| --- | --- | --- |
| Widow/orphan, keep with next, keep lines, page break before | Done. A paragraph that cannot fit a page anyway breaks normally instead of moving whole; a chain of kept paragraphs is handled | Present: `widowControl`, `keepWithNext`, `pageBreakBefore` in `layoutProjection`, with tests. Edge cases (over-tall keep chain, space before at page top) unchecked |
| Section breaks: next page, continuous, even, odd; different first page; odd/even headers | Done | Present, with tests |
| Tables: row split, repeated header rows, Can't Split | Done | Present, with tests (repeated header added in the table work) |
| Floating objects, header/footer push, `PAGE`/`NUMPAGES`/`SECTIONPAGES` | Done; totals need a second pass | Present, with tests |
| Column balancing | Balances only before a continuous section break (and at document end only when it ends with a continuous break). Never after next-page/even/odd breaks or on a page with a column break | `columnFlow.ts` balances the trailing physical page whenever it starts on a clean block boundary. **Likely over-balances** |
| Long footnotes and endnotes | A long note continues onto the next page at a line boundary, first in that page's note area, under a full-width continuation separator; notice drawn under a continued note; long endnotes continue on the next column or page | **Gap (hypothesis).** `footnotePagination.ts` reserves and places notes but has no continuation handling, and the tests cover placement and reservation only, not a note taller than a page |
| Document grid `w:docGrid` | Partial: line grid snaps line heights to whole pitches, `w:snapToGrid` opts a paragraph out; character grid for East Asian text | **Gap.** Imported (`sectionProperties.ts`) but nothing in layout consumes it |
| Mirrored margins `w:mirrorMargins` | Done: margins swap on even pages | **Gap.** No hits in `src` or `tests`; only paragraph-level `mirrorIndents` exists. Gutter is handled (`gutter`) |
| Line numbering | Done: restart per page or section, count by | Partial: `lnNumType` appears in one source file and one test; depth unchecked |

## 2. Oracle

`wordcraft-cli` is built locally at
`/Users/celso/dev/wordcraft/target/release/wordcraft-cli`. The table oracle
(`scripts/wordcraft-oracle/run.mjs`, override with `WORDCRAFT_CLI`) already
drives it as a black box. Pagination reuses the same pattern:

- `wordcraft-cli run --file F --cmd 'id={json}' --save OUT.docx` builds a
  fixture, and `wordcraft-cli info OUT.docx` returns the page count as JSON.
  `wordcraft-cli render OUT.docx page.png --page N` gives a per-page image for
  eyeballing a mismatch.
- Recorded observations live in `scripts/wordcraft-oracle/expected.json` (or a
  sibling `expected-pagination.json`) so CI never needs the Rust binary.
- Oasis side: run the same fixture through the layout projection in vitest and
  compare page count and the first block on each page.

**Risk: font metrics.** Page breaks depend on glyph widths. WordCraft and the
Oasis canvas measure with different font stacks. Fixtures therefore use the
bundled Carlito/Calibri face on the Oasis side with injected measurement, and
the comparison tolerates a documented difference (for example one line, or
plus or minus one page for text-only fixtures) while requiring exact equality
for structural cases (page break before, section breaks, keep chains).

## 3. Principles

- Core change plus tests first, wiring second, in separate commits (AGENTS.md).
- Each phase changes the observable behavior it claims and records the oracle
  result as `matches`, `differs-by-design` (with the reason) or `open`.
- No behavior is changed from a hypothesis alone. P0 runs first.
- Layout stays deterministic: a change must not make pagination depend on
  render order.

## 4. Phases

### P0 — Oracle and baseline (P0)

- [ ] `scripts/wordcraft-oracle/pagination.json`: fixtures for plain text
      overflow, `pageBreakBefore`, keep-with-next chains, widow/orphan, even and
      odd section breaks, continuous sections with two columns, a footnote
      taller than a page, a mirrored-margin document, a `docGrid` document.
- [ ] Extend `run.mjs` (or add `run-pagination.mjs`) to record page counts.
- [ ] Vitest comparison harness producing the same observations for Oasis.
- [ ] A results table appended to this plan with `matches`, `differs` or
      `open` per scenario.

**Acceptance:** every hypothesis in section 1 is marked confirmed or refuted
with a recorded observation.

### P1 — Footnote and endnote continuation (P1)

- [ ] A note taller than the space left on its page continues on the next page
      at a line boundary; its first line stays with the reference.
- [ ] Continuation separator and continuation notice (settings already exist in
      the document model if present; otherwise a default).
- [ ] Long endnote continues on the next column or page.
- [ ] Caret and hit-testing reach note text on its continuation page.
- [ ] Tests: a note taller than one page, a note ending exactly at the page
      bottom, two notes where the second continues.

**Acceptance:** the P0 footnote scenario matches within tolerance; no footnote
text is lost or duplicated across pages.

### P2 — Column balancing parity (P1)

- [ ] Balance only before a continuous section break, and at the document end
      only when the document ends with a continuous break.
- [ ] Do not balance after next-page, even or odd breaks, or on a page with a
      column break.
- [ ] Keep the existing clean-boundary guard so no paragraph is duplicated.

**Acceptance:** the P0 column scenarios match; the existing column tests still
pass, with any that encoded the old behavior updated and explained.

### P3 — Mirrored margins (P2)

- [ ] Import and export `w:mirrorMargins` (settings level).
- [ ] Even pages swap inside and outside margins, including gutter placement.
- [ ] Headers, footers and floating objects anchored to the margin follow.
- [ ] DOCX round-trip test.

**Acceptance:** a mirrored-margin fixture paginates and positions text like
WordCraft on odd and even pages; round-trip preserves the flag.

### P4 — Document grid, line grid only (P2)

- [ ] Consume the imported `docGridLinePitchPx` and `docGridType` in line height
      calculation: snap line heights to whole pitches, honor `w:snapToGrid`
      opt-out.
- [ ] Character grid (`linesAndChars`, `snapToChars`) is deferred; record it as
      `open` with a written reason.

**Acceptance:** a line-grid fixture's page count matches; character grid is
documented as not implemented.

### P5 — Audit of existing behavior (P1, parallel)

- [ ] Keep-with-next chain taller than a page breaks as usual.
- [ ] Space before at the top of a page after a page break.
- [ ] An empty paragraph carrying only a continuous section break takes no room.
- [ ] Line numbering restart per page and per section.
- [ ] A line holding only a page break at the bottom of a full page does not
      push a blank page.

**Acceptance:** each scenario matches or is recorded as differs-by-design with
a reason.

### P6 — Verification and documentation (P0, closing)

- [ ] Update `docs/` with a pagination parity matrix (or extend an existing
      one) listing each area with Semantics and Persistence ratings and written
      reasons for anything partial.
- [ ] DOCX round-trip tests for every new persisted property.

**Acceptance:** every gap from section 1 is closed, refuted, or recorded with a
written reason.

## 5. Ordering

P0 first, alone. Then P1 and P5 in parallel (P1 is the most likely to change
real page counts). P2 next, then P3, then P4. P6 closes.

## 6. Gates (every push)

`npm run typecheck`, `npm run lint` (clean in changed files), non-UI vitest,
`npx vitest run --project ui` for any UI-touching change, the native-UI
guardrail test, `npm run audit:ribbon` when ribbon files change (with
`audit:ribbon:icons:write`), then `git pull --rebase`, then push after the
previous head's Build and Deploy and Publish workflows finish.

## 7. Risks

- **Font-metric drift** makes exact page counts unreliable; mitigated by
  structural-versus-text tolerance in section 2.
- **Behavior changes that alter existing documents' page counts** (P2 in
  particular). Mitigate with explicit before/after tests and call the change out
  in the commit message.
- **Hypotheses may be wrong.** P0 can refute a gap; then that phase shrinks to
  a note.
- **WordCraft is not Word.** Matching it is the goal here, but its own notes mark
  some areas partial; where both differ from Word, record that rather than
  chase either.

## 8. Out of scope

BiDi text layout, vertical sections (`tbRl`/`btLr`) beyond what exists,
rotated-object wrapping, and the character-grid half of `docGrid`.
