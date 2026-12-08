---
name: pds-theme-compiler
description: "Distills an explored .pro-designer/workspace/ into a standalone, zero-boilerplate Theme Skill (SKILL.md, DESIGN.md, tokens/, visuals/, and emergent references/). Use after case probing converges to package a portable theme. Not for tuning moodboards (pds-theme-explorer) or building app prototypes (pds-visual-prototyper)."
license: Apache-2.0
compatibility: Requires Node.js >= 20 and Playwright Chromium for 16:9 palette-spec.png rendering.
---

# Theme Compiler (Step 4)

Package converged aesthetics into an isolated Theme Skill that gives downstream project agents decisions, rationale, tokens, and visual anchors without exploration-phase noise or case code.

## Procedure

1. Confirm `.pro-designer/workspace/palette.json`, `moodboard.png`, and `aesthetic-decisions.md` reflect the latest converged edits from Step 3.
2. Run [compile-theme.mjs](scripts/compile-theme.mjs) (`--help` for flags) to generate deterministic `tokens/palette.json`, `tokens/theme.css`, `DESIGN.md`, and `visuals/moodboard.png`:

   ```bash
   node "${PLUGIN_ROOT}/skills/pds-theme-compiler/scripts/compile-theme.mjs" \
     --workspace .pro-designer/workspace \
     --out <theme-skill-dir> \
     --name <theme-name>
   ```
3. Render the final 16:9 static specification card `visuals/palette-spec.png` via [render-palette-card.mjs](scripts/render-palette-card.mjs):

   ```bash
   node "${PLUGIN_ROOT}/skills/pds-theme-compiler/scripts/render-palette-card.mjs" \
     --palette <theme-skill-dir>/tokens/palette.json \
     --out <theme-skill-dir>/visuals/palette-spec.png
   ```

   (If Playwright Chromium is unavailable, run with `--emit-html` and report `palette-spec.png` as pending local browser render.)
4. Author `<theme-skill-dir>/SKILL.md` (< 500 lines) as the sole required entry point containing:
   - **Aesthetic North Star**
   - **Core Decisions & Rationale** (explicitly stating _why_ each choice exists)
   - **Anti-Patterns / Don'ts** distilled from Step 3 dead ends
   - **Color Roles, Typography, Spatial Rhythm & Token Usage** pointing to `tokens/theme.css`, `tokens/palette.json`, `visuals/moodboard.png`, and `visuals/palette-spec.png`
5. **Emergent references only:** omit `references/` when `SKILL.md` covers everything cleanly. Create `references/<emergent-topic>.md` with conditional read pointers only for bulky, task-specific parameters (e.g., film-grain shader constants, chart palettes, Remotion timing curves) that actually emerged.
6. **Zero sandbox leakage:** never copy `_cases_sandbox/` files or `.html`/`.jsx`/`.tsx`/`.vue`/`.svelte`/`.js`/`.ts` template code into `<theme-skill-dir>`. Run verification:

   ```bash
   node "${PLUGIN_ROOT}/skills/pds-theme-compiler/scripts/compile-theme.mjs" \
     --verify-only \
     --dir <theme-skill-dir>
   ```
7. **Optional Google Stitch interop:** when Stitch MCP is mounted and requested, export/import `DESIGN.md` only; never let Stitch override `tokens/` or inject template code.

Done when: `compile-theme.mjs --verify-only` exits `0`, `SKILL.md` + `DESIGN.md` + `tokens/` + `visuals/` exist, and zero `_cases_sandbox` code is present.
