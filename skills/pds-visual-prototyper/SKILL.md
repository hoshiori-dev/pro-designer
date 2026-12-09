---
name: pds-visual-prototyper
description: "Sniffs a project's frontend stack for engineering pragmatism and builds pure-aesthetic visual prototypes as long-lived visual contracts in prototypesDir outside production src/ using Theme Skill tokens and static mock data. Use after compiling or mounting a Theme Skill. Not for exploration (pds-theme-explorer) or HANDOFF.md generation (pds-handoff)."
license: Apache-2.0
---

# Visual Contract Prototyper (Step 5)

Build a pure-aesthetic visual prototype that acts as a **long-lived visual contract** (alongside functional and architectural specs) guiding production software creation—physically isolated from `src/` to prevent implementation-anchoring contamination.

## Procedure

1. **Resolve contract location & themes via `pds-workspace`:** resolve `prototypesDir` and discover themes from `themesDir` or mounted Theme Skills. If `prototypesDir` is `unset` and no path was supplied in conversation, confirm a parent directory **outside production `src/`** (recommending `design/prototypes`) before writing any file; if `paths.prototypesDir.insideSrc` or `discovered.prototypes.insideSrc` is `true`, refuse placing prototypes inside `src/` and request an isolated path outside `src/`. Before writing files, verify that the final `<prototype-dir>` (including `<view>` and existing parent directories) does not resolve via symlink into `src/` or outside the approved root.
2. **Sniff the real stack for engineering pragmatism:** inspect `package.json`, build/styling configs (Tailwind, CSS Modules, UnoCSS, Sass, Three.js, Remotion), and existing UI primitives so prototype complexity stays realistic for the project's stack. Keep prototype source outside `src/`, never introduce unapproved packages, and never invoke Google Stitch or Claude Design MCPs in Step 5.
3. **Focus on visual specification, not production wiring:** place prototype files under `<prototype-dir>` (defaulting to `<prototypesDir>/<view>/`, or the exact designer-supplied view path outside `src/`) using static mock data; keep structure flat and decoupled from production state management or API wiring.
4. **Token closed loop:** consume the Theme Skill's `tokens/theme.css` or `tokens/palette.json` variables exclusively—forbid hardcoded hex/oklch literals. If prototyping requires adjusting a token, update the theme token source and Theme Skill together.
5. Preview the prototype locally and iterate visually with the designer until approved.

Done when: the visual contract prototype renders cleanly under `<prototype-dir>` outside `src/` using stack-realistic primitives, mock data, and Theme Skill tokens with zero wild color literals.
