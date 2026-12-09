<div align="center">

<img src="assets/icon.png" alt="Pro Designer" width="136" height="136" />

<h1>Pro Designer</h1>

<p>
  <strong>Cross-framework design engineering Agent Plugin</strong><br />
  From moodboard exploration and perceptual Oklch palettes to compiled Theme Skills, isolated visual prototypes, and clean engineering handoffs.
</p>

<p>
  <a href="https://agent-plugins.org"><img src="https://img.shields.io/badge/Agent_Plugins-v1.0.0-162133?style=flat-square" alt="Agent Plugins v1.0.0" /></a>
  <img src="https://img.shields.io/badge/version-0.3.0-4A5568?style=flat-square" alt="Version 0.3.0" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-2B6CB0?style=flat-square" alt="Apache-2.0 License" /></a>
  <img src="https://img.shields.io/badge/priority_hosts-Antigravity%20%C2%B7%20ChatGPT%20%C2%B7%20Codex-1E293B?style=flat-square" alt="Recommended Hosts: Antigravity, ChatGPT, Codex" />
</p>

<p>
  <strong>English</strong> &nbsp;&middot;&nbsp; <a href="README.zh-CN.md">简体中文</a>
</p>

<p>
  <a href="#when-to-use-pro-designer">When to Use</a> &nbsp;&middot;&nbsp;
  <a href="#workflow-overview">Workflow</a> &nbsp;&middot;&nbsp;
  <a href="#whats-included">What's Included</a> &nbsp;&middot;&nbsp;
  <a href="#supported-clients--installation">Installation</a> &nbsp;&middot;&nbsp;
  <a href="#quick-start-prompts">Quick Start</a>
</p>

</div>

---

Pro Designer turns design direction into reproducible engineering artifacts without coupling visual craft to a single frontend framework or leaking aesthetic boilerplate into production code. Explore a visual direction interactively, package it into a portable Theme Skill, validate it on real UI prototypes, and hand off clear visual + token specs to engineering.

## When to Use Pro Designer

<table>
  <thead>
    <tr>
      <th width="50%">Best Fit When&hellip;</th>
      <th width="50%">Skip When&hellip;</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>
        <strong>Starting a new visual identity</strong> &mdash; Turn moodboards or creative briefs into balanced light/dark Oklch palettes, tonal ramps, and typographic scales before touching app code.
      </td>
      <td>
        <strong>Fixing isolated bugs or typos</strong> &mdash; Everyday component fixes, copy edits, or single-token tweaks inside an established design system need no exploration loop.
      </td>
    </tr>
    <tr>
      <td>
        <strong>Refreshing an app UI without risking logic</strong> &mdash; Test layouts and surface aesthetics inside isolated visual prototypes before committing changes to production routes and state.
      </td>
      <td>
        <strong>Implementing backend or non-visual work</strong> &mdash; API endpoints, database migrations, infrastructure, and pure business logic fall outside visual design engineering.
      </td>
    </tr>
    <tr>
      <td>
        <strong>Keeping multiple media coherent</strong> &mdash; Stress-test a theme across Web UI, print posters, motion graphics, and 3D scenes in parallel.
      </td>
      <td>
        <strong>Enforcing an immutable brand kit</strong> &mdash; If colors, fonts, and component patterns are already locked down, use standalone craft checks only where needed.
      </td>
    </tr>
    <tr>
      <td>
        <strong>Auditing typography, color, or accessibility</strong> &mdash; Run objective checks for APCA/WCAG contrast, color-vision safety, type scales, CJK/Latin metrics, and DOM targets anytime.
      </td>
      <td>
        <strong>Expecting one-click automated rewrites</strong> &mdash; Craft instruments surface objective measurements and exact fix options without silently overriding your aesthetic choices.
      </td>
    </tr>
  </tbody>
</table>

## Workflow Overview

Pro Designer separates **aesthetic exploration**, **reusable theme packaging**, **isolated prototyping**, and **engineering handoff** into four focused stages, supported by reusable test cases and objective craft instruments:

