#!/usr/bin/env node
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const HELP_TEXT = `Usage:
  node type-engine.mjs filter [--category <sans|serif|mono|display|cjk>] [--script <latin|cjk-sc|cjk-jp|cyrillic>] [--variable <true|false>] [--tabular-nums <true|false>]
  node type-engine.mjs scale --base-px <num> --max-px <num> --ratio <num> [--min-vw <num>] [--max-vw <num>] [--out-css <path>]
  node type-engine.mjs metrics --primary-x-height <num> --fallback-x-height <num> [--ascent <num>] [--descent <num>] [--family <name>]
  node type-engine.mjs specimen --fonts <comma-list> --out <type-specimen.html> [--title <text>] [--body <text>]

Deterministic typography utilities: filter verified OFL fonts, compute fluid clamp() scales,
calculate @font-face size-adjust metric overrides, and emit serverless type-specimen.html.

Example:
  node type-engine.mjs scale --base-px 16 --max-px 20 --ratio 1.25 --out-css tokens/type-scale.css
`;

const FONT_CATALOG = [
  {
    name: "Inter",
    category: "sans",
    scripts: ["latin", "cyrillic"],
    variableAxes: ["wght", "opsz"],
    hasTabularNums: true,
    xHeightRatio: 0.545,
    ascentRatio: 0.969,
    descentRatio: -0.242,
    fontsourcePkg: "@fontsource-variable/inter",
    license: "OFL-1.1",
  },
  {
    name: "Plus Jakarta Sans",
    category: "sans",
    scripts: ["latin"],
    variableAxes: ["wght"],
    hasTabularNums: true,
    xHeightRatio: 0.515,
    ascentRatio: 0.98,
    descentRatio: -0.28,
    fontsourcePkg: "@fontsource-variable/plus-jakarta-sans",
    license: "OFL-1.1",
  },
  {
    name: "Instrument Sans",
    category: "sans",
    scripts: ["latin"],
    variableAxes: ["wght", "wdth"],
    hasTabularNums: true,
    xHeightRatio: 0.528,
    ascentRatio: 0.95,
    descentRatio: -0.27,
    fontsourcePkg: "@fontsource-variable/instrument-sans",
    license: "OFL-1.1",
  },
  {
    name: "DM Sans",
    category: "sans",
    scripts: ["latin"],
    variableAxes: ["wght", "opsz"],
    hasTabularNums: true,
    xHeightRatio: 0.522,
    ascentRatio: 0.99,
    descentRatio: -0.31,
    fontsourcePkg: "@fontsource-variable/dm-sans",
    license: "OFL-1.1",
  },
  {
    name: "IBM Plex Sans",
    category: "sans",
    scripts: ["latin", "cyrillic"],
    variableAxes: [],
    hasTabularNums: true,
    xHeightRatio: 0.516,
    ascentRatio: 1.025,
    descentRatio: -0.275,
    fontsourcePkg: "@fontsource/ibm-plex-sans",
    license: "OFL-1.1",
  },
  {
    name: "Public Sans",
    category: "sans",
    scripts: ["latin"],
    variableAxes: ["wght"],
    hasTabularNums: true,
    xHeightRatio: 0.523,
    ascentRatio: 0.935,
    descentRatio: -0.24,
    fontsourcePkg: "@fontsource-variable/public-sans",
    license: "OFL-1.1",
  },
  {
    name: "Newsreader",
    category: "serif",
    scripts: ["latin"],
    variableAxes: ["wght", "opsz"],
    hasTabularNums: true,
    xHeightRatio: 0.464,
    ascentRatio: 0.94,
    descentRatio: -0.25,
    fontsourcePkg: "@fontsource-variable/newsreader",
    license: "OFL-1.1",
  },
  {
    name: "Fraunces",
    category: "serif",
    scripts: ["latin"],
    variableAxes: ["wght", "opsz", "SOFT", "WONK"],
    hasTabularNums: true,
    xHeightRatio: 0.495,
    ascentRatio: 0.97,
    descentRatio: -0.26,
    fontsourcePkg: "@fontsource-variable/fraunces",
    license: "OFL-1.1",
  },
  {
    name: "Instrument Serif",
    category: "serif",
    scripts: ["latin"],
    variableAxes: [],
    hasTabularNums: false,
    xHeightRatio: 0.455,
    ascentRatio: 0.95,
    descentRatio: -0.26,
    fontsourcePkg: "@fontsource/instrument-serif",
    license: "OFL-1.1",
  },
  {
    name: "Source Serif 4",
    category: "serif",
    scripts: ["latin", "cyrillic"],
    variableAxes: ["wght", "opsz"],
    hasTabularNums: true,
    xHeightRatio: 0.475,
    ascentRatio: 1.036,
    descentRatio: -0.335,
    fontsourcePkg: "@fontsource-variable/source-serif-4",
    license: "OFL-1.1",
  },
  {
    name: "Literata",
    category: "serif",
    scripts: ["latin", "cyrillic"],
    variableAxes: ["wght", "opsz"],
    hasTabularNums: true,
    xHeightRatio: 0.492,
    ascentRatio: 0.985,
    descentRatio: -0.295,
    fontsourcePkg: "@fontsource-variable/literata",
    license: "OFL-1.1",
  },
  {
    name: "JetBrains Mono",
    category: "mono",
    scripts: ["latin", "cyrillic"],
    variableAxes: ["wght"],
    hasTabularNums: true,
    xHeightRatio: 0.55,
    ascentRatio: 1.02,
    descentRatio: -0.3,
    fontsourcePkg: "@fontsource-variable/jetbrains-mono",
    license: "OFL-1.1",
  },
  {
    name: "IBM Plex Mono",
    category: "mono",
    scripts: ["latin", "cyrillic"],
    variableAxes: [],
    hasTabularNums: true,
    xHeightRatio: 0.516,
    ascentRatio: 1.025,
    descentRatio: -0.275,
    fontsourcePkg: "@fontsource/ibm-plex-mono",
    license: "OFL-1.1",
  },
  {
    name: "Geist Mono",
    category: "mono",
    scripts: ["latin"],
    variableAxes: ["wght"],
    hasTabularNums: true,
    xHeightRatio: 0.545,
    ascentRatio: 0.98,
    descentRatio: -0.26,
    fontsourcePkg: "@fontsource-variable/geist-mono",
    license: "OFL-1.1",
  },
  {
    name: "Syne",
    category: "display",
    scripts: ["latin"],
    variableAxes: ["wght"],
    hasTabularNums: false,
    xHeightRatio: 0.508,
    ascentRatio: 0.95,
    descentRatio: -0.25,
    fontsourcePkg: "@fontsource-variable/syne",
    license: "OFL-1.1",
  },
  {
    name: "Bricolage Grotesque",
    category: "display",
    scripts: ["latin"],
    variableAxes: ["wght", "wdth", "opsz"],
    hasTabularNums: true,
    xHeightRatio: 0.518,
    ascentRatio: 0.96,
    descentRatio: -0.24,
    fontsourcePkg: "@fontsource-variable/bricolage-grotesque",
    license: "OFL-1.1",
  },
  {
    name: "Space Grotesk",
    category: "display",
    scripts: ["latin"],
    variableAxes: ["wght"],
    hasTabularNums: true,
    xHeightRatio: 0.51,
    ascentRatio: 0.995,
    descentRatio: -0.281,
    fontsourcePkg: "@fontsource-variable/space-grotesk",
    license: "OFL-1.1",
  },
  {
    name: "Noto Sans SC",
    category: "cjk",
    scripts: ["cjk-sc", "latin"],
    variableAxes: ["wght"],
    hasTabularNums: true,
    xHeightRatio: 0.543,
    ascentRatio: 1.16,
    descentRatio: -0.288,
    fontsourcePkg: "@fontsource-variable/noto-sans-sc",
    license: "OFL-1.1",
  },
  {
    name: "Noto Serif SC",
    category: "cjk",
    scripts: ["cjk-sc", "latin"],
    variableAxes: ["wght"],
    hasTabularNums: true,
    xHeightRatio: 0.512,
    ascentRatio: 1.15,
    descentRatio: -0.288,
    fontsourcePkg: "@fontsource-variable/noto-serif-sc",
    license: "OFL-1.1",
  },
  {
    name: "Noto Sans JP",
    category: "cjk",
    scripts: ["cjk-jp", "latin"],
    variableAxes: ["wght"],
    hasTabularNums: true,
    xHeightRatio: 0.543,
    ascentRatio: 1.16,
    descentRatio: -0.288,
    fontsourcePkg: "@fontsource-variable/noto-sans-jp",
    license: "OFL-1.1",
  },
];

