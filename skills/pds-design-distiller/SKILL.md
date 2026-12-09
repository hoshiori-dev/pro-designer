---
name: pds-design-distiller
description: "Distills existing graphic/print images or web pages into measured Oklch, typographic, and spatial telemetry plus inferred aesthetic philosophy, blends the designer's creative twists, and seeds .pro-designer/workspace/ to create a derivative new theme without pixel copying. Use when learning from reference posters, screenshots, or websites to launch a theme. Not for scratch moodboard exploration (pds-theme-explorer) or standalone DESIGN.md linting (design-md)."
license: Apache-2.0
compatibility: Requires Node.js >= 20 (or Bun >= 1.1); Playwright Chromium required for live web telemetry and non-PNG images.
---

# Design Distiller (Reference-to-Theme Entry)

Deconstruct existing visual references (graphic posters, UI screenshots, or web pages), synthesize their governing philosophy alongside the designer's desired creative twists, and seed a brand-new `.pro-designer/workspace/` theme baseline—**never** clone reference layouts, copy, or brand assets verbatim.

## Rules of Engagement

- **Measured vs Inferred separation:** record exact script outputs under `[Measured]` and mark image-only guesses (font family, grid column count, focal rhythm) explicitly as `[Inferred]`. Never fabricate unmeasured CSS measurements.
- **Anti-cloning Chinese Wall:** store raw reference screenshots or captures exclusively inside `.pro-designer/workspace/_references/`. Never copy a reference image directly as `moodboard.png`, and never copy brand logos, copy, proprietary illustrations, or scraped DOM into workspace outputs.
- **No pixel averaging across references:** when studying 2+ references, keep per-reference palettes separate (`primaryIndex` anchors the palette; secondary references contribute structural invariants).
- **Respect site gates:** if a live URL presents a login wall, CAPTCHA, or anti-bot gate, stop immediately and ask the user for a local screenshot or saved HTML/CSS snippet.

## Procedure

1. **Stage raw inputs & measure telemetry:** keep source files inside `.pro-designer/workspace/_references/`, resolve workspace paths to absolute `<project-root>` paths before running [distill-reference.mjs](scripts/distill-reference.mjs) (`--help` for flags, since commands execute from the skill root):
   ```bash
   node scripts/distill-reference.mjs image \
     --input <project-root>/.pro-designer/workspace/_references/poster.png \
     --out <project-root>/.pro-designer/workspace/telemetry.json
   ```
   (For non-PNG images when `--out` is outside `.pro-designer/`, pass `--project <project-root>` so project Playwright resolves. For live URLs or local HTML files, run `node scripts/distill-reference.mjs web --url <url> --out <project-root>/.pro-designer/workspace/telemetry.json --project <project-root>`.)
2. **Capture the designer's delta:** ask concisely what aspects of the reference(s) to preserve and what new direction, twist, mood shift, or target medium to introduce (e.g. warmer accent hue, flipped light/dark polarity, tighter technical density).
3. **Author `.pro-designer/workspace/design-study.md`** organized into three mandatory sections:
   - **Inherit (Core Philosophy & `[Measured]`/`[Inferred]` Ratios):** why the reference works (area-weight balance, contrast tension, negative space, scale ratio).
   - **Mutate / Blend (Designer's Twist):** exact adaptations separating the new theme from the reference.
   - **Discard (Strip List):** specific logos, copy, photography, proprietary art, and layout boilerplate excluded.
4. **Seed workspace & transition into Theme Explorer:**
   - Run `node scripts/distill-reference.mjs seed-workspace --telemetry <project-root>/.pro-designer/workspace/telemetry.json --workspace <project-root>/.pro-designer/workspace` (applying `--hue-shift`, `--flip-polarity`, or `--polarity dual` as needed) to write `.pro-designer/workspace/palette.json`.
   - Synthesize a **new** `.pro-designer/workspace/moodboard.png` reflecting the blended thesis (using the host's native image tool, a user-configured image MCP, or a designer-supplied image from your prompt) and summarize initial hypotheses in `.pro-designer/workspace/aesthetic-decisions.md`.
   - Never edit `.gitignore` or `.git/info/exclude`; check `git.shouldSuggestGitignore` via `pds-workspace` and remind the designer post-task if `.pro-designer/` is unignored in Git.
   - Delegate `studio.html` generation (preserving the seeded `palette.json` without re-extracting) and Step 2/3 continuation directly to the **`pds-theme-explorer`** skill.

Done when: `design-study.md`, `telemetry.json`, valid `palette.json`, newly synthesized `moodboard.png`, and `aesthetic-decisions.md` exist in `.pro-designer/workspace/` and control hands off to `pds-theme-explorer` for Step 2/3.
