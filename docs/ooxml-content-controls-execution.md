# OX-012 — content controls, custom XML and forms execution

## Slice A — typed content control authoring (2026-11-29)

The data-binding, wrapper, lock/temporary/placeholder and repeating-section
machinery for imported SDTs already existed. This slice adds the missing
**authoring** entry point:

- `src/core/commands/contentControlInsertion.ts` exposes `insertContentControl`
  with typed inline kinds (`text`, `richText`, `picture`, `group`, `equation`,
  `citation`, `bibliography`, `comboBox`, `dropDownList`, `date`, `checkbox`),
  optional alias/tag/list items/checked state and a placeholder text value.
  The inserted run gets a stable `sdt:` groupId and `showingPlcHdr`.
- The command replaces a non-collapsed selection, keeps the caret after the
  control, and routes through `applyCoreContentControlEdit`, so edits inside a
  locked control are rejected. Repeating sections remain block-level and are
  intentionally not created by this command.
- Wiring: builtin command name, public payload/result types, Essentials
  capability, command-group registration with payload validation, and the
  transactional UI bridge (`ui/app/essentials/fields.ts`).

### Evidence

- `tests/vitest/__tests__/core/contentControlInsertion.test.ts` — insertion at
  the caret, selection replacement, typed list/date metadata, lock rejection
  and DOCX export/reimport round-trip.
- `tests/vitest/__tests__/core/contentControlCommand.test.ts` — command
  registration, payload validation, read-only gating and undo history.
- `src/ooxml/capabilities/seed.json` — new `w:sdt` row with import/export/
  preserve/edit evidence; `render` remains missing.
- Gates: typecheck, full Vitest, import graph, ribbon/icon audits, OOXML audit/
  evidence and `report --require-evidence` pass.

## Slice C — typed `w:customXml` wrappers (2026-11-29)

- `EditorCustomXmlWrapper` carries `w:uri`, `w:element`, serialized
  `w:customXmlPr` (placeholder + `w:attr` in schema order) and preserved unknown
  attributes. The field is attached to runs and block nodes, outermost first,
  exactly like `sdtWrappers`.
- `src/import/docx/customXmlWrappers.ts` parses the wrapper; body, nested-block
  and run import unwrap the content and prepend the wrapper so it renders and
  edits normally. `customXmlWrapperXml.ts` re-emits the wrapper canonically;
  known Office extension namespaces are declared when needed.
- Unknown prefixes and table/row/cell wrappers remain source-backed and
  preserve-only. `render` stays `missing` in the capability seed.

### Evidence

- `tests/vitest/__tests__/import/docxCustomXmlWrappers.test.ts` — typed parse,
  block round-trip with `w15:customAttr`, placeholder/attr retention after a
  text edit, and inline wrapper round-trip. Seed row `customXml@p` records the
  exact case names.

## Slice D — documented binding-conflict policy (2026-11-29)

- `EditorDocument.settings.contentControlBindingPolicy` selects the policy:
  - `fail-closed` (default) rejects the whole transaction when two controls
    bound to one XML value diverge, preserving the previous fail-closed safety;
  - `document-order` is an explicit deterministic opt-in that adopts the first
    edited value in document order and validates it for every peer before
    writing. Store-only value changes never override an explicit edit.
- `resolveBindingConflict()` is a pure, exported policy function. Unknown
  policies fall back to `fail-closed`, so a future/unknown value cannot widen
  writes.

### Evidence

- `tests/vitest/__tests__/export/docxCustomXmlBindingEndToEnd.test.ts` —
  `resolves divergent alias edits by document order when the policy opts in`
  proves both peers and the backing store converge on the first edited value,
  with undo restoring both; the existing fail-closed case still rejects.

## Slice A (UI) — Ribbon authoring surface (2026-11-29)

- `ContentControlPanel` is an in-ribbon payload picker for
  `insertContentControl`: subtype (including picture/group/equation/list/date),
  alias, tag, comma-separated list items and checked state. It validates the
  payload with the same shape rules as the command group before dispatch.
- The `insert` tab's `controls` group uses a split tile: the main button inserts
  a default text control, the chevron opens the typed picker. Placement and the
  catalog rows for seven content-control kinds are registered; the ribbon and
  icon inventories are refreshed in the same commit.
- `scripts/verify-ribbon-content-control.mjs` qualifies insert, panel-authored
  combo box, lock refusal and DOCX round-trip across light/dark layouts. It is
  dispatched by `RIBBON_SUITE=content-control` in `verify-ribbon-ci.mjs` and run
  by `.github/workflows/content-control-browser.yml` on chromium/firefox/webkit.

### Evidence

- Local run: `RIBBON_BROWSER=chromium RIBBON_SUITE=content-control npm run
  test:ribbon:ci` → `Verified content-control authoring in 2 Ribbon layouts.`
- `render` remains `missing` in the capability seed: browser checks prove UI
  behavior, not licensed Word visual fidelity.

## Slice B — widget metadata and glossary resolution (2026-11-29)

- `describeContentControlWidget()` exposes typed metadata for text, picture,
  group, equation, list, date and glossary-backed controls. It does **not**
  claim widget painting or Word visual fidelity.
- `resolveGlossaryBuildingBlock()` reads an imported `word/glossary/document.xml`
  part and resolves `w:placeholder/w:docPart/@w:val` to the matched part's text
  without fetching external targets or executing content. Missing, unknown or
  malformed glossary data fails closed to `undefined`.
- Capability row `placeholder@sdtPr` records import/preserve evidence with
  render/edit/export still `missing`.

### Evidence

- `tests/vitest/__tests__/core/contentControlWidgets.test.ts` — widget
  descriptors, docPart resolution and three fail-closed cases.

### Remaining in OX-012

- A building-block gallery UI, relationship remapping on insertion, and Word
  open/save evidence for the binding policy and custom-XML wrappers.
