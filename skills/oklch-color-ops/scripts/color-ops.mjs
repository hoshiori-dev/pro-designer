#!/usr/bin/env node
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const HELP_TEXT = `Usage:
  node color-ops.mjs solve-contrast --fg <hex|oklch> --bg <hex|oklch> [--target-apca <num>] [--target-wcag <num>]
  node color-ops.mjs derive --anchor <hex|oklch> [--chart-count <num>] [--out-css <path>]
  node color-ops.mjs audit-css --dir <dir> [--threshold <num>]

Deterministic Oklch color operations: solve target contrast lightness while locking hue,
derive tonal/status/chart palettes from an anchor color, and cluster near-duplicate CSS colors.

Example:
  node color-ops.mjs solve-contrast --fg "#F0562A" --bg "#F6F3EC" --target-apca 60
`;

function round(n, d) {
  const f = 10 ** d;
  return Math.round(n * f) / f;
}

function srgbToLin(c) {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function linToSrgb(c) {
  const v = Math.max(0, Math.min(1, c));
  return v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
}

function linToOklab(r, g, b) {
  const l = Math.cbrt(Math.max(0, 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b));
  const m = Math.cbrt(Math.max(0, 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b));
  const s = Math.cbrt(Math.max(0, 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b));
  return {
    L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  };
}

function oklabToLin(L, a, b) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

function oklabToOklch(L, a, b) {
  const c = Math.hypot(a, b);
  let h = (Math.atan2(b, a) * 180) / Math.PI;
  if (h < 0) h += 360;
  return { l: L, c, h: c < 1e-5 ? 0 : h };
}

function oklchToOklab(l, c, h) {
  const rad = (h * Math.PI) / 180;
  return { L: l, a: c * Math.cos(rad), b: c * Math.sin(rad) };
}

function inGamut([r, g, b]) {
  return r >= -1e-4 && r <= 1 + 1e-4 && g >= -1e-4 && g <= 1 + 1e-4 && b >= -1e-4 && b <= 1 + 1e-4;
}

function oklchToSrgb(l, c, h) {
  const normL = Math.max(0, Math.min(1, l));
  const normC = Math.max(0, c);
  const normH = ((h % 360) + 360) % 360;
  const rawLab = oklchToOklab(normL, normC, normH);
  const rawLin = oklabToLin(rawLab.L, rawLab.a, rawLab.b);
  let mapped = rawLin;
  let clipped = false;
  if (!inGamut(rawLin)) {
    clipped = true;
    let lo = 0;
    let hi = normC;
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) * 0.5;
      const lab = oklchToOklab(normL, mid, normH);
      const lin = oklabToLin(lab.L, lab.a, lab.b);
      if (inGamut(lin)) {
        lo = mid;
        mapped = lin;
      } else {
        hi = mid;
      }
    }
  }
  const lin = mapped.map((v) => Math.max(0, Math.min(1, v)));
  const hex = `#${lin
    .map((v) =>
      Math.round(linToSrgb(v) * 255)
        .toString(16)
        .padStart(2, "0")
        .toUpperCase(),
    )
    .join("")}`;
  return { hex, clipped, lin };
}

function parseColor(input) {
  const s = input.trim();
  const hex3 = /^#([0-9a-fA-F]{3})$/.exec(s);
  if (hex3?.[1]) {
    const [r, g, b] = [...hex3[1]].map((ch) => Number.parseInt(ch + ch, 16) / 255);
    const lin = [srgbToLin(r ?? 0), srgbToLin(g ?? 0), srgbToLin(b ?? 0)];
    const lab = linToOklab(lin[0], lin[1], lin[2]);
    return { ...oklabToOklch(lab.L, lab.a, lab.b), lab, lin };
  }
  const hex6 = /^#([0-9a-fA-F]{6})(?:[0-9a-fA-F]{2})?$/.exec(s);
  if (hex6?.[1]) {
    const r = Number.parseInt(hex6[1].slice(0, 2), 16) / 255;
    const g = Number.parseInt(hex6[1].slice(2, 4), 16) / 255;
    const b = Number.parseInt(hex6[1].slice(4, 6), 16) / 255;
    const lin = [srgbToLin(r), srgbToLin(g), srgbToLin(b)];
    const lab = linToOklab(lin[0], lin[1], lin[2]);
    return { ...oklabToOklch(lab.L, lab.a, lab.b), lab, lin };
  }
  const okm =
    /^oklch\(\s*([-+]?[0-9.]+%?)\s+([-+]?[0-9.]+)\s+([-+]?[0-9.]+)(?:deg)?\s*(?:\/\s*[^)]+)?\)$/i.exec(
      s,
    );
  if (okm?.[1] && okm[2] && okm[3]) {
    const lRaw = okm[1];
    const l = lRaw.endsWith("%") ? Number.parseFloat(lRaw) / 100 : Number.parseFloat(lRaw);
    const c = Number.parseFloat(okm[2]);
    const hRaw = Number.parseFloat(okm[3]);
    if (!Number.isFinite(l) || !Number.isFinite(c) || !Number.isFinite(hRaw)) {
      throw new Error(`Invalid numeric values in oklch color '${input}'.`);
    }
    const h = ((hRaw % 360) + 360) % 360;
    const lab = oklchToOklab(l, c, h);
    const { lin } = oklchToSrgb(l, c, h);
    return { l, c, h, lab, lin };
  }
  throw new Error(`Unsupported color syntax '${input}'. Expected #RRGGBB or oklch(L C H).`);
}