```mermaid
flowchart LR
    RD["pds-design-distiller<br/>(Optional: Learn from Poster/Web)"] -.->|thesis & seed + twist| EX
    CB["pds-case-builder<br/>(Optional Custom Suites)"] -.->|case benchmarks| EX
    EX["1. pds-theme-explorer<br/>(Explore & Tune)"] --> CP["2. pds-theme-compiler<br/>(Package Theme Skill)"]
    CP --> VP["3. pds-visual-prototyper<br/>(Isolated UI Prototypes)"]
    VP --> HO["4. pds-handoff<br/>(Visual & Token Spec)"]

    CR["Craft Skills<br/>typography-mechanics · oklch-color-ops<br/>accessibility-audit · design-md"] -.->|on-demand checks| EX
    CR -.->|on-demand checks| VP
    CR -.->|on-demand checks| HO
```

| Stage | Purpose | What Happens | Primary Output |
| :--- | :--- | :--- | :--- |
| **1. Explore** | Settle on colors, mood, and cross-medium feel | Starts from scratch with a moodboard or seeds from `pds-design-distiller` references + your twist, tunes in the palette studio, and probes Web, poster, motion, and 3D test cases. | Approved palette workspace, interactive studio, and converged test cases |
| **2. Compile** | Turn decisions into a reusable asset | Distills the converged exploration into a portable Theme Skill anchored by a compliant Google Labs `DESIGN.md`, slim router `SKILL.md`, tokens, and a 16:9 spec card. | Standalone Theme Skill package ready to mount in any project |
| **3. Prototype** | Verify the theme on real UI screens | Inspects your app's real styling stack and builds isolated, zero-business-logic visual prototypes using static mock data. | Interactive multi-viewport visual prototypes in the workspace |
| **4. Handoff** | Deliver clear specs without code bloat | Captures desktop/mobile screenshots and produces a structured handoff document mapping layout, tokens, motion, and edge cases. | Verified visual snapshots and concise `HANDOFF.md` specification |

> [!TIP]
> You do not have to run every stage from start to finish. Jump directly to `pds-visual-prototyper` if you already have a Theme Skill, or invoke the four Craft Skills independently on an existing codebase.

## What's Included

### Workflow Skills (`pds-*`)

User-facing workflow skills guide each stage of the design-engineering lifecycle:

| Skill | When to Use | Outcome |
| :--- | :--- | :--- |
| **`pds-workspace`** | Inspecting or configuring where Pro Designer stores themes, case suites, and visual prototypes | Resolved `themesDir` / `casesDir` / `prototypesDir` cascade (`.pro-designer.json`, `.pro-designer/config.json`, or `~/.config/pro-designer/config.json`), asset discovery, and `.gitignore` status check |
| **`pds-design-distiller`** | Learning from an existing graphic poster, screenshot, or website and blending in your own direction | Distilled philosophy thesis, measured palette/layout telemetry, and a derivative theme seed ready for tuning (never pixel-cloning) |
| **`pds-theme-explorer`** | Starting a visual direction from scratch, tuning moodboards/colors, or stress-testing themes across media | Moodboard exploration, interactive Oklch studio, and converged multi-medium probe cases |
| **`pds-case-builder`** | Adding custom visual benchmarks tailored to your brand or product medium | Reusable Case Suite Skills stored at your configured `casesDir` covering Web, print poster, motion, or 3D |
| **`pds-theme-compiler`** | Packaging an approved exploration into a clean, reusable theme artifact | Standalone Theme Skill with Google Labs `DESIGN.md`, tokens, design rules, and a 16:9 visual palette card saved to your configured `themesDir` |
| **`pds-visual-prototyper`** | Creating a long-lived visual contract outside production `src/` without anchoring app logic | Stack-pragmatic visual prototypes isolated in `prototypesDir` (e.g., `design/prototypes/`) consuming Theme Skill tokens |
| **`pds-handoff`** | Freezing an approved prototype for production implementation | Multi-viewport screenshots and a structured, verified `HANDOFF.md` spec under `.pro-designer/handoff/` |

