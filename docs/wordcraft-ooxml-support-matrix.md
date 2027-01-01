# WordCraft and Oasis Editor OOXML support matrix

This comparison covers 308 WordCraft features across 16 areas of Word document handling. It includes DOCX package formats, WordprocessingML, DrawingML, Office Math and related Office extensions. Each row describes a feature or a group of related properties. Standalone spreadsheet, presentation and legacy binary formats are outside the scope.

**Source snapshot** — December 31, 2026. WordCraft [`d4c90251f`](https://github.com/storytold/wordcraft/blob/d4c90251fa5c8527aa1af6ac7669b636eee48914/docs/file-format-parity.md#docx-in-depth) delegates DOCX handling to [`craft-docx` at `c09cc99`](https://github.com/storytold/craft-libs/blob/c09cc994ba803972cbf7ae7f0c911035a6f43ce4/crates/docx/src/lib.rs). Oasis Editor was reviewed at `e544b975`.

WordCraft's linked parity document was last updated December 15, 2026. This
review uses the December 31 source tree; its only later table-layout change in
the inspected range was the December 28 legacy-column continuation fix.

## Reading the matrix

- **Yes** means the principal behavior described in the row has a functional implementation in Oasis.
- **Partial** means a subset works. The status column identifies the boundary.
- **Preserve only** means that source-backed export can retain the original markup or package part. This depends on the source and the edit.
- **No** means the reviewed Oasis paths lack the feature.
- **Unverified** means the available code and tests were insufficient to determine support.

The WordCraft column includes features it reads, writes, preserves or recognizes as placeholders. A positive Oasis entry describes the listed behavior only. It does not establish identical rendering, complete round-trip fidelity or coverage of every ECMA-376 element. Counts are feature groups, not a compatibility score.

## Coverage by area

| Area | Yes | Partial | Preserve only | No | Unverified | Total |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Package, formats and relationships](#package-formats-and-relationships) | 13 | 0 | 0 | 1 | 0 | 14 |
| [Document metadata, settings and protection](#document-metadata-settings-and-protection) | 26 | 0 | 1 | 0 | 0 | 27 |
| [Document structure and alternative content](#document-structure-and-alternative-content) | 11 | 0 | 0 | 0 | 0 | 11 |
| [Sections, pagination and page layout](#sections-pagination-and-page-layout) | 22 | 1 | 0 | 0 | 0 | 23 |
| [Paragraph formatting and text flow](#paragraph-formatting-and-text-flow) | 25 | 0 | 0 | 0 | 0 | 25 |
| [Run content and typography](#run-content-and-typography) | 25 | 0 | 0 | 0 | 0 | 25 |
| [Styles, fonts and themes](#styles-fonts-and-themes) | 14 | 0 | 0 | 0 | 0 | 14 |
| [Numbering and lists](#numbering-and-lists) | 11 | 0 | 0 | 0 | 0 | 11 |
| [Tables and cell layout](#tables-and-cell-layout) | 25 | 0 | 0 | 0 | 0 | 25 |
| [Notes, comments and revisions](#notes-comments-and-revisions) | 19 | 0 | 0 | 0 | 0 | 19 |
| [Links, fields and references](#links-fields-and-references) | 31 | 0 | 0 | 0 | 0 | 31 |
| [Content controls, custom XML and building blocks](#content-controls-custom-xml-and-building-blocks) | 15 | 0 | 0 | 0 | 0 | 15 |
| [Pictures, shapes and drawing placement](#pictures-shapes-and-drawing-placement) | 27 | 0 | 1 | 0 | 0 | 28 |
| [VML, ink and embedded objects](#vml-ink-and-embedded-objects) | 5 | 0 | 4 | 0 | 0 | 9 |
| [Charts and SmartArt](#charts-and-smartart) | 17 | 0 | 0 | 0 | 0 | 17 |
| [Office Math](#office-math) | 14 | 0 | 0 | 0 | 0 | 14 |
| **Total** | 301 | 1 | 5 | 1 | 0 | **308** |

## Package, formats and relationships

| Feature | WordCraft coverage | Oasis support | Status in Oasis |
| --- | --- | --- | --- |
| Transitional DOCX | Main story, related parts and ZIP package | Yes | Reads and writes editable documents through the DOCX importer and exporter. |
| Strict OOXML | Strict namespace mapping on read | Yes | Maps common Strict namespaces, graphic data URIs and relationship types during import. Export uses Transitional namespaces. |
| Macro-enabled documents and templates | DOCM, DOTM and DOTX package flavors | Yes | Detects DOCM, DOTM, DOTX and DOCX flavors from the main-part content type, preserves the source flavor and package parts through source-backed export, and honors an explicit document package flavor (including Blob MIME type) on canonical export. |
| VBA projects and macro signatures | Retains existing macro payloads without running them | Yes | Inventories VBA project parts, VBA signature parts and document digital-signature parts from content types, paths and relationships, preserves their bytes and relationships without executing or cryptographically validating them, and keeps macro-enabled flavors intact after edits. |
| Flat OPC | Single XML package with embedded parts | Yes | Imports and exports Flat OPC XML packages with XML and binary parts, rejects DTD/entity declarations, missing names, unsafe or duplicate paths and oversized packages, and round-trips source-preserved documents through Flat OPC. |
| Password-to-open documents | Encrypted package detection, password input and encrypted output | No | No encrypted DOCX import or export path was found. Editing restrictions have a separate model. |
| Content types | [Content_Types].xml, `ct:Default` and `ct:Override` | Yes | Reads extension defaults and part overrides and assembles content types on export. |
| Main part discovery | Root officeDocument relationship | Yes | The source-backed importer resolves the actual main part and prepares conventional paths for the parser. |
| Part relationships | .rels, `r:id`, relative and absolute package targets | Yes | Resolves internal relationships and maintains the package graph during source-backed export. |
| External relationships | External link and image targets | Yes | Models hyperlinks, linked images and attached-template targets without fetching external resources, emits external relationships on export and preserves unknown external relationships through source-backed export. |
| Unknown parts and relationships | Keeps unmodeled package parts across saves | Yes | Source-backed export retains unmodeled parts, content types and relationships, merges modeled relationship updates and keeps opaque payload bytes untouched across edits. Fresh exports intentionally rebuild modeled content. |
| Markup compatibility | `mc:AlternateContent`, `mc:Choice` and `mc:Fallback` | Yes | Evaluates the first supported `mc:Choice` using complete `Requires` namespace lists, falls back to `mc:Fallback` when none match, and preserves original alternative markup through source-backed export. |
| Compatibility directives | `mc:Ignorable` and `mc:ProcessContent` | Yes | Applies inherited `mc:Ignorable` filtering and `mc:ProcessContent` unwrapping during semantic import and preserves `mc:Ignorable`, `mc:ProcessContent`, `mc:PreserveElements` and `mc:PreserveAttributes` through source-backed export. |
| Malformed packages | Bounded input, missing parts and malformed XML | Yes | Rejects missing main XML, DTD/entity input, unsafe part paths and packages exceeding entry, per-part or total uncompressed byte limits; applies the same bounded-resource checks to ZIP and Flat OPC packages. |

[WordCraft codec](https://github.com/storytold/craft-libs/blob/c09cc994ba803972cbf7ae7f0c911035a6f43ce4/crates/docx/src/read.rs) · [strictNamespaces.ts](../src/import/docx/opc/strictNamespaces.ts) · [sourcePackage.ts](../src/import/docx/opc/sourcePackage.ts) · [sourcePackagePatcher.ts](../src/export/docx/opc/sourcePackagePatcher.ts)

## Document metadata, settings and protection

| Feature | WordCraft coverage | Oasis support | Status in Oasis |
| --- | --- | --- | --- |
| Core properties | docProps/core.xml, authorship, title and timestamps | Yes | Reads and writes core properties and timestamps. Field evaluation can use imported snapshots. |
| Extended application properties | docProps/app.xml and application statistics | Yes | New and source-backed DOCX exports identify Oasis Editor and recompute body word and paragraph counts, including table cells and numbered labels. Source-backed export follows the package relationship, retains template and other metadata, removes stale statistics and strips Company and Manager when personal information removal is enabled. |
| Custom properties | docProps/custom.xml and typed property values | Yes | Reads and writes text, boolean, integer and floating-point custom property values, retains non-text value types through canonical export, preserves original parts on source-backed export and resolves bounded DOCPROPERTY queries. |
| Document variables | `w:docVars` and `w:docVar` retained with settings | Yes | Imports and exports document variables and supports variable fields. |
| Attached templates | `w:attachedTemplate` and `w:linkStyles` | Yes | Reads and writes the attached template target through the settings external relationship and round-trips `w:linkStyles`. Source-backed export merges unrelated settings, updates or removes the template relationship with the preference, and does not resurrect disabled values. No template synchronization workflow is provided. |
| Document view and zoom | `w:zoom` and saved view preferences | Yes | Imports and exports `w:zoom` percentages and `fullPage`/`bestFit`/`textFit` fit modes. Editor zoom clamps out-of-range source percentages while preserving the original value for round-trip; fit modes drive viewport-aware page-width and whole-page zoom and manual zoom changes clear the saved fit mode. |
| Proofing and revision metadata | `w:proofState`, `w:rsids`, `w:rsidRoot` and `w14:docId` | Yes | Parses spelling/grammar proof states, the root and member revision save identifiers, and the Word 2010 document identifier into document settings, writes them back through canonical DOCX export, and round-trips through import/export; source-backed export retains the original settings. The editor does not allocate fresh revision identifiers for every edit. |
| Regional settings | `w:decimalSymbol` and `w:listSeparator` | Yes | Reads and exports both symbols. Single-character values configure formula-field parsing, argument separators, numeric comparisons, numeric-picture decimals and table-formula input/output; other locale-specific formatting keeps the editor defaults. |
| Character spacing control | `w:characterSpacingControl` | Yes | Parses `w:characterSpacingControl/@w:val` from settings.xml into document settings, writes it back through canonical DOCX export, and round-trips through import/export. |
| Document privacy settings | `w:removePersonalInformation` and `w:removeDateAndTime` | Yes | Reads and exports both settings. On save, personal-information mode redacts comment and revision authors to `Author`, comment initials to `A`, people identities and core creator metadata; date mode removes annotation dates while keeping the open model intact. Source-backed export applies redaction and preserves unrelated settings. |
| Spelling and grammar visibility | `w:hideSpellingErrors` and `w:hideGrammaticalErrors` | Yes | Imports and exports both settings; Review controls independently toggle page annotations while retaining review results. |
| Even and odd headers | `w:evenAndOddHeaders` | Yes | Imports and exports separate page variants and selects them by page parity. |
| Background display flag | `w:displayBackgroundShape` | Yes | Parses `w:displayBackgroundShape` from settings.xml into document settings, writes it back through canonical DOCX export, and round-trips through import/export; source-backed export retains the original settings. |
| Compatibility mode | `w:compat` and `w:compatSetting` | Yes | Reads and exports the compatibility mode and related compatibility switches, applies mode 15 justified space shrinking and automatic-page-break paragraph spacing, and preserves unmodeled compat settings through source export. |
| Default tab interval | `w:defaultTabStop` | Yes | Uses the stored interval for text composition and re-emits it on save. |
| Automatic hyphenation | `w:autoHyphenation`, `w:hyphenationZone`, `w:doNotHyphenateCaps` and `w:consecutiveHyphenLimit` | Yes | Imports, exports and applies all four settings in layout with bundled hyphenation dictionaries, zone thresholds, all-caps suppression, consecutive-line limits and paragraph-level suppression. |
| Table line-height adjustment | `w:adjustLineHeightInTable` | Yes | Applies the compatibility switch to line-grid snapping in table cells, including new paragraphs. Preserves the setting on export. |
| Contextual spacing in tables | `w:allowSpaceOfSameStyleInTable` | Yes | Pagination and painting now agree on whether same-style paragraphs retain their gap. |
| HTML paragraph spacing compatibility | `w:doNotUseHTMLParagraphAutoSpacing` | Yes | Reads and exports the compatibility switch. When enabled, adjacent body and table-cell paragraphs add space-after and space-before instead of collapsing to the larger value; contextual spacing still collapses. |
| Justification on soft line breaks | `w:doNotExpandShiftReturn` | Yes | Reads and exports the compatibility switch. It controls whether justified lines ending in Shift+Enter expand to the available width. |
| Drawing grid | `w:drawingGridHorizontalSpacing` and `w:drawingGridVerticalSpacing` | Yes | Parses both twip spacing values into document settings as points, writes them back through canonical DOCX export, and round-trips through import/export; source-backed export retains the original settings. |
| Revision tracking preferences | `w:trackRevisions` and `w:doNotTrackMoves` | Yes | Initializes and saves `w:trackRevisions`/`w:doNotTrackMoves`, and creates paired `moveFrom`/`moveTo` tracked move revisions for paragraph moves unless move tracking is disabled. |
| Editing restrictions | `w:documentProtection` with read-only and comments modes | Yes | Enforces read-only, comments, forms and tracked-changes protection in the command/transaction layer: body edits are blocked for read-only/comments, forms edits stay inside the content-control layer, and tracked-changes protection forces revision tracking on and cannot be disabled. |
| Formatting restrictions | `w:locked`, formatting enforcement and permitted styles | Yes | Imports and exports `w:style/w:locked` and `w:documentProtection/@w:formatting`; when formatting restriction is enforced, direct paragraph/run formatting and application of locked paragraph or character styles are rejected while unlocked styles remain available. |
| Protection passwords | Hash, salt, algorithm and spin-count attributes | Yes | Parses `w:documentProtection/@w:hash`, `@w:salt`, `@w:spinCount` and `@w:cryptAlgorithmSid` (plus `@w:cryptProviderType`) into modeled document settings, writes them back through canonical DOCX export, and retains the original protection XML through source-backed export. No password verification workflow is provided. |
| Permission ranges | `w:permStart`, `w:permEnd`, `w:ed` and `w:edGrp` | Yes | Imports paragraph- and run-level permission markers into a document-level range registry, writes them back through canonical and source-backed export, keeps anchors aligned across edits, and honors `everyone` or case-insensitive named-editor exceptions while read-only or comments-only protection is enforced. Edits outside the matching ranges are rejected; open ranges extend to the end of their story. |
| Form-only sections | `w:formProt` | Yes | Imports `w:formProt` as the section's form-protected flag, writes it back through canonical export, and retains the original setting through source-backed export. Section-specific form enforcement is unverified. |

[WordCraft codec](https://github.com/storytold/craft-libs/blob/c09cc994ba803972cbf7ae7f0c911035a6f43ce4/crates/docx/src/read/meta.rs) · [settings.ts](../src/import/docx/settings.ts) · [documentProperties.ts](../src/ooxml/opc/documentProperties.ts) · [applicationProperties.ts](../src/ooxml/opc/applicationProperties.ts)

## Document structure and alternative content

| Feature | WordCraft coverage | Oasis support | Status in Oasis |
| --- | --- | --- | --- |
| Main story | `w:document`, `w:body`, `w:p` and `w:r` | Yes | Models ordered paragraphs, runs and tables and writes them back to DOCX. |
| Block and inline custom XML | `w:customXml` and `w:customXmlPr` | Yes | Unwraps block and inline wrappers for editing, models `w:uri`, `w:element`, placeholder and attribute properties, unknown attributes and nested wrappers, re-wraps edited content in schema order and retains custom-XML package stores and relationships through source-backed export. |
| Smart tags | `w:smartTag` with child content unwrapped | Yes | Imports nested tags in block and inline content while keeping the surrounding field scope. Regenerated content can omit the tag metadata. |
| Nested stories | Table cells, text boxes, notes, comments, headers and footers | Yes | Uses recursive block parsing for tables, text boxes, notes, comments, headers and footers, including nested tables and images, and exports the resulting stories with their local relationships. |
| Alternative format chunks | `w:altChunk` and local aFChunk parts with a 256-chunk limit | Yes | Resolves up to 256 local `aFChunk` parts into editable blocks, skips external and missing targets, and keeps unchanged anchored chunks or writes expanded blocks through source-backed export. |
| HTML and XHTML chunks | HTML, HTM and XHTML | Yes | Imports HTML, HTM and XHTML chunks in browser and worker contexts, applies inline and stylesheet Word CSS including `mso-*` mappings, resolves local package stylesheets and images, preserves MHTML assets, and does not fetch external URLs. |
| Plain-text chunks | Plain text through the format reader | Yes | Creates paragraphs at line breaks; recognizes UTF-8 and UTF-16 byte-order marks, BOM-less UTF-16 null-byte patterns and declared charsets, validates UTF-8 fatally and falls back to Windows-1252 for undeclared legacy bytes. |
| RTF chunks | Rich text and paragraph formatting | Yes | Reads code pages, Unicode, text styles and paragraph formatting, and imports embedded `\pict` pictures and OLE object preview pictures as editable image runs with dimensions. |
| MHTML chunks | MHT and MIME multipart HTML | Yes | Decodes MIME archives including nested multipart/related and multipart/alternative structures, quoted-printable and base64 HTML, and images resolved by Content-ID, Content-Location, URL base or filename. |
| Nested DOCX chunks | Recursive package import with a four-level limit | Yes | Imports body blocks, styles, numbering, images, text boxes, footnotes, endnotes and comments recursively with a five-level limit, remapping note and comment ids, and flattens nested section breaks into the containing section like WordCraft. |
| Chunk style matching | `w:altChunkPr` and `w:matchSrc` for nested DOCX styles | Yes | An enabled matchSrc isolates nested styles. Otherwise, matching parent styles take precedence by ID or name, with the same style type. |

[WordCraft codec](https://github.com/storytold/craft-libs/blob/c09cc994ba803972cbf7ae7f0c911035a6f43ce4/crates/docx/src/read/chunk.rs) · [alternativeChunk.ts](../src/import/docx/alternativeChunk.ts) · [docxImport.alternativeChunk.test.ts](../tests/vitest/__tests__/import/docxImport.alternativeChunk.test.ts)

## Sections, pagination and page layout

| Feature | WordCraft coverage | Oasis support | Status in Oasis |
| --- | --- | --- | --- |
| Section boundaries | `w:sectPr` in paragraph properties and at body end | Yes | Recognizes intervening and final sections and serializes their properties. |
| Section break types | Continuous, next page, odd page, even page and next column | Yes | Models all section break types, paginates parity filler pages, next-column placement and continuous sections, and matches pinned WordCraft section-placement baselines. |
| Paragraph identity metadata | `w14:paraId` and `w14:textId` | Yes | Retains imported `w14:paraId`/`w14:textId` for preservation and anchoring, fills missing identity attributes deterministically, and generates stable distinct Word IDs for new paragraphs on canonical and source-backed export while editor node IDs stay independent. |
| Page dimensions | `w:pgSz`, orientation and custom paper dimensions | Yes | Reads dimensions, normalizes orientation and uses page geometry for layout and export. |
| Page margins and gutter | `w:pgMar`, header and footer distances, gutter | Yes | Maps page geometry into the layout and preserves dimensions on save. |
| Mirrored margins | `w:mirrorMargins` | Yes | Applies alternating page margins and retains the setting. |
| Top gutter | `w:gutterAtTop` | Yes | Moves the binding allowance to the top of each page, including mirrored pages. Export retains the original section margins and the setting. |
| Paper source | `w:paperSrc` | Yes | Imports `w:paperSrc/@w:val` as the section's paper tray, writes it back through canonical export, and retains the original setting through source-backed export. No print-tray workflow is provided. |
| Page borders | `w:pgBorders` and edge properties | Yes | Imports, exports, and renders per-edge page borders with style, width, color, spacing, display modes, page/text offsets, front/back layering, double lines, and preserved artistic border source values. |
| Vertical page alignment | `w:vAlign` with top, center, bottom and both | Yes | Reads and writes all four values and adjusts body placement in section pagination. |
| Section text direction | `w:textDirection` in `w:sectPr` | Partial | Page Setup and `setSectionTextDirection` control horizontal, top-to-bottom (`tbRl`) and bottom-to-top (`btLr`) body flow. DOCX, pagination, canvas, selection and PDF share the rotated body geometry. Headers and footers remain horizontal. `tbRlV` uses the clockwise layout. `tbLrV` round-trips without left-to-right vertical stacking. Drawings rotate with the body. |
| Section bidi | `w:bidi` and right-to-left section layout | Yes | Reads, writes and applies the section flag to newspaper-column order so the first reading-order column sits at the right edge for equal and unequal column widths across layout, canvas and PDF. |
| Columns | `w:cols` and `w:col`, spacing, widths and separators | Yes | Lays out equal and explicit-width newspaper columns with separators, balances trailing columns, flows hard column breaks in-page and honors section column transitions. |
| Page numbering | `w:pgNumType`, start, format and chapter attributes | Yes | Resolves section starts, formats and numbered heading prefixes for PAGE, PAGEREF and TOC entries, including continuous-section restarts applied from the first full page after the shared page, matching WordCraft. |
| Line numbering | `w:lnNumType`, countBy, distance, start and restart | Yes | Imports and exports `w:lnNumType`, treats an omitted or zero `countBy` as numbering off, applies `countBy`, `start`, `distance`, `restart` (`newPage`, `newSection`, `continuous`) and `w:suppressLineNumbers`, and paints labels consistently in canvas and PDF. |
| Suppress line numbers | `w:suppressLineNumbers` | Yes | Imports and writes the paragraph flag and uses it in line numbering. |
| Document grid | `w:docGrid`, type, linePitch and charSpace | Yes | Preserves explicit grids and applies line pitch and character cells. LinesAndChars snaps East Asian text and snapToChars also snaps Latin glyphs. Paragraph and run opt-outs affect placement. |
| Grid snapping | `w:snapToGrid` on paragraphs, runs and styles | Yes | Applies paragraph and run/character-style `snapToGrid` flags to line-height snapping and character-grid advances through the style cascade, while paragraphs and runs that opt out remain unsnapped. |
| First-page variants | `w:titlePg`, `w:headerReference` and `w:footerReference` | Yes | Resolves the first-page story separately from subsequent pages. |
| Header and footer stories | Default, first and even page stories | Yes | Reads and writes the stories and their local relationships, including image references. |
| Header and footer inheritance | Linked stories and shared relationship targets | Yes | Inherits previous-section default, first and even headers/footers when later sections omit references, preserves source paths through source-backed export and projects inherited stories across pages. |
| Page backgrounds | `w:background`, `v:background` and `v:fill` | Yes | Imports, models, exports and renders page colors plus VML `v:background`/`v:fill` picture and texture fills with stretch or tile modes and titles, embeds the image asset and relationship, draws it on canvas and PDF, and provides a design command to set or clear picture fills. |
| Watermarks | VML text and image watermarks in header stories | Yes | Imports and exports VML text and image watermarks in header stories, models rotation, opacity, color and scale, and renders them consistently in canvas and PDF. |

[WordCraft codec](https://github.com/storytold/craft-libs/blob/c09cc994ba803972cbf7ae7f0c911035a6f43ce4/crates/docx/src/write/story/section.rs) · [sectionProperties.ts](../src/import/docx/sectionProperties.ts) · [sectionPagination.ts](../src/layoutProjection/sectionPagination.ts)

## Paragraph formatting and text flow

| Feature | WordCraft coverage | Oasis support | Status in Oasis |
| --- | --- | --- | --- |
| Alignment | `w:jc` and logical start/end alignment | Yes | Resolves start and end using paragraph direction. Distribute and thaiDistribute expand gaps between graphemes, including on the last line. Both use the same distribution rule. |
| Indentation | `w:ind`, left, right, firstLine and hanging | Yes | Parses and exports common twip-based indentation including hanging list indents. |
| Character-unit indents | `w:firstLineChars`, `w:hangingChars`, `w:leftChars` and `w:rightChars` | Yes | Reads and exports all four values. Layout uses hundredths of the paragraph style’s font size and applies hanging-indent precedence. |
| Mirrored indents | `w:mirrorIndents` | Yes | Imports and exports the flag and swaps left/right (and character-unit) indents on even pages consistently across paragraph layout, list labels, borders, shading, canvas snapshots and PDF rendering. |
| Paragraph spacing | `w:spacing` before and after | Yes | Applies explicit spacing and separates automatic page breaks from manual breaks in modern compatibility mode. |
| Automatic spacing | `w:beforeAutospacing` and `w:afterAutospacing` | Yes | Imports and exports both flags, resolves automatic margins to Word’s 14 pt spacing in layout, collapses adjacent margins with explicit spacing, suppresses automatic space before the first document paragraph and collapses automatic cell margins. |
| Contextual spacing | `w:contextualSpacing` | Yes | Collapses same-style gaps in layout, canvas and PDF using the effective paragraph spacing. |
| Line spacing | `w:line`, `w:lineRule`, exact, atLeast and auto | Yes | Implements fixed, minimum and proportional line heights. |
| Keep with next | `w:keepNext` | Yes | Measures linked paragraphs and a following table together when they fit. Oversized chains flow across pages. A long table can start with its first row group. |
| Keep lines together | `w:keepLines` | Yes | Keeps fitting body and table-cell paragraphs together, defers eligible rows, and splits only when a paragraph is taller than the available page or cell area. |
| Widow and orphan control | `w:widowControl` | Yes | Adjusts paragraph splits in body text and table cells, with a fallback for constrained pages. |
| Explicit page breaks | `w:pageBreakBefore` and `w:br` with type page | Yes | Honors paragraph and table page-break-before flags and run-level page breaks, paginates before the following block, and re-emits explicit page breaks on export. |
| Column and line breaks | `w:br`, `w:cr` and column breaks | Yes | Handles visible line breaks and column flow. Soft layout markers are separate from manual breaks. |
| Paragraph tabs | `w:tabs`, `w:tab`, alignment, clear and leaders | Yes | Resolves explicit and default stops, including decimal and bar stops, with shared leader geometry. |
| Positional tabs | `w:ptab`, alignment, relativeTo and leader | Yes | Imports, lays out and exports tabs relative to margins or paragraph indents. |
| Paragraph borders | `w:pBdr`, edges, between and bar | Yes | Imports and exports all edge, between and bar borders, reserves border spacing in pagination, paints matching shared between borders across adjacent paragraphs, and renders edges in canvas and PDF. |
| Paragraph shading | `w:shd`, fill and theme values | Yes | Imports and exports clear fills and pattern foregrounds (percentage stipples, horizontal, vertical and diagonal stripes and crosshatch), resolves theme fill and foreground tint/shade transforms, and paints matching pattern geometry on canvas and PDF. |
| Outline levels | `w:outlineLvl`, `w:pStyle` and heading styles | Yes | Uses outline levels and heading styles for navigation and eligible TOC entries. |
| Drop caps | `w:framePr` with dropCap and lines | Yes | Imports and exports drop and margin drop caps with lines and font styling, reserves exclusion geometry for wrapped body lines and paints caps in canvas and PDF. |
| Positioned paragraph frames | `w:framePr` without dropCap | Yes | Preserves the XML and positions body paragraphs relative to the page, margins or text. Consecutive paragraphs with matching frame XML share a frame. Canvas, selection and PDF use the projected coordinates. Exact heights clip content. Wrapping uses rectangular bounds, with separate top-and-bottom and no-wrap modes. |
| Paragraph text alignment | `w:textAlignment` | Yes | Imports and exports all values and applies baseline offsets for top, center and bottom alignment consistently in canvas and PDF layout. |
| Bidirectional paragraphs | `w:bidi`, `w:dir` and `w:bdo` | Yes | Imports and exports `w:bidi` paragraph direction plus `w:dir`/`w:bdo` directional override wrappers, applies run direction metadata, bidi-aware alignment and start/end indents, right-to-left section columns, and bidi-aware caret movement and navigation. |
| East Asian line breaking | `w:kinsoku`, `w:overflowPunct`, `w:topLinePunct` and `w:wordWrap` | Yes | Imports, exports, and applies `w:kinsoku` full no-start/no-end lists, `w:wordWrap`, hanging closing punctuation for `w:overflowPunct`, and half-advance leading punctuation compression for `w:topLinePunct`. |
| Automatic script spacing | `w:autoSpaceDE`, `w:autoSpaceDN` and `w:adjustRightInd` | Yes | Adds gaps at East Asian boundaries with Latin letters and digits independently, including across runs. Uses face metrics when available and removes the gap at a line break. Right-indent adjustment fits whole grid cells. |
| Suppress automatic hyphenation | `w:suppressAutoHyphens` | Yes | Imports, authors and exports the paragraph opt-out and disables document automatic hyphenation for that paragraph in text composition while preserving the flag through round-trip. |

[WordCraft codec](https://github.com/storytold/craft-libs/blob/c09cc994ba803972cbf7ae7f0c911035a6f43ce4/crates/docx/src/read/props.rs) · [paragraphStyle.ts](../src/import/docx/paragraphStyle.ts) · [layoutProjection.test.ts](../tests/vitest/__tests__/ui/layoutProjection.test.ts)

## Run content and typography

| Feature | WordCraft coverage | Oasis support | Status in Oasis |
| --- | --- | --- | --- |
| Text and whitespace | `w:t` and `xml:space` | Yes | Preserves text and significant whitespace in normal runs. |
| Tabs and special characters | `w:tab`, `w:noBreakHyphen` and `w:softHyphen` | Yes | Maps special characters into the text model and serializes their Word forms. |
| Symbol fonts | `w:sym`, font and character code | Yes | Retains `w:sym` metadata and round-trips it, and deterministically maps Symbol, Wingdings, Wingdings 2/3 and Webdings PUA/bare codes to Unicode equivalents for layout, canvas and PDF rendering without requiring the proprietary fonts. |
| Character styles | `w:rStyle` and named character properties | Yes | Resolves named run styles with paragraph inheritance and direct overrides. |
| Font selection | `w:rFonts`, ascii, hAnsi, eastAsia, cs and theme slots | Yes | Resolves explicit and themed ascii, hAnsi, eastAsia and cs font slots independently, selects the font per character script in layout, canvas and PDF, and exports script-specific font attributes. |
| Font size | `w:sz` and `w:szCs` | Yes | Imports, exports and applies independent Latin and complex-script half-point sizes, including script-aware measurement, canvas painting and PDF output. |
| Bold and italic | `w:b`, `w:i`, `w:bCs` and `w:iCs` | Yes | Imports and exports separate Latin and complex-script bold/italic toggles and applies complex-script overrides per character in layout, canvas and PDF while keeping existing editing commands. |
| Underline | `w:u`, style and color | Yes | Reads and writes common underline styles and colors and paints text decorations. |
| Strikethrough | `w:strike` and `w:dstrike` | Yes | Models single and double strike decorations. |
| Capitalization | `w:caps` and `w:smallCaps` | Yes | Handles display capitalization while retaining the source text. |
| Highlight and color | `w:highlight`, `w:color`, tint and shade | Yes | Imports and exports highlight and RGB colors, resolves theme colors with scheme mapping, tint and shade, and renders concrete colors consistently in canvas and PDF. |
| Run shading and borders | `w:shd` and `w:bdr` | Yes | Imports, exports and paints run shading fills and pattern foregrounds with theme transforms, and renders run border boxes with width, style and color consistently on canvas and PDF. |
| Superscript and subscript | `w:vertAlign` | Yes | Supports baseline, superscript and subscript formatting. |
| Baseline shift | `w:position` | Yes | Models half-point position values, includes shifted runs in line-height measurement and applies baseline offsets consistently in canvas and PDF. |
| Kerning and spacing | `w:kern` and `w:spacing` | Yes | Models kerning thresholds and character spacing, applies threshold-aware metrics and paints spacing in canvas and PDF. |
| Character scale | `w:w` | Yes | Models percentage horizontal scaling, applies it to text measurement and rendering in canvas and PDF, and bounds extreme values safely. |
| Hidden text | `w:vanish` and `w:webHidden` | Yes | Keeps distinct vanish, webHidden and specVanish flags: canvas and PDF hide vanish/specVanish, PDF keeps webHidden visible, HTML web output hides all three, and a presentation-only `showHiddenText` state displays hidden text on canvas. |
| Proofing exclusion | `w:noProof` | Yes | Imports, authors and exports the flag; proofing snapshots, request construction, language resolution and review operations skip marked text while retaining text offsets and explicit false overrides. |
| Language metadata | `w:lang`, eastAsia and bidi | Yes | Imports and exports all three language tags, resolves inherited run language for proofing, hyphenation, tab measurement and numbering locale, and retains per-script tags through source-backed edits. |
| Right-to-left runs | `w:rtl` and complex-script properties | Yes | Preserves `w:rtl` and complex-script properties, applies complex-script fonts/sizes/bold/italic per character, resolves bidi levels with mixed RTL/Latin/number visual reordering and bracket mirroring, shapes Arabic contextual joining forms (`isol`/`init`/`medi`/`fina` and required ligatures) through OpenType GSUB for embedded-font/PDF runs, and supports RTL alignment, indents, columns and caret navigation. |
| Legacy text effects | `w:outline`, `w:shadow`, `w:emboss` and `w:imprint` | Yes | Imports, authors and exports all four toggles and renders outline, shadow, emboss and imprint effects consistently in canvas and PDF export. |
| OpenType ligatures | `w14:ligatures` | Yes | Imports and exports every `w14:ligatures` value, applies exact OpenType GSUB feature tags in PDF shaping, uses `font-variant-ligatures` in HTML, and applies the available Canvas 2D text-rendering hint. |
| Emphasis marks | `w:em`, dot, comma, circle and underDot | Yes | Paints dot, comma, circle and underDot marks in canvas and PDF, reserves line-height space for them, keeps them inside line bounds and paints vertical stacked-text emphasis marks beside glyphs. |
| Ruby annotations | `w:ruby`, `w:rubyPr`, `w:rt` and `w:rubyBase` | Yes | Imports, edits and exports simple guides and compatible multi-run formatting; unsupported source markup is preserved with editing restricted. Canvas and PDF show span fonts, colors, underlines and strikes in horizontal and stacked text, and compatible spans survive rich copy and paste. |
| East Asian combined text | `w:eastAsianLayout`, combine, combineBrackets, vert and vertCompress | Yes | Parses `w:eastAsianLayout/@w:combine`, `@w:combineBrackets`, `@w:vert` and `@w:vertCompress` into the run style model, writes them back through canonical DOCX export, and round-trips them through import/export. |

[WordCraft codec](https://github.com/storytold/craft-libs/blob/c09cc994ba803972cbf7ae7f0c911035a6f43ce4/crates/docx/src/read/story/runs.rs) · [runStyle.ts](../src/import/docx/runStyle.ts) · [runPropertiesXml.ts](../src/export/docx/text/runPropertiesXml.ts)

## Styles, fonts and themes

| Feature | WordCraft coverage | Oasis support | Status in Oasis |
| --- | --- | --- | --- |
| Document defaults | `w:docDefaults`, `w:pPrDefault` and `w:rPrDefault` | Yes | Applies paragraph and run defaults below the named-style cascade for all styles, normalizes omitted and explicitly empty defaults containers alike, and round-trips both `w:pPrDefault` and `w:rPrDefault` without duplicating defaults into Normal. |
| Named styles | `w:style`, `w:styleId`, `w:name`, `w:type` and `w:default` | Yes | Models paragraph, character and table styles with default selection. |
| Inheritance | `w:basedOn` and `w:next` | Yes | Resolves paragraph, character and table style chains with cycle protection, retains `w:next` metadata and merges inherited properties in the documented cascade order. |
| Linked styles | `w:link` and linked paragraph and character styles | Yes | Imports `w:link` on paragraph and character styles into the named-style registry, writes it back through canonical export, and retains it through source-backed export. Numbering style links (`w:numStyleLink`) remain a separate implementation. |
| Style gallery metadata | `w:qFormat`, `w:uiPriority`, `w:semiHidden`, `w:unhideWhenUsed` and `w:customStyle` | Yes | Imports, models and exports all listed gallery and visibility metadata with explicit on/off values and round-trips it through DOCX. |
| Latent styles | `w:latentStyles` and `w:lsdException` | Yes | Parses `w:latentStyles` defaults and `w:lsdException` overrides from styles.xml, stores them on the document model, and re-emits them through canonical DOCX export with proper attribute serialization. |
| Style locks | `w:locked` | Yes | Imports and exports `w:style/w:locked` and enforces locked paragraph/character styles when document formatting restriction is enabled. |
| Table styles | `w:tblStylePr`, row and column band sizes | Yes | Applies conditional formatting and table-level inheritance to cell layout. |
| Font declarations | `w:font`, `w:altName`, family, pitch, charset, panose1 and sig | Yes | Reads and writes the font table. Font availability still affects rendering. |
| Embedded fonts | `w:embedRegular`, `w:embedBold`, `w:embedItalic` and `w:embedBoldItalic` | Yes | Decodes unobfuscated and obfuscated TrueType/OpenType and WOFF/WOFF2 embedded faces for layout, canvas and PDF, registers all four regular/bold/italic/bold-italic variants, and round-trips original parts and relationships. |
| Theme color scheme | `a:clrScheme`, accent colors, hyperlink and followed-link colors | Yes | Resolves all scheme slots, honors `w:clrSchemeMapping` overrides, applies theme tint/shade transforms to text and shading fills, and renders resolved colors in canvas and PDF. |
| Theme fonts | `a:fontScheme`, majorFont, minorFont, latin, ea and cs | Yes | Resolves major/minor latin, ea and cs theme slots per script, falls back from empty `a:ea`/`a:cs` slots to supplemental `a:font` script entries matched through `w:themeFontLang`, and applies the resolved fonts per character. |
| Theme language and mapping | `w:themeFontLang` and `w:clrSchemeMapping` | Yes | Imports, exports and applies `w:clrSchemeMapping` to theme color resolution and round-trips `w:themeFontLang` language attributes through canonical and source-backed settings. |
| Theme effects | `a:fmtScheme` and style references | Yes | Parses `a:fmtScheme` fill, line, effect and background fill style lists, preserves source theme XML, exposes typed effect styles on theme data, and writes typed or selected preset effect style lists on export. |

[WordCraft codec](https://github.com/storytold/craft-libs/blob/c09cc994ba803972cbf7ae7f0c911035a6f43ce4/crates/docx/src/read/styles.rs) · [stylesXml.ts](../src/import/docx/stylesXml.ts) · [fontTable.ts](../src/import/docx/fontTable.ts)

## Numbering and lists

| Feature | WordCraft coverage | Oasis support | Status in Oasis |
| --- | --- | --- | --- |
| List definitions | `w:abstractNum`, `w:num`, `w:abstractNumId` and `w:numId` | Yes | Separates numbering definitions from instances and tracks independent counters. |
| Numbering removal | `w:numId` with value 0 | Yes | Cancels inherited numbering and preserves the cancellation across DOCX export and reopen. |
| Level-only numbering | `w:ilvl` without an explicit numId | Yes | A level-only `w:numPr` inherits the list instance from the paragraph style, including `w:basedOn` chains, and applies the overridden level. |
| Multilevel labels | `w:lvl`, `w:lvlText`, `w:lvlJc` and `w:suff` | Yes | Supports composite labels, level formatting, suffix spacing and label alignment consistently in canvas and PDF export. |
| Legal numbering | `w:isLgl` | Yes | Formats referenced levels using legal numbering rules. |
| Start and restart | `w:start`, `w:lvlRestart`, `w:startOverride` and `w:lvlOverride` | Yes | Imports and evaluates starts, level overrides and explicit start overrides with shared abstract counters, implicit parent counting and per-level `w:lvlRestart`; preserves source numbering markup and serializes starts/restarts on export. |
| Restart after breaks | `w15:restartNumberingAfterBreak` | Yes | Restarts flagged list instances at section boundaries using the original level starts and preserves the flag in numbering.xml. |
| Style-linked lists | `w:numPr` in paragraph styles, `w:styleLink` and `w:numStyleLink` | Yes | Imports style-based lists, follows `w:basedOn` inheritance and chained `w:styleLink`/`w:numStyleLink` definitions (including target styles linked through levels or style links), and applies level-only overrides and start overrides on borrowed abstract definitions. |
| Number format vocabulary | `w:numFmt`, decimal, letters, Roman numerals, bullets and localized formats | Yes | Implements the complete pinned `ST_NumberFormat` vocabulary, including Japanese legal, traditional legal, zodiac cycle, Arabic and Hindi alphabets/counting, Devanagari digits, Thai Baht and Dollar text, custom decimal fallback, enclosed numerals, CJK counting systems and localized textual labels. |
| List formatting | Numbering-level rPr, paragraph indents and tab stops | Yes | Applies numbering-level run properties, paragraph indents, tab stops, suffix spacing and label alignment in canvas and PDF export. |
| Definition metadata | `w:multiLevelType`, `w:nsid` and `w:tmpl` | Yes | Imports and models `w:multiLevelType`, `w:nsid` and `w:tmpl`, preserves them through source-backed export and emits them as schema-ordered child elements on canonical export. `w:multiLevelType` constrains level resolution and is no longer written as a non-schema attribute. |

[WordCraft codec](https://github.com/storytold/craft-libs/blob/c09cc994ba803972cbf7ae7f0c911035a6f43ce4/crates/docx/src/write/styles.rs) · [numbering.ts](../src/import/docx/numbering.ts) · [docxImport.numberingAdvanced.test.ts](../tests/vitest/__tests__/import/docxImport.numberingAdvanced.test.ts)

## Tables and cell layout

| Feature | WordCraft coverage | Oasis support | Status in Oasis |
| --- | --- | --- | --- |
| Table structure | `w:tbl`, `w:tr`, `w:tc`, `w:tblGrid` and `w:gridCol` | Yes | Imports and exports rows, cells and grid columns with editable cell content. |
| Hidden rows | `w:hidden` in `w:trPr` | Yes | Models hidden rows and excludes them from measured and painted table geometry. |
| Nested tables | Tables inside `w:tc` | Yes | Supports recursive cell stories, selection and editing. Deep pagination remains a separate concern. |
| Table widths | `w:tblW`, `w:tcW`, dxa, pct and auto | Yes | Resolves table widths in points, percentages and auto; automatic-width AutoFit uses content and cell preferences, explicit-width AutoFit keeps the preferred grid then expands columns for unbreakable content, percentage cells follow Word column-share rules, consistent point-width rows replace stale grids, merged cells distribute deficits across covered columns, and fixed layouts scale the grid. |
| Layout and alignment | `w:tblLayout`, `w:jc` and `w:tblInd` | Yes | Models fixed and AutoFit layouts, left/center/right alignment, positive and negative indentation, RTL positioning and explicit table widths across layout, pagination, canvas and PDF. |
| Floating tables | `w:tblpPr`, anchors, offsets and distances | Yes | Places floating tables from page/margin/text anchors with offsets, alignment and wrap distances, reserves square wrap space in body flow and stacks colliding tables when overlap is disabled. |
| Table overlap | `w:tblOverlap` | Yes | Honors `never` by stacking colliding floating tables vertically while preserving overlap mode and source markup, with collision offsets shared by pagination and painting. |
| Table look | `w:tblLook` and conditional row and column flags | Yes | Applies first and last rows or columns and banding with conditional styles. Continuations use the original row positions. |
| Table and cell borders | `w:tblBorders` and `w:tcBorders` | Yes | Resolves table, style, row-exception and cell borders with adjacent-cell conflict resolution (wider then style precedence), preserves double/artistic source values, and paints matching solid/dashed/dotted borders in canvas and PDF. |
| Diagonal borders | `w:tl2br` and `w:tr2bl` | Yes | Reads and draws both diagonals in canvas and PDF. |
| Margins | `w:tblCellMar` and `w:tcMar` | Yes | Resolves default and cell-specific padding, including logical start and end. |
| Cell spacing | `w:tblCellSpacing` | Yes | Applies table-level spacing across layout, pagination, editing and painting, and honors row-level `w:trPr` and `w:tblPrEx` overrides with matching per-row column geometry, content widths and vertical gaps. |
| Row property exceptions | `w:tblPrEx` | Yes | Models and serializes row-level width, alignment, indentation, cell spacing, borders, layout, margins and table look exceptions, applies them to cell formatting and per-row width/offset geometry, and preserves source-only combinations through source-backed export. |
| Repeated headings | `w:tblHeader` | Yes | Repeats eligible leading rows on subsequent pages. |
| Row height | `w:trHeight` and `w:hRule` | Yes | Uses measured content for automatic and minimum heights. Exact heights fix the row size and clip overflowing cell content in canvas and PDF. |
| Row splitting | `w:cantSplit` and multi-page cell content | Yes | Handles row groups, `w:cantSplit` rows, partial cell paragraphs spanning pages, repeated header rows, keep-with-next chains, widow and orphan control and hidden closing marks, with row properties round-tripped through DOCX. |
| Grid omissions | `w:gridBefore`, `w:gridAfter`, `w:wBefore` and `w:wAfter` | Yes | Models skipped leading and trailing grid positions and widths, includes trailing grid columns in table geometry, applies `w:wBefore`/`w:wAfter` as AutoFit span constraints, places row cells on their shifted columns, mirrors columns for RTL tables, and assigns outer side borders to each row’s own first and last cells. |
| Horizontal merges | `w:gridSpan` and `w:hMerge` | Yes | Supports `w:gridSpan`, collapses legacy `w:hMerge` runs into anchor colspan geometry, preserves legacy merge markup when source-backed and exports/reimports merged spans correctly. |
| Vertical merges | `w:vMerge`, restart and continue | Yes | Models vertical spans and keeps merge groups together during pagination. |
| Cell alignment | `w:vAlign` and per-cell alignment | Yes | Positions cell content using top, center and bottom alignment. |
| Cell text direction | `w:textDirection` in `w:tcPr` | Yes | Imports, exports and lays out all cell direction tokens (`lrTb`, `tbRl`, `btLr`, `lrTbV`, `tbRlV`) in canvas, PDF, measurement and hit testing, including rotated columns, logical borders and cell content sizing. Vertical section layout remains a separate section feature. |
| Right-to-left tables | `w:bidiVisual` | Yes | Mirrors table columns and cell ordering, resolves logical start/end borders, maps conditional first/last column styles to logical columns, and positions RTL tables from the right margin with mirrored indentation and alignment. |
| No-wrap cells | `w:noWrap` | Yes | Uses the unwrapped width as the AutoFit minimum across all columns covered by the cell, keeps content on one line, distributes span minima across covered columns and allows unbreakable content to exceed the available width as Word does. |
| End-of-cell marks | `w:hideMark` | Yes | Imports and exports the property. Hides the cell's empty last paragraph or closing line-break mark with its spacing, including rotated cells, row splitting and widow control. |
| Table accessibility | `w:tblCaption` and `w:tblDescription` | Yes | Retains table caption and description metadata. |

[WordCraft codec](https://github.com/storytold/craft-libs/blob/c09cc994ba803972cbf7ae7f0c911035a6f43ce4/crates/docx/src/read/story/blocks.rs) · [tables.ts](../src/import/docx/tables.ts) · [CanvasTableLayout.test.ts](../tests/vitest/__tests__/ui/CanvasTableLayout.test.ts)

## Notes, comments and revisions

| Feature | WordCraft coverage | Oasis support | Status in Oasis |
| --- | --- | --- | --- |
| Footnotes | `w:footnoteReference`, `w:footnote` and footnotes.xml | Yes | Imports note bodies and references, renumbers them and writes the note part. |
| Endnotes | `w:endnoteReference`, `w:endnote` and endnotes.xml | Yes | Imports, renumbers and exports endnote bodies and references, supports document-end and per-section `sectEnd` placement, and lays them out at the end of the owning section or document. |
| Note separators | `w:separator`, `w:continuationSeparator` and continuation notices | Yes | Imports, models and exports separator, continuationSeparator and continuationNotice stories for footnotes and endnotes, preserves separator markers and source attributes, and renders custom separator/continuation-separator stories and continuation notices in footnote layout. |
| Note numbering | `w:footnotePr`, `w:endnotePr`, `w:numFmt`, `w:numStart` and `w:numRestart` | Yes | Resolves document defaults and per-section note overrides for number format, start and restart, supports continuous, each-section and layout-aware each-page restarts, and renumbers footnote and endnote references in reading order. |
| Note layout | `w:pos`, `w:noEndnote` and `w15:footnoteColumns` | Yes | Applies page-bottom and beneath-text footnote placement, document-end and section-end endnote placement, section noEndnote suppression and multi-column footnote layout consistently across layout, canvas snapshots and PDF, and round-trips the section properties. |
| Custom note marks | `w:customMarkFollows` and explicit markers | Yes | Extracts the following custom mark text into footnote and endnote references, excludes custom marks from automatic counters, normalizes matching note-body marks, re-emits custom mark text and preserves both custom and automatic marks through renumbering and DOCX round-trip. |
| Comments | `w:comment`, `w:commentRangeStart`, `w:commentRangeEnd` and `w:commentReference` | Yes | Models anchors and comment bodies, including local relationships. |
| Comment threads | `w15:paraIdParent`, `w15:done` and commentsExtended.xml | Yes | Imports and exports reply parent links and resolved state, supports nested reply authoring, resolution and deletion commands, and round-trips commentsExtended metadata. |
| Modern comment metadata | Extended comment parts and related package data | Yes | Discovers people.xml, commentsIds.xml and commentsExtensible.xml through their relationship types on import, validates part roots and namespaces, stores them on the document model, and re-emits them through canonical export with proper content-type overrides and relationship entries. |
| Rich comment bodies | Formatted text, images, tables and nested blocks | Yes | Imports and exports rich comment paragraphs, hyperlinks, tables, images and nested blocks with comment-part relationships, supports transactional block replacement, and falls back to canonical text only when the compatibility text projection is edited directly. |
| Comments in secondary stories | Comments in notes, headers and footers | Yes | Extracts and re-emits comment anchors in body, headers, footers, footnotes, endnotes and text boxes, preserving comment bodies and note text through canonical and source-backed round-trip. |
| Tracked text | `w:ins`, `w:del` and `w:delText` | Yes | Supports tracked insertions and deletions with accept and reject operations. |
| Paragraph-mark changes | Tracked paragraph breaks and paragraph marks | Yes | Imports and exports paragraph-mark `w:rPr` formatting, `w:ins`/`w:del`/`w:moveFrom`/`w:moveTo` break revisions and mark `w:rPrChange`, joins or keeps adjacent paragraphs for final and original views, resolves mark revisions through accept/reject, and remaps bookmark/comment anchors. |
| Tracked moves | `w:moveFrom`, `w:moveTo` and both start and end range pairs | Yes | Links move pairs, accepts move destinations and rejects move sources, preserves nested move-range markers, and creates paired move revisions for tracked paragraph moves. |
| Formatting revisions | `w:rPrChange`, `w:pPrChange` and `w:sectPrChange` | Yes | Imports and exports `w:rPrChange`, `w:pPrChange` and `w:sectPrChange`, projects final and original views, resolves accept/reject, and reports incomplete when a previous property snapshot is unavailable. |
| Table formatting revisions | `w:tblPrChange`, `w:trPrChange`, `w:tcPrChange` and `w:tblPrExChange` | Yes | Models previous `w:tblPrChange`, `w:trPrChange`, `w:tcPrChange` and `w:tblPrExChange` properties, applies accept/reject, and preserves undecodable change XML as a fallback. |
| Cell revisions | `w:cellIns`, `w:cellDel` and `w:cellMerge` | Yes | Imports and exports `w:cellIns`, `w:cellDel` and `w:cellMerge`, accepts and rejects structural cell changes, and restores vertical and horizontal cell merge/split snapshots in original and final views. |
| Numbering revisions | `w:numberingChange` | Yes | Imports, exports and round-trips `w:numberingChange` with revision metadata and original rendered text; accept clears it and original view reports the unavailable previous list state instead of inventing numbering. |
| Tracked field instructions | `w:delInstrText` and field changes | Yes | Preserves deleted field instructions as `w:delInstrText`, carries field revision wrappers through canonical export, and keeps edited instruction text inside tracked deletions. |

[WordCraft codec](https://github.com/storytold/craft-libs/blob/c09cc994ba803972cbf7ae7f0c911035a6f43ce4/crates/docx/src/read/meta.rs) · [notes.ts](../src/import/docx/notes.ts) · [ooxml-ox13-qualification.md](ooxml-ox13-qualification.md)

## Links, fields and references

| Feature | WordCraft coverage | Oasis support | Status in Oasis |
| --- | --- | --- | --- |
| Bookmarks | `w:bookmarkStart` and `w:bookmarkEnd` | Yes | Tracks bookmark ranges and maps anchors through supported edits. |
| Hyperlinks | `w:hyperlink` with external targets and internal anchors | Yes | Supports editable links, relationship targets and internal navigation. |
| Link metadata | `w:tooltip`, `w:history` and `w:docLocation` | Yes | Imports and models `w:tooltip`, `w:history` and `w:docLocation` on hyperlinks, carries them through run style normalization and re-emits them on canonical and source-backed export. |
| Hyperlink fields | HYPERLINK instructions and quoted targets | Yes | Parses quoted/word targets and `\l`, `\o`, `\t` and `\n` switches, resolves internal and external link targets with tooltips, applies link styles during field refresh and preserves unsupported syntax. |
| Simple fields | `w:fldSimple` | Yes | Extracts supported scalar fields from simple fields, preserves unsupported or structured simple-field results as complex markup, and round-trips locks and dirty flags. |
| Complex fields | `w:fldChar`, `w:instrText`, begin, separate and end | Yes | Tracks field boundaries and cached results, including spans across paragraphs. |
| Legacy page-number runs | `w:pgNum` | Yes | Imports the run as a PAGE field, preserving formatting and adjacent text. Regenerated DOCX uses the standard PAGE instruction. |
| Field switches and locks | `w:fldLock`, `w:dirty`, numeric and date pictures and case switches | Yes | Parses bounded `\*`, `\#` and `\@` formatting switches with command-specific profiles, applies capitalization, numeric-word, numeric-picture and date-picture formats, respects locks and dirty flags in refresh, and preserves unsupported syntax and caches. |
| Field results | Formatting, hyperlinks, fragmented caches and nested fields | Yes | Preserves styled and fragmented cached results, applies HYPERLINK and REF hyperlink targets, and evaluates nested scalar field operands by recursively substituting their results into outer field instructions during transactional refresh. |
| Field editing | Show field codes, update selection and update all | Yes | Provides show-field-codes display, field-code insertion/editing, lock toggling, and bounded update-selected/all refresh commands with protected mutation and non-convergence guards. |
| Page fields | PAGE, NUMPAGES, SECTION and SECTIONPAGES | Yes | Evaluates physical page counts, section numbers/pages and formatted section labels including chapter prefixes across sections, headers/footers and tables, with bounded convergent body-cache refresh. |
| Bookmark references | REF, PAGEREF and hyperlink switches | Yes | Supports REF and PAGEREF text and formatted page labels, hyperlink switches, paragraph-number `\n`, `\r` and `\w` context modes from list numbering, and relative `\p` above/below position, with transactional cache refresh and fail-closed preservation of unsupported combinations. |
| Style references | STYLEREF with paragraph and character styles | Yes | Resolves qualified paragraph/character styles, built-in heading aliases, numbering and position outputs, first/last on-page header references, and preserves ambiguous or unsupported cases. |
| Sequence fields | SEQ and caption numbering | Yes | Evaluates case-insensitive independent sequences across body and table cells with next/repeat/reset, heading-level resets, number formats, locks and convergent cache refresh; unsupported switches retain their cache. |
| Date and time fields | DATE, TIME, CREATEDATE, SAVEDATE and PRINTDATE | Yes | Evaluates all five commands from injected clock and document timestamps with explicit time zones, Gregorian calendar, bounded picture tokens, quoted literals, locale-aware month and weekday names and locale-derived default date pictures; absent or invalid contexts preserve caches. |
| Summary property fields | TITLE, SUBJECT, AUTHOR, KEYWORDS and COMMENTS | Yes | Resolves all five read-only summary property commands from core metadata, supports MERGEFORMAT, and keeps assignments cached with original instructions. |
| Document property fields | DOCPROPERTY | Yes | Resolves bounded core and custom properties including typed values from the document snapshot, supports quoted names and MERGEFORMAT, and preserves unknown or unsupported switches. |
| Conditional fields | IF, literal operands and nested comparisons | Yes | Evaluates literal, numeric and nested document-property/document-variable comparisons with all supported operators and preserves unsupported expressions and cached results fail-closed. |
| Variable and prompt fields | SET, ASK and FILLIN | Yes | Evaluates SET variables and ASK/FILLIN prompts through injected callbacks, resolves variable fields from document state, and preserves saved results when no prompt callback is supplied. |
| Calculations | Formula fields and table formulas | Yes | Evaluates bounded arithmetic, comparison, logical and aggregate formula fields with variables, A1 cell references, cell ranges and ABOVE/BELOW/LEFT/RIGHT directional ranges; table formula commands accept general expressions, cell references and ranges, and formula fields refresh inside table cells with regional separators and numeric pictures. |
| Table of contents | TOC, heading styles, outline levels and explicit style mappings | Yes | Recognizes complete TOCs with heading styles, outline levels, custom style mappings, TC and caption sources; refreshes entries, nested PAGEREFs and section or chapter-prefixed page labels with bounded repagination, linked bookmarks and fail-closed guards. |
| TOC ranges and navigation | Multi-paragraph TOCs, linked entries and nested PAGEREF fields | Yes | Recognizes multi-paragraph TOC spans and gallery SDT envelopes, refreshes nested PAGEREF caches and fragmented results, regenerates flat linked entries with hidden bookmarks, navigates internal TOC targets, and refuses ambiguous or unqualified spans without mutation. |
| Manual TOC entries | TC and mixed heading and TC sources | Yes | Compiles TC markers with labels, levels, identifiers and page suppression, combines TC with heading, outline and style sources in source order for flat and linked TOCs, and preserves unsupported structures. |
| Captions and figures | Caption labels, SEQ and tables of figures or tables | Yes | Parses caption TOC `\c`/`\a` switches, caption labels and SEQ fields, inventories figure and table captions, and generates convergent tables of figures or tables with custom separators, chapter prefixes, omitted pages, linked entries and DOCX round-trip. |
| Index | XE and INDEX | Yes | Compiles XE entries and INDEX fields including type identifiers, hierarchy, page, cross-reference and range references, locale, columns, heading, run-in, letter ranges, sequence prefixes and yomi; refreshes convergently with bookmark scopes, authoring commands and DOCX round-trip. |
| Table of authorities | TA and TOA | Yes | Compiles TA and TOA fields with categories, short and long citations, page emphasis, passim, headings, source-format stripping, separators, sequence prefixes and bookmark-scoped or range references; refreshes convergently with authoring commands and DOCX round-trip. |
| Citations | CITATION, ADDIN and Word bibliography records | Yes | Compiles and renders CITATION fields with tag, multi-source, locale, prefix, suffix, page and volume switches and author/year/title suppression; formats APA, MLA, Chicago, IEEE, Harvard and Vancouver citations from the `b:Sources` registry with document-order numbering, refreshes caches through a transactional authoring command, and preserves cached results for unknown styles or missing sources. ADDIN and third-party citation fields remain preserved. |
| Bibliography | BIBLIOGRAPHY and bibliography source lists | Yes | Imports, edits and exports the `b:Sources` source registry, generates BIBLIOGRAPHY fields with marker paragraphs and Bibliography-styled entries filtered by cited sources, named tag or locale, refreshes convergently while refusing locks, anchors and unsupported cache formatting, and round-trips entries and sources through canonical DOCX export. |
| Mail merge fields | MERGEFIELD, NEXT, NEXTIF, SKIPIF and IF rules | Yes | Parses MERGEFIELD formatting/prefix/suffix/mapping switches and NEXT/NEXTIF/SKIPIF rules, projects records into merged documents, groups record breaks, skips documents and preserves source instructions. |
| Mail merge settings | `w:mailMerge`, document type and data source relationships | Yes | Parses `w:mailMerge` attributes (`viewMergedData`, `mainDocumentType`, `dataType`, `checkErrors`, `destination`, `sendMailMessage`, `mailSubject`, `mailAsAttachment`, `doNotSuppressBlankLines`, `updateFields`) plus `w:headerSource`/`w:dataSource` child elements from settings.xml, stores them on the document model, and re-emits them through canonical DOCX export. No mail-merge connection setup or field authoring workflow is provided. |
| Legacy forms | `w:ffData`, FORMTEXT, FORMCHECKBOX and FORMDROPDOWN | Yes | Imports, validates, exports and round-trips text, checkbox and dropdown form definitions; supports transactional value changes and checkbox toggles with max-length, numeric, list-domain, enabled and protected-form checks while retaining entry/exit macros as non-executed text. |

[WordCraft codec](https://github.com/storytold/craft-libs/blob/c09cc994ba803972cbf7ae7f0c911035a6f43ce4/crates/docx/src/read/story/fields.rs) · [ooxml-field-engine-execution.md](ooxml-field-engine-execution.md) · [fieldFamiliesRoundTrip.test.ts](../tests/vitest/__tests__/core/fieldFamiliesRoundTrip.test.ts)

## Content controls, custom XML and building blocks

| Feature | WordCraft coverage | Oasis support | Status in Oasis |
| --- | --- | --- | --- |
| Control structure | `w:sdt`, `w:sdtPr`, `w:sdtContent` and `w:sdtEndPr` | Yes | Models block, inline, row and cell wrappers and preserves nested structure. |
| Control identity | `w:alias`, `w:tag` and `w:id` | Yes | Stores Word metadata separately from editor identity. |
| Control run formatting | `w:sdtPr` with `w:rPr` and placeholder styles | Yes | Preserves `w:sdtPr/w:rPr`, end properties and unknown extension markup through edits, applies normal run formatting to control content and retains placeholder style state. |
| Control data bindings | `w:dataBinding`, `w:storeItemID`, `w:xpath` and `w:prefixMappings` retained as XML | Yes | Parses canonical and child-form bindings, synchronizes local XPath element and attribute values with custom-XML parts in both directions, supports namespaced prefixes and attribute predicates, and preserves malformed or unsupported bindings verbatim. |
| Control restrictions | `w:lock` and `w:temporary` | Yes | Enforces `sdtLocked`, `contentLocked` and `sdtContentLocked` in the transaction layer, preserves wrappers and values under rejected edits, removes unlocked temporary wrappers after the first edit and restores them on undo. |
| Control placeholders | `w:placeholder`, `w:docPart` and `w:showingPlcHdr` | Yes | Retains placeholder doc-part names and showing state through round-trip, resolves local glossary building blocks for descriptive metadata and clears placeholder state when a typed value replaces it. |
| Plain and rich text controls | `w:text`, `w:multiLine` and `w:richText` | Yes | Models plain-text and multiline controls and rich-text controls, supports text authoring with normal run formatting, preserves properties and round-trips both subtypes. |
| Checkboxes | `w14:checkbox`, `w14:checkedState` and `w14:uncheckedState` | Yes | Imports and exports checked state, custom checked/unchecked fonts and glyph code points, renders the configured glyph, updates values transactionally with undo and preserves checkbox extension markup. |
| Lists and combo boxes | `w:dropDownList`, `w:comboBox`, `w:listItem` and `w:lastValue` | Yes | Parses and exports item display/value pairs and selected values, validates and applies list selections, replaces placeholders, allows custom combo-box values and preserves list metadata through round-trip. |
| Date controls | `w:date`, `w:fullDate`, `w:dateFormat`, `w:lid` and `w:calendar` | Yes | Parses and exports `w:date`, `fullDate`, `dateFormat`, `lid`, `calendar` and `storeMappedDataAs`; projects typed values through Intl locale and calendar data including Gregorian, Hijri, Hebrew, Japanese, Taiwanese, Korean and Thai calendars; supports era and numeric date pictures, typed text parsing, validation and transactional value updates. |
| Picture controls | `w:picture` | Yes | Models `w:picture` controls and replaces their image content transactionally at the caret or by control id with source, dimensions, alt text and title, preserving wrappers and honoring locks; exposes a toolbar replacement widget, command and capability and round-trips the control metadata. |
| Repeating sections | `w15:repeatingSection`, `w15:repeatingSectionItem`, sectionTitle and insertion restrictions | Yes | Retains section and item wrappers, honors insertion/deletion restrictions and locks, inserts, moves and removes table rows with undo, reindexes bound nested controls and synchronizes sequence custom-XML parts. |
| Building-block controls | `w:docPartObj`, `w:docPartList`, `w:docPartUnique` and gallery metadata | Yes | Parses and exports `w:docPartObj`/`w:docPartList` with gallery, category and unique metadata, preserves extension markup, authors building-block controls and inserts glossary building blocks (Quick Parts and AutoText) at the caret. |
| Custom XML stores | customXml items, item properties and relationships | Yes | Preserves package-local custom-XML items, properties and relationships, resolves store item IDs and updates element and attribute values through content-control bindings and repeating-row synchronization. |
| Glossary documents | word/glossary/document.xml, `w:docPartPr`, `w:docPartBody`, behaviors and GUIDs | Yes | Imports and exports glossary entries with name, style, gallery, category, types, behaviors, description, GUID, unknown property markup and block bodies; source-backed export preserves unchanged glossary parts byte-for-byte and updates edited ones; commands and a toolbar gallery list, insert, save selection as and delete document building blocks. |

[WordCraft codec](https://github.com/storytold/craft-libs/blob/c09cc994ba803972cbf7ae7f0c911035a6f43ce4/crates/docx/src/read/sdt.rs) · [ooxml-content-controls-execution.md](ooxml-content-controls-execution.md) · [customXmlBinding.ts](../src/ooxml/word/customXmlBinding.ts)

## Pictures, shapes and drawing placement

| Feature | WordCraft coverage | Oasis support | Status in Oasis |
| --- | --- | --- | --- |
| Drawing containers | `w:drawing`, `wp:inline`, `wp:anchor` and `wp:extent` | Yes | Models inline and floating pictures with size and placement metadata. |
| Drawing visibility | Hidden drawing flags and document properties | Yes | Imports and exports `wp:docPr/@hidden`, excludes hidden drawings from canvas snapshots, hit-testing and painting, and omits them from PDF output. |
| Picture relationships | `pic:pic`, `a:blip`, `r:embed` and `r:link` | Yes | Loads embedded assets, retains external `r:link` targets without fetching, exports linked pictures with external relationships, and renders deterministic canvas/PDF placeholders with alt text for missing or unreadable embedded targets. |
| Anchor coordinates | `wp:positionH`, `wp:positionV`, align and posOffset | Yes | Resolves page, margin, column, character, line, and left/right/top/bottom/inside/outside margin references with offsets and alignment, including facing-page mirroring. |
| Relative sizes | `wp14:sizeRelH`, `wp14:sizeRelV` and percentages | Yes | Imports and exports relative dimensions and resolves page, margin and mirrored margin shares in canvas layout and PDF export with bounded clamps. |
| Text wrapping | `wp:wrapNone`, wrapSquare and wrapTopAndBottom | Yes | Imports and exports `wp:wrapNone`, square/tight/through/top-and-bottom wraps with distances and contours, applies paragraph/page/cell exclusions, wraps split paragraph continuations across newspaper columns around page-anchored images, text boxes and charts, and keeps header/footer stories isolated. |
| Polygon wrapping | `wp:wrapTight`, `wp:wrapThrough` and `wp:wrapPolygon` | Yes | Imports and exports `wp:wrapTight`, `wp:wrapThrough` and `wp:wrapPolygon`, maps contours through rotation, flips, scale and translation, carves through gaps per line, honors `wrapText` side restrictions, and falls back to rotated bounds for invalid contours. |
| Anchor stacking | behindDoc, relativeHeight, allowOverlap and layoutInCell | Yes | Preserves `behindDoc`, `relativeHeight`, `allowOverlap` and `layoutInCell`; paints floating images and text boxes in `relativeHeight` order with behind/front layers across Canvas and PDF, carries stack order into hit testing, and confines offset wrapping floats to table cells unless `layoutInCell` is off. |
| Picture transforms | `a:xfrm`, rotation, flipH and flipV | Yes | Imports and writes rotation and flips and supports editable transforms. |
| Crop and fill | `a:srcRect`, `a:stretch`, `a:fillRect` and `a:tile` | Yes | Imports, exports, and renders crop, stretch/fillRect insets, and tiled fills with offsets, scale, alignment, and flips across canvas and PDF. |
| Drawing descriptions | `wp:docPr` and `pic:cNvPr` title and description | Yes | Imports and exports separate description and title attributes for pictures and text boxes, keeps alternative-text fallbacks, and retains opaque nested-object metadata through source preservation. |
| Decorative drawings | `adec:decorative` | Yes | Imports and exports the flag, clears alt text when marked decorative, and excludes decorative drawings from accessible names, canvas metadata and PDF marked-content tagging. |
| Drawing hyperlinks | `a:hlinkClick` on pictures and shapes | Yes | Imports and exports direct drawing links. Ctrl/Cmd-click follows links on the canvas, and PDF export adds URI or internal GoTo annotations over drawing bounds. |
| Shape presets | `wps:wsp`, `a:prstGeom` and adjustment values | Yes | Supports the full 187-name DrawingML preset catalog across canvas and PDF, shape editing and custom geometry or freeforms, imports and exports `a:prstGeom` adjustment values, and keeps unknown preset names editable with rectangle fallback geometry. |
| Shape style references | `wps:style`, `a:fillRef`, `a:lnRef` and `a:fontRef` | Yes | Imports `wps:style` fillRef, lnRef, effectRef and fontRef references, resolves them against theme fill, line, effect and font schemes (including `phClr` overrides), applies text defaults from fontRef, and preserves the original style reference XML for round-trip. |
| Shape fills | Solid, gradient, picture and pattern fills | Yes | Imports, exports, round-trips and renders solid, gradient, pattern and picture fills on shapes, including gradient stops/angles, pattern presets with foreground/background colors, and embedded or linked picture fills with tile and fill-rect options across canvas and PDF. |
| Shape outlines | `a:ln`, width, joins, caps and dash patterns | Yes | Imports, exports and renders outline color, width, caps, joins, miter limits and preset or custom dash patterns for shapes and picture borders in canvas and PDF. |
| Arrowheads and connectors | `a:headEnd`, `a:tailEnd`, `a:stCxn` and `a:endCxn` | Yes | Imports, exports and renders `a:headEnd`/`a:tailEnd` arrowhead styles and sizes on line and connector shapes across canvas and PDF, preserves `a:stCxn`/`a:endCxn` connection references in `wps:cNvCnPr`, and renders straight, bent and curved connector preset routing. |
| Drawing effects | `a:effectLst`, outer shadow, glow and soft edges | Yes | Imports, exports, and renders `a:effectLst` outer shadow, glow and soft edge on shapes and text boxes with theme or RGB colors and alpha consistently in canvas and PDF. |
| Modern text effects | `w14:textFill`, textOutline, shadow, glow and reflection | Yes | Imports, exports, and renders `w14:textFill`, `w14:textOutline`, shadow, glow and reflection across canvas and PDF, including solid/gradient fills, outline fills, per-effect alpha and color transforms. |
| Text-effect colors | `w14:solidFill`, `w14:gradFill`, alpha and luminance transforms | Yes | Resolves `w14:solidFill`/`w14:gradFill` colors with alpha, tint, shade, luminance, saturation, hue, complement, invert, grayscale, gamma and RGB channel transforms, renders the resolved colors and opacity in canvas and PDF, and round-trips the original color plus transform list. |
| Warped text | `a:prstTxWarp` | Yes | Imports, exports, and renders all listed `a:prstTxWarp` presets, including arch, wave, slant, cascade, inflate/deflate, pour and per-glyph fade opacity, consistently in canvas and PDF. |
| Text boxes | `wps:txbx`, `w:txbxContent` and nested stories | Yes | Imports and exports editable text-box content, including nested blocks. |
| Text box body properties | `wps:bodyPr`, insets, alignment and autofit | Yes | Applies insets, vertical anchor, autofit and vertical text flow in canvas and PDF export. |
| Linked text boxes | `wps:txbx/@id` and `wps:linkedTxbx` | Yes | Imports and exports one story per chain. Canvas and PDF flow text through horizontal, rotated and stacked boxes using each box's dimensions and insets. Layout Options links an empty destination in the active section or breaks the selected outgoing link. Linked boxes use fixed sizes. Stacked frames pass tables and inline objects to the next frame. |
| Freeform paths | `a:custGeom`, `a:pathLst`, points and curves | Yes | Imports, exports, and renders `a:custGeom` paths with lines, Bézier curves, arcs, guides, open/closed paths and fill-none semantics across canvas and PDF, with editable point paths and freehand ink conversion. |
| Grouped objects | `wpg:wgp` and `wpg:grpSpPr` | Yes | Imports and exports nested `wpg:wgp`/`wpg:grpSp` hierarchies with `wpg:grpSpPr` transforms (`off`/`ext`/`chOff`/`chExt`, rotation, flips), editable child shapes/text boxes and picture fills, renders group transforms across Canvas and PDF, clones group children during edits, and round-trips group XML. |
| Drawing canvases | `wpc:wpc` and locked canvases | Preserve only | Unsupported drawings can remain opaque with their dependencies. No general canvas editor was found. |

[WordCraft codec](https://github.com/storytold/craft-libs/blob/c09cc994ba803972cbf7ae7f0c911035a6f43ce4/crates/docx/src/read/story/drawing.rs) · [drawingImage.ts](../src/import/docx/runs/drawingImage.ts) · [textBox.ts](../src/import/docx/runs/textBox.ts)

## VML, ink and embedded objects

| Feature | WordCraft coverage | Oasis support | Status in Oasis |
| --- | --- | --- | --- |
| VML pictures | `w:pict`, `v:shape` and `v:imagedata` | Yes | Imports legacy VML pictures with dimensions, crop, alt text, rotation and anchored positioning/wrap/stacking; canonical export converts them to editable DrawingML pictures and relationships. |
| VML shapes | `v:rect`, `v:oval`, `v:roundrect`, `v:fill` and `v:stroke` | Yes | Imports simple legacy VML rectangle, oval and rounded-rectangle shapes with solid fills, outlines, position and rotation as editable shapes, and canonical export writes native DrawingML shapes with fills and strokes. Gradient fills, hidden or flipped transforms and shapes with embedded content remain opaque and source-backed export can retain them. |
| VML text boxes | `v:textbox`, `w:txbxContent` and frame properties | Yes | Imports independent VML text boxes as editable text-box runs with nested blocks, geometry, anchored positioning, fill/stroke, rotation, insets and auto-fit, and canonical export converts them to DrawingML shapes while preserving text-box fallback pairs. |
| VML freeforms and groups | `v:group`, `v:path`, formulas and shape types | Preserve only | Source-backed export can preserve opaque VML. No complete path or group engine was found. |
| VML horizontal rules | `o:hr`, `o:hralign` and `o:hrpct` | Yes | Imports inline VML rules with width percentage, own width, alignment, colour, opacity and stroke, lays them across the paragraph line in canvas and PDF, and writes the same VML markup back through canonical and source-backed export. Positioned, hidden, rotated or flipped rules remain opaque shapes. |
| Signature lines | `o:signatureline` | Preserve only | Can retain the underlying source object. No signature-line workflow was found. |
| OLE and ActiveX objects | `w:object`, OLE relationships, embedded files and preview pictures | Preserve only | Retains eligible opaque payloads and dependencies. The editor shows a placeholder and does not activate the object. |
| Native ink | `w:contentPart`, `w14:contentPart` and InkML | Preserve only | Preserves eligible opaque ink objects. Native stroke editing and preview fidelity are limited. |
| Freehand ink as shapes | Freehand strokes represented as DrawingML freeforms | Yes | Converts freehand strokes into editable DrawingML freeform ink shapes using the `Ink Pen/Pencil/Highlighter` name convention, imports and exports their `a:custGeom` paths, and renders them in canvas and PDF. |

[WordCraft codec](https://github.com/storytold/craft-libs/blob/c09cc994ba803972cbf7ae7f0c911035a6f43ce4/crates/docx/src/read/story/vml.rs) · [opaqueObjects.ts](../src/ooxml/word/opaqueObjects.ts) · [ooxml-preservation-matrix.md](ooxml-preservation-matrix.md)

## Charts and SmartArt

| Feature | WordCraft coverage | Oasis support | Status in Oasis |
| --- | --- | --- | --- |
| Chart packages | `c:chart`, `c:chartSpace` and chart relationships | Yes | Imports, projects and exports authored chart parts and qualified imported charts; preserves chart relationships, workbooks and unsupported chart packages as opaque objects. |
| Chart data caches | `c:ser`, `c:cat`, `c:val`, `c:numCache` and `c:strCache` | Yes | Reads and writes series name, category, value, xVal, yVal and bubbleSize caches (`numCache`, `strCache` and literals), preserves sparse and null points, and updates caches together with bound workbook cells for supported families. |
| Basic chart families | Bar, column, line and area charts | Yes | Supports bar, column, line and area charts with stacked and percent variants, editable native models, data labels, axes, legends, presets and column/bar/area plus line combinations with primary or secondary value axes. |
| Circular charts | Pie and doughnut charts | Yes | Supports pie and doughnut charts with varying per-point colors, first-slice angle, doughnut hole size, labels, legends, editing and DOCX round-trip. |
| Scatter and bubble charts | `c:xVal`, `c:yVal` and `c:bubbleSize` | Yes | Supports editable XY scatter charts with `xVal`/`yVal` caches and marker, line and smooth styles, plus read-only bubble projection from `xVal`/`yVal`/`bubbleSize` with source preservation and fail-closed edits. |
| Radar charts | `c:radarChart` and radar styles | Yes | Projects standard, marker and filled radar charts with category spokes, rings, labels and one polygon per series, preserves source chart parts and fails closed on unsupported authoring or source mutation. |
| ChartEx | `cx:chart` with type and title placeholders | Yes | Parses and projects qualified `cx:chart` extended charts with titles, axes, legends, labels, cached dimensions and source preservation; unsupported ChartEx layouts remain opaque. |
| Extended chart types | Names waterfall, funnel, treemap, sunburst, box and whisker, histogram, Pareto and map placeholders | Yes | Supports waterfall, funnel, treemap, sunburst, box-and-whisker, histogram and Pareto previews and models, preserves region maps as opaque placeholders, and fails closed on unsupported variants. |
| Unsupported classic charts | Stock and surface chart placeholders | Yes | Projects HLC and OHLC stock charts with wicks, bodies or close ticks and up/down bars, and preserves unsupported surface and 3D charts as opaque placeholders. |
| Chart axes | `c:catAx`, `c:valAx`, `c:dateAx`, bounds, ticks and gridlines | Yes | Projects category, value and date axes with bounds, major units, logarithmic scales, number formats, ticks, gridlines, axis titles and visibility, and secondary value axes for supported combinations. |
| Chart labels and legends | `c:title`, `c:legend`, `c:dLbls` and `c:showVal` | Yes | Imports, renders and edits chart titles, legend visibility and position, and data-label show-value, position and number-format settings for supported chart families. |
| Series formatting | `c:spPr`, markers, per-point styles and automatic colors | Yes | Supports per-series solid fills, outlines, line widths and no-fill flags, scatter and radar markers, per-point fill and outline overrides from `c:dPt`, and automatic theme or fallback palette colors across Canvas and PDF chart previews. |
| Chart workbook dependencies | `c:externalData` and embedded workbook relationships | Yes | Reads, patches and exports embedded chart workbooks and synchronizes bound caches; external links, shared workbooks, unsupported formulas and conflicting writes fail closed. |
| Chart placement | Inline and anchored chart frames | Yes | Supports inline and floating authored chart placement, movement, resize, anchor DOCX round-trip and qualified source-backed anchor and resize planning with protected and read-only guards. |
| SmartArt package | `dgm:relIds`, data, layout, colors and style parts | Yes | Imports, preserves and exports DiagramML data, layout, style, colors and drawing-cache parts and relationships, including source-backed conversion for recognized authored packages and opaque preservation for foreign diagrams. |
| SmartArt drawing cache | Stored drawing shapes, connectors and labels | Yes | Parses and renders authored and eligible cached diagram scenes including grouped shapes, connectors and labels, emits native drawing caches on export, and falls back to placeholders when caches are missing or unsupported. |
| SmartArt editing | Hierarchy, node text, ordering and color palettes | Yes | Supports authored hierarchy, node text, add, remove, promote, demote and reorder operations, layout families and solid-color palettes, plus qualified source label edits and conversion with fail-closed preservation of foreign layouts. |

[WordCraft codec](https://github.com/storytold/craft-libs/blob/c09cc994ba803972cbf7ae7f0c911035a6f43ce4/crates/docx/src/read/chart.rs) · [ooxml-native-chart-execution.md](ooxml-native-chart-execution.md) · [ooxml-smartart-authored-export.md](ooxml-smartart-authored-export.md)

## Office Math

| Feature | WordCraft coverage | Oasis support | Status in Oasis |
| --- | --- | --- | --- |
| Equation containers | `m:oMath` and `m:oMathPara` | Yes | Imports and exports standalone body and table-cell `m:oMath`/`m:oMathPara` equations, supports multiple `m:oMath` children in a display paragraph, and preserves source OMML. |
| Math runs | `m:r`, `m:t` and run properties | Yes | Models `m:r` text with `m:rPr` literal, normal, script, style, break and alignment properties plus Word font, size and color run formatting, round-trips them and applies variants, sizes and colors in layout and painting. |
| Fractions | `m:f`, numerator and denominator | Yes | Supports structured fractions in canvas, PDF and DOCX. |
| Radicals | `m:rad`, degree and radicand | Yes | Supports square and indexed roots with structured editing. |
| Scripts | `m:sSub`, `m:sSup`, `m:sSubSup` and `m:sPre` | Yes | Models subscript, superscript, combined and pre-script structures. |
| Delimiters | `m:d` and separator characters | Yes | Supports begin/end/separator characters, growth toggles, min/max size clamps, location/alignment metadata and delimiter assembly or scaled fallback across canvas and PDF. |
| Accents and bars | `m:acc` and `m:bar` | Yes | Supports accent glyphs and rules above or below the base, overbars and underbars, and `m:groupChr` accents through the shared math layout and canvas/PDF painters. |
| Large operators | `m:nary`, `m:limLow` and `m:limUpp` | Yes | Supports n-ary operators with under/over or side limits, defaults integral limits to the side, honors growth and hidden limits, and supports `m:limLow`/`m:limUpp` through shared layout and painting. |
| Matrices | `m:m` and `m:mr` | Yes | Supports structured matrix rows and cells, `m:mPr` base justification, placeholder hiding, spacing rules and gaps, `m:mcs` per-column justifications, matching layout geometry and DOCX round-trip. |
| Equation arrays | `m:eqArr` and alignment points | Yes | Supports multi-row arrays with `&` column splits, per-column justification metadata, `m:eqArrPr` alignment and spacing properties, and custom equation-number text after `#` with layout and DOCX round-trip. |
| Other math structures | `m:func`, `m:groupChr`, `m:box`, `m:borderBox` and `m:phant` | Yes | Supports structured `m:func` names and arguments, `m:groupChr`, `m:box`, `m:borderBox` with diagonal strikes, and `m:phant` show and zero-dimension options through layout, painting, editing, linear and accessible representations. |
| Manual equation breaks | `m:brk` and `m:alnAt` | Yes | Display equations honor manual breaks on top-level runs even when the equation fits. Continuations align to a numbered operator on the first line or use the configured indent or right edge. DOCX export writes `m:alnAt`. Canvas and PDF share the row layout. |
| Equation settings | `m:mathPr`, font selection, justification and wrapping options | Yes | Imports and exports `m:mathPr` font, binary-break, wrap indent/right, justification, spacing and limit options; applies the configured math font and default display justification; and wraps overflowing display equations at binary operators with `brkBin`/`brkBinSub`, indent or right alignment consistently across canvas and PDF. |
| Equation paragraph alignment | `m:oMathParaPr` and `m:jc` | Yes | Applies display alignment in paragraph layout and supports multiple `m:oMath` children per display paragraph with vertical stacking and DOCX round-trip. |

[WordCraft codec](https://github.com/storytold/craft-libs/blob/c09cc994ba803972cbf7ae7f0c911035a6f43ce4/crates/docx/src/read/math.rs) · [math.ts](../src/import/docx/math.ts) · [ooxml-math-font-execution.md](ooxml-math-font-execution.md)

## Evidence and limitations

The review used WordCraft's [format notes](https://github.com/storytold/wordcraft/blob/d4c90251fa5c8527aa1af6ac7669b636eee48914/docs/file-format-parity.md), [application bridge](https://github.com/storytold/wordcraft/blob/d4c90251fa5c8527aa1af6ac7669b636eee48914/crates/docx/src/lib.rs), [DOCX tests](https://github.com/storytold/wordcraft/blob/d4c90251fa5c8527aa1af6ac7669b636eee48914/crates/docx/tests/it), [field evaluation](https://github.com/storytold/wordcraft/blob/d4c90251fa5c8527aa1af6ac7669b636eee48914/crates/engine/src/cmd/references/fields.rs) and [alternative-format import](https://github.com/storytold/wordcraft/blob/d4c90251fa5c8527aa1af6ac7669b636eee48914/crates/engine/src/io.rs). Where the format notes repeat or conflict, the pinned codec and application code take precedence.

The Oasis comparison used the current importer, model, layout, export paths and focused tests. The [capability registry](../src/ooxml/capabilities/seed.json) supplies evidence for individual cases. The [registry methodology](ooxml-capability-tooling.md) explains why these cases do not establish full schema coverage. The [historical checklist](ooxml-coverage-matrix-2026-06.md) helped identify features, but its original ratings were not reused.

**Oasis follow-up — December 31, 2026.** After adding extended application
properties, `npm test` passed 4,575 tests with 6 skipped. The DOCX tests cover
new documents, relocated application properties, edited counts and privacy.

**Initial dynamic check — December 31, 2026.** Oasis `npm test` and
`npm run test:word-parity` each passed 4,553 tests (6 skipped); the UI project
passed 827 tests, and `npm run ooxml:audit` passed 10 checks. On WordCraft
`d4c90251f`, `cargo test -p wordcraft-docx` passed 477 tests. The combined
engine/layout run did not pass: engine had 2,560 passes and 2 failures, and
layout had 1,252 passes, 4 failures and 2 ignored tests. The failures were
three automatic-hyphenation cases plus a Swiss German hyphenation case, and
one hidden-paragraph navigation case beside a paginated table cell. The two
engine failures reproduced when run alone. These failures do not by themselves
show whether the cause is an environment dependency or a behavior regression;
the WordCraft hyphenation and paginated-cell navigation claims therefore remain
unconfirmed by this run.

**Comparison of preservation-only rows.** Both tools implement citation and
bibliography commands (`crates/engine/src/cmd/citations/` in WordCraft), and
the matrix now counts both features as supported. WordCraft also offers a
mail-merge workflow with recipient selection; Oasis supports mail merge with
caller-supplied records.
WordCraft preserves imported mail-merge settings without automatically opening
their external sources. Native InkML remains opaque in WordCraft, and its
signature-line command inserts text rather than creating an OOXML signature
line. WordCraft preserves latent-style XML; these are not established as
functional differences. The remaining preservation-only rows need individual
behavioral comparison before being counted as WordCraft advantages.

The linked text box update after the Oasis snapshot is covered by the [DOCX and PDF tests](../tests/vitest/__tests__/export/docxExport.linkedTextBox.test.ts) and [canvas tests](../tests/vitest/__tests__/ui/textBoxVerticalAnchor.test.ts). The [link commands](../tests/vitest/__tests__/core/textBoxLinks.test.ts) and [Layout Options](../tests/vitest/__tests__/ui/textBoxLinks.test.tsx) cover creation and removal.

The [paragraph frame tests](../tests/vitest/__tests__/ui/paragraphFrames.test.ts) cover page coordinates, selection, PDF placement, wrapping around grouped paragraphs and DOCX reopening.

WordCraft's published format notes list 3D models, subdocuments and run-level `w:fitText` as unsupported. These are outside the comparison. Table-cell fitting uses a different property, `w:tcFitText`.
