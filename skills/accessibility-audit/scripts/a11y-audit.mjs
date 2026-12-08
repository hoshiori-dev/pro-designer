#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const HELP_TEXT = `Usage:
  node a11y-audit.mjs palette --palette <palette.json> [--medium web|poster|motion|3d]
  node a11y-audit.mjs motion --flashes-per-sec <num> --luma-delta <num> [--caption-chars <num> --caption-sec <num>]
  node a11y-audit.mjs dom --url <local-url> [--medium web|poster|motion|3d]

Objective perceptual and accessibility audit across web, poster, motion, and 3d media:
APCA/WCAG matrices, CVD color-confusion simulation, photosensitive flash checks, and live DOM audits.

Example:
  node a11y-audit.mjs palette --palette .pro-designer/workspace/palette.json --medium web
`;

const CVD_MATRICES = {
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritanopia: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
  achromatopsia: [
    [0.2126, 0.7152, 0.0722],
    [0.2126, 0.7152, 0.0722],
    [0.2126, 0.7152, 0.0722],
  ],
};

function round(n, d) {
  const f = 10 ** d;
  return Math.round(n * f) / f;
}

function linToOklab([r, g, b]) {
  const l = Math.cbrt(Math.max(0, 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b));
  const m = Math.cbrt(Math.max(0, 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b));
  const s = Math.cbrt(Math.max(0, 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b));
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklabDist(lab1, lab2) {
  return Math.hypot(lab1[0] - lab2[0], lab1[1] - lab2[1], lab1[2] - lab2[2]);
}

function applyMatrix([r, g, b], mat) {
  return mat.map((row) => Math.max(0, Math.min(1, row[0] * r + row[1] * g + row[2] * b)));
}

function wcagRatio(lin1, lin2) {
  const lum = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const l1 = lum(lin1);
  const l2 = lum(lin2);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function apcaLc(textLin, bgLin) {
  const txtY = 0.2126729 * textLin[0] + 0.7151522 * textLin[1] + 0.072175 * textLin[2];
  const bgY = 0.2126729 * bgLin[0] + 0.7151522 * bgLin[1] + 0.072175 * bgLin[2];
  const soft = (y) => (y >= 0.022 ? y : y + (0.022 - y) ** Math.SQRT2);
  const yt = soft(txtY);
  const yb = soft(bgY);
  if (Math.abs(yb - yt) < 0.0005) return 0;
  if (yb > yt) {
    const s = (yb ** 0.56 - yt ** 0.57) * 1.14;
    return s < 0.1 ? 0 : Math.abs((s - 0.027) * 100);
  }
  const s = (yb ** 0.65 - yt ** 0.62) * 1.14;
  return s > -0.1 ? 0 : Math.abs((s + 0.027) * 100);
}

function runPaletteAudit(flags) {
  const palettePath = flags.palette;
  const medium = flags.medium ?? "web";
  if (!palettePath) {
    process.stderr.write("Usage error: palette requires --palette <palette.json>.\n");
    process.exit(2);
  }
  const resolved = path.resolve(palettePath);
  if (!existsSync(resolved)) {
    process.stderr.write(`palette.json not found: ${resolved}\n`);
    process.exit(1);
  }

  const palette = JSON.parse(readFileSync(resolved, "utf8"));
  const roles = palette.roles ?? {};
  const pairs = [
    ["ink", "canvas", true],
    ["ink", "surface", true],
    ["primaryAccent", "canvas", false],
    ["secondaryHighlight", "canvas", false],
  ];

  const contrastResults = [];
  for (const [fgName, bgName, requiredBody] of pairs) {
    const fg = roles[fgName];
    const bg = roles[bgName];
    if (!fg?.linearRgb || !bg?.linearRgb) continue;
    const lc = round(apcaLc(fg.linearRgb, bg.linearRgb), 1);
    const wcag = round(wcagRatio(fg.linearRgb, bg.linearRgb), 2);
    const passBody = lc >= 60 && wcag >= 4.5;
    const passLarge = lc >= 45 && wcag >= 3.0;
    contrastResults.push({
      pair: `${fgName} on ${bgName}`,
      apcaLc: lc,
      wcagRatio: wcag,
      passBody,
      passLarge,
      status: requiredBody
        ? passBody
          ? "pass"
          : "fail_body"
        : passLarge
          ? "pass_large"
          : "warn_low_contrast",
      fixOptions:
        requiredBody && !passBody
          ? [
              `Adjust ${fgName} lightness toward higher contrast (target APCA Lc >= 60 / WCAG >= 4.5).`,
              `Adjust ${bgName} lightness away from ${fgName}.`,
              "Restrict pairing to large display text (>=24px) if Lc >= 45.",
            ]
          : [],
    });
  }

  // CVD Confusion Matrix across distinct roles
  const roleKeys = Object.keys(roles).filter((k) => Array.isArray(roles[k]?.linearRgb));
  const cvdConfusions = [];
  for (let i = 0; i < roleKeys.length; i++) {
    for (let j = i + 1; j < roleKeys.length; j++) {
      const a = roleKeys[i];
      const b = roleKeys[j];
      const linA = roles[a].linearRgb;
      const linB = roles[b].linearRgb;
      const normalDelta = oklabDist(linToOklab(linA), linToOklab(linB));
      if (normalDelta < 0.08) continue;
      for (const [mode, mat] of Object.entries(CVD_MATRICES)) {
        const simDelta = oklabDist(
          linToOklab(applyMatrix(linA, mat)),
          linToOklab(applyMatrix(linB, mat)),
        );
        if (simDelta < 0.045) {
          cvdConfusions.push({
            pair: `${a} vs ${b}`,
            cvdMode: mode,
            normalDeltaE: round(normalDelta, 4),
            simulatedDeltaE: round(simDelta, 4),
            remediationOptions: [
              "Separate lightness L by >= 0.15 between the two roles.",
              "Add non-color indicators (icon, pattern, stroke, or label) when both appear together.",
            ],
          });
        }
      }
    }
  }

  const hasCriticalFail = contrastResults.some((r) => r.status === "fail_body");
  process.stdout.write(
    `${JSON.stringify({
      ok: !hasCriticalFail,
      medium,
      contrastResults,
      cvdConfusionCount: cvdConfusions.length,
      cvdConfusions,
    })}\n`,
  );
  if (hasCriticalFail) process.exit(1);
}

function runMotionAudit(flags) {
  const flashes = Number(flags["flashes-per-sec"]);
  const lumaDelta = Number(flags["luma-delta"]);
  if (!Number.isFinite(flashes) || !Number.isFinite(lumaDelta) || flashes < 0 || lumaDelta < 0) {
    process.stderr.write(
      "Usage error: motion requires non-negative --flashes-per-sec and --luma-delta.\n",
    );
    process.exit(2);
  }

  const findings = [];
  if (flashes > 3 && lumaDelta >= 0.1) {
    findings.push({
      rule: "WCAG-2.3.1-photosensitive-flash",
      severity: "fail",
      measured: { flashesPerSec: flashes, lumaDelta },
      fixOptions: [
        "Reduce flash frequency to <= 3 flashes per second.",
        "Reduce relative luminance delta below 0.10 or add a reduced-motion bypass.",
      ],
    });
  }

  if (flags["caption-chars"] !== undefined && flags["caption-sec"] !== undefined) {
    const chars = Number(flags["caption-chars"]);
    const sec = Number(flags["caption-sec"]);
    if (!Number.isFinite(chars) || !Number.isFinite(sec) || sec <= 0) {
      process.stderr.write("Usage error: --caption-sec must be > 0.\n");
      process.exit(2);
    }
    const cps = round(chars / sec, 2);
    if (cps > 15) {
      findings.push({
        rule: "caption-reading-speed",
        severity: "warn",
        measured: { charsPerSec: cps, limit: 15 },
        fixOptions: [
          `Extend caption hold duration to >= ${round(chars / 15, 2)}s.`,
          "Split caption into shorter phrases.",
        ],
      });
    }
  }

  const failed = findings.some((f) => f.severity === "fail");
  process.stdout.write(`${JSON.stringify({ ok: !failed, findings })}\n`);
  if (failed) process.exit(1);
}

async function loadPlaywright() {
  const unwrap = (m) => (m?.chromium ? m : m?.default?.chromium ? m.default : null);
  try {
    const m = unwrap(await import("playwright"));
    if (m) return m;
  } catch {}
  const tryReq = async (base) => {
    try {
      const req = createRequire(base);
      try {
        const m = unwrap(req("playwright"));
        if (m) return m;
      } catch {}
      const m = unwrap(await import(pathToFileURL(req.resolve("playwright")).href));
      if (m) return m;
    } catch {}
    return null;
  };
  const cwdHit = await tryReq(path.join(process.cwd(), "package.json"));
  if (cwdHit) return cwdHit;
  for (const dir of (process.env.NODE_PATH ?? "").split(path.delimiter).filter(Boolean)) {
    const hit = await tryReq(path.join(dir, "_"));
    if (hit) return hit;
  }
  return null;
}

async function runDomAudit(flags) {
  const url = flags.url;
  const medium = flags.medium ?? "web";
  if (!url) {
    process.stderr.write("Usage error: dom requires --url <local-url>.\n");
    process.exit(2);
  }

  const playwright = await loadPlaywright();
  if (!playwright) {
    process.stderr.write(
      "Playwright is not installed in this environment. Install playwright + Chromium (`npx playwright install chromium`) to run live DOM audits.\n",
    );
    process.exit(1);
  }

  const browser = await playwright.chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(url, { waitUntil: "networkidle" });
    const findings = await page.evaluate((med) => {
      const issues = [];
      if (med === "web") {
        const interactives = document.querySelectorAll("button, a[href], input, select, textarea");
        for (const el of interactives) {
          const rect = el.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0 && (rect.width < 24 || rect.height < 24)) {
            issues.push({
              rule: "target-size-24px",
              tag: el.tagName.toLowerCase(),
              size: `${Math.round(rect.width)}x${Math.round(rect.height)}`,
            });
          }
        }
      } else if (med === "3d") {
        for (const canvas of document.querySelectorAll("canvas")) {
          if (!canvas.getAttribute("aria-label") && !canvas.textContent?.trim()) {
            issues.push({ rule: "canvas-accessible-label", tag: "canvas" });
          }
        }
      }
      return issues.slice(0, 30);
    }, medium);

    process.stdout.write(`${JSON.stringify({ ok: findings.length === 0, medium, findings })}\n`);
    if (findings.length > 0) process.exit(1);
  } finally {
    await browser.close();
  }
}

function main() {
  const args = process.argv.slice(2);
  const flags = {};
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    const tok = args[i] ?? "";
    if (tok === "--help" || tok === "-h") {
      process.stdout.write(HELP_TEXT);
      process.exit(0);
    } else if (tok.startsWith("--")) {
      const val = args[++i];
      if (!val || val.startsWith("--")) {
        process.stderr.write(`Flag '${tok}' requires a value.\n`);
        process.exit(2);
      }
      flags[tok.slice(2)] = val;
    } else {
      positional.push(tok);
    }
  }

  const cmd = positional[0];
  if (!cmd) {
    process.stdout.write(HELP_TEXT);
    process.exit(2);
  }
  if (cmd === "palette") runPaletteAudit(flags);
  else if (cmd === "motion") runMotionAudit(flags);
  else if (cmd === "dom") void runDomAudit(flags);
  else {
    process.stderr.write(`Unknown subcommand '${cmd}'. Expected palette, motion, or dom.\n`);
    process.exit(2);
  }
}

main();