function wcagRatio(lin1, lin2) {
  const lum = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const l1 = lum(lin1);
  const l2 = lum(lin2);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function apcaLc(textLin, bgLin) {
  const toY = (lin) => {
    const r = linToSrgb(lin[0]);
    const g = linToSrgb(lin[1]);
    const b = linToSrgb(lin[2]);
    return 0.2126729 * r ** 2.4 + 0.7151522 * g ** 2.4 + 0.072175 * b ** 2.4;
  };
  const soft = (y) => (y >= 0.022 ? y : y + (0.022 - y) ** Math.SQRT2);
  const yt = soft(toY(textLin));
  const yb = soft(toY(bgLin));
  if (Math.abs(yb - yt) < 0.0005) return 0;
  if (yb > yt) {
    const s = (yb ** 0.56 - yt ** 0.57) * 1.14;
    return s < 0.1 ? 0 : Math.abs((s - 0.027) * 100);
  }
  const s = (yb ** 0.65 - yt ** 0.62) * 1.14;
  return s > -0.1 ? 0 : Math.abs((s + 0.027) * 100);
}

function runSolveContrast(flags) {
  const fgRaw = flags.fg;
  const bgRaw = flags.bg;
  if (!fgRaw || !bgRaw) {
    process.stderr.write("Usage error: solve-contrast requires --fg <color> and --bg <color>.\n");
    process.exit(2);
  }
  const targetApca = flags["target-apca"] !== undefined ? Number(flags["target-apca"]) : 60;
  const targetWcag = flags["target-wcag"] !== undefined ? Number(flags["target-wcag"]) : 4.5;
  if (
    !Number.isFinite(targetApca) ||
    !Number.isFinite(targetWcag) ||
    targetApca < 0 ||
    targetWcag < 1
  ) {
    process.stderr.write(
      "Usage error: --target-apca must be >= 0 and --target-wcag must be >= 1.\n",
    );
    process.exit(2);
  }
  const fg = parseColor(fgRaw);
  const bg = parseColor(bgRaw);

  const passes = (l) => {
    const { lin } = oklchToSrgb(l, fg.c, fg.h);
    return apcaLc(lin, bg.lin) >= targetApca && wcagRatio(lin, bg.lin) >= targetWcag;
  };
  const evalQuantized = (l) => {
    const sol = oklchToSrgb(l, fg.c, fg.h);
    const qLin = parseColor(sol.hex).lin;
    const apca = apcaLc(qLin, bg.lin);
    const wcag = wcagRatio(qLin, bg.lin);
    return {
      sol,
      apca,
      wcag,
      passes: apca >= targetApca && wcag >= targetWcag,
    };
  };

  const solutions = [];
  // Darker direction: search down from fg.l (or bg.l) toward 0
  if (passes(0.01)) {
    let lo = 0.01;
    let hi = Math.min(fg.l, bg.l);
    if (!passes(hi)) {
      for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) * 0.5;
        if (passes(mid)) lo = mid;
        else hi = mid;
      }
      let lQ = Math.max(0, Math.floor(lo * 1000) / 1000);
      let q = evalQuantized(lQ);
      while (!q.passes && lQ > 0.001) {
        lQ = round(lQ - 0.001, 3);
        q = evalQuantized(lQ);
      }
      solutions.push({
        direction: "darker",
        oklch: `oklch(${lQ} ${round(fg.c, 4)} ${round(fg.h, 1)})`,
        srgbHex: q.sol.hex,
        apcaLc: round(q.apca, 1),
        wcagRatio: round(q.wcag, 2),
        deltaL: round(lQ - fg.l, 3),
      });
    }
  }

  // Lighter direction: search up toward 0.99
  if (passes(0.99)) {
    let lo = Math.max(fg.l, bg.l);
    let hi = 0.99;
    if (!passes(lo)) {
      for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) * 0.5;
        if (passes(mid)) hi = mid;
        else lo = mid;
      }
      let lQ = Math.min(1, Math.ceil(hi * 1000) / 1000);
      let q = evalQuantized(lQ);
      while (!q.passes && lQ < 0.999) {
        lQ = round(lQ + 0.001, 3);
        q = evalQuantized(lQ);
      }
      solutions.push({
        direction: "lighter",
        oklch: `oklch(${lQ} ${round(fg.c, 4)} ${round(fg.h, 1)})`,
        srgbHex: q.sol.hex,
        apcaLc: round(q.apca, 1),
        wcagRatio: round(q.wcag, 2),
        deltaL: round(lQ - fg.l, 3),
      });
    }
  }

  const currentApca = round(apcaLc(fg.lin, bg.lin), 1);
  const currentWcag = round(wcagRatio(fg.lin, bg.lin), 2);
  process.stdout.write(
    `${JSON.stringify({
      ok: true,
      current: {
        apcaLc: currentApca,
        wcagRatio: currentWcag,
        passes: currentApca >= targetApca && currentWcag >= targetWcag,
      },
      target: { targetApca, targetWcag },
      solutions,
    })}\n`,
  );
}

