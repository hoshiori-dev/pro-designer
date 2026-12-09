---
name: pds-theme-explorer
description: "Moodboard creation from scratch, Oklch perceptual palette extraction, serverless studio.html tuning, and multi-medium case probing in .pro-designer/workspace/. Use when exploring a new visual aesthetic, tuning colors, or iterating on cross-medium cases. Not for distilling existing reference posters or websites (pds-design-distiller), creating reusable case suites (pds-case-builder), or compiling final Theme Skills (pds-theme-compiler)."
license: Apache-2.0
compatibility: Requires Node.js >= 20 (or Bun >= 1.1) for bundled Oklch and HTML builder scripts.
---

# Theme Explorer (Steps 1–3)

Explore aesthetics iteratively inside `.pro-designer/workspace/` as a mutable living draft until the moodboard, `palette.json`, and `aesthetic-decisions.md` converge across media.

> **Entering from `pds-design-distiller`:** if `.pro-designer/workspace/` already contains distilled `palette.json`, newly synthesized `moodboard.png`, and `design-study.md`, skip Step 1 and Step 2.1 (`extract`)—preserve the seeded `palette.json` (run `scripts/palette-engine.mjs validate` if needed), start at **Step 2.3 (`build-studio.mjs`)** for studio tuning, and continue to **Step 3 (Case Probing)**.

## Step 1: Moodboard Creation

1. Capture the designer's qualitative direction (tone, medium mix, breathing room, contrast feel).
2. Generate or source `.pro-designer/workspace/moodboard.png` using this channel priority:
   - **First choice:** host Coding Agent's native image generation tool or any user-configured image generation MCP server.
   - **Fallback (no image tool available):** craft a detailed moodboard prompt for the designer to generate externally and save to `.pro-designer/workspace/moodboard.png` (or pivot to `pds-design-distiller` from existing references).
   - **Optional design MCP:** Google Stitch or Claude Design MCP only when mounted and requested by the designer for canvas inspiration or clean SVG accents. Never bypass Step 2's local Oklch engine with external MCP outputs.
3. Review with the designer and refine until `.pro-designer/workspace/moodboard.png` is approved.

Done when: `.pro-designer/workspace/moodboard.png` exists and is approved by the designer.

## Step 2: Oklch Baseline & Serverless Studio

1. **(Scratch moodboards only—skip if `palette.json` was already seeded by `pds-design-distiller`):** resolve workspace paths to absolute `<project-root>` paths before running [palette-engine.mjs](scripts/palette-engine.mjs) (`--help` for flags, since commands run from the skill root) to cluster `moodboard.png` in Oklch space and write `.pro-designer/workspace/palette.json`:

   ```bash
   node scripts/palette-engine.mjs extract \
     --image <project-root>/.pro-designer/workspace/moodboard.png \
     --out <project-root>/.pro-designer/workspace/palette.json
   ```
2. **Single-polarity default:** keep `polarity: "single"` unless the designer explicitly asks for dual Light/Dark web modes (`--polarity dual`).
3. Compile the serverless interactive studio via [build-studio.mjs](scripts/build-studio.mjs):

   ```bash
   node scripts/build-studio.mjs \
     --workspace <project-root>/.pro-designer/workspace
   ```

   Open or return the local path to `.pro-designer/workspace/studio.html` immediately; never start a persistent HTTP server.
4. When the designer saves an edited `palette.json` from `studio.html`, run `palette-engine.mjs recompute` to keep `srgbHex`, `linearRgb`, `tonalScales`, and `contrastAudit` in sync.

Done when: `palette.json` passes `palette-engine.mjs validate` and `studio.html` is generated without leaving a running process.

## Step 3: Case Suite Probing & Bidirectional Convergence

1. **Pre-consensus before code:** write initial typography pairings, spacing rhythm, motion physics, and 3D lighting assumptions into `.pro-designer/workspace/aesthetic-decisions.md` so all cases share one hypothesis.
2. Consult `pds-workspace` to discover Case Suite Skills in resolved `casesDir` and `.agents/skills/`, or build zero-boilerplate cases from scratch under `.pro-designer/workspace/_cases_sandbox/<case-id>/` consuming variables derived from `palette.json`. Dispatch parallel subagents per case when supported; otherwise build sequentially.
3. Build the panoramic comparison page via [build-workbench.mjs](scripts/build-workbench.mjs):

   ```bash
   node scripts/build-workbench.mjs \
     --workspace <project-root>/.pro-designer/workspace
   ```
4. **Bidirectional loop:**
   - Palette fails under a real case -> update `palette.json` (and re-run `recompute` / `build-workbench.mjs`).
   - A case yields an unexpected layout or motion breakthrough -> record the decision and _why_ in `aesthetic-decisions.md` first, then refresh affected cases.
5. **Deferred `.gitignore` advice:** never edit `.gitignore` or `.git/info/exclude`; when finishing a task that writes to `.pro-designer/`, check `git.shouldSuggestGitignore` via `pds-workspace` and advise the designer post-task if `.pro-designer/` is not ignored.

Done when: `moodboard.png`, valid `palette.json`, `aesthetic-decisions.md`, `studio.html`, and `workbench.html` are saved and approved by the designer.
