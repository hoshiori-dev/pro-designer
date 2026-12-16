<div align="center">

<img src="assets/icon.png" alt="" width="128" height="128" />

<h1>Pro Designer</h1>

<p><strong>Cross-framework design engineering: Oklch themes, isolated prototypes, and clean handoffs.</strong></p>

<p>
  <a href="https://agent-plugins.org"><img src="https://img.shields.io/badge/Agent_Plugins-v1.0.0-162133?style=flat-square" alt="" title="Agent Plugins v1.0.0" /></a>&nbsp;<a href="https://github.com/hoshiori-dev/pro-designer/releases"><img src="https://img.shields.io/github/v/release/hoshiori-dev/pro-designer?style=flat-square&color=4A5568" alt="" title="Latest release" /></a>&nbsp;<img src="https://img.shields.io/badge/clients-Codex%20%C2%B7%20Antigravity%20%C2%B7%20ChatGPT-1E293B?style=flat-square" alt="" title="Supported clients: Codex, Antigravity, ChatGPT" />&nbsp;<a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-2B6CB0?style=flat-square" alt="" title="Apache-2.0 License" /></a>
</p>

<p>
  <strong>English</strong> &nbsp;&middot;&nbsp; <a href="README.zh-CN.md">简体中文</a>
</p>

<p>
  <a href="#installation">Installation</a> &nbsp;&middot;&nbsp;
  <a href="#entry-points--scenarios">Entry Points &amp; Scenarios</a> &nbsp;&middot;&nbsp;
  <a href="#how-design-and-code-stay-separate">Design &amp; Code</a> &nbsp;&middot;&nbsp;
  <a href="#whats-included">What's Included</a> &nbsp;&middot;&nbsp;
  <a href="#license">License</a>
</p>

</div>

---

Pro Designer is an Agent Plugin for visual design work before production code gets written.
You start from a moodboard or an existing reference, tune light and dark Oklch palettes in a local browser studio, and compile your choices into a portable Theme Skill backed by a `DESIGN.md` spec and CSS tokens.

From there, you can test the theme in isolated UI prototypes outside `src/` and export multi-viewport screenshots alongside a `HANDOFF.md` spec.
Because prototypes use static mock data and design tokens live in their own directory, the same workflow works whether your app runs on React, Vue, plain HTML, Remotion, or Three.js.

## Installation