function runDerive(flags) {
  const anchorRaw = flags.anchor;
  if (!anchorRaw) {
    process.stderr.write("Usage error: derive requires --anchor <hex|oklch>.\n");
    process.exit(2);
  }
  const chartCount = Math.max(2, Math.min(12, Number(flags["chart-count"] ?? 6)));
  const anchor = parseColor(anchorRaw);

  const stops = [
    ["50", 0.97],
    ["100", 0.93],
    ["200", 0.86],
    ["300", 0.77],
    ["400", 0.68],
    ["500", 0.58],
    ["600", 0.49],
    ["700", 0.4],
    ["800", 0.31],
    ["900", 0.22],
    ["950", 0.15],
  ];
  const scale = {};
  for (const [stop, l] of stops) {
    const cFactor = Math.max(0.2, 1 - Math.abs(l - anchor.l) * 1.4);
    const col = oklchToSrgb(l, anchor.c * cFactor, anchor.h);
    scale[stop] = {
      oklch: `oklch(${l} ${round(anchor.c * cFactor, 4)} ${round(anchor.h, 1)})`,
      srgbHex: col.hex,
    };
  }

  const statusL = Math.max(0.45, Math.min(0.72, anchor.l));
  const statusC = Math.max(0.11, Math.min(0.2, anchor.c));
  const status = {
    success: oklchToSrgb(statusL, statusC, 148).hex,
    warning: oklchToSrgb(Math.max(statusL, 0.72), statusC, 78).hex,
    danger: oklchToSrgb(statusL, statusC, 25).hex,
    info: oklchToSrgb(statusL, statusC, 248).hex,
  };

  const chartL = 0.64;
  const chartC = Math.max(0.12, Math.min(0.17, anchor.c || 0.14));
  const chart = Array.from({ length: chartCount }, (_, idx) => {
    const hue = round((anchor.h + (idx * 360) / chartCount) % 360, 1);
    const col = oklchToSrgb(chartL, chartC, hue);
    return {
      index: idx + 1,
      oklch: `oklch(${chartL} ${round(chartC, 4)} ${hue})`,
      srgbHex: col.hex,
    };
  });

  if (flags["out-css"]) {
    const cssLines = [":root {"];
    for (const [stop, val] of Object.entries(scale)) {
      cssLines.push(`  --pds-anchor-${stop}: ${val.oklch};`);
    }
    for (const [k, hex] of Object.entries(status)) cssLines.push(`  --pds-status-${k}: ${hex};`);
    for (const c of chart) cssLines.push(`  --pds-chart-${c.index}: ${c.oklch};`);
    cssLines.push("}");
    const resolved = path.resolve(flags["out-css"]);
    mkdirSync(path.dirname(resolved), { recursive: true });
    writeFileSync(resolved, `${cssLines.join("\n")}\n`);
  }

  process.stdout.write(`${JSON.stringify({ ok: true, scale, status, chart })}\n`);
}

