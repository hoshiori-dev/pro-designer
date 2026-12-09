#!/usr/bin/env node
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const HELP_TEXT = `Usage:
  node render-palette-card.mjs --palette <palette.json> --out <palette-spec.png> [--emit-html <spec.html>] [--project <dir>]
  node render-palette-card.mjs --palette <palette.json> --emit-html <spec.html>

Render an isomorphic 16:9 (1920x1080) 4-quadrant palette specification card from palette.json.
Uses Playwright Chromium for PNG output; --emit-html writes the self-contained 16:9 HTML without a browser.

Example:
  node render-palette-card.mjs --palette .pro-designer/workspace/palette.json --out ./my-theme/visuals/palette-spec.png
`;

function resolveExplicitProjectRoot(projectArg) {
  if (!projectArg) return null;
  const abs = path.resolve(projectArg);
  let st;
  try {
    st = statSync(abs);
  } catch {
    throw new Error(`Project directory does not exist: ${abs}`);
  }
  if (!st.isDirectory()) {
    throw new Error(`Project path is not a directory: ${abs}`);
  }
  return realpathSync(abs);
}

function inferProjectRootFromPath(rawPath) {
  if (!rawPath) return null;
  const segs = path.resolve(rawPath).split(path.sep);
  const idx = segs.lastIndexOf(".pro-designer");
  if (idx <= 0) return null;
  const candidate = segs.slice(0, idx).join(path.sep) || path.sep;
  try {
    return statSync(candidate).isDirectory() ? realpathSync(candidate) : null;
  } catch {
    return null;
  }
}

