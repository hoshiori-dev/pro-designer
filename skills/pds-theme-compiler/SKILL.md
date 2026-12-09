---
name: pds-theme-compiler
description: "Distills an explored .pro-designer/workspace/ into a standalone, zero-boilerplate Theme Skill with Google Labs-compliant DESIGN.md, slim router SKILL.md, deterministic tokens/, visuals/, and emergent references/. Use after case probing converges to package a portable theme. Not for tuning moodboards (pds-theme-explorer) or standalone DESIGN.md lint/export (design-md)."
license: Apache-2.0
compatibility: Requires Node.js >= 20 and Playwright Chromium for 16:9 palette-spec.png rendering.
---

# Theme Compiler (Step 4)

Package converged aesthetics into a portable Theme Skill where Google Labs `DESIGN.md` serves as the single structured specification of tokens, weights, APCA/WCAG metrics, typography/motion rules, and `Do's and Don'ts`, while `SKILL.md` stays a slim operational router (`< 120` lines).

## Procedure

1. Consult `pds-workspace` to resolve `themesDir` (if `source: "unset"` and no `--out` directory was specified, ask the designer where to store the compiled Theme Skill—such as `design/themes/<theme-name>`, `.agents/skills/<theme-name>` for optional auto-discovery, or a personal library—before writing) and verify `.pro-designer/workspace/palette.json`, `moodboard.png`, and `aesthetic-decisions.md` reflect the converged Step 3 baseline.
2. Resolve `--workspace`, `--out`, `--palette`, and `--dir` to absolute paths before running [compile-theme.mjs](scripts/compile-theme.mjs) (`--help` for flags, since commands run from the skill root) to generate `tokens/palette.json`, `tokens/theme.css`, compliant `DESIGN.md`, and `visuals/moodboard.png` in `<abs-theme-skill-dir>` (e.g. `<themesDir>/<theme-name>`):
   ```bash
   node scripts/compile-theme.mjs \
     --workspace <project-root>/.pro-designer/workspace \
     --out <abs-theme-skill-dir> \
     --name <theme-name>
   ```
3. Render the 16:9 static specification card `visuals/palette-spec.png` via [render-palette-card.mjs](scripts/render-palette-card.mjs) (or pass `--emit-html` if Playwright Chromium is unavailable), then re-run `compile-theme.mjs` once so `DESIGN.md` upgrades the spec card link to `@visuals/palette-spec.png`:
   ```bash
   node scripts/render-palette-card.mjs \
     --palette <abs-theme-skill-dir>/tokens/palette.json \
     --out <abs-theme-skill-dir>/visuals/palette-spec.png \
     --project <project-root>
   ```
4. Enrich `<theme-skill-dir>/DESIGN.md` canonical sections (`## Typography`, `## Layout`, `## Elevation & Depth`, `## Shapes`, `## Motion & Micro-interaction`, `## Do's and Don'ts`) by moving concrete explored rules/metrics from workspace decisions into their matching sections instead of keeping generic placeholder text, while preserving the YAML frontmatter, `@`-references, area-weight table, and APCA/WCAG matrix.
5. **Slim router `<theme-skill-dir>/SKILL.md` (`< 120` lines):** do not duplicate token tables or long rules already inside `DESIGN.md`. Include only:
   - YAML `name` and `description`
   - One-paragraph **Aesthetic North Star**
   - **Execution Routing:** instruct consumers to read `DESIGN.md` for tokens, rationale, and `Do's and Don'ts`, apply `tokens/theme.css` (`tokens/palette.json` for programmatic tools), inspect `visuals/moodboard.png` (and `visuals/palette-spec.png` when present), and load any emergent `references/<topic>.md` conditionally.
6. **Emergent references only:** omit `references/` when `DESIGN.md` covers everything cleanly; add `references/<topic>.md` only for bulky medium-specific constants (shaders, Remotion frame curves, multi-chart ramps).
7. **Zero leakage & dual verification:** never copy `_cases_sandbox/`, `_references/`, or `.html`/`.jsx`/`.tsx`/`.vue`/`.svelte`/`.js`/`.ts` files into `<abs-theme-skill-dir>`. Delegate `DESIGN.md` lint verification of `<abs-theme-skill-dir>/DESIGN.md` to the `design-md` skill, and verify package isolation locally:
   ```bash
   node scripts/compile-theme.mjs --verify-only --dir <abs-theme-skill-dir>
   ```
8. **Optional Google Stitch interop:** export/import `DESIGN.md` only; never bypass `tokens/` or inject template markup.

Done when: the `design-md` skill's lint verification of `<abs-theme-skill-dir>/DESIGN.md` and `node scripts/compile-theme.mjs --verify-only` both exit `0`.