function round(n, decimals) {
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}

function escapeHtml(s) {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const FONT_NAME_RE = /^[A-Za-z0-9 _-]+$/;

function validateFontName(name, flagName) {
  if (!FONT_NAME_RE.test(name)) {
    process.stderr.write(
      `Invalid ${flagName} '${name}': only alphanumeric characters, spaces, underscores, and hyphens are allowed.\n`,
    );
    process.exit(2);
  }
  return name;
}

function parseArgs(argv) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i] ?? "";
    if (tok === "--help" || tok === "-h") {
      flags.help = "true";
    } else if (tok.startsWith("--")) {
      const val = argv[++i];
      if (!val || val.startsWith("--")) {
        throw new Error(`Flag '${tok}' requires a value.`);
      }
      flags[tok.slice(2)] = val;
    } else {
      positional.push(tok);
    }
  }
  return { flags, positional };
}

function runFilter(flags) {
  const category = flags.category;
  const script = flags.script;
  const variable = flags.variable;
  const tabular = flags["tabular-nums"];

  const matches = FONT_CATALOG.filter((f) => {
    if (category && f.category !== category) return false;
    if (script && !f.scripts.includes(script)) return false;
    if (variable === "true" && f.variableAxes.length === 0) return false;
    if (variable === "false" && f.variableAxes.length > 0) return false;
    if (tabular === "true" && !f.hasTabularNums) return false;
    if (tabular === "false" && f.hasTabularNums) return false;
    return true;
  });

  process.stdout.write(`${JSON.stringify({ ok: true, count: matches.length, fonts: matches })}\n`);
}

