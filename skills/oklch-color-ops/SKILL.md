---
name: oklch-color-ops
description: "Executes deterministic Oklch color engineering on explicit anchor colors or existing codebases: hue-locked APCA/WCAG contrast lightness solving, anchor-derived tonal scales, semantic status tokens, equal-lightness data-viz palettes, and Oklab delta-E CSS color clustering. Use when tuning contrast mathematically or auditing legacy CSS colors. Not for moodboard or adjective-driven theme exploration (pds-theme-explorer) or final Theme Skill packaging (pds-theme-compiler)."
license: Apache-2.0
compatibility: Requires Node.js >= 20 (or Bun >= 1.1) for bundled color-ops.mjs script.
---

# Oklch Color Operations

Perform deterministic perceptual color math on explicit color values or existing codebases without overriding the designer's aesthetic intent.

## Procedure

1. **Check the color source of truth first:** when no explicit palette path is provided, consult `pds-workspace` to inspect `.pro-designer/workspace/palette.json` or active Theme Skill `tokens/theme.css` (under `themesDir` or mounted skills). Sync updates through `palette.json` rather than introducing disconnected hex literals.
2. **Select the deterministic operation using [color-ops.mjs](scripts/color-ops.mjs)** (`--help` for flags; pass absolute `<project-root>` paths for `--dir` / `--out-css` since commands run from the skill root):
   - **Contrast solving (`solve-contrast`):** when a foreground/background pair misses target APCA Lc or WCAG contrast, keep hue `H` (and sRGB-clamped chroma `C`) fixed and compute both `darker` and `lighter` passing `L` options:
     ```bash
     node scripts/color-ops.mjs solve-contrast \
       --fg "#F0562A" --bg "#F6F3EC" --target-apca 60
     ```
     Present every valid direction to the designer rather than silently choosing lighter vs. darker.
   - **Anchor derivation (`derive`):** given a designer-locked brand hex or `oklch(...)` anchor, derive `50–950` tonal stops, energy-matched semantic status tokens (`success`, `warning`, `danger`, `info`), and equal-lightness categorical chart colors (`--chart-count`).
   - **Legacy CSS normalization (`audit-css`):** scan an existing project directory for `#hex` and `oklch(...)` literals and cluster near-duplicates by Oklab `ΔE_ok`. Present clusters and occurrence counts for designer sign-off before replacing source values.

Done when: `color-ops.mjs` returns passing math/clusters, no unapproved hue or polarity change was applied automatically, and any workspace `palette.json` remains in sync.