### Craft Skills (On-Demand Instruments)

Functional craft skills execute **objective design-engineering calculations and audits** on demand &mdash; without making subjective aesthetic decisions for you:

| Skill | When to Use | Capabilities |
| :--- | :--- | :--- |
| **`typography-mechanics`** | Choosing open-source fonts by constraints, aligning CJK/Latin metrics, or checking legibility | Filter fonts by script/features/weights, compute fluid `clamp()` scales and `@font-face` fallbacks, generate interactive specimen comparisons, and verify font loading |
| **`oklch-color-ops`** | Solving contrast targets mathematically or auditing existing CSS colors | Hue-locked APCA/WCAG lightness solving, tonal ramp & semantic token derivation, uniform-lightness data-viz palettes, and perceptual CSS color clustering |
| **`accessibility-audit`** | Auditing perceptual contrast, color-vision safety, motion hazards, or live UI targets | APCA/WCAG matrices, color-blindness confusion checks, photosensitive flash checks, and live DOM inspection for targets, focus visibility, and text sizing |
| **`design-md`** | Creating, validating, comparing, or exporting a Google Labs `DESIGN.md` specification | Scaffolds compliant `DESIGN.md` documents, lints YAML/section/token/`@`-ref integrity offline, diffs revisions, and exports W3C DTCG, Tailwind CSS, or CSS variables |

### Storage & Workspace Configuration

Pro Designer separates **ephemeral scratchpads** from **long-lived design contracts**:

- **`.pro-designer/` (ephemeral scratchpad):** holds exploration drafts (`workspace/`), temporary Step 5 -> 6 handoff bundles (`handoff/`), and optional untracked repo-local `config.json`. Skills never edit `.gitignore` automatically; if `.pro-designer/` is unignored in a Git repo, skills remind you after finishing to add `.pro-designer/` to `.gitignore` or `.git/info/exclude`.
- **Long-lived contracts (customizable via `pds-workspace`):** `themesDir`, `casesDir`, and `prototypesDir` (isolated outside `src/`, e.g., `design/prototypes/`) can be configured per repo in `.pro-designer.json` (team-shared), `.pro-designer/config.json` (local untracked), `~/.config/pro-designer/config.json` (zero-trace global), or custom `--config <path>` files.

## Supported Clients & Installation

### Recommended Clients (Priority Support)

Pro Designer follows the open **Agent Plugins v1.0.0** specification cleanly with no vendor-specific wrappers. It works best on clients that natively support the open plugin/skill standard and multi-modal workflows:

| Client | Support Status | Notes |
| :--- | :--- | :--- |
| **Antigravity** | **Recommended** | Native plugin manifest, skills, native image generation, and visual browser workflows |
| **ChatGPT** | **Recommended** | Full support for portable workflow/craft skills and visual feedback loops |
| **Codex** | **Recommended** | Native skill execution and cross-framework design-engineering workflows |
| **Claude Code** | **Not Recommended** | Lacks native Agent Plugins v1.0.0 parity; manual setup required (see below) |

**Installing on Recommended Clients:**

1. Add or install the plugin directly from this repository (`https://github.com/hoshiori-dev/pro-designer`) or import a release archive (`pro-designer-0.3.0.zip`) using your host's plugin manager.
2. Once installed, all 7 `pds-*` workflow skills and 4 craft skills are discovered automatically.
3. Ask the assistant to start any stage in natural language or call a `pds-*` skill explicitly.

### Standalone Skill Releases (Single-Skill / Gemini Web App)

Starting after `v0.2.0`, every tagged GitHub Release also attaches standalone `<skill-name>.zip` archives (with `SKILL.md` directly at each archive root) for each skill changed since the previous published release, alongside the full `pro-designer-<version>.zip` plugin package. For skills that bundle Node.js helper scripts (`scripts/*.mjs`), releases also include a `<skill-name>-gemini.zip` variant that simply removes `scripts/` (with all other files unchanged) so it can be uploaded directly to the Gemini Web App (**Customize -> Skills -> Upload**). Because `scripts/` is omitted, any local CLI commands referenced in `SKILL.md` will not execute in Gemini Web App; use the standard ZIP in a local Agent Plugins client when you need script execution.

