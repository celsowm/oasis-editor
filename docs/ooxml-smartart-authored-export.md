# OX-022 authored SmartArt: native package slice

The authored object previously fell back to its U+FFFC text placeholder. In
addition, the old data serializer used non-schema `id`, `layout` and
`children` markup. The initial native export emitted the four DiagramML parts
(data, layout, style, colors), their story relationships and OPC content types,
with an inline DrawingML reference instead of placeholder text.

The logical model is represented by a document point, numeric point IDs,
parent-of connections with sibling order, DrawingML text bodies, and matching
layout/style/color IDs. Arbitrary editor IDs are mapped to numeric OOXML IDs;
malformed forests fail closed. The reader accepts actual point/connection lists
and retains the previous legacy in-memory fixture reader.

## Scope and evidence

- Package tests cover all eight existing layout families, dimensions, distinct
  diagrams, source-package collision avoidance, and byte-preserving re-export of
  imported native diagrams.
- Re-import uses the existing opaque source-backed diagram path. Later slices
  support explicit conversion of exactly recognized Oasis-authored diagrams.
- The generated layout, style and color definitions are initial schema-based
  definitions, not qualified Word gallery equivalents. In particular, complex
  hierarchical layout and connector behavior during Word recalculation, and
  visual parity, require additional work. The later cache slice below adds
  persisted geometry and presentation nodes.
- No Word desktop compatibility or visual rendering claim is made. Validate
  Word opening without repair, actual shape placement and node editing on a
  real installation before calling this feature fully qualified.

## Reproduce schema validation

Fetch the pinned official ECMA schemas via `npm run ooxml:schemas`.
Run `npx vitest run tests/vitest/__tests__/export/docxNativeSmartArtExport.test.ts`
to verify package contracts. To validate all exported diagram parts against the
official transitional XSD, export an authored document for each family and
validate the four standard DiagramML parts against
`test-results/ooxml/ecma/transitional/dml-diagram.xsd` (e.g. using lxml).

## Initial implementation plan

Build one deterministic shared layout scene for Canvas/PDF/cache generation,
then provide typed source-backed node editing with source-overlay audits.
Qualify organization chart, process, cycle and pyramid with generated fixtures
opened and edited in Word desktop.

## Visual preview slice

A shared deterministic geometry scene now feeds Canvas and PDF. Inline
measurement reserves the diagram dimensions; table fitting scales the authored
object without changing its aspect ratio. The scene includes hierarchical
connectors, process flow, circular arrangement, matrix/list and pyramid nodes.
The PDF uses vector paths and searchable labels; the Canvas paragraph painter
consumes the same scene. These are Oasis previews, not verified Word layouts.

The automated tests cover eight families, line/caret geometry, Canvas paragraph
dispatch and end-to-end PDF export. Imported source-backed diagrams remain
opaque, and direct node hit-testing/resize handles are not yet implemented.

## Ribbon authoring slice

The Insert ribbon now exposes a SmartArt gallery (eight localized families).
After insertion the object is selected; reopening the gallery exposes the
selected diagram's layout, node list, text editor, add-root/add-child,
promote/demote and node removal commands. Each change uses the existing
transactional command path. Node clicking and resize handles remain follow-ups.

The UI suite and production app build pass locally. A Playwright regression
is provided for the actual ribbon authoring workflow; the cloud executor's
Chromium binary was absent, and Playwright's browser download was unavailable,
so that browser regression still requires CI qualification.

## Source-preview and resize slice

The same preview scene now renders qualified imported inline SmartArt from its
owner-local OPC relationships. The initial preview required all four internal diagram parts to resolve,
with matching content types and known layout. Ambiguous, external,
malformed, or unsupported relationships retain the opaque placeholder; the
preview never rewrites the input package.

For a selected source diagram whose four parts and simple inline geometry
exactly match Oasis's generated format, the ribbon offers explicit conversion
to an editable authored run. The original source object is removed only
through the existing authorized opaque-deletion audit; the newly generated
replacement and dependency closure are separately audited. Ordinary preview
and export without conversion preserve original bytes. Foreign/Word-resaved
custom definitions remain read-only to avoid dropping formatting or caches.

