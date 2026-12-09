---
name: pds-handoff
description: "Captures multi-viewport prototype screenshots and writes + verifies .pro-designer/handoff/<view>/HANDOFF.md as a logical Chinese Wall for production engineering. Use after a visual prototype is approved. Not for writing prototypes (pds-visual-prototyper) or packaging themes (pds-theme-compiler)."
license: Apache-2.0
compatibility: Requires Node.js >= 20; Playwright Chromium required for live screenshot capture.
---

# Visual Handoff & Chinese Wall (Step 5 -> 6)

Translate an approved visual prototype (located via `pds-workspace` `prototypesDir`, or explicit designer path rather than assuming `src/`) into an ephemeral specification-only handoff bundle under `.pro-designer/handoff/<view-name>/` so production features are engineered cleanly rather than copy-pasted from flat prototype DOM trees.

## Procedure

1. Capture multi-viewport and interactive state screenshots into `.pro-designer/handoff/<view-name>/snapshots/` via [capture-and-verify.mjs](scripts/capture-and-verify.mjs) (`--help` for flags; pass absolute `<project-root>` paths since commands run from the skill root):

   ```bash
   node scripts/capture-and-verify.mjs capture \
     --url <local-prototype-url> \
     --handoff-dir <project-root>/.pro-designer/handoff/<view-name> \
     --project <project-root>
   ```

   (If Playwright Chromium is unavailable, capture or save `snapshots/*.png` manually and proceed to verification. If an approved static prototype lives outside `<project-root>`, serve it over a local loopback HTTP preview such as `http://127.0.0.1:<port>`, since `file://` capture only permits `--project` and temp directories.)
2. Write `.pro-designer/handoff/<view-name>/HANDOFF.md` containing exactly these five sections:
   - **Visual Truth Snapshots:** relative links to `snapshots/*.png` (desktop, mobile, hover/focus/active states) and key visual notes.
   - **Verified Stack & Base Primitives:** exact import paths of project UI primitives and helpers verified compatible during prototyping.
   - **Layout & Token Mapping:** semantic region breakdown (Grid/Flex structure, responsive collapse, bound Theme Skill tokens).
   - **Motion & Material Parameter Dictionary:** tuned numeric parameters (spring `{ stiffness, damping, mass }`, bezier curves, durations, or Three.js light/PBR values).
   - **Unprototyped Edge-Case Fallback:** instruct production developers to derive empty/error/loading states from the active Theme Skill's rationale and tokens rather than inspecting `<prototype-dir>`.
3. **Source-tree ban:** never paste HTML, JSX, Vue, or Svelte tag trees longer than 3 lines into `HANDOFF.md`; express structure through layout/token mapping instead. Never invoke Google Stitch or Claude Design MCPs during handoff or production.
4. Run the compliance gate before marking handoff ready:

   ```bash
   node scripts/capture-and-verify.mjs verify \
     --handoff-dir <project-root>/.pro-designer/handoff/<view-name>
   ```
5. Leave the production execution setup (fresh session, subagent, or current session) to the designer; preserve `<prototype-dir>` as a long-lived visual contract (never delete prototypes without explicit designer request). Never edit `.gitignore` or `.git/info/exclude`; check `git.shouldSuggestGitignore` via `pds-workspace` and remind the designer post-task if `.pro-designer/` is unignored in Git.

Done when: `snapshots/*.png` and `HANDOFF.md` exist and `capture-and-verify.mjs verify` exits `0`.
