---
name: design-md
description: "Scaffolds, lints, diffs, and exports Google Labs DESIGN.md specifications (YAML design token schema plus canonical 10-section markdown rationale) to W3C DTCG, Tailwind, or CSS variables without making aesthetic decisions. Use when authoring, validating, comparing, or exporting DESIGN.md files. Not for reverse-engineering visual references into new themes (pds-design-distiller) or moodboard theme exploration (pds-theme-explorer)."
license: Apache-2.0
compatibility: Requires Node.js >= 20 (or Bun >= 1.1) for bundled design-md.mjs script.
---

# DESIGN.md Mechanics

Create, validate, compare, and export compliant Google Labs `DESIGN.md` specifications using [design-md.mjs](scripts/design-md.mjs) (`--help` for flags). Never override aesthetic decisions silently; report lint failures and exact schema violations.

## Format & Zero-Loss Placement Rules

- **Dual layer:** YAML design tokens live in top `---` frontmatter or interleaved ` ```yaml ` blocks inside their matching `##` section. Never define the same top-level key (`version`, `name`, `description`, `omitted`, `colors`, `typography`, `rounded`, `spacing`, `motion`, `components`) twice across blocks.
- **Required fields:** `name` and at least `colors.primary` (top-level or nested group) unless `colors` is listed in `omitted`.
- **No name collisions:** Never mix flat hyphenated and nested grouped keys that flatten identically (e.g. `colors.primary-light` alongside `colors.primary.light`).
- **Canonical `##` section order (omit irrelevant ones, keep relative order):**
  1. `Overview` (or `Brand & Style`)
  2. `Colors`
  3. `Typography`
  4. `Layout` (or `Layout & Spacing`)
  5. `Elevation & Depth` (or `Elevation`)
  6. `Shapes`
  7. `Motion & Micro-interaction` (or `Motion & Micro-interactions`, `Motion`)
  8. `Voice & Content Strategy`
  9. `Components`
  10. `Do's and Don'ts`
- **Rich metrics in prose:** Use `###` subheadings inside `## Colors` for role area-weight ratios (`60/20/10/7/3%`), P3 gamut notes, tonal curve settings, and APCA Lc + WCAG contrast tables so zero perceptual data is lost.
- **External `@`-references:** Write relative paths inside inline code spans (e.g. `` `@tokens/palette.json` ``, `` `@visuals/moodboard.png` ``). Use `@components/*.html` only in standalone app repositories—never inside portable zero-template Theme Skills (where `components` stays token-only or listed under `omitted`).

## Procedure

Resolve all `--file`, `--palette`, and `--out` arguments to absolute project or theme paths before running `node scripts/design-md.mjs` (commands execute from the skill root):

1. If no explicit `DESIGN.md` or `palette.json` path is provided, consult `pds-workspace` to locate themes under `themesDir` or mounted Theme Skills. Scaffold a clean baseline if starting from scratch or an existing `palette.json`:
   ```bash
   node scripts/design-md.mjs scaffold \
     --name "<Theme Name>" \
     --out <project-root>/DESIGN.md \
     --palette <abs-theme-dir>/tokens/palette.json
   ```
2. Validate structure, YAML keys, token references (`{path.to.token}`), component contrast, heading sequence, and `@`-references offline:
   ```bash
   node scripts/design-md.mjs lint --file <project-root>/DESIGN.md
   ```
   (When online and requested, cross-check with `npx -p @google/design.md designmd lint <project-root>/DESIGN.md`.)
3. Compare versions for regressions or export tokens (`dtcg`, `css-tailwind`, `json-tailwind`, `css-vars`):
   ```bash
   node scripts/design-md.mjs export \
     --file <project-root>/DESIGN.md \
     --format css-tailwind \
     --out <project-root>/theme.css
   ```

Done when: `design-md.mjs lint --file <DESIGN.md>` exits `0` with `0` errors and `0` `broken-ref` warnings.
