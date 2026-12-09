# Changelog

All notable user-facing changes to **Pro Designer** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.3.0] - 2026-12-09

### Added

- **`pds-workspace` Skill & Multi-Tier Storage Cascade:** Added `pds-workspace` and `resolve-workspace.mjs` to resolve `themesDir`, `casesDir`, and `prototypesDir` across `--config` > `.pro-designer/config.json` > `.pro-designer.json` > `~/.config/pro-designer/config.json` (`$XDG_CONFIG_HOME`, falling back to `$PLUGIN_DATA/config.json` when absent), perform physical `withinProject` / `insideSrc` containment checks, discover assets safely, and inspect `.pro-designer/` Git ignore state read-only without editing `.gitignore`.
- **Standalone & Gemini Web App Skill Releases:** `scripts/build-dist.ts` and `.github/workflows/release.yml` now publish changed standalone `<skill-name>.zip` archives (with `SKILL.md` directly at each archive root) alongside `pro-designer-0.3.0.zip`, plus `<skill-name>-gemini.zip` variants with `scripts/` stripped for convenient Gemini Web App upload.

### Changed

- **Skill-Root Relative Script Execution & Skill-Level Delegation:** Migrated all script-bearing skills from `${PLUGIN_ROOT}/skills/...` and cross-skill script invocations to skill-root relative `scripts/<file>.mjs` paths and skill-level delegation, passing `--project <dir>` or inferred workspace roots so browser and image workflows work seamlessly from installed skill directories.
- **Ephemeral Scratchpad vs. Long-Lived Contracts:** Kept `.pro-designer/` (`workspace/`, `handoff/`, local `config.json`) ephemeral with deferred `.gitignore` / `.git/info/exclude` reminders, moved reusable Theme Skills and Case Suites to configurable `themesDir` / `casesDir`, and redefined Visual Prototypes (`pds-visual-prototyper`) as long-lived visual contracts physically isolated outside production `src/` (default suggestion `design/prototypes`).

### Fixed & Security

- Hardened symlink containment across `pds-workspace` (segment-exact path boundary checks, POSIX symlink traversal before `..` collapse, consistent `--config` validation/read-write target, 64 KiB config cap, exit `2` on flag-as-value errors) and `pds-theme-compiler` (`assertSafeOutputDirs` + post-`mkdirSync` `realpathSync` verification).
- Restricted incremental release tag baselines in `release.yml` to published stable GitHub Releases with strict SemVer 2.0.0 §9 validation and repository-internal symlink checks on archive outputs and README updates.

## [0.2.0] - 2026-12-08

### Removed

- Removed the bundled `openrouter-image` MCP server and root `mcp.json`. `pds-theme-explorer` and `pds-design-distiller` now use a host-agnostic image generation priority (host native image tool or user-configured image MCP, falling back to designer-supplied `moodboard.png`).

### Security

- Hardened Playwright browser navigation in `pds-design-distiller`, `accessibility-audit`, and `pds-handoff`: unified IPv4/IPv6 private/loopback address checks (including hex IPv4-mapped forms), scoped loopback access to the explicit initial port, preserved native browser redirect origins while dropping loopback authorization on off-loopback hops, and tightened Playwright module loading.
- Blocked symlink traversal and symlink overwrite targets across `pds-theme-compiler`, `build-studio.mjs`, and `build-workbench.mjs`, and enforced strict PNG bounds checks and HTML/XSS escaping.
- Hardened `release.yml` to separate read-only verification/build from least-privilege `contents: write` publishing, validate SemVer tags via `env`, and pass `GH_REPO` explicitly.

### Fixed

- `pds-design-distiller`: separated web background/foreground sampling, added CSS Color 4 (`oklch()`, `color(display-p3 ...)`, named colors) with Porter-Duff alpha compositing over element backdrops, and decoded PNG `tRNS` transparency.
- `accessibility-audit`: aligned APCA calculation with the APCA-W3 luminance curve and failed closed when required color roles are missing.
- `design-md`: hardened YAML parsing and cycle detection, tightened CSS Color 4 / dimension / font-size / `letterSpacing: normal` validation, validated finite `oklch` scaffold inputs, and bounded `lint`/`diff` stdout within 10k chars.
- `pds-theme-compiler` & `pds-theme-explorer`: pre-validated required 5-role color maps before writing outputs (preventing partial clobbering on error), fixed dark-first dual polarity and code-fence sanitization, preserved Studio slider focus, and decoded PNG `tRNS` in Studio.

## [0.1.0] - 2026-12-08

### Added

- **Agent Plugins v1.0.0 Foundation:** Portable root package manifest (`plugin.json`), `mcp.json`, Apache-2.0 `LICENSE`, custom `PD` Bezier drafting line-art `assets/icon.png` (`512x512`), and bilingual documentation (`README.md` and `README.zh-CN.md`).
- **Workflow Skills (`pds-*`):**
  - `pds-design-distiller`: Extracts measured Oklch, typographic, and spatial telemetry from reference posters, screenshots, or web pages, separates facts from inferences, blends designer twists, and seeds derivative theme workspaces without pixel copying.
  - `pds-theme-explorer`: Creates or refines moodboards, extracts 5-role Oklch palettes with sRGB gamut mapping, builds the serverless interactive `studio.html` (live pin drag, role swap, APCA Lc + WCAG readout), and drives cross-medium case probing in `workbench.html`.
  - `pds-case-builder`: Authors reusable, zero-template multi-medium aesthetic Case Suite benchmarks (Web, print poster, motion, 3D).
  - `pds-theme-compiler`: Packages converged explorations into standalone Theme Skills anchored by a Google Labs-compliant zero-loss `DESIGN.md`, slim router `SKILL.md`, progressive `theme.css` / `palette.json` tokens, and a 16:9 `palette-spec.png` card.
  - `pds-visual-prototyper`: Inspects target project stacks and builds isolated, zero-business-logic multi-viewport visual prototypes.
  - `pds-handoff`: Captures desktop/mobile screenshots and verifies 5-section `HANDOFF.md` specs free of production template bloat.
- **Craft Skills (Objective Design-Engineering Instruments):**
  - `typography-mechanics`: Open-source font constraint filtering, fluid `clamp()` scales, CJK/Latin `size-adjust` metrics, serverless `type-specimen.html`, and font-loading verification.
  - `oklch-color-ops`: Hue-locked APCA/WCAG lightness solving, tonal ramps, semantic status tokens, uniform-lightness chart palettes, and Oklab CSS clustering.
  - `accessibility-audit`: APCA/WCAG contrast matrices, 4-mode color-vision deficiency simulation, photosensitive flash checks, and live Playwright DOM target/focus audits.
  - `design-md`: Offline scaffolding, linting (YAML schema, token resolution, component contrast, canonical 10-section sequence, `@`-references), version diffing, and W3C DTCG / Tailwind / CSS variable export for Google Labs `DESIGN.md`.
- **Bundled MCP Server:**
  - `openrouter-image`: Portable stdio MCP server exposing `generate_image` as a fallback moodboard/reference generator when `OPENROUTER_API_KEY` is configured.
