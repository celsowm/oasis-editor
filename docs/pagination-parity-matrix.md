# Pagination parity matrix

Oasis versus WordCraft, measured by the oracle in
`scripts/wordcraft-oracle/pagination/` (recorded in `expected-pagination.json`,
compared by `tests/vitest/__tests__/ui/paginationOracle.test.ts`). Fixtures use
exact 20pt lines so the page holds exactly 18 lines.

Semantics: how closely page contents match. Persistence: whether the setting
survives DOCX import and export.

| Area | Semantics | Persistence | Evidence / reason |
| --- | --- | --- | --- |
| Overflow, page break before, keep-with-next, keep-lines, widow control | verified | verified | oracle fixtures `overflow*`, `page_break_before*`, `keep_*`, `widow_*` |
| Section breaks: next page, even, odd, continuous (`w:type` on the section it describes) | verified | verified | oracle `section_*`; `docxImport.sectionProperties.test.ts` |
| Columns: balancing only before a continuous break, column markers | verified | verified | oracle `columns_*`; `docxImport.columns.test.ts` |
| Table header rows repeated or not | verified | verified | oracle `table_header_*` |
| Footnotes taller than the space left or than a page (split at a line) | partial | verified | page counts match (`footnote_taller_*`, `footnoteContinuation.test.ts`); last note line on a page can differ by one because WordCraft's separator is about a line and Oasis's is 10px |
| Mirrored margins (`w:mirrorMargins`) | verified | verified | oracle `mirror_margins_*`; `docxMirrorMargins.test.ts`; Mirrored preset sets the flag (`pageSetupMargins.test.ts`) |
| Section line numbers (`w:lnNumType`, suppress, countBy, restart) | verified | verified | oracle `line_numbers_*`; `docxLineNumbering.test.ts`, `lineNumberPainting.test.ts`, `sectionLineNumbering.test.ts``pdfLineNumbers.test.ts` (PDF labels are right-aligned with an approximate digit width) |
| Line grid (`docGrid type=lines`) with automatic spacing | verified | verified | oracle `line_grid_snaps_lines`; `lineGridLayout.test.ts`; `lineGridEditing.test.ts` (Enter keeps the pitch); `section.lineGrid` makes layout apply the pitch to eligible paragraphs that have none, so pasted or inserted paragraphs snap too (`lineGridLayout.test.ts`); headings, exact and at-least spacing are skipped on purpose |
| Character grid (`linesAndChars` character half) | not implemented | round-trip only | out of scope: needs per-character snapping |
| Keep-with-next chain taller than a page | partial | n/a | differs-by-design: WordCraft breaks early, Word fills the page; Oasis follows Word |
| Automatic line height versus WordCraft (`no_line_grid_control`) | partial | n/a | differs-by-design: font-metric dependent (Oasis fits 22 lines, WordCraft 21) |
| Page break alone after a full page; space before at page top; empty continuous-break paragraph | verified | verified | oracle `page_break_after_full_page`, `space_before_at_page_top`, `section_continuous` |
| Endnotes at the end of each section (`w:endnotePr/w:pos="sectEnd"`) | partial | partial | `endnotesSectionEnd.test.ts`, `docxImport.sectionProperties.test.ts`; not compared with WordCraft; only `pos` is kept on a section, other section-level `endnotePr` children are dropped on export |
| Pair kerning (`w:kern`; `w:kern="0"` is off) in line breaking | verified | verified | oracle `kerning_on` / `kerning_off`; `kerningAndSpaceShrink.test.ts`. Without any `w:kern`, WordCraft kerns a file that has no styles.xml (its own default); Word does not, so the control fixture uses `w:kern="0"` |
| Justified lines shrink spaces up to 20% (Word 2013+, `compatibilityMode` 15) | verified | verified (layout only; source export keeps `w:compat`) | oracle `justify_space_shrink_mode15` / `_legacy`; `kerningAndSpaceShrink.test.ts`, `docxCompatibilityMode.test.ts` |
| Page margins at the exact twip (no whole-pixel rounding) | verified | verified | `docxImport.sectionProperties.test.ts` (1701 twips = 113.4px, round-trips as 1701) |

Changing a rating needs a test or oracle fixture cited in the row.