function runScale(flags) {
  const basePx = Number(flags["base-px"] ?? 16);
  const maxPx = Number(flags["max-px"] ?? 19);
  const ratio = Number(flags.ratio ?? 1.25);
  const minVw = Number(flags["min-vw"] ?? 360);
  const maxVw = Number(flags["max-vw"] ?? 1440);

  if (
    !Number.isFinite(basePx) ||
    !Number.isFinite(maxPx) ||
    !Number.isFinite(ratio) ||
    basePx <= 0 ||
    maxPx < basePx ||
    ratio <= 1 ||
    maxVw <= minVw
  ) {
    process.stderr.write(
      "Invalid scale numbers: require base-px > 0, max-px >= base-px, ratio > 1, max-vw > min-vw.\n",
    );
    process.exit(2);
  }

  const steps = [-2, -1, 0, 1, 2, 3, 4, 5];
  const tokens = {};
  const cssLines = ["/* Generated by typography-mechanics type-engine.mjs */", ":root {"];

  for (const step of steps) {
    const minVal = basePx * (ratio * 0.94) ** step;
    const maxVal = maxPx * ratio ** step;
    const lowVal = Math.min(minVal, maxVal);
    const highVal = Math.max(minVal, maxVal);
    const lowRem = round(lowVal / 16, 4);
    const highRem = round(highVal / 16, 4);
    const slope = ((maxVal - minVal) / (maxVw - minVw)) * 100;
    const intercept = (minVal - (slope * minVw) / 100) / 16;
    const slopeRounded = round(slope, 4);
    const slopeExpr = slopeRounded < 0 ? `- ${Math.abs(slopeRounded)}vw` : `+ ${slopeRounded}vw`;
    const clampVal = `clamp(${lowRem}rem, ${round(intercept, 4)}rem ${slopeExpr}, ${highRem}rem)`;
    const lineHeight = step >= 2 ? 1.15 : step <= -1 ? 1.45 : 1.55;
    const key = `--pds-type-step-${step}`;
    tokens[key] = {
      minPx: round(lowVal, 2),
      maxPx: round(highVal, 2),
      clamp: clampVal,
      lineHeight,
    };
    cssLines.push(`  ${key}: ${clampVal};`);
    cssLines.push(`  ${key}-lh: ${lineHeight};`);
  }
  cssLines.push("  --pds-measure-body: 65ch;", "}");

  const css = `${cssLines.join("\n")}\n`;
  let outCssPath;
  if (flags["out-css"]) {
    outCssPath = path.resolve(flags["out-css"]);
    mkdirSync(path.dirname(outCssPath), { recursive: true });
    writeFileSync(outCssPath, css);
  }

  process.stdout.write(
    `${JSON.stringify({ ok: true, basePx, maxPx, ratio, minVw, maxVw, outCss: outCssPath ?? null, tokens })}\n`,
  );
}

