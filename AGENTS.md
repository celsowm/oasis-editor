# AGENTS.md

Guidance for AI coding agents working in this repository. This is a living
document: add conventions you discover as you go.

## Type-only imports for command payloads

The repo has a consistent rule for referencing a command-payload type (or any
other exported type) from a `.ts` module:

- **Type-only positions** (interface fields, annotations, `publicCommandTypes`,
  capabilities): use a top-level `import type { ... } from "<module>"` at the
  top of the file, NOT the inline `import("<module>").Type` form.

  ```ts
  // good
  import type { TableBorderPreset, TableRowHeight } from "@/core/commands/table.js";

  interface Cap {
    preset: TableBorderPreset;
    height: TableRowHeight;
  }
  ```

- **Value casts inside command-group handlers** (where adding a full import just
  for a cast would be noise): the inline `import("<module>").Type` form is the
  established idiom.

  ```ts
  // good — existing pattern in essentialsCommandGroups/table.ts
  p as import("@/core/commands/table.js").TableBorderPreset
  p as import("@/core/commands/table.js").TableCellMargins
  ```

Rule of thumb: if the type is written where a *declaration* lives, use top-level
`import type`. If it appears only as an *inline cast of a value*, the inline
form matches the codebase.

## Slice/shipping conventions

- SOLID code; separate the core command + tests from the wiring/parity in
  distinct commits (core first, then wiring).
- Gates before push: `npm run typecheck`, `npm run lint` (clean in changed
  files), non-UI vitest, `npm run audit:ribbon`, then `git pull --rebase`, then
  push.
- Reformatting toolbar/ribbon files (Prettier renaming, `npm run format`,
  prettier-sweep commits) invalidates the pinned icon inventory. CI runs
  `npm run audit:ribbon:icons`, which is not in the gate list above, so a
  broadband reformat will pass locally and fail "Build and Deploy Demo" with
  "Stale icon inventory". Run `npm run audit:ribbon:icons:write` in the same
  commit as the reformat.
- Before another push, wait for both the Build and Deploy and Publish workflows
  for the current `main` head to finish. Publish may push a release commit and
  tag after publishing to npm; racing that push can leave the published tag
  detached from `main` and fail the workflow.
- `.tsx`/Solid UI tests run in this harness via `npx vitest run --project ui`
  (86 files / 457 tests in the jsdom project). If that project is unavailable,
  CI's `npm test` is the authority.
- Long locale line keys must be prettier-wrapped (`eslint --fix` on locale
  files).