| Skill | Standard ZIP (with scripts) | Gemini Web App ZIP (no scripts) | Native to Gemini Web App |
| :--- | :--- | :--- | :--- |
| **`pds-workspace`** | <!-- skill-download:pds-workspace --> [pds-workspace.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-workspace.zip) | <!-- skill-download-gemini:pds-workspace --> [pds-workspace-gemini.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-workspace-gemini.zip) | No (natively includes `scripts/*.mjs`; `-gemini.zip` removes scripts) |
| **`pds-design-distiller`** | <!-- skill-download:pds-design-distiller --> [pds-design-distiller.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-design-distiller.zip) | <!-- skill-download-gemini:pds-design-distiller --> [pds-design-distiller-gemini.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-design-distiller-gemini.zip) | No (natively includes `scripts/*.mjs`; `-gemini.zip` removes scripts) |
| **`pds-theme-explorer`** | <!-- skill-download:pds-theme-explorer --> [pds-theme-explorer.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-theme-explorer.zip) | <!-- skill-download-gemini:pds-theme-explorer --> [pds-theme-explorer-gemini.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-theme-explorer-gemini.zip) | No (natively includes `scripts/*.mjs`; `-gemini.zip` removes scripts) |
| **`pds-case-builder`** | <!-- skill-download:pds-case-builder --> [pds-case-builder.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-case-builder.zip) | <!-- skill-download-gemini:pds-case-builder --> [pds-case-builder.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-case-builder.zip) | **Yes** (script-free natively) |
| **`pds-theme-compiler`** | <!-- skill-download:pds-theme-compiler --> [pds-theme-compiler.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-theme-compiler.zip) | <!-- skill-download-gemini:pds-theme-compiler --> [pds-theme-compiler-gemini.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-theme-compiler-gemini.zip) | No (natively includes `scripts/*.mjs`; `-gemini.zip` removes scripts) |
| **`pds-visual-prototyper`** | <!-- skill-download:pds-visual-prototyper --> [pds-visual-prototyper.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-visual-prototyper.zip) | <!-- skill-download-gemini:pds-visual-prototyper --> [pds-visual-prototyper.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-visual-prototyper.zip) | **Yes** (script-free natively) |
| **`pds-handoff`** | <!-- skill-download:pds-handoff --> [pds-handoff.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-handoff.zip) | <!-- skill-download-gemini:pds-handoff --> [pds-handoff-gemini.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-handoff-gemini.zip) | No (natively includes `scripts/*.mjs`; `-gemini.zip` removes scripts) |
| **`typography-mechanics`** | <!-- skill-download:typography-mechanics --> [typography-mechanics.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/typography-mechanics.zip) | <!-- skill-download-gemini:typography-mechanics --> [typography-mechanics-gemini.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/typography-mechanics-gemini.zip) | No (natively includes `scripts/*.mjs`; `-gemini.zip` removes scripts) |
| **`oklch-color-ops`** | <!-- skill-download:oklch-color-ops --> [oklch-color-ops.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/oklch-color-ops.zip) | <!-- skill-download-gemini:oklch-color-ops --> [oklch-color-ops-gemini.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/oklch-color-ops-gemini.zip) | No (natively includes `scripts/*.mjs`; `-gemini.zip` removes scripts) |
| **`accessibility-audit`** | <!-- skill-download:accessibility-audit --> [accessibility-audit.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/accessibility-audit.zip) | <!-- skill-download-gemini:accessibility-audit --> [accessibility-audit-gemini.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/accessibility-audit-gemini.zip) | No (natively includes `scripts/*.mjs`; `-gemini.zip` removes scripts) |
| **`design-md`** | <!-- skill-download:design-md --> [design-md.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/design-md.zip) | <!-- skill-download-gemini:design-md --> [design-md-gemini.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/design-md-gemini.zip) | No (natively includes `scripts/*.mjs`; `-gemini.zip` removes scripts) |

