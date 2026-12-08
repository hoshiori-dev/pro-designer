# Changelog

All notable user-facing changes to **Pro Designer** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