function runMetrics(flags) {
  const primaryX = Number(flags["primary-x-height"]);
  const fallbackX = Number(flags["fallback-x-height"]);
  const ascent = flags.ascent !== undefined ? Number(flags.ascent) : 0.96;
  const descent = flags.descent !== undefined ? Number(flags.descent) : -0.25;
  const family = validateFontName(flags.family ?? "FallbackAdjusted", "--family");

  if (
    !Number.isFinite(primaryX) ||
    !Number.isFinite(fallbackX) ||
    !Number.isFinite(ascent) ||
    !Number.isFinite(descent) ||
    primaryX <= 0 ||
    fallbackX <= 0
  ) {
    process.stderr.write(
      "Usage error: metrics requires positive --primary-x-height and --fallback-x-height.\n",
    );
    process.exit(2);
  }

  const sizeAdjust = round((primaryX / fallbackX) * 100, 2);
  const ascentOverride = round((ascent / (sizeAdjust / 100)) * 100, 2);
  const descentOverride = round((Math.abs(descent) / (sizeAdjust / 100)) * 100, 2);
  const css = [
    "@font-face {",
    `  font-family: "${family}";`,
    '  src: local("Arial"), local("Helvetica Neue");',
    `  size-adjust: ${sizeAdjust}%;`,
    `  ascent-override: ${ascentOverride}%;`,
    `  descent-override: ${descentOverride}%;`,
    "  line-gap-override: 0%;",
    "}",
  ].join("\n");

  process.stdout.write(
    `${JSON.stringify({ ok: true, sizeAdjustPct: sizeAdjust, ascentOverridePct: ascentOverride, descentOverridePct: descentOverride, css })}\n`,
  );
}