The SmartArt object participates in inline hit testing, selects its replacement
character, and exposes the shared resize gesture handles plus width/height
fields. The model transaction invalidates cached paragraph geometry and tracks
node-only changes in the dirty fingerprint. The test suite validates source
preservation, conversion and edited export, selection without chart dispatch,
dimension changes, PDF labels, and the resize adapter. A production smoke
regression and extended OpenXML validator corpus now cover the actual feature.
Actual Word desktop execution and browser handle parity remain pending
qualification; direct inner-node clicking and unsupported imported layouts
are not yet covered.

## Inner-node selection and Word-source preservation

The shared scene now exposes polygon hit-testing in reverse paint order.
Clicking or navigating to a node selects it in the ribbon without changing
document content or undo history. Canvas outlines the selected node.

The source closure now follows the implicit Microsoft `dsp:dataModelExt`
drawing-cache relationship as well as the diagram's direct references.
Optional missing caches are warnings; existing cache parts participate in
exact preservation audits. Minimized diagrams with just data and layout and
Word's generic default layout category can be previewed, not converted.

As an independent smoke witness, the official Microsoft
[Word add-in SmartArt sample](https://github.com/OfficeDev/Office-Add-in-samples/tree/main/Samples/word-add-in-load-and-write-open-xml)
was decoded from Flat OPC to DOCX without changing its diagram XML.
Oasis imported and previewed it, emitted all three labels in searchable PDF,
and re-exported the two diagram parts byte-for-byte. This does not qualify
Oasis-produced files in desktop Word.

## Main-story native drawing cache and presentation graph

For authored SmartArt in the main Word story, export now writes the fifth
`word/diagrams/drawingN.xml` part, following Microsoft's
[Diagram Layout part](https://learn.microsoft.com/en-us/openspecs/office_standards/ms-odrawxml/ec96c9e0-757a-4f24-9725-c52d3c34e310)
and [extension schema](https://learn.microsoft.com/en-us/openspecs/office_standards/ms-odrawxml/e1b56dd5-305b-4b3b-a983-28df1d4ffc3f).
The cache's relationship belongs to the main story, and the data model
references it through `dsp:dataModelExt/@relId`, not a fifth graphic attribute.
Other stories retain the original four-part format pending qualification.

The logical forest remains editable; each cached node and connector has a
distinct presentation point linked to its logical node or parent/sibling
transition. Cached shapes consume the shared Canvas/PDF scene polygons and
connector polylines in EMUs, with matching fill/stroke, and retain the complete
node text in native DrawingML text bodies. Native wrapping and glyph placement
may differ from the Oasis preview. IDs and extent rounding are deterministic,
including arbitrary editor IDs, reordering, empty labels and fractional sizes.

Source-aware export audits the new fifth dependency, including when adding
the first diagram to a previously plain source document. Exact legacy four-part
or new five-part authored diagrams can be converted for editing. Any foreign
cache change prevents conversion; cached source graphs are retained conservatively
when deleting/replacing an object until an exclusive implicit-edge graph cut
is qualified. Cross-story relocation of a cached opaque diagram fails closed.

### Reproducible schema witness

Run the existing production corpus generator, then validate the standard
and Microsoft extension schemas independently. The latter requires Python
`lxml` and the official Microsoft schema page downloaded locally:

```sh
npm run ooxml:schemas
OOXML_VALIDATION_CORPUS=test-results/ooxml-validation/corpus npx vitest run tests/vitest/__tests__/ooxml/extendedValidationCorpus.test.ts
curl -fsSL 'https://learn.microsoft.com/en-us/openspecs/office_standards/ms-odrawxml/e1b56dd5-305b-4b3b-a983-28df1d4ffc3f' -o /tmp/ms-diagram-schema.html
python scripts/ooxml/validate-smartart-cache.py --schema-page /tmp/ms-diagram-schema.html test-results/ooxml-validation/corpus/extended/smartart-authored.docx
```

Local result: 40 diagram parts, including eight drawing caches and eight
extension elements, validated without diagnostics. The independent OpenXML SDK
corpus runs in CI. Desktop Word opening, cache consumption, subsequent native
node editing/recalculation, and foreign cache visual fidelity still require
separate qualification.

An additional independent LibreOffice Writer smoke check opened the eight-diagram
production corpus and generated four PDF pages containing all 32 labels. On the
first page, the cached organization chart and process rendered recognizable blue
shapes, white labels and connecting lines. A negative control with only the
drawing-cache parts, relationships and extensions removed retained the logical
text but did not paint the visible shapes on that page. This demonstrates a
reader consuming the persisted drawing, not Microsoft Word compatibility.

The geometry module is deliberately independent of browser font imports; the
DOCX import worker can recognize regenerated cache bytes without including the
Canvas/PDF font asset pipeline. Preview labels are attached separately.

## Source-backed visual cache projection

The Canvas and PDF readers now prefer a verified, owner-related persisted
`dsp:drawing` over a reconstructed logical preview. This read-only projection
keeps shape order, decorative presentation points, coordinates, default
rectangle/rounded-rectangle/ellipse/right-arrow geometry, numeric custom
paths (move/line/cubic/close), solid RGB and related-theme colors, linear-light
tint/shade, explicit outlines, native text boxes/insets, and simple uniform
paragraph text formatting. The projection supports root group scaling and
current document theme edits. Fonts and wrapping are metric-based previews,
not the Word shaping engine. Unknown layout identifiers can still render
a supported cache. Nested groups, non-default preset adjustments, rotated
or flipped shapes, gradients, non-neutral unsupported color transforms,
complex text/outline/effects and other unsupported geometry intentionally
fall back as a whole to the logical preview or opaque placeholder. No
foreign cache is converted to editable authored content implicitly.

### Independent Word-origin witness

The pinned LibreOffice regression document below identifies Microsoft Office
Word in its application metadata. It contains a process diagram with a pale
themed background arrow and three rounded rectangles, including native
`txXfrm` text frames. Before this slice the logical preview did not paint the
decorative arrow, exact position or colors. The new projector reproduced
all four shapes and three searchable labels; source-preserving DOCX export
retained all five diagram XML parts byte-for-byte.

```sh
curl -fsSL 'https://raw.githubusercontent.com/LibreOffice/core/57450afb768c085df0ba2344aa94b5f843060178/sw/qa/extras/ooxmlexport/data/smartart.docx' -o /tmp/word-smartart.docx
OASIS_WORD_SMARTART_FIXTURE=/tmp/word-smartart.docx OASIS_SMARTART_PDF_OUTPUT=/tmp/oasis-smartart.pdf npx vitest run tests/vitest/__tests__/export/nativeSmartArtExternalCorpus.test.ts
```

The independent LibreOffice and Oasis PDF renderings were inspected side by
side at 96 DPI. On the 816×1056 page both captured the arrow, boxes and
three labels; the blue-region bounds were (98,197)–(669,330) in LibreOffice
and (97,198)–(671,330) in Oasis, with the same principal node fill
`#4F81BD`. The background tint differed by one blue channel value
(`#D0D8E7` versus `#D0D8E8`). These are measurements of one specific
Word-origin witness, not universal desktop Word fidelity or native editing
qualification. An independent original synthetic package tests unknown
layouts, current theme overrides, scaling, unsupported-feature fallback,
Canvas and PDF text, and preservation without a third-party binary fixture.

## Bounded source-preserving text editing

The Insert gallery now exposes a separate text-only panel when a selected
imported main-story diagram has verified editable labels. The panel lists
eligible logical nodes; structural controls (layout, add/remove, promote,
resize) remain authored-only. Exact Oasis-authored sources may still opt into
explicit conversion before editing.

A transaction stages logical node IDs and replacement strings, not XML or
relationship IDs, against one uniquely identified original diagram occurrence.
Multiple eligible labels of that diagram can be changed before saving.
Only one simple existing DrawingML paragraph/run/text per logical node and its
single associated presentation shape are supported. The planner verifies the
`presOf` connection and `presAssocID`, matching logical/cached labels, an
unambiguous owner-local five-part package, unique incoming relationships for
both modified parts, and a supported read-only cache. Placeholder, complex,
shared, stale and protected cases fail closed. Text must be a single line of
valid XML characters (up to 4096 UTF-16 code units); formatting and geometry
are not recalculated. The original package and history snapshots stay
immutable, with preview data derived by the same planner for Canvas/PDF.
Editing another diagram before save/reopen and combining opaque mutation
intents are deliberately not yet supported.

The XML DOM determines the exact namespaced text element and source location.
An independently checked lexical splice replaces only its character data,
including escaped Unicode, without reserializing the source XML. The patched
parts are reparsed and every selected label is checked again. Source overlay
is audited unmodified first, then the final DOCX must match the exact derived
two-part patch and all unchanged dependencies. Tests cover CRLF and alternate
XML namespace prefixes, multi-node edits, escaping, invalid/conflicting/stale
intents, independent preview, dirty/undo snapshot behavior, and reimport.

The optional real Word-origin witness now also changes the first label to
`Nó & <A>`, confirms the edited Oasis PDF, and verifies that the only
differences in the five diagram parts are the exact escaped text replacements
in the data and persisted drawing. To independently open the edited DOCX:

```sh
OASIS_WORD_SMARTART_FIXTURE=/tmp/word-smartart.docx OASIS_SMARTART_EDITED_DOCX_OUTPUT=/tmp/edited-smartart.docx npx vitest run tests/vitest/__tests__/export/nativeSmartArtExternalCorpus.test.ts
soffice --headless --convert-to pdf --outdir /tmp /tmp/edited-smartart.docx
```

Local LibreOffice Writer rendered the changed label in the original rounded
rectangle, retaining all three shapes, original arrow and other labels. This
is source-backed text editing, not desktop Word recalculation qualification.
Direct pointer selection of an imported inner node and structural source edits
remain further work.

## Direct source-node selection and keyboard navigation

The imported label editor no longer requires choosing the node from the
drop-down first. Clicking a verified cached text shape selects its logical
node; the source panel opens on that label, while authored controls continue
to be unavailable. The selected source object has a read-only outer border
(no resize handles), and Canvas paints the selected shape's temporary amber
outline. Clicking empty space or a decorative/ineligible topmost shape clears
the inner selection rather than selecting a hidden node behind it. The
outline is editor-only and never included in the PDF or DOCX. Alt+Down enters
the keyboard node walk, arrow keys move through eligible nodes in visual
paint order, Escape clears inner selection, and moving to another selection
clears stale state. The toolbar inputs keep their normal keyboard behavior.

Hit testing works in the same local coordinates as the cache painter,
including table-fitted dimensions and visual zoom. The implementation follows
the non-zero fill rule, adaptively flattens numeric cubic paths (0.2 px flatness
with bounded subdivision), includes visible strokes, and visits shapes in
reverse paint order. Rounded corners, compound holes, decorative overlaps and
unverified labels deliberately do not behave like rectangular hit boxes.

Tests include a source diagram with a presentation shape moved away from its
unchanged logical layout, hit at 150% zoom and reduced object dimensions; the
real cached position wins. Selection is transient, isolated between editor
instances, and does not create an undo/dirty operation. The independent Word
fixture additionally exercises click geometry, keyboard selection and source
text editing. A production browser smoke now covers authored export, DOCX
reimport, direct child selection, text editing with no resize handles and
verification of the downloaded XML. The local executor could not download
the Chromium bundle, so this browser workflow remains a remote CI witness
rather than a claimed local browser result.

### Authored color palettes

The authored SmartArt gallery now exposes six accessible solid-color palettes
(blue/default, teal, green, purple, rust, and slate), with Portuguese and English
labels. A single transactional command changes the selected diagram without
altering its geometry, text, or neighboring objects. The blue default retains
the existing XML byte representation. Each other palette uses a stable Oasis
color-definition ID in the data document point, the corresponding explicit
sRGB colorsDef, and the same fill, stroke and text colors in the persisted
drawing cache, canvas and PDF. Undo/redo, document cloning and layout invalidation
preserve the chosen palette. Foreign source diagrams retain their original
formatting; explicit conversion still requires exact recognized data, layout,
style, colors and drawing cache bytes. These are Oasis palettes, not Word's
full theme-based SmartArt style gallery.

Qualification: the six palettes have text/background contrast ratios between
4.72:1 and 7.58:1. Tests compare actual Canvas and PDF drawing calls, native
DiagramML colors, drawing cache XML, parsed color IDs, clone/dirty/invalidation,
and one-step undo/redo. The schema corpus adds six colored diagrams; all 70
diagram parts and 14 extensions validate, and the 40 default-blue diagram XML
parts are byte-identical to the pre-palette corpus. Source recognition rejects
a color definition modified independently of its cached shapes.

### Contextual SmartArt Design ribbon

Selecting one editable authored SmartArt automatically activates the localized
SmartArt Design tab. It exposes separate contextual menus for node editing and
hierarchy, layout, color palette, and sizing; these reuse the same command bus
and controls as the Insert gallery. Selecting a qualified source-backed diagram
exposes only its text editor and, if exact conversion is eligible, the existing
explicit conversion action. Source structure, palette and size remain disabled
until successful conversion. Unselected, protected and read-only diagrams do
not expose editing tools. The contextual state command is non-mutating, the
general ribbon transition policy restores Home on deselection, and compact and
embedded ribbons retain contextual access. The node editor disables impossible
promote/demote actions. This is not a claim of full Word text-pane or gallery
parity; those remaining limits are reflected in the Ribbon crosswalk.

### Authored hierarchy and sibling order

Promote moves a node and its descendants to immediately after its parent in
the grandparent's children or root list. Demote appends the subtree under its
previous sibling, including a previous root. Move up/down swaps the selected
subtree with its adjacent sibling without changing text or parent. The outline
selector reflects the semantic root/child order and indentation rather than
the original Map order. Impossible operations are disabled and rejected as
no-ops; foreign diagrams do not acquire structural commands. A pure hierarchy
module validates the DFS forest and drives editor outline, shared Canvas/PDF
geometry and canonical cached DiagramML identifiers, so reorder persists through
native DOCX reimport. Tests include one-step undo/redo and selection preservation,
200 deterministic mixed operations, exact source preservation following reimport,
and the reordered native package's XSD parts. Word desktop regeneration remains
unqualified.

### Nested foreign drawing groups

The cached drawing projection now flattens supported recursive DSP group
shapes in native paint order, composing the parent and child coordinate frames
(including nonzero offsets and child offsets). Nested groups support
independent horizontal and vertical scaling, translation,
rotation about the group center and horizontal or vertical reflection. The
projection transforms path endpoints and Bézier controls. The label follows
the transformed frame and keeps its reading direction. Canvas and PDF rotate
the label and clip together. Hit testing reverses the label rotation.
Hidden groups, inherited paint and combinations that shear a label still
reject the complete scene. Group count, nesting depth, leaf count and
transformed coordinates are bounded. The
projected leaves retain presentation/logical IDs, explicit stroke/fill and
transformed text frames. The source edit contract at this slice remained flat:
group-containing caches were read-only until the grouped label slice below
qualified them. Exact authored conversion is still required independently.
DOCX roundtrip preserves all related source bytes.

Reproduction of the independently constructed, schema-native nested group
fixture (not a copied Word document):

```sh
OASIS_GROUPED_SMARTART_DOCX_OUTPUT=/tmp/grouped.docx \
OASIS_GROUPED_SMARTART_PDF_OUTPUT=/tmp/grouped-oasis.pdf \
  npx vitest run tests/vitest/__tests__/export/nativeSmartArtGroupedCache.test.ts
python scripts/ooxml/validate-smartart-cache.py \
  --schema-page /tmp/ms-diagram-schema.html /tmp/grouped.docx
soffice --headless --convert-to pdf --outdir /tmp /tmp/grouped.docx
```

The nested synthetic package passed MS-ODRAWXML/ECMA schema validation.
An independent LibreOffice Writer export rendered all four labels. Comparing
the four blue vector fill rectangles in its PDF with Oasis's PDF showed
less than 0.42 points difference in each bounding coordinate (same color).
One label wrapped differently in LibreOffice, so this is a geometry witness,
not a claim of text-layout or Word desktop parity. The complete validation
corpus contains 80 diagram parts including 16 caches and 16 extension elements.
The extended SDK corpus now explicitly includes the palette, reordered and
grouped fixtures, with its strict expected-file inventory and zero-diagnostic
requirement intact.

### Grouped source label editing

Validated recursive group caches now expose the same bounded plain-label edits
as flat caches, in depth-first paint order. The source planner walks `sp` leaves
inside nested `grpSp` containers only after `resolveSmartArtCachedScene`
accepts the complete group tree; it still requires one matching logical point,
presentation point and `presOf` relation per label, matching logical/cached
text, and unambiguous owner-local five-part storage. Edits splice only the
logical `dgm:t/a:t` and nested cached `dsp:txBody` text character data, leaving
group wrappers, frames, transforms, geometry, relationships and the other three
diagram parts byte-identical. Stale, hidden or otherwise unsupported group
caches remain read-only.

The grouped fixture edits labels in the double-nested group, the outer group
and at the top level in one staged transaction. Tests verify independent
preview scene and PDF before export, exact two-part XML replacements, immutable
original source parts, DOCX reimport with all labels preserved, and PDF text
after reimport. This remains an Oasis source-preserving edit contract, not a
Word desktop recalculation or visual-parity claim.
