---
name: accessibility-audit
description: "Runs script-backed perceptual and accessibility audits across web, poster, motion, and 3d media: APCA/WCAG contrast matrices, Protanopia/Deuteranopia/Tritanopia/Achromatopsia confusion detection, photosensitive flash checks, and Playwright live DOM checks. Use when auditing readability, color blindness safety, or motion hazards. Not for generating HANDOFF.md bundles (pds-handoff) or silently modifying theme colors."
license: Apache-2.0
compatibility: Requires Node.js >= 20 (or Bun >= 1.1) for a11y-audit.mjs; Playwright Chromium required only for live dom subcommand.
---

# Cross-Medium Accessibility Audit

Measure objective readability, color-vision deficiency (CVD) separation, and motion safety across `web`, `poster`, `motion`, and `3d` deliverables without unilaterally changing aesthetic choices.

## Procedure

1. **Select medium-appropriate checks using [a11y-audit.mjs](scripts/a11y-audit.mjs)** (`--help` for flags; pass absolute project paths for file arguments since commands run from the skill root):
   - **Palette & CVD audit (`palette`, all media):** when no explicit `--palette` path is provided, consult `pds-workspace` to locate `.pro-designer/workspace/palette.json` or `tokens/palette.json` under `themesDir` / mounted themes, then evaluate APCA Lc / WCAG 2.1 contrast and simulate Protanopia, Deuteranopia, Tritanopia, and Achromatopsia to flag collapsing role pairs:
     ```bash
     node scripts/a11y-audit.mjs palette \
       --palette <project-root>/.pro-designer/workspace/palette.json --medium web
     ```
   - **Motion & caption audit (`motion`, `motion`/`3d`/`web`):** verify flash frequency vs. luminance delta against WCAG 2.3.1 (`<= 3 flashes/s` or `< 0.10` luma delta) and caption reading speed (`<= 15 chars/s`).
   - **Live DOM audit (`dom`, `web` or `3d` canvas):** when Playwright Chromium is installed, pass `--project <project-root>` to `node scripts/a11y-audit.mjs dom` to verify live interactive target boxes (`>= 24x24px`) for `web` or `<canvas>` accessible labels for `3d`; skip irrelevant DOM widget checks on static `poster` deliverables. (If Playwright Chromium is unavailable, mark `dom` as unverified rather than guessing contrast from source text.)
2. **Present objective findings + numeric remediation options:** never auto-rewrite colors or layouts during an audit. For each finding, list measured values alongside 2–3 concrete options (e.g., adjust `L`, apply large-text threshold, add non-color stroke/shape cues, or mark decorative exemption) and wait for the designer's decision.

Done when: applicable `a11y-audit.mjs` checks have executed, every finding reports measured numbers plus explicit remediation options, and no unapproved visual edit was applied.
