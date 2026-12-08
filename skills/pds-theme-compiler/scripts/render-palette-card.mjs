#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const HELP_TEXT = `Usage:
  node render-palette-card.mjs --palette <palette.json> --out <palette-spec.png> [--emit-html <spec.html>]
  node render-palette-card.mjs --palette <palette.json> --emit-html <spec.html>

Render an isomorphic 16:9 (1920x1080) 4-quadrant palette specification card from palette.json.
Uses Playwright Chromium for PNG output; --emit-html writes the self-contained 16:9 HTML without a browser.

Example:
  node render-palette-card.mjs --palette .pro-designer/workspace/palette.json --out ./my-theme/visuals/palette-spec.png
`;

function escapeHtml(s) {
  return String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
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

function buildCardHtml(palette, moodboardUri) {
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

async function main() {
  const args = process.argv.slice(2);
  let palettePath;
  let outPng;
  let emitHtml;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--help" || arg === "-h") {
      process.stdout.write(HELP_TEXT);
      process.exit(0);
    } else if (arg === "--palette") {
      palettePath = args[++i];
    } else if (arg === "--out") {
      outPng = args[++i];
    } else if (arg === "--emit-html") {
      emitHtml = args[++i];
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
  const moodboardCandidate = palette.moodboardRef
    ? path.resolve(path.dirname(resolvedPalette), palette.moodboardRef)
    : path.resolve(path.dirname(resolvedPalette), "moodboard.png");
  const moodboardUri = existsSync(moodboardCandidate)
    ? `data:image/png;base64,${readFileSync(moodboardCandidate).toString("base64")}`
    : "";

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

  const playwright = await loadPlaywright();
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
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    await page.setContent(html, { waitUntil: "networkidle" });
    await page.screenshot({ path: resolvedOut, type: "png" });
  } finally {
    await browser.close();
  }

  process.stdout.write(
    `${JSON.stringify({ ok: true, out: resolvedOut, width: 1920, height: 1080 })}\n`,
  );
}

main();
