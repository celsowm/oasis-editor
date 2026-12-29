# Ruby and Phonetic Guide in Oasis Editor

The first usable delivery is a complete round trip for one horizontal guide.
Open a DOCX containing 漢字 with かんじ above it, change the reading to カンジ,
undo, redo, export and reopen. The base stays searchable as 漢字. The guide
occupies space on the same line as the base, including when the line moves to
the next page. The same workflow starts from selected text in Home → Font.

## Starting point

The [OOXML matrix](wordcraft-ooxml-support-matrix.md#L201) records Ruby as
No and the [Ribbon matrix](ribbon-parity-matrix.md#L287) records
`home.phoneticGuide` as missing. The local tree at `1e987b1a` with working
changes already has `EditorRubyData`, `EditorRubyAlign`, the `ruby` run kind,
`getRunRuby`, `cloneRubyData`, `ImportedRun.ruby` and `EditorLayoutFragment.ruby`.
Retain these changes. The current gaps are observable at three boundaries.

- `src/import/docx/runs/runElement.ts` returns a single text result and
  `paragraphs.ts` does not convert `ImportedRun.ruby` to an editor run.
- `src/export/docx/text/runXml.ts` needs the Ruby case in its exhaustive
  visitor. Source merging also needs to recognize generated Ruby content.
- `src/ui/textMeasurement/tokenizer.ts` and
  `src/layoutProjection/paragraphPagination.ts` build or copy fragments
  without the guide. The Ribbon has no command or dialog for it.

Use the local WordCraft revision `5fc9abb1f` as the behavioral reference.
Its [command](../../wordcraft/crates/engine/src/cmd/phonetic.rs) treats a
guide as one object. Its [layout](../../wordcraft/crates/layout/src/para/builder.rs#L1149)
measures both rows and its [dialog](../../wordcraft/crates/ui-egui/src/dialogs/phonetic.rs)
edits the reading, alignment, size and offset. The
[format inventory](../../wordcraft/docs/file-format-parity.md#L160)
includes formatting on both rows. Compare outcomes using the same input and
fonts. Record differences in selection policy and font metrics separately.

## 1. Establish the run and editing contract

Keep the actual base string in `run.text`. Store the reading in
`run.ruby.ruby`. A guide is one indivisible unit for wrapping and editing,
with a logical length equal to the base's UTF-16 length. This lets existing
text extraction, search and paragraph offsets see the base. Treating it as
an ordinary splittable text run would duplicate the reading on both halves.
Use a shared Ruby boundary rule across selection and mutations. Check
`isInlineObjectRun` callers individually since some assume a single U+FFFC.

| Action | Expected result |
| --- | --- |
| Arrow, click or Shift selection | Only the two group edges are insertion points. A click on either row chooses the nearer edge. A range touching part of the group expands to the whole group for selection. |
| Type at an edge | Insert ordinary text outside the guide. Preserve its reading and styles. |
| Backspace, Delete or replace the whole group | Remove both rows in one transaction. Undo restores the guide and selection. |
| Search for part of the base | Find the match and highlight the group. Require explicit guide removal before a partial replacement. Never replace a larger range than requested. |
| Apply formatting or split a paragraph | Style the whole base, retain explicit reading overrides and split only at an edge. Never merge neighboring guides. |
| Copy and paste | Rich internal copy keeps both rows and produces independent data and IDs. Plain text contains the base once. |

Check the run normalization, history, clipboard, proofing, tracked changes
and content control paths before enabling authoring. Use existing permission
checks. For an operation that cannot preserve a guide, reject it before any
mutation. Cover reversed selections, adjacent guides, a supplementary Han
character and a combining mark. Verify that the following run starts at the
correct UTF-16 offset even when grapheme count differs.

## 2. Import and export DOCX

Start with a fixture that has one outer `w:r` with text before and after
two guides. Also use a guide alone, a guide in a table cell and a document
with separate formatting on the base and reading. Compare canonical export
and source-backed export after an unrelated edit, a guide edit and removal.

1. In `src/import/docx/runs/inlineRun.ts`, extend `projectChildren` to select
   the mixed path for a Ruby-only run as well as text with embedded guides.
   In `appendMixed`, flush pending text before each `w:ruby` and append one
   guide. Keep the existing field guards and handle unsupported combinations
   through source preservation. Keep sibling order, inherited properties, wrappers, revision data
   and marker offsets. Read `w:rt` and `w:rubyBase` independently using the
   existing namespace, run style and text readers. Handle Strict input
   through the existing namespace mapping. Map the result in `paragraphs.ts`.
2. Read `w:rubyPr` fields `rubyAlign`, `hps`, `hpsRaise`, `hpsBaseText`
   and `lid`. Keep sizes and baseline distance in points in memory.
   Convert half points at the XML boundary. Preserve explicit zero raise.
   Resolve missing values from the effective base style. Keep the language
   and reading overrides distinct from base formatting.
3. Add a dedicated serializer to the `runXml.ts` visitor. Emit one
   `w:ruby` containing `w:rubyPr`, `w:rt`, then `w:rubyBase`, with separate
   inner runs and space preservation. Reuse the existing escape, style and
   revision serializers. In `sourceRunXml.ts` and `blocksXml.ts`, account
   for the original outer run being split. A source fragment must have a
   single owner. Replacing or removing a guide must consume its old XML.
4. For multiple inner runs with distinct styles or unsupported children,
   retain the original subtree with a readable base projection and mark it
   as restricted for editing until the model can represent the differences.
   Handle missing rows and malformed values without losing sibling text.
   If a requested export cannot preserve the subtree, report the limitation
   explicitly. Test that a neighboring edit preserves the original subtree.

Acceptance requires exact base and reading strings, guide count, order,
language, alignment, styles and representable sizes after reimport.
Inspect XML for duplicate readings, stale guides after removal and leaked
plain text. Include escaped characters and leading and trailing spaces.

## 3. Measure, paginate and paint

Propagate `getRunRuby` into both fragment builders and through pagination
copies. Measure the two rows with the existing font resolution and shaping
paths. Retain a single group advance and the positioned glyphs of both rows
in the measured layout. Keep reading glyphs outside the logical text and
caret slot arrays. Invalidate cached geometry when only the reading changes.

- **Width** is the greater of the two advances. Use this width in
  `composer.ts` for minimum and maximum content width, line fitting and
  table AutoFit. Move the entire group to the next line when needed.
  For a group wider than an empty line, place it once and use the existing
  overflow policy. Confirm that pagination always advances.
- **Alignment** uses the spare width of each row. Center splits it equally.
  Left starts at zero and right starts at the full spare width.
  For `distributeLetter`, divide the spare width of the reading by the
  number of gaps between shaped clusters. Center a single cluster.
  For `distributeSpace`, divide by cluster count and use half a gap at
  each edge. Center a narrower base in both distribution modes.
  Preserve `rightVertical` and use WordCraft's right alignment in horizontal
  text. Verify vertical writing separately.
- **Height** uses the base baseline minus `raise` for the reading baseline.
  Reserve at least the larger of base ascent and reading ascent plus raise
  above the baseline. Include any reading descent below it. Feed these
  bounds into `paragraphLineHeight.ts` before pagination. Check automatic,
  at-least and exact spacing separately. Compare exact line clipping against
  the reference before changing the existing exact-height policy.
- **Canvas and interaction** use the same layout in `canvasParagraphPainter.ts`,
  `canvasSnapshotLines.ts`, `CanvasHitTestService.ts` and
  `CanvasSelectionGeometry.ts`. Paint the reading once. Highlight the full
  group, expose two caret edges and retain the actual base baseline for
  surrounding text. Test a click on the reading at 100% and 200% zoom.
- **PDF** uses the same placement rules with PDF font metrics and CJK font
  fallback. Update `drawFragment.ts` and `fragment/pdfTextChunks.ts` so
  ordinary text emission skips the already drawn group. Verify both rows
  visually and inspect extracted text for duplicates and missing glyphs.

Compare a plain paragraph with one containing a reading wider than its base,
as in the [WordCraft layout test](../../wordcraft/crates/layout/src/tests.rs#L16133).
Use deterministic fonts for numeric checks. Exercise a narrow cell, a line
at the bottom of a page, adjacent annotations and a repeated header. Check
the text on each page as well as the page count.

## 4. Add the command, then the Ribbon

Implement the core command and its tests before the UI wiring, following
[repository conventions](../AGENTS.md). Use one target resolver for command
state and execution. A new guide covers a nonempty selection of compatible
plain text in one paragraph. An existing guide is targeted by exact selection
or a caret touching it, preferring the guide on the right between two guides.
Reject mixed base formatting until it can be preserved. Reject selections
crossing fields, protected ranges or other inline objects.

Proposed `setPhoneticGuide` payload contains `ruby`, optional `align`,
`size` and `offset`. A null reading removes the annotation and restores
ordinary text with its base style. Preserve omitted settings on edit.
Use the WordCraft limit of 255 Unicode scalar values per row for new guides.
Show a validation error for excess input. Preserve longer imported content.
Validate finite numeric values and recognized alignments before committing.

Default to center, zero offset and half the effective base size rounded
down to a half point, with a minimum of 1 pt. Use the
[WordCraft conversion](../../wordcraft/crates/doc/src/para/inline_kinds.rs#L139)
`raise = offset + 0.8 × baseSize + 0.2 × size`. Preserve offset when editing
size. For a 12 pt base and a 6 pt reading, zero offset gives 10.8 pt raise.
Round only at export to 11 pt (22 half points). Verify that repeated saves
do not accumulate drift and that opening and confirming an unchanged guide
does not rewrite its original raise.

Wire the command through the registry, public types and essentials group.
Add Phonetic Guide to Home → Font using the toolbar presets. The localized
dialog shows the base, editable reading, alignment, size, offset and Remove
for an existing guide. Preserve the selection while it is open. Revalidate
the target when applying. Cancel and Escape restore focus without history
entries. A successful operation creates one undo step. Check keyboard access,
accessible names and the collapsed Ribbon.

## 5. Record evidence and extend coverage

| Delivery | Evidence to record |
| --- | --- |
| DOCX | Import and export fixtures, source preservation after adjacent edits and the exact limits of editable markup. |
| Layout | Width, baseline, line height, page and hit testing results, plus canvas and PDF samples. |
| Authoring | Apply, edit, remove, undo, redo and reopen from the default UI. Include protected and invalid selections. |
| Interoperability | Exchange the same fixture with WordCraft in both directions. Record versions, fonts and observed differences. Check Word separately when available. |

Update the OOXML row and its counts when the supported subset is demonstrated.
Update `scripts/ribbon-parity/features.json` for `home.phoneticGuide` using
separate exposure, semantics and persistence evidence. Regenerate the Ribbon
matrix with `npm run audit:ribbon:write` and check with `npm run audit:ribbon`.
Keep partial ratings where limitations remain. Run the relevant Vitest
projects and repository gates during implementation.

Follow the initial delivery with independent style spans within each row,
vertical writing and HTML clipboard interchange using `ruby`, `rb` and
`rt`. Retain fallback text for malformed HTML. The reference dialog takes
manual input, so automatic pronunciation generation is outside this plan.

## Implementation evidence (2026-12-28)

A DOCX generated by the Oasis serializer with base `漢字`, reading `かんじ`,
center alignment, 6 pt reading, 12 pt base, 11 pt raise and `ja-JP` was opened
by the locally installed `wordcraft-cli 0.22.0`. Its `inspect` output reported
all six values. WordCraft then saved the document and the Oasis importer read
back the same values. The local WordCraft checkout was `5fc9abb1f`; the exact
source revision used to build the installed binary was not independently verified.

The targeted Vitest coverage checks mixed runs, the source-backed export after
editing, preservation of multi-run readings, wrapping, UTF-16 offsets, atomic
deletion, partial replacement, rich clipboard data and PDF glyph emission.
The full core and jsdom UI projects passed before the final targeted additions.
The same fixture was rendered at 144 dpi by WordCraft and through the Oasis PDF
exporter. Both displayed the base and the reading; the glyph shapes differ with
the available font fallback. This is a visual sanity check, not a controlled
font-metrics comparison. A Chromium browser test now verifies creation and
editing through the Home ribbon, reopening the guide, and undo/redo with the
editor focused. Escape returns focus to the ribbon button under the shared
popover behavior. Word comparison, exact line-spacing comparison and vertical
ruby qualification remain open. These limits keep the matrix ratings partial.

HTML import also recognizes consecutive base/reading pairs in one `ruby`
element. Ambiguous structures fall back to their text instead of discarding
content. Reading distribution uses Unicode grapheme segmentation when the
runtime provides it; the PDF writer still emits characters individually, so
complex shaping is not yet equivalent to the canvas renderer.

For canvas stacked text, ruby readings now occupy a separate lane beside the
upright base, and each guide wraps as a unit. PDF export now uses the same
stacked geometry for `wordArtVert` text boxes, and rotates the content and
ruby in `vert` and `vert270` boxes. Font discovery includes nested boxes.
Targeted tests cover positioning, painting, glyph emission, rotation and space
for longer readings. A visual comparison against Word remains open.

Compatible multiple runs in the base and reading are retained on import and
DOCX export. Editing the reading preserves styles on unchanged text and gives
inserted text the style at the insertion point; removing the guide restores the
base runs. Unsupported run properties remain source-preserved and restricted.
Horizontal base text and readings use individual span fonts and colors for
measurement and canvas and PDF painting, with reading grapheme clusters kept
together. Stacked vertical text also carries the styles of both rows into the
shared canvas/PDF layout, including differing base font sizes. PDF font
discovery includes the span fonts. Underline and strike decorations are drawn
per span in horizontal and stacked text in canvas and PDF. Rich HTML copy and
paste retains compatible multi-run spans, including explicit formatting
overrides; bounded metadata is validated on import and unsupported properties
still prevent copying. Visual comparison with Word remains open; formatting
commands remain restricted where they would otherwise discard spans.
