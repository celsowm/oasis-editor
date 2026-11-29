# OX-013 qualification record — rich comments and revisions

Status: **closed under the approved evidence scope** (2026-11-29). This record
is the authority for what the ticket means when it is called complete; it does
not claim Microsoft Word-exact layout or a multi-revision editing model.

## Approved decisions

1. **Evidence gate.** The independent Open XML SDK/OPC validator corpus and the
   pinned WordCraft command catalog replace a licensed Word visual oracle as
   the final automated compatibility gate for this ticket. WordCraft here is a
   static command inventory of a reference application, not Microsoft Word; no
   Word open/save/PDF claim is made.
2. **Fail-closed revisions.**
   - `w:numberingChange` stores only the previous rendered-number cache, and an
     undecodable `w:tblPrExChange` has no safe previous-property snapshot.
     Reject/Original projections therefore preserve the cache and emit a
     structured diagnostic instead of inventing numbering or table properties.
   - The model has one revision slot per run. Nested `w:ins`/`w:del` wrappers
     are preserved verbatim in the paragraph source fragment, and only the
     innermost change is semantically modeled. Simultaneous nested edits are
     not offered; no multi-revision run model is part of this close.
3. **Rich body scope.** Flat paragraph bodies (formatting, links, images via
   relationships, line breaks) are editable through the composer. Bodies with
   tables or other complex blocks stay read-only rather than being flattened.

## Delivered capability

- `EditorComment.blocks` plus the `text` compatibility projection; rich bodies
  import through the shared nested-block parser with `word/comments.xml.rels`
  and export through canonical and source-backed paths.
- Modern comment parts (`people.xml`, `commentsIds.xml`,
  `commentsExtensible.xml`) discovered by exact relationship type, preserved
  verbatim, and re-emitted with correct content types/relationships. Ambiguous,
  external, unsafe, oversized or wrong-root parts fail closed.
- Typed `replaceCommentBody` command and public `replaceCommentBody` payload,
  with review-permission and read-only/transaction gates.
- Composer rich editor: block→HTML serialization, Bold/Italic controls,
  HTML→block parsing, formatting preserved through edit and DOCX round-trip.
- Comment anchors survive ordinary edits, split, header-story round-trips,
  revision projection/accept/reject, and state cloning; `authorId` remains a
  trusted host identity and is never reconstructed from DOCX author strings.
- Move/property revision pairs, accept/reject inverses and mixed run revisions
  with comment/bookmark anchor remapping are qualified; nested wrappers are
  qualified as preservation-only.

## Evidence

- `src/ooxml/capabilities/seed.json` carries evidenced rows for `w:comment`,
  `w16cid:commentsIds`, `w15:people`, and nested `w:ins` in `w:del`; each row
  records its residual limitations and unmodeled dimensions.
- Required local gates: `npm run typecheck`, full Vitest, `npm run check:imports`,
  `npm run audit:ribbon`, `npm run audit:ribbon:icons`,
  `npm run ooxml:audit`, `npm run ooxml:evidence`, and
  `node scripts/ooxml/report.mjs --evidence test-results/ooxml/vitest.json
  --require-evidence --baseline src/ooxml/capabilities/baseline.json --compact`.
- Independent validator: the extended corpus fixture `rich-comments-modern.docx`
  covers rich bodies plus all three modern metadata parts. The .NET validator
  reported **0 diagnostics across 10 packages**; `check-extended-validator-corpus.mjs`
  pins that inventory.
- Browser qualification: `verify-ribbon-rich-comments.mjs` in the Review suite
  (3 theme/locale/width configs) and `verify-ribbon-comments.mjs` (5 configs);
  the flaky font-values synchronization gate was fixed and re-qualified.
- CI witnessed on the implementation heads: Review Ribbon Browser Regression
  `46257696332`, OOXML Compatibility `46266918100`, Build and Deploy
  `46266918138`, Publish `46266918056`, plus the final WordCraft-refresh head
  with all those gates green.

## Residual limitations (accepted, not hidden)

- No licensed Word visual oracle, no Word repair-dialog assertion, and no
  exact layout comparison.
- Rich bodies are not rendered as formatted markup in the discussion panel;
  the panel shows the plain-text projection.
- Nested/overlapping revisions, `numberingChange` reject reconstruction,
  undecodable `w:tblPrExChange` reject reconstruction, and unknown-revision
  modeling beyond source preservation remain fail-closed.
- `render` and some `edit` dimensions are explicitly marked missing in the
  capability seed; static evidence never upgrades a claim to full support.
