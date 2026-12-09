---
name: typography-mechanics
description: "Executes typography engineering without choosing aesthetic styles: filters OFL fonts by objective constraints, generates serverless type-specimen.html comparison sheets, computes fluid clamp() type scales and @font-face size-adjust metrics, and guards Web/Remotion/Canvas/Three.js font loading. Use when setting up font scales, CJK/Latin fallback alignment, or specimen previews. Not for full moodboard theme exploration (pds-theme-explorer) or page layout prototyping (pds-visual-prototyper)."
license: Apache-2.0
compatibility: Requires Node.js >= 20 (or Bun >= 1.1) for bundled type-engine.mjs script.
---

# Typography Mechanics

Execute deterministic typography engineering while keeping all font-pairing and style decisions with the designer.

## Procedure

1. **Sniff active typography/token sources:** consult `pds-workspace` to check `.pro-designer/workspace/` or active Theme Skill `tokens/theme.css` (under `themesDir` or mounted skills) so generated scale tokens land in the project's active token flow without creating duplicate files.
2. **Filter & specimen (when font choice is open):**
   - Collect objective constraints from the designer (category, script coverage such as `cjk-sc`/`latin`, variable axes, tabular numerals).
   - Run [type-engine.mjs](scripts/type-engine.mjs) (`--help` for all flags; pass absolute `<project-root>` paths for `--out` / `--out-css` since commands run from the skill root) `filter` and `specimen` to emit a serverless `type-specimen.html` for visual selection:
     ```bash
     node scripts/type-engine.mjs specimen \
       --fonts "Inter,Newsreader,JetBrains Mono" \
       --out <project-root>/.pro-designer/workspace/type-specimen.html
     ```
   - Never pick a final font family on the designer's behalf when options are open; present `type-specimen.html` and wait for explicit selection.
3. **Fluid scale & fallback metrics (after font/scale parameters are given):**
   - Run `type-engine.mjs scale` to generate responsive `clamp()` CSS tokens (`--pds-type-step--2` through `--pds-type-step-5`) and line-heights.
   - Run `type-engine.mjs metrics` when mixing CJK/Latin or pairing custom web fonts with system fallbacks to emit exact `@font-face` `size-adjust`, `ascent-override`, and `descent-override` rules.
4. **Cross-medium font loading guardrails:**
   - **Web / HTML:** import `@fontsource/*` or declared stylesheet and set `font-display: swap` alongside generated metric overrides.
   - **Remotion:** wrap font loading with `continueRender` / `delayRender` (or `@remotion/google-fonts`) so headless frames never capture fallback glyphs.
   - **Canvas 2D / Three.js:** await `document.fonts.ready` before measuring/drawing Canvas text; verify `.ttf`/`.woff` or MSDF atlas paths exist before Troika/TextGeometry renders.
5. **Deferred `.gitignore` advice:** never edit `.gitignore` or `.git/info/exclude`; if generating temporary previews inside `.pro-designer/`, check `git.shouldSuggestGitignore` via `pds-workspace` and remind the designer post-task when unignored.

Done when: any generated `type-specimen.html`, fluid `clamp()` scale CSS, `@font-face` metric override, and medium-specific loading guard match designer-approved constraints without unapproved font substitutions.
