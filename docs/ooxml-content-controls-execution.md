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

### Remaining in OX-012

- Authoring UI surface (Ribbon/menu tile) and browser qualification.
- Editable picture/group/building-block widgets; glossary resolution.
- Semantic `w:customXml` / `w:customXmlPr` wrappers (currently preserve-only).
- Full shared-binding conflict-resolution policy and Word open/save evidence.