function runSpecimen(flags) {
  const fontsRaw = flags.fonts;
  const out = flags.out;
  if (!fontsRaw || !out) {
    process.stderr.write(
      "Usage error: specimen requires --fonts <comma-list> and --out <type-specimen.html>.\n",
    );
    process.exit(2);
  }

  const fontNames = fontsRaw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((name) => validateFontName(name, "--fonts"));
  if (fontNames.length === 0) {
    process.stderr.write("Provide at least one font name under --fonts.\n");
    process.exit(2);
  }

  const titleText = flags.title ?? "Typography Specimen · 排版与数字精度校验";
  const bodyText =
    flags.body ??
    "The quick brown fox jumps over 0123456789 lazy dogs. 中英文混排时的字高、字重节奏与表格等宽数字对齐实测。";

  const headLinks = Array.from(new Set(fontNames))
    .map((name) => {
      const meta = FONT_CATALOG.find((f) => f.name.toLowerCase() === name.toLowerCase());
      const gfSlug = encodeURIComponent(name).replaceAll("%20", "+");
      const hasVarWeight = meta?.variableAxes.includes("wght");
      const query = hasVarWeight ? `${gfSlug}:wght@300..800` : gfSlug;
      return `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=${query}&display=swap" />`;
    })
    .join("\n");

  const cards = fontNames
    .map((name) => {
      const meta = FONT_CATALOG.find((f) => f.name.toLowerCase() === name.toLowerCase());
      const metaText = meta
        ? `${meta.category} · axes: ${meta.variableAxes.join(", ") || "static"} · x-height: ${meta.xHeightRatio} · ${meta.fontsourcePkg}`
        : "Custom / local font family";
      return `<section class="card" style="font-family: '${escapeHtml(name)}', system-ui, sans-serif">
        <div class="meta"><strong>${escapeHtml(name)}</strong><span>${escapeHtml(metaText)}</span></div>
        <h2 style="font-size:42px;line-height:1.1;margin:8px 0">${escapeHtml(titleText)}</h2>
        <p style="font-size:16px;line-height:1.6">${escapeHtml(bodyText)}</p>
        <div class="nums" style="font-variant-numeric:tabular-nums">0123456789 · 1,248.90 · 98.6% · APCA Lc 94.2</div>
      </section>`;
    })
    .join("\n");

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Pro Designer — Type Specimen</title>
${headLinks}
<style>
  body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; background: #101218; color: #eef1f7; }
  header { margin-bottom: 18px; font-size: 14px; color: #98a2b3; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(420px, 1fr)); gap: 16px; }
  .card { background: #181c24; border: 1px solid #2b3140; border-radius: 12px; padding: 18px; }
  .meta { display: flex; justify-content: space-between; gap: 12px; font-family: ui-sans-serif, system-ui; font-size: 12px; color: #98a2b3; border-bottom: 1px solid #2b3140; padding-bottom: 8px; }
  .meta strong { color: #3ed18c; font-size: 14px; }
  .nums { margin-top: 12px; padding-top: 8px; border-top: 1px dashed #2b3140; font-size: 18px; }
</style>
</head>
<body>
  <header>Serverless Type Specimen — inspect side by side and choose your font stack explicitly.</header>
  <main class="grid">${cards}</main>
</body>
</html>
`;

  const resolvedOut = path.resolve(out);
  mkdirSync(path.dirname(resolvedOut), { recursive: true });
  writeFileSync(resolvedOut, html);
  process.stdout.write(`${JSON.stringify({ ok: true, out: resolvedOut, fonts: fontNames })}\n`);
}

function main() {
  let parsed;
  try {
    parsed = parseArgs(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`Argument error: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(2);
  }

  if (parsed.flags.help || parsed.positional.length === 0) {
    process.stdout.write(HELP_TEXT);
    process.exit(parsed.flags.help ? 0 : 2);
  }

  const cmd = parsed.positional[0];
  const allowedByCmd = {
    filter: new Set(["category", "script", "variable", "tabular-nums"]),
    scale: new Set(["base-px", "max-px", "ratio", "min-vw", "max-vw", "out-css"]),
    metrics: new Set(["primary-x-height", "fallback-x-height", "ascent", "descent", "family"]),
    specimen: new Set(["fonts", "out", "title", "body"]),
  };
  const allowed = allowedByCmd[cmd];
  if (!allowed || parsed.positional.length > 1) {
    process.stderr.write(
      `Unknown subcommand or extra arguments '${parsed.positional.join(" ")}'. Expected filter, scale, metrics, or specimen.\n`,
    );
    process.exit(2);
  }
  for (const key of Object.keys(parsed.flags)) {
    if (key !== "help" && !allowed.has(key)) {
      process.stderr.write(`Unknown flag '--${key}' for '${cmd}'.\n`);
      process.exit(2);
    }
  }
  if (cmd === "filter") runFilter(parsed.flags);
  else if (cmd === "scale") runScale(parsed.flags);
  else if (cmd === "metrics") runMetrics(parsed.flags);
  else if (cmd === "specimen") runSpecimen(parsed.flags);
}

main();