function walkFiles(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", ".git", "dist", ".pro-designer"].includes(entry.name)) continue;
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(abs, out);
    else if (/\.(css|scss|tsx|jsx|vue|svelte|html)$/i.test(entry.name)) out.push(abs);
  }
  return out;
}

function runAuditCss(flags) {
  const dir = flags.dir;
  if (!dir) {
    process.stderr.write("Usage error: audit-css requires --dir <dir>.\n");
    process.exit(2);
  }
  const threshold = Number(flags.threshold ?? 0.035);
  if (!Number.isFinite(threshold) || threshold < 0) {
    process.stderr.write("Usage error: --threshold must be a non-negative number.\n");
    process.exit(2);
  }
  const root = path.resolve(dir);
  if (!existsSync(root)) {
    process.stderr.write(`Directory not found: ${root}\n`);
    process.exit(1);
  }

  const hits = new Map();
  const colorRe = /#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b|oklch\([^)]+\)/gi;
  for (const file of walkFiles(root)) {
    const text = readFileSync(file, "utf8");
    const rel = path.relative(root, file);
    for (const m of text.matchAll(colorRe)) {
      const lit = m[0];
      if (!lit) continue;
      const key = lit.startsWith("#") ? lit.toUpperCase() : lit;
      const rec = hits.get(key) ?? { literal: key, count: 0, files: new Set() };
      rec.count++;
      rec.files.add(rel);
      hits.set(key, rec);
    }
  }

  const parsedColors = [];
  for (const rec of hits.values()) {
    try {
      const p = parseColor(rec.literal);
      parsedColors.push({
        literal: rec.literal,
        count: rec.count,
        files: [...rec.files].slice(0, 5),
        lab: p.lab,
      });
    } catch {
      // Skip non-parseable dynamic oklch(var(...)) expressions
    }
  }

  const visited = new Set();
  const duplicateClusters = [];
  for (let i = 0; i < parsedColors.length; i++) {
    if (visited.has(i)) continue;
    const base = parsedColors[i];
    const cluster = [base];
    visited.add(i);
    for (let j = i + 1; j < parsedColors.length; j++) {
      if (visited.has(j)) continue;
      const cand = parsedColors[j];
      const dE = Math.hypot(
        base.lab.L - cand.lab.L,
        base.lab.a - cand.lab.a,
        base.lab.b - cand.lab.b,
      );
      if (dE <= threshold) {
        cluster.push(cand);
        visited.add(j);
      }
    }
    if (cluster.length > 1) {
      duplicateClusters.push(
        cluster.map(({ literal, count, files }) => ({ literal, count, files })),
      );
    }
  }

  let shownClusters = duplicateClusters.slice(0, 20);
  let truncated = duplicateClusters.length > shownClusters.length;
  let outJson = JSON.stringify({
    ok: true,
    uniqueLiterals: parsedColors.length,
    clusterCount: duplicateClusters.length,
    truncated,
    duplicateClusters: shownClusters,
  });
  while (outJson.length > 9800 && shownClusters.length > 0) {
    shownClusters = shownClusters.slice(0, -1);
    truncated = true;
    outJson = JSON.stringify({
      ok: true,
      uniqueLiterals: parsedColors.length,
      clusterCount: duplicateClusters.length,
      truncated,
      duplicateClusters: shownClusters,
    });
  }
  process.stdout.write(`${outJson}\n`);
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
  const allowedByCmd = {
    "solve-contrast": new Set(["fg", "bg", "target-apca", "target-wcag"]),
    derive: new Set(["anchor", "chart-count", "out-css"]),
    "audit-css": new Set(["dir", "threshold"]),
  };
  const allowed = cmd ? allowedByCmd[cmd] : undefined;
  if (!cmd || !allowed || positional.length > 1) {
    if (!cmd) process.stdout.write(HELP_TEXT);
    else {
      process.stderr.write(
        `Unknown subcommand or extra arguments '${positional.join(" ")}'. Expected solve-contrast, derive, or audit-css.\n`,
      );
    }
    process.exit(2);
  }
  for (const key of Object.keys(flags)) {
    if (!allowed.has(key)) {
      process.stderr.write(`Unknown flag '--${key}' for '${cmd}'.\n`);
      process.exit(2);
    }
  }
  try {
    if (cmd === "solve-contrast") runSolveContrast(flags);
    else if (cmd === "derive") runDerive(flags);
    else if (cmd === "audit-css") runAuditCss(flags);
  } catch (err) {
    process.stderr.write(`color-ops error: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  }
}

main();