function escapeHtml(s) {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function safeCssColor(val, fallback = "#262b38") {
  const s = String(val ?? "").trim();
  if (/^#[0-9A-Fa-f]{6}$/.test(s)) return s;
  if (/^oklch\(\s*[0-9.]+%?\s+[0-9.]+\s+[-+]?[0-9.]+\s*\)$/.test(s)) return s;
  return fallback;
}

function sanitizeCardPalette(rawPalette) {
  if (!rawPalette?.roles) throw new Error("palette.json missing 'roles'.");
  const out = {
    polarity: String(rawPalette.polarity ?? "single"),
    roles: {},
    tonalScales: { primaryAccent: {}, neutral: {} },
    contrastAudit: {
      inkOnCanvas: {
        apcaLc: Number(rawPalette.contrastAudit?.inkOnCanvas?.apcaLc ?? 0),
        wcagRatio: Number(rawPalette.contrastAudit?.inkOnCanvas?.wcagRatio ?? 1),
      },
      accentOnCanvas: {
        apcaLc: Number(rawPalette.contrastAudit?.accentOnCanvas?.apcaLc ?? 0),
        wcagRatio: Number(rawPalette.contrastAudit?.accentOnCanvas?.wcagRatio ?? 1),
      },
    },
  };
  for (const k of ["canvas", "surface", "ink", "primaryAccent", "secondaryHighlight"]) {
    const r = rawPalette.roles[k];
    if (!r?.oklch) throw new Error(`palette.json missing roles.${k}.oklch`);
    const l = Number(r.oklch.l);
    const c = Number(r.oklch.c);
    const h = Number(r.oklch.h);
    const w = Number(r.weight ?? 0.1);
    if (![l, c, h, w].every(Number.isFinite)) {
      throw new Error(`Invalid numeric fields in roles.${k}`);
    }
    const anchor = r.anchor
      ? {
          x: Math.max(0, Math.min(1, Number(r.anchor.x ?? 0.5) || 0.5)),
          y: Math.max(0, Math.min(1, Number(r.anchor.y ?? 0.5) || 0.5)),
        }
      : null;
    out.roles[k] = {
      weight: w,
      oklch: { l, c, h },
      srgbHex: safeCssColor(r.srgbHex),
      srgbClipped: Boolean(r.srgbClipped),
      anchor,
    };
  }
  for (const group of ["primaryAccent", "neutral"]) {
    for (const [stop, col] of Object.entries(rawPalette.tonalScales?.[group] ?? {})) {
      out.tonalScales[group][String(stop)] = safeCssColor(col);
    }
  }
  return out;
}

async function loadPlaywright(projectRoot = null) {
  const unwrap = (m) => (m?.chromium ? m : m?.default?.chromium ? m.default : null);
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
  const explicit = (process.env.PDS_PLAYWRIGHT_PATH ?? "").trim();
  if (explicit) {
    const hit = await tryReq(explicit);
    if (hit) return hit;
  }
  try {
    const m = unwrap(await import("playwright"));
    if (m) return m;
  } catch {}
  const pluginData = (process.env.PLUGIN_DATA ?? "").trim();
  if (pluginData && pluginData !== "$" + "{PLUGIN_DATA}") {
    const hit = await tryReq(path.join(pluginData, "package.json"));
    if (hit) return hit;
  }
  for (const dir of (process.env.NODE_PATH ?? "").split(path.delimiter).filter(Boolean)) {
    const hit = await tryReq(path.join(dir, "_"));
    if (hit) return hit;
  }
  if (process.env.PDS_DISABLE_CWD_PLAYWRIGHT !== "1") {
    if (projectRoot) {
      const projHit = await tryReq(path.join(projectRoot, "package.json"));
      if (projHit) return projHit;
    }
    const cwdHit = await tryReq(path.join(process.cwd(), "package.json"));
    if (cwdHit) return cwdHit;
  }
  return null;
}

function buildCardHtml(rawPalette, moodboardUri) {
  const palette = sanitizeCardPalette(rawPalette);
  const roleKeys = ["canvas", "surface", "ink", "primaryAccent", "secondaryHighlight"];
  const c = palette.roles.canvas.srgbHex;
  const s = palette.roles.surface.srgbHex;
  const ink = palette.roles.ink.srgbHex;
  const acc = palette.roles.primaryAccent.srgbHex;
  const sec = palette.roles.secondaryHighlight.srgbHex;

  const pinsHtml = roleKeys
    .map((k) => {
      const r = palette.roles[k];
      if (!r?.anchor) return "";
      return `<div class="pin" style="left:clamp(16px, ${r.anchor.x * 100}%, calc(100% - 16px));top:clamp(16px, ${r.anchor.y * 100}%, calc(100% - 16px));background:${escapeHtml(r.srgbHex)}">${escapeHtml(k[0].toUpperCase())}</div>`;
    })
    .join("");

  const weightSegments = roleKeys
    .map(
      (k) =>
        `<div class="seg" style="width:${palette.roles[k].weight * 100}%;background:${escapeHtml(palette.roles[k].srgbHex)}"></div>`,
    )
    .join("");

  const roleDetails = roleKeys
    .map((k) => {
      const r = palette.roles[k];
      return (
        `<div class="role-item"><span class="dot" style="background:${escapeHtml(r.srgbHex)}"></span>` +
        `<strong>${escapeHtml(k)}</strong> (${Math.round(r.weight * 100)}%) · ` +
        `<code>oklch(${r.oklch.l} ${r.oklch.c} ${r.oklch.h})</code> · ` +
        `<code>${escapeHtml(r.srgbHex)}</code>${r.srgbClipped ? ' <span class="p3">P3</span>' : ""}</div>`
      );
    })
    .join("");

  const renderScaleRow = (label, scaleObj) => {
    const cells = Object.entries(scaleObj ?? {})
      .map(([stop, col]) => {
        const darkText = Number(stop) < 500;
        return `<div class="cell" style="background:${escapeHtml(col)};color:${darkText ? "#111" : "#fff"}">${escapeHtml(stop)}</div>`;
      })
      .join("");
    return `<div class="scale-label">${escapeHtml(label)}</div><div class="scale-row">${cells}</div>`;
  };

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Pro Designer — 16:9 Palette Spec Card</title>
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; width: 1920px; height: 1080px; overflow: hidden; font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; }
  body { background: ${escapeHtml(c)}; color: ${escapeHtml(ink)}; padding: 48px; display: grid; grid-template-columns: 780px 1fr; grid-template-rows: 1fr 1fr; gap: 32px; }
  .quad { background: ${escapeHtml(s)}; border-radius: 20px; padding: 28px; display: flex; flex-direction: column; justify-content: space-between; border: 1px solid rgba(128,128,128,0.22); }
  h2 { margin: 0 0 14px; font-size: 18px; letter-spacing: 0.08em; text-transform: uppercase; opacity: 0.78; }
  .mood-box { position: relative; flex: 1; border-radius: 14px; overflow: hidden; background: rgba(0,0,0,0.12); }
  .mood-box img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .pin { position: absolute; width: 28px; height: 28px; border-radius: 999px; border: 3px solid #fff; box-shadow: 0 3px 8px rgba(0,0,0,0.5); transform: translate(-50%,-50%); display: grid; place-items: center; font-size: 12px; font-weight: 800; color: #fff; text-shadow: 0 1px 2px #000; }
  .bar { display: flex; height: 76px; border-radius: 12px; overflow: hidden; border: 1px solid rgba(128,128,128,0.28); }
  .role-list { display: grid; grid-template-columns: 1fr; gap: 8px; font-size: 16px; }
  .role-item { display: flex; align-items: center; gap: 10px; }
  .dot { width: 16px; height: 16px; border-radius: 4px; border: 1px solid rgba(128,128,128,0.3); }
  code { font-family: ui-monospace, monospace; font-size: 14px; }
  .p3 { font-size: 12px; font-weight: 700; padding: 2px 6px; border-radius: 6px; background: ${escapeHtml(acc)}; color: #fff; }
  .scale-label { font-size: 14px; font-weight: 700; margin-bottom: 6px; }
  .scale-row { display: grid; grid-template-columns: repeat(11, 1fr); gap: 8px; margin-bottom: 14px; }
  .cell { height: 72px; border-radius: 8px; display: flex; align-items: flex-end; justify-content: center; padding-bottom: 8px; font-family: ui-monospace, monospace; font-size: 13px; font-weight: 700; }
  .d-row { display: flex; align-items: center; gap: 24px; }
  .sphere { width: 128px; height: 128px; border-radius: 999px; flex-shrink: 0; background: radial-gradient(circle at 32% 28%, ${escapeHtml(sec)} 0%, ${escapeHtml(acc)} 56%, ${escapeHtml(ink)} 100%); box-shadow: 0 12px 28px rgba(0,0,0,0.28); }
  .badges { display: flex; gap: 12px; flex-wrap: wrap; }
  .badge { padding: 8px 14px; border-radius: 10px; background: ${escapeHtml(c)}; font-size: 16px; font-weight: 700; border: 1px solid rgba(128,128,128,0.25); }
  .grad { height: 48px; border-radius: 12px; background: linear-gradient(in oklab to right, ${escapeHtml(c)}, ${escapeHtml(acc)}, ${escapeHtml(sec)}); border: 1px solid rgba(128,128,128,0.2); }
</style>
</head>
<body>
  <section class="quad">
    <h2>A · Moodboard &amp; Sampling Anchors</h2>
    <div class="mood-box">
      ${moodboardUri ? `<img src="${moodboardUri}" alt="Moodboard" />` : '<div style="padding:24px">No moodboard image</div>'}
      ${pinsHtml}
    </div>
  </section>
  <section class="quad">
    <h2>B · Semantic Roles &amp; Area Weights</h2>
    <div class="bar">${weightSegments}</div>
    <div class="role-list">${roleDetails}</div>
  </section>
  <section class="quad">
    <h2>C · Oklch 50–950 Tonal Scales</h2>
    <div>
      ${renderScaleRow("Primary Accent", palette.tonalScales?.primaryAccent)}
      ${renderScaleRow("Neutral", palette.tonalScales?.neutral)}
    </div>
  </section>
  <section class="quad">
    <h2>D · Readability &amp; Material Strip</h2>
    <div class="d-row">
      <div class="sphere"></div>
      <div class="badges">
        <div class="badge">Ink / Canvas: APCA Lc ${escapeHtml(palette.contrastAudit?.inkOnCanvas?.apcaLc ?? "n/a")} · WCAG ${escapeHtml(palette.contrastAudit?.inkOnCanvas?.wcagRatio ?? "n/a")}:1</div>
        <div class="badge">Accent / Canvas: APCA Lc ${escapeHtml(palette.contrastAudit?.accentOnCanvas?.apcaLc ?? "n/a")} · WCAG ${escapeHtml(palette.contrastAudit?.accentOnCanvas?.wcagRatio ?? "n/a")}:1</div>
        <div class="badge">Polarity: ${escapeHtml(palette.polarity)}</div>
      </div>
    </div>
    <div class="grad"></div>
  </section>
</body>
</html>
`;
}

function readValidatedMoodboardUri(resolvedPalette, moodboardRef) {
  const paletteDir = path.dirname(resolvedPalette);
  const candidate = moodboardRef
    ? path.resolve(paletteDir, moodboardRef)
    : path.resolve(paletteDir, "moodboard.png");
  if (!existsSync(candidate)) return "";

  const allowedRoot = realpathSync(path.dirname(paletteDir));
  const lst = lstatSync(candidate);
  if (lst.isSymbolicLink() || !lst.isFile()) {
    throw new Error(`Refusing unsafe moodboardRef (symlink or non-file): ${candidate}`);
  }
  const realCandidate = realpathSync(candidate);
  if (realCandidate !== allowedRoot && !realCandidate.startsWith(`${allowedRoot}${path.sep}`)) {
    throw new Error(`Refusing out-of-workspace moodboardRef: ${moodboardRef}`);
  }
  const buf = readFileSync(realCandidate);
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (buf.length < 8 || sig.some((b, i) => buf[i] !== b)) {
    throw new Error(`moodboardRef must point to a valid PNG file: ${realCandidate}`);
  }
  return `data:image/png;base64,${buf.toString("base64")}`;
}

function takeFlagValue(args, idx, flag) {
  const val = args[idx];
  if (!val || val.startsWith("--")) {
    process.stderr.write(`Usage error: ${flag} requires a value.\n`);
    process.exit(2);
  }
  return val;
}

async function main() {
  const args = process.argv.slice(2);
  let palettePath;
  let outPng;
  let emitHtml;
  let projectArg;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--help" || arg === "-h") {
      process.stdout.write(HELP_TEXT);
      process.exit(0);
    } else if (arg === "--palette") {
      palettePath = takeFlagValue(args, ++i, "--palette");
    } else if (arg === "--out") {
      outPng = takeFlagValue(args, ++i, "--out");
    } else if (arg === "--emit-html") {
      emitHtml = takeFlagValue(args, ++i, "--emit-html");
    } else if (arg === "--project") {
      projectArg = takeFlagValue(args, ++i, "--project");
    } else {
      process.stderr.write(`Unknown argument: ${arg}. Run with --help.\n`);
      process.exit(2);
    }
  }

  if (!palettePath || (!outPng && !emitHtml)) {
    process.stderr.write(
      "Usage error: --palette <palette.json> and (--out <png> or --emit-html <html>) are required.\n",
    );
    process.exit(2);
  }

  const resolvedPalette = path.resolve(palettePath);
  if (!existsSync(resolvedPalette)) {
    process.stderr.write(`palette.json not found: ${resolvedPalette}\n`);
    process.exit(1);
  }

  const palette = JSON.parse(readFileSync(resolvedPalette, "utf8"));
  const moodboardUri = readValidatedMoodboardUri(resolvedPalette, palette.moodboardRef);

  const html = buildCardHtml(palette, moodboardUri);
  if (emitHtml) {
    const resolvedHtml = path.resolve(emitHtml);
    mkdirSync(path.dirname(resolvedHtml), { recursive: true });
    writeFileSync(resolvedHtml, html);
  }

  if (!outPng) {
    process.stdout.write(`${JSON.stringify({ ok: true, html: path.resolve(emitHtml) })}\n`);
    return;
  }

  const projectRoot =
    resolveExplicitProjectRoot(projectArg) ?? inferProjectRootFromPath(resolvedPalette);
  const playwright = await loadPlaywright(projectRoot);
  if (!playwright) {
    process.stderr.write(
      "Playwright is not installed in this environment. Install playwright + Chromium (`npx playwright install chromium`) or pass --emit-html to export the 16:9 HTML card.\n",
    );
    process.exit(1);
  }

  const resolvedOut = path.resolve(outPng);
  mkdirSync(path.dirname(resolvedOut), { recursive: true });
  const browser = await playwright.chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1920, height: 1080 },
      javaScriptEnabled: false,
    });
    await page.route("**/*", (route) => {
      const url = route.request().url();
      return url.startsWith("data:") || url === "about:blank" ? route.continue() : route.abort();
    });
    await page.setContent(html, { waitUntil: "load" });
    await page.screenshot({ path: resolvedOut, type: "png" });
  } finally {
    await browser.close();
  }

  process.stdout.write(
    `${JSON.stringify({ ok: true, out: resolvedOut, width: 1920, height: 1080 })}\n`,
  );
}

main().catch((err) => {
  process.stderr.write(
    `render-palette-card failed: ${err instanceof Error ? err.message : String(err)}\n`,
  );
  process.exit(1);
});
