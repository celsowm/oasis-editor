# Oasis Dark Mode 2.0

Status: first implementation slice committed; browser and CI evidence pending.

## Goal and invariants
Theme all application chrome without changing the document model, selection, history, explicit document colors, DOCX/PDF output or print. Keep white paper by default. Never apply a global inversion filter. Retain the existing light/dark API and host defaults.

## Delivery sequence
1. Inventory literal CSS colors and inline styles; classify as chrome, document paint, semantic status, or preview. Capture baseline light/dark screenshots at desktop and mobile widths.
2. Consolidate semantic surface, input, border, ruler and workspace tokens. Preserve light defaults where possible. Fix white-on-white font controls, workspace, ruler and status bar first.
3. Theme the entire playground, including header and rail. Persist the explicit preference; storage failure must not prevent switching. Keep the selector beside shell selection and preserve live runtime.
4. Audit ribbon, classic toolbar, inline, balloon, menus, dialogs, portals, disabled/hover/focus states and accessibility contrast. Keep document previews faithful (white preview with dark ink).
5. Audit workspace, scrollbars, zoom, outline, review/comments and proofing. Verify no dark chrome changes paper paint.
6. Consider an opt-in system theme resolved by matchMedia with cleanup and host overrides. Extend the API only with documented compatibility and tests.
7. Design optional independent dark paper appearance. Separate display-only automatic ink and background mapping from explicit document colors. Prove render/export isolation before shipping; no blanket canvas inversion.
8. Qualify across Chromium, Firefox and WebKit, pt-BR and English, document/classic/inline/balloon, narrow and wide screens, light/dark and optional dark paper. Capture actual screenshots and compare exports semantically. Verify CI and deployed Pages.

## First slice
Semantic CSS tokens, document workspace and status, ruler colors, toolbar and plugin input surfaces, site chrome and persistent light/dark selection. A production smoke test covers theme propagation, stable editor root, shell changes and persistence. This is not evidence of full visual parity or successful CI.

## Acceptance
- Readable enabled controls and WCAG AA text contrast where applicable; visible keyboard focus.
- No mismatched white chrome in dark mode except intentional document previews and third-party badges.
- Theme changes do not reload the editor or mutate content; export and print remain independent.
- Menus and portals inherit owning editor theme, including multiple editor instances.
- Light mode regressions reviewed; browser matrix and deployment verified.
- Optional system and dark paper modes remain separate follow-up deliverables.