Pro Designer follows the open [Agent Plugins v1.0.0](https://agent-plugins.org) specification with no client-specific adapter directories.
Once installed, all seven `pds-*` workflow skills and four craft skills load automatically.

### Codex

Install Pro Designer in Codex's plugin manager directly from `https://github.com/hoshiori-dev/pro-designer`, or download `pro-designer-<version>.zip` from [GitHub Releases](https://github.com/hoshiori-dev/pro-designer/releases) and import the archive.
(Pro Designer ships a portable root `plugin.json` without a `.agents/plugins/marketplace.json` catalog.)

### Antigravity

Install from the repository URL in one command:

```bash
agy plugin install https://github.com/hoshiori-dev/pro-designer
```

### ChatGPT & Other Agent Plugins Clients

Add `https://github.com/hoshiori-dev/pro-designer` in your client's plugin manager, or import the `pro-designer-<version>.zip` archive from [GitHub Releases](https://github.com/hoshiori-dev/pro-designer/releases).

### Standalone Skill Releases (Single-Skill / Gemini Web App)

Every tagged GitHub Release also publishes standalone `<skill-name>.zip` packages (with `SKILL.md` at the archive root) for skills changed since the previous release.
For skills that bundle Node.js helper scripts (`scripts/*.mjs`), releases include a `<skill-name>-gemini.zip` archive with `scripts/` removed so you can upload it directly in Gemini Web App (**Customize -> Skills -> Upload**).

Because `scripts/` is stripped in `-gemini.zip`, local CLI commands referenced in `SKILL.md` won't run in Gemini Web App.
Use the standard ZIP in a local client whenever you need script execution.

| Skill | Standard ZIP (with scripts) | Gemini Web App ZIP (no scripts) | Native to Gemini Web App |
| :--- | :--- | :--- | :--- |
| **`pds-workspace`** | <!-- skill-download:pds-workspace --> [pds-workspace.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-workspace.zip) | <!-- skill-download-gemini:pds-workspace --> [pds-workspace-gemini.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-workspace-gemini.zip) | No (bundles `scripts/*.mjs`; `-gemini.zip` strips scripts) |
| **`pds-design-distiller`** | <!-- skill-download:pds-design-distiller --> [pds-design-distiller.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-design-distiller.zip) | <!-- skill-download-gemini:pds-design-distiller --> [pds-design-distiller-gemini.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-design-distiller-gemini.zip) | No (bundles `scripts/*.mjs`; `-gemini.zip` strips scripts) |
| **`pds-theme-explorer`** | <!-- skill-download:pds-theme-explorer --> [pds-theme-explorer.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-theme-explorer.zip) | <!-- skill-download-gemini:pds-theme-explorer --> [pds-theme-explorer-gemini.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-theme-explorer-gemini.zip) | No (bundles `scripts/*.mjs`; `-gemini.zip` strips scripts) |
| **`pds-case-builder`** | <!-- skill-download:pds-case-builder --> [pds-case-builder.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-case-builder.zip) | <!-- skill-download-gemini:pds-case-builder --> [pds-case-builder.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-case-builder.zip) | **Yes** (script-free) |
| **`pds-theme-compiler`** | <!-- skill-download:pds-theme-compiler --> [pds-theme-compiler.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-theme-compiler.zip) | <!-- skill-download-gemini:pds-theme-compiler --> [pds-theme-compiler-gemini.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-theme-compiler-gemini.zip) | No (bundles `scripts/*.mjs`; `-gemini.zip` strips scripts) |
| **`pds-visual-prototyper`** | <!-- skill-download:pds-visual-prototyper --> [pds-visual-prototyper.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-visual-prototyper.zip) | <!-- skill-download-gemini:pds-visual-prototyper --> [pds-visual-prototyper.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-visual-prototyper.zip) | **Yes** (script-free) |
| **`pds-handoff`** | <!-- skill-download:pds-handoff --> [pds-handoff.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-handoff.zip) | <!-- skill-download-gemini:pds-handoff --> [pds-handoff-gemini.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-handoff-gemini.zip) | No (bundles `scripts/*.mjs`; `-gemini.zip` strips scripts) |
| **`typography-mechanics`** | <!-- skill-download:typography-mechanics --> [typography-mechanics.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/typography-mechanics.zip) | <!-- skill-download-gemini:typography-mechanics --> [typography-mechanics-gemini.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/typography-mechanics-gemini.zip) | No (bundles `scripts/*.mjs`; `-gemini.zip` strips scripts) |
| **`oklch-color-ops`** | <!-- skill-download:oklch-color-ops --> [oklch-color-ops.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/oklch-color-ops.zip) | <!-- skill-download-gemini:oklch-color-ops --> [oklch-color-ops-gemini.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/oklch-color-ops-gemini.zip) | No (bundles `scripts/*.mjs`; `-gemini.zip` strips scripts) |
| **`accessibility-audit`** | <!-- skill-download:accessibility-audit --> [accessibility-audit.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/accessibility-audit.zip) | <!-- skill-download-gemini:accessibility-audit --> [accessibility-audit-gemini.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/accessibility-audit-gemini.zip) | No (bundles `scripts/*.mjs`; `-gemini.zip` strips scripts) |
| **`design-md`** | <!-- skill-download:design-md --> [design-md.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/design-md.zip) | <!-- skill-download-gemini:design-md --> [design-md-gemini.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/design-md-gemini.zip) | No (bundles `scripts/*.mjs`; `-gemini.zip` strips scripts) |

### Claude Code (Not Currently Recommended)

> [!WARNING]
> **Claude Code is not currently recommended for Pro Designer.**
> Pro Designer targets the portable Agent Plugins v1.0.0 floor without maintaining client-specific adapters.
> Claude Code uses its own plugin conventions and lacks the native visual studio and browser feedback flow available in Codex, Antigravity, and ChatGPT, so first-class support waits on alignment with the open specification.

<details>
<summary>Manual installation for Claude Code (unofficial)</summary>

If you still want to run the skills in Claude Code, clone the repository and copy each skill directory intact into `~/.claude/skills/` (or project-local `.claude/skills/`):

```bash
git clone https://github.com/hoshiori-dev/pro-designer.git
```

```bash
mkdir -p ~/.claude/skills
```

```bash
cp -R pro-designer/skills/* ~/.claude/skills/
```

Keep each skill directory intact so `SKILL.md` resolves its bundled `scripts/` and `assets/` paths relative to the skill root.
For moodboard generation in Claude Code, configure an image-generation MCP server or save `.pro-designer/workspace/moodboard.png` yourself.

</details>

### Requirements

| Dependency | Status | Purpose |
| :--- | :--- | :--- |
| **Node.js `>= 20`** *(or Bun `>= 1.1`)* | Required | Runs the bundled design-engineering scripts |
| **Playwright + Chromium** | Optional | Samples live sites and decodes non-PNG references in `pds-design-distiller`, exports 16:9 `palette-spec.png` cards in `pds-theme-compiler`, captures multi-viewport screenshots in `pds-handoff`, and runs live DOM checks in `accessibility-audit` |

## Entry Points & Scenarios

### Explicit Entry Points

Invoke any skill by name in your prompt, or describe what you want and let the assistant pick the matching entry point:

- **Workflow stages (`pds-*`):**
  - `pds-workspace` — inspect or configure `themesDir`, `casesDir`, and `prototypesDir`
  - `pds-design-distiller` — extract measured color, type, and layout signals from a poster, screenshot, or URL to seed a new theme
  - `pds-theme-explorer` — start a visual direction from scratch with a moodboard, Oklch studio, and cross-medium cases
  - `pds-case-builder` — build custom benchmark suites for Web, print poster, motion, or 3D
  - `pds-theme-compiler` — compile an approved workspace into a standalone Theme Skill (`DESIGN.md`, tokens, and palette card)
  - `pds-visual-prototyper` — build isolated UI prototypes outside `src/` using your mounted Theme Skill
  - `pds-handoff` — capture multi-viewport screenshots and write a verified `HANDOFF.md` spec
- **Standalone craft tools:**
  - `typography-mechanics` — filter OFL fonts, compute fluid `clamp()` scales, align CJK/Latin fallback metrics, and generate specimens
  - `oklch-color-ops` — solve hue-locked APCA/WCAG lightness, derive tonal ramps and chart palettes, and cluster legacy CSS colors
  - `accessibility-audit` — check APCA/WCAG contrast matrices, color-vision deficiency safety, motion flash thresholds, and live DOM targets
  - `design-md` — scaffold, lint, diff, and export Google Labs `DESIGN.md` files

### Typical Scenarios

| Goal | Example Prompt |
| :--- | :--- |
| **Configure storage directories** | *"Use `pds-workspace` to set `themesDir` to `design/themes`, `casesDir` to `design/cases`, and `prototypesDir` to `design/prototypes` in `.pro-designer.json`."* |
| **Distill an existing reference** | *"Study this Swiss exhibition poster (or `https://example.com`) with `pds-design-distiller`, keep its whitespace and ink contrast, shift the accent toward teal on dark charcoal, and open the studio."* |
| **Explore a theme from scratch** | *"Use `pds-theme-explorer` to create a warm-paper and vermilion editorial theme, generate a moodboard, and open the palette studio."* |
| **Build custom benchmark cases** | *"Use `pds-case-builder` to create a Case Suite for dark fintech dashboards and print flyers."* |
| **Package a Theme Skill** | *"The studio palette looks right — run `pds-theme-compiler` to compile it into a reusable Theme Skill with a compliant `DESIGN.md`."* |
| **Lint or export `DESIGN.md`** | *"Use `design-md` to validate our `DESIGN.md` tokens and sections, then export a Tailwind `@theme` CSS file."* |
| **Prototype a screen** | *"Use `pds-visual-prototyper` with my mounted theme to build an isolated visual prototype of our pricing and settings views."* |
| **Generate an engineering handoff** | *"The desktop and mobile prototypes look good. Run `pds-handoff` to capture screenshots and write `HANDOFF.md`."* |
| **Audit colors or live UI** | *"Check contrast, Protanopia/Deuteranopia safety, and 24px touch targets on `http://localhost:3000` with `accessibility-audit`."* |
| **Set up type & CJK fallback** | *"Use `typography-mechanics` to shortlist geometric sans + CJK pairings and generate a `type-specimen.html` comparison."* |

### When to Use vs. Skip

| Best Fit When... | Skip When... |
| :--- | :--- |
| **Starting a new visual direction** — Turn moodboards or briefs into balanced light/dark Oklch palettes, tonal ramps, and type scales before writing app code. | **Fixing small UI bugs or copy** — Routine component fixes, typo edits, or single-token tweaks inside an existing system don't need an exploration loop. |
| **Refreshing UI without touching app logic** — Validate layouts and surfaces in isolated visual prototypes before wiring production routes and state. | **Doing backend or non-visual work** — API endpoints, database migrations, infrastructure, and business logic sit outside visual design work. |
| **Keeping multiple media coherent** — Test one theme across Web UI, print posters, motion graphics, and 3D scenes side by side. | **Enforcing a locked brand kit** — When colors, fonts, and components are already fixed, call the standalone craft checks directly when needed. |
| **Auditing type, color, or accessibility** — Measure APCA/WCAG contrast, color-blindness separation, type scales, CJK/Latin metrics, and DOM targets anytime. | **Expecting silent automated rewrites** — Craft skills report exact measurements and fix options, leaving aesthetic decisions to you. |

### Workflow

Pro Designer splits **exploration**, **theme packaging**, **isolated prototyping**, and **engineering handoff** into four stages:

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
| **1. Explore** | Settle on colors, mood, and cross-medium feel | Start from a moodboard or seed from `pds-design-distiller` references plus your twist, tune in the palette studio, and test across Web, poster, motion, and 3D cases. | Approved palette workspace, interactive studio, and converged test cases |
| **2. Compile** | Turn decisions into a portable asset | Package the exploration into a standalone Theme Skill with a Google Labs `DESIGN.md`, slim router `SKILL.md`, tokens, and a 16:9 spec card. | Standalone Theme Skill directory ready to mount in any project |
| **3. Prototype** | Verify the theme on real screens | Inspect your app's styling stack and build isolated visual prototypes using static mock data outside `src/`. | Interactive multi-viewport prototypes in `prototypesDir` |
| **4. Handoff** | Deliver clear specs without code bloat | Capture desktop and mobile screenshots and write a structured handoff spec covering layout, tokens, motion, and edge cases. | Verified visual snapshots and concise `HANDOFF.md` |

> [!TIP]
> You don't have to run all four stages from start to finish.
> Jump straight to `pds-visual-prototyper` if you already have a Theme Skill, or run any of the four craft skills standalone on an existing codebase.

## How Design and Code Stay Separate

- **Framework decoupling:** Design decisions live in a Theme Skill (`DESIGN.md` plus CSS/Oklch tokens) and static-data prototypes rather than inside production components. When `pds-handoff` freezes a view, engineers receive verified screenshots and a 5-section `HANDOFF.md` spec they can implement in any frontend stack without pulling prototype markup into `src/`.
- **Objective craft checks without overriding taste:** `typography-mechanics`, `oklch-color-ops`, `accessibility-audit`, and `design-md` compute APCA/WCAG contrast targets, color-vision confusion pairs, `clamp()` scales, CJK/Latin `size-adjust` metrics, and YAML schema validity. They return numbers and concrete options instead of silently altering your palette or layout.
- **Ephemeral `.pro-designer/` scratchpad vs. long-lived directories:**
  - `.pro-designer/` holds working exploration files (`workspace/`), temporary handoff bundles (`handoff/`), and optional local untracked `config.json`. Skills never edit `.gitignore` on their own; if `.pro-designer/` isn't ignored in a Git repository, skills remind you afterward to add it to `.gitignore` or `.git/info/exclude`.
  - Long-lived `themesDir`, `casesDir`, and `prototypesDir` (isolated outside `src/`, such as `design/prototypes/`) are configurable through `pds-workspace` in `.pro-designer.json` (team-shared), `.pro-designer/config.json` (local untracked), `~/.config/pro-designer/config.json` (global), or `--config <path>`.

## What's Included

### Workflow Skills (`pds-*`)

| Skill | Invocation | When to Use | Outcome |
| :--- | :--- | :--- | :--- |
| [`pds-workspace`](skills/pds-workspace/SKILL.md) | Explicit or automatic config lookup | Inspecting or configuring where Pro Designer stores themes, case suites, and visual prototypes | Resolved `themesDir` / `casesDir` / `prototypesDir` cascade, asset discovery, and read-only `.gitignore` check |
| [`pds-design-distiller`](skills/pds-design-distiller/SKILL.md) | Explicit entry or reference-based prompt | Learning from an existing graphic poster, screenshot, or website and blending in your own twist | Measured palette/type/layout telemetry, inferred thesis, and a derivative theme seed (never pixel-cloning) |
| [`pds-theme-explorer`](skills/pds-theme-explorer/SKILL.md) | Explicit entry or new-theme prompt | Starting a visual direction from scratch, tuning moodboards/colors, or probing themes across media | Moodboard exploration, interactive Oklch studio, and converged multi-medium probe cases |
| [`pds-case-builder`](skills/pds-case-builder/SKILL.md) | Explicit entry or suite prompt | Adding custom visual benchmarks tailored to your product or medium | Reusable Case Suite Skills stored at `casesDir` for Web, print poster, motion, or 3D |
| [`pds-theme-compiler`](skills/pds-theme-compiler/SKILL.md) | Explicit entry after exploration converges | Packaging an approved exploration into a clean, reusable theme asset | Standalone Theme Skill with Google Labs `DESIGN.md`, tokens, rules, and a 16:9 palette card in `themesDir` |
| [`pds-visual-prototyper`](skills/pds-visual-prototyper/SKILL.md) | Explicit entry with a Theme Skill | Building a long-lived visual contract outside production `src/` without anchoring app logic | Stack-matched visual prototypes isolated in `prototypesDir` consuming Theme Skill tokens |
| [`pds-handoff`](skills/pds-handoff/SKILL.md) | Explicit entry after prototype approval | Freezing an approved prototype for production engineering | Multi-viewport screenshots and a verified `HANDOFF.md` spec under `.pro-designer/handoff/` |

### Craft Skills

| Skill | Invocation | When to Use | Capabilities |
| :--- | :--- | :--- | :--- |
| [`typography-mechanics`](skills/typography-mechanics/SKILL.md) | Standalone or during Explore / Prototype | Choosing open-source fonts by constraints, aligning CJK/Latin metrics, or checking legibility | Filters OFL fonts by script/features/weights, computes fluid `clamp()` scales and `@font-face` fallbacks, builds `type-specimen.html`, and guards font loading |
| [`oklch-color-ops`](skills/oklch-color-ops/SKILL.md) | Standalone or during Explore / Prototype | Solving contrast targets mathematically or auditing existing CSS colors | Hue-locked APCA/WCAG lightness solving, tonal ramp & semantic token derivation, equal-lightness data-viz palettes, and perceptual CSS color clustering |
| [`accessibility-audit`](skills/accessibility-audit/SKILL.md) | Standalone or during Explore / Prototype / Handoff | Auditing perceptual contrast, color-vision safety, motion hazards, or live UI targets | APCA/WCAG matrices, 4-mode CVD confusion checks, photosensitive flash checks, and live Playwright DOM target/focus inspection |
| [`design-md`](skills/design-md/SKILL.md) | Standalone or during Compile | Creating, validating, comparing, or exporting a Google Labs `DESIGN.md` specification | Scaffolds compliant `DESIGN.md` files, lints YAML/section/token/`@`-ref integrity offline, diffs revisions, and exports W3C DTCG, Tailwind CSS, or CSS variables |

<details>
<summary>Development &amp; Contributing</summary>

Contributor rules, harness constraints, and the OpenSpec workflow live in [AGENTS.md](https://github.com/hoshiori-dev/pro-designer/blob/main/AGENTS.md).
Release history is tracked in [CHANGELOG.md](CHANGELOG.md).

Run the full repository validation suite locally with:

```bash
just check
```

</details>

## License

Released under the [Apache-2.0 License](LICENSE).
