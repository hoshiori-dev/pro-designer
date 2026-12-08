---
name: pds-visual-prototyper
description: "Sniffs a target project's real frontend stack and builds pure-aesthetic isomorphic visual prototypes under /_visual_prototypes/ using mounted Theme Skill tokens and static mock data. Use after mounting a Theme Skill in an app repo. Not for exploration (pds-theme-explorer) or HANDOFF.md generation (pds-handoff)."
license: Apache-2.0
---

# Isomorphic Visual Prototyper (Step 5)

Validate a Theme Skill on a real view using the project's actual frontend stack before writing production business logic or state architecture.

## Procedure

1. **Sniff the real stack:** inspect `package.json`, build/styling configs (Tailwind, CSS Modules, UnoCSS, Sass, Three.js, Remotion), and existing UI primitives before writing any file.
2. **Isomorphic constraint:** write prototypes strictly in the project's installed stack and styling system. Never introduce a new package or UI library without explicit designer approval. Never invoke Google Stitch or Claude Design MCPs in Step 5—external cloud templates break stack isomorphism.
3. **Focus on aesthetics and feel:** place prototype routes or files under `/_visual_prototypes/` using static mock data. Keep structure flat and fast to iterate; skip production state management, API wiring, and premature component abstraction.
4. **Token closed loop:** consume the mounted Theme Skill's `tokens/theme.css` or `tokens/palette.json` variables exclusively—forbid hardcoded hex/oklch literals. If prototyping requires adjusting a token, update the project's theme token source and Theme Skill together.
5. Run the prototype locally and iterate visually with the designer until approved.

Done when: the prototype renders cleanly under `/_visual_prototypes/` using only project-installed stack primitives, mock data, and Theme Skill tokens with zero wild color literals.