### Claude Code (Not Currently Recommended)

> [!WARNING]
> **Claude Code is not currently recommended for Pro Designer.**
> Pro Designer targets the portable Agent Plugins v1.0.0 floor without maintaining client-specific adapters. Because Claude Code currently uses its own plugin conventions and lacks seamless Agent Plugins v1.0.0 compatibility (plus visual studio/browser feedback workflows shine on Antigravity, ChatGPT, and Codex), first-class Claude Code support is deferred until Claude Code aligns with the open specification.

<details>
<summary>Manual Installation for Claude Code (Advanced / Unofficial)</summary>

If you still want to try Pro Designer in Claude Code before native Agent Plugins v1.0.0 support arrives, you can install the skills manually:

1. **Clone the repository locally:**
   ```bash
   git clone https://github.com/hoshiori-dev/pro-designer.git
   ```

2. **Copy the skills into Claude Code's skill directory** (global `~/.claude/skills/` or project-local `.claude/skills/`):
   ```bash
   mkdir -p ~/.claude/skills
   cp -R pro-designer/skills/* ~/.claude/skills/
   ```
   > **Note:** Copy each skill directory intact so skill-root relative `scripts/` and `assets/` helpers stay adjacent to their `SKILL.md` (no `${PLUGIN_ROOT}` expansion required). If you want AI image generation inside Claude Code, mount any image generation MCP server of your choice or supply `.pro-designer/workspace/moodboard.png` directly.

</details>

## Quick Start Prompts

| Goal | Example Prompt |
| :--- | :--- |
| **Configure storage directories** | *"Use `pds-workspace` to set `themesDir` to `design/themes`, `casesDir` to `design/cases`, and `prototypesDir` to `design/prototypes` in `.pro-designer.json`."* |
| **Distill an existing reference into a new theme** | *"Study this Swiss exhibition poster (or `https://example.com`) using `pds-design-distiller`, keep its whitespace and ink-weight discipline, shift the accent toward teal on dark charcoal, and open the theme studio."* |
| **Explore a new aesthetic from scratch** | *"Use `pds-theme-explorer` to create an editorial warm-paper and vermilion theme, generate a moodboard, and open the palette studio."* |
| **Build custom test cases** | *"Use `pds-case-builder` to create a custom Case Suite targeting dark fintech dashboards and crisp editorial posters."* |
| **Package a Theme Skill** | *"The studio palette looks great &mdash; run `pds-theme-compiler` to compile it into a reusable Theme Skill with a compliant `DESIGN.md`."* |
| **Lint or export a `DESIGN.md`** | *"Use `design-md` to validate our `DESIGN.md` tokens/sections and export a Tailwind `@theme` CSS file."* |
| **Prototype a screen** | *"Use `pds-visual-prototyper` with my mounted theme to build an isolated visual prototype of our pricing & settings views."* |
| **Generate an engineering handoff** | *"The desktop and mobile prototypes are approved. Run `pds-handoff` to capture snapshots and write `HANDOFF.md`."* |
| **Audit existing colors or UI** | *"Check contrast, Protanopia/Deuteranopia safety, and 24px touch targets on `http://localhost:3000` using `accessibility-audit`."* |
| **Configure type & CJK fallback** | *"Use `typography-mechanics` to shortlist geometric sans-serif + CJK pairings and build a `type-specimen.html` comparison."* |

## Optional Environment Setup

| Dependency | Requirement | Used For |
| :--- | :--- | :--- |
| **Node.js `>= 20`** *(or Bun `>= 1.1`)* | Required | Running bundled design-engineering tools |
| **Playwright + Chromium** | Optional | Sampling live websites and decoding non-PNG images in `pds-design-distiller`, exporting 16:9 `palette-spec.png` cards, multi-viewport screenshots, and live DOM accessibility audits |

## License

Released under the [Apache-2.0 License](LICENSE).
