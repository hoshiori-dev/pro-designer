#!/usr/bin/env node
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

const HELP_TEXT = `Usage:
  node build-studio.mjs --workspace <dir> [--out <studio.html>]

Compile <workspace>/palette.json and <workspace>/moodboard.png into a
self-contained serverless interactive Oklch studio.html and exit immediately.

Example:
  node build-studio.mjs --workspace .pro-designer/workspace
`;

function sanitizePaletteForStudio(rawPalette) {
  if (!rawPalette || typeof rawPalette !== "object" || !rawPalette.roles) {
    throw new Error("palette.json missing 'roles' object.");
  }
  const copy = JSON.parse(JSON.stringify(rawPalette));
  const sanitizeRoleSet = (setObj, label) => {
    for (const k of ["canvas", "surface", "ink", "primaryAccent", "secondaryHighlight"]) {
      const r = setObj?.[k];
      if (!r?.oklch) throw new Error(`Missing ${label}.${k}.oklch`);
      for (const ch of ["l", "c", "h"]) {
        const val = Number(r.oklch[ch]);
        if (!Number.isFinite(val)) throw new Error(`Invalid numeric ${label}.${k}.oklch.${ch}`);
        r.oklch[ch] = val;
      }
      if (r.weight !== undefined) {
        const w = Number(r.weight);
        if (!Number.isFinite(w)) throw new Error(`Invalid numeric ${label}.${k}.weight`);
        r.weight = w;
      }
      if (r.anchor) {
        r.anchor = {
          x: Number.isFinite(Number(r.anchor.x)) ? Number(r.anchor.x) : 0.5,
          y: Number.isFinite(Number(r.anchor.y)) ? Number(r.anchor.y) : 0.5,
        };
      }
    }
  };
  sanitizeRoleSet(copy.roles, "roles");
  if (copy.alternateRoles) sanitizeRoleSet(copy.alternateRoles, "alternateRoles");
  if (copy.tonalScales?.curveParams) {
    const cp = copy.tonalScales.curveParams;
    cp.chromaPeakL = Number.isFinite(Number(cp.chromaPeakL)) ? Number(cp.chromaPeakL) : 0.6;
    cp.hueShiftDeg = Number.isFinite(Number(cp.hueShiftDeg)) ? Number(cp.hueShiftDeg) : 4.0;
  }
  return copy;
}

function buildStudioHtml(rawPalette, moodboardDataUri) {
  const palette = sanitizePaletteForStudio(rawPalette);
  const paletteJsonEscaped = JSON.stringify(palette)
    .replaceAll("</", "<\\/")
    .replaceAll("<!--", "<\\!--")
    .replaceAll("\u2028", "\\u2028")
    .replaceAll("\u2029", "\\u2029");
  const roleKeys = ["canvas", "surface", "ink", "primaryAccent", "secondaryHighlight"];

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Pro Designer — Oklch Studio</title>
<style>
  :root {
    --bg: #12141a;
    --panel: #1a1d26;
    --border: #2a2f3d;
    --text: #eef1f7;
    --muted: #98a2b3;
    --accent: #3ed18c;
  }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; background: var(--bg); color: var(--text); }
  header { display: flex; justify-content: space-between; align-items: center; padding: 14px 20px; border-bottom: 1px solid var(--border); background: var(--panel); }
  header h1 { font-size: 16px; margin: 0; font-weight: 600; }
  .actions { display: flex; gap: 10px; align-items: center; }
  button { background: var(--accent); color: #09130f; border: 0; padding: 8px 14px; border-radius: 8px; font-weight: 600; cursor: pointer; font-size: 13px; }
  select { background: #262b38; color: var(--text); border: 1px solid var(--border); padding: 7px 10px; border-radius: 8px; font-size: 13px; }
  button.secondary { background: #262b38; color: var(--text); border: 1px solid var(--border); }
  main { display: grid; grid-template-columns: 380px 1fr; gap: 18px; padding: 18px; max-width: 1600px; margin: 0 auto; }
  @media (max-width: 1024px) { main { grid-template-columns: 1fr; } }
  .card { background: var(--panel); border: 1px solid var(--border); border-radius: 12px; padding: 14px; }
  .card h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--muted); margin: 0 0 12px; }
  .mood-wrap { position: relative; border-radius: 10px; overflow: hidden; border: 1px solid var(--border); background: #0b0d11; }
  .mood-wrap canvas { display: block; width: 100%; height: auto; cursor: crosshair; touch-action: none; }
  .pin { position: absolute; width: 18px; height: 18px; border-radius: 999px; border: 2px solid #fff; box-shadow: 0 2px 6px rgba(0,0,0,0.6); transform: translate(-50%, -50%); cursor: grab; display: grid; place-items: center; font-size: 9px; font-weight: 700; color: #fff; text-shadow: 0 1px 2px #000; touch-action: none; user-select: none; }
  .pin:active { cursor: grabbing; }
  .pin.active { outline: 3px solid var(--accent); }
  .role-row { border: 1px solid var(--border); border-radius: 10px; padding: 10px; margin-bottom: 10px; }
  .role-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
  .swatch { width: 28px; height: 28px; border-radius: 6px; border: 1px solid rgba(255,255,255,0.2); flex-shrink: 0; }
  .sliders { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; font-size: 11px; color: var(--muted); }
  .sliders input { width: 100%; }
  .badge { font-size: 11px; padding: 2px 6px; border-radius: 999px; background: #262b38; color: var(--text); }
  .badge.warn { background: #4c2317; color: #ffb399; }
  .spec-frame { aspect-ratio: 16 / 9; width: 100%; border-radius: 12px; border: 1px solid var(--border); padding: 18px; display: grid; grid-template-columns: 1fr 1.2fr; grid-template-rows: 1fr 1fr; gap: 14px; }
  .quad { border-radius: 10px; padding: 12px; display: flex; flex-direction: column; justify-content: space-between; overflow: hidden; }
  .weight-bar { display: flex; height: 48px; border-radius: 8px; overflow: hidden; border: 1px solid rgba(128,128,128,0.25); }
  .scale-grid { display: grid; grid-template-columns: repeat(11, 1fr); gap: 4px; }
  .scale-cell { height: 34px; border-radius: 4px; display: flex; align-items: flex-end; justify-content: center; font-size: 9px; padding-bottom: 3px; font-family: ui-monospace, monospace; }
  .grad-strip { height: 24px; border-radius: 6px; }
  .sphere { width: 58px; height: 58px; border-radius: 999px; flex-shrink: 0; }
</style>
</head>
<body>
<header>
  <h1>Pro Designer — Oklch Palette Studio <span class="badge" id="polarityBadge"></span></h1>
  <div class="actions">
    <span class="badge" id="statusMsg">Ready</span>
    <select id="swapTargetSelect" aria-label="Swap target role"></select>
    <button class="secondary" id="swapBtn" title="Swap active role with selected target role">Swap Roles</button>
    <button id="saveBtn">Save palette.json</button>
  </div>
</header>
<main>
  <section class="card">
    <h2>1. Moodboard Sampling Anchors</h2>
    <div class="mood-wrap" id="moodWrap">
      <canvas id="moodCanvas" width="640" height="360"></canvas>
    </div>
    <h2 style="margin-top:16px">2. Semantic Roles &amp; Tonal Curve</h2>
    <div id="rolesList"></div>
    <div class="role-row">
      <div class="sliders">
        <label>Chroma Peak L <span id="peakVal"></span><input id="peakSlider" type="range" min="0.25" max="0.85" step="0.01" /></label>
        <label>Hue Shift ° <span id="shiftVal"></span><input id="shiftSlider" type="range" min="-20" max="20" step="0.5" /></label>
        <label>Active Role <strong id="activeRoleName">canvas</strong></label>
      </div>
    </div>
  </section>
  <section class="card">
    <h2>3. Isomorphic 16:9 Palette Spec Card Preview</h2>
    <div class="spec-frame" id="specFrame"></div>
  </section>
</main>
<script>
const ROLE_KEYS = ${JSON.stringify(roleKeys)};
const MOODBOARD_URI = ${JSON.stringify(moodboardDataUri)};
let palette = ${paletteJsonEscaped};
let activeRole = "primaryAccent";

function srgbToLin(c) { return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }
function linToSrgb(c) { const v = Math.max(0, Math.min(1, c)); return v <= 0.0031308 ? 12.92 * v : 1.055 * (v ** (1 / 2.4)) - 0.055; }
function linToOklab(r, g, b) {
  const l = Math.cbrt(Math.max(0, 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b));
  const m = Math.cbrt(Math.max(0, 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b));
  const s = Math.cbrt(Math.max(0, 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b));
  return {
    L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  };
}
function oklabToLin(L, a, b) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s
  ];
}
function escHtml(s) {
  return String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}
function inGamut(r, g, b) {
  const eps = 1e-4;
  return r >= -eps && r <= 1 + eps && g >= -eps && g <= 1 + eps && b >= -eps && b <= 1 + eps;
}
function oklchDerived(oklch) {
  const l = Math.max(0, Math.min(1, Number(oklch.l) || 0));
  const c = Math.max(0, Number(oklch.c) || 0);
  const h = (((Number(oklch.h) || 0) % 360) + 360) % 360;
  const rad = (h * Math.PI) / 180;
  const raw = oklabToLin(l, c * Math.cos(rad), c * Math.sin(rad));
  const clipped = !inGamut(raw[0], raw[1], raw[2]);
  let mapped = raw;
  if (clipped) {
    let lo = 0, hi = c;
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) * 0.5;
      const lin = oklabToLin(l, mid * Math.cos(rad), mid * Math.sin(rad));
      if (inGamut(lin[0], lin[1], lin[2])) { lo = mid; mapped = lin; }
      else hi = mid;
    }
  }
  const clamped = mapped.map((v) => Math.max(0, Math.min(1, v)));
  const hex = "#" + clamped.map((v) => Math.round(linToSrgb(v) * 255).toString(16).padStart(2, "0").toUpperCase()).join("");
  return { oklch: { l: Math.round(l * 1000) / 1000, c: Math.round(c * 10000) / 10000, h: Math.round(h * 10) / 10 }, srgbHex: hex, srgbClipped: clipped, linearRgb: clamped.map((v) => Math.round(v * 10000) / 10000) };
}
function wcag(fg, bg) {
  const lum = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const l1 = lum(fg), l2 = lum(bg);
  return Math.round(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)) * 100) / 100;
}
function apcaLc(textLin, bgLin) {
  const toY = (lin) => {
    const r = linToSrgb(lin[0]);
    const g = linToSrgb(lin[1]);
    const b = linToSrgb(lin[2]);
    return 0.2126729 * (r ** 2.4) + 0.7151522 * (g ** 2.4) + 0.072175 * (b ** 2.4);
  };
  const soft = (y) => (y >= 0.022 ? y : y + (0.022 - y) ** Math.SQRT2);
  const yt = soft(toY(textLin));
  const yb = soft(toY(bgLin));
  if (Math.abs(yb - yt) < 0.0005) return 0;
  let lc = 0;
  if (yb > yt) {
    const s = (yb ** 0.56 - yt ** 0.57) * 1.14;
    lc = s < 0.1 ? 0 : Math.abs((s - 0.027) * 100);
  } else {
    const s = (yb ** 0.65 - yt ** 0.62) * 1.14;
    lc = s > -0.1 ? 0 : Math.abs((s + 0.027) * 100);
  }
  return Math.round(lc * 10) / 10;
}
function contrastPair(fg, bg) {
  const wcagRatio = wcag(fg, bg);
  const lc = apcaLc(fg, bg);
  return { apcaLc: lc, wcagRatio, passBody: lc >= 60 && wcagRatio >= 4.5, passLarge: lc >= 45 && wcagRatio >= 3.0 };
}

function recomputeAll() {
  for (const k of ROLE_KEYS) {
    const d = oklchDerived(palette.roles[k].oklch);
    Object.assign(palette.roles[k], d);
  }
  if (palette.polarity === "dual" && palette.alternateRoles) {
    if (palette.alternateRoles.primaryAccent) {
      palette.alternateRoles.primaryAccent.oklch = { ...palette.roles.primaryAccent.oklch };
    }
    if (palette.alternateRoles.secondaryHighlight) {
      palette.alternateRoles.secondaryHighlight.oklch = { ...palette.roles.secondaryHighlight.oklch };
    }
    for (const k of ROLE_KEYS) {
      if (palette.alternateRoles[k]) {
        Object.assign(palette.alternateRoles[k], oklchDerived(palette.alternateRoles[k].oklch));
      }
    }
  }
  const stops = [["50",0.97],["100",0.93],["200",0.86],["300",0.77],["400",0.68],["500",0.58],["600",0.49],["700",0.40],["800",0.31],["900",0.22],["950",0.15]];
  const cp = palette.tonalScales.curveParams;
  for (const [name, base, maxC] of [["primaryAccent", palette.roles.primaryAccent.oklch, Math.max(0.08, palette.roles.primaryAccent.oklch.c)], ["neutral", palette.roles.canvas.oklch, Math.min(0.025, Math.max(0.008, palette.roles.canvas.oklch.c))]]) {
    const out = {};
    for (const [s, L] of stops) {
      const f = Math.max(0.18, 1 - Math.abs(L - cp.chromaPeakL) * 1.45);
      const h = (((base.h + (L - 0.55) * cp.hueShiftDeg) % 360) + 360) % 360;
      out[s] = "oklch(" + L + " " + (Math.round(maxC * f * 10000) / 10000) + " " + (Math.round(h * 10) / 10) + ")";
    }
    palette.tonalScales[name] = out;
  }
  palette.contrastAudit = {
    inkOnCanvas: contrastPair(palette.roles.ink.linearRgb, palette.roles.canvas.linearRgb),
    inkOnSurface: contrastPair(palette.roles.ink.linearRgb, palette.roles.surface.linearRgb),
    accentOnCanvas: contrastPair(palette.roles.primaryAccent.linearRgb, palette.roles.canvas.linearRgb)
  };
}

const roleRowsMap = {};

function ensureRoleRows() {
  const list = document.getElementById("rolesList");
  if (Object.keys(roleRowsMap).length === ROLE_KEYS.length) return;
  list.innerHTML = "";
  for (const key of ROLE_KEYS) {
    const r = palette.roles[key];
    const row = document.createElement("div");
    row.className = "role-row";
    row.innerHTML =
      '<div class="role-head"><div style="display:flex;align-items:center;gap:8px">' +
      '<div class="swatch"></div>' +
      '<div><strong>' + escHtml(key) + '</strong> <span class="badge weight-badge"></span> <span class="badge gamut-badge"></span>' +
      '<div class="role-readout" style="font-size:11px;color:var(--muted)"></div></div></div></div>' +
      '<div class="sliders">' +
      '<label>L<input data-role="' + escHtml(key) + '" data-ch="l" type="range" min="0.05" max="0.99" step="0.005"></label>' +
      '<label>C<input data-role="' + escHtml(key) + '" data-ch="c" type="range" min="0" max="0.32" step="0.002"></label>' +
      '<label>H<input data-role="' + escHtml(key) + '" data-ch="h" type="range" min="0" max="360" step="1"></label>' +
      '</div>';
    row.addEventListener("click", (ev) => {
      if (activeRole === key && ev.target && ev.target.tagName === "INPUT") return;
      activeRole = key;
      render();
    });
    const lSlider = row.querySelector('input[data-ch="l"]');
    const cSlider = row.querySelector('input[data-ch="c"]');
    const hSlider = row.querySelector('input[data-ch="h"]');
    for (const inp of [lSlider, cSlider, hSlider]) {
      inp.addEventListener("input", (e) => {
        const t = e.target;
        activeRole = key;
        palette.roles[t.dataset.role].oklch[t.dataset.ch] = Number(t.value);
        render();
      });
    }
    roleRowsMap[key] = {
      row,
      swatch: row.querySelector(".swatch"),
      weightBadge: row.querySelector(".weight-badge"),
      gamutBadge: row.querySelector(".gamut-badge"),
      readout: row.querySelector(".role-readout"),
      lSlider,
      cSlider,
      hSlider,
    };
    list.appendChild(row);
  }
}

function render() {
  recomputeAll();
  ensureRoleRows();
  document.getElementById("polarityBadge").textContent = "polarity: " + palette.polarity;
  document.getElementById("activeRoleName").textContent = activeRole;
  document.getElementById("peakVal").textContent = palette.tonalScales.curveParams.chromaPeakL;
  document.getElementById("shiftVal").textContent = palette.tonalScales.curveParams.hueShiftDeg;
  const peakSlider = document.getElementById("peakSlider");
  const shiftSlider = document.getElementById("shiftSlider");
  if (document.activeElement !== peakSlider) peakSlider.value = palette.tonalScales.curveParams.chromaPeakL;
  if (document.activeElement !== shiftSlider) shiftSlider.value = palette.tonalScales.curveParams.hueShiftDeg;

  for (const key of ROLE_KEYS) {
    const r = palette.roles[key];
    const nodes = roleRowsMap[key];
    nodes.row.style.borderColor = key === activeRole ? "var(--accent)" : "var(--border)";
    nodes.swatch.style.background = r.srgbHex;
    nodes.weightBadge.textContent = Math.round(Number(r.weight) * 100) + "%";
    nodes.gamutBadge.textContent = r.srgbClipped ? "P3 Clipped" : "sRGB";
    nodes.gamutBadge.className = r.srgbClipped ? "badge warn gamut-badge" : "badge gamut-badge";
    nodes.readout.textContent =
      "oklch(" + Number(r.oklch.l) + " " + Number(r.oklch.c) + " " + Number(r.oklch.h) + ") · " + r.srgbHex;
    if (document.activeElement !== nodes.lSlider) nodes.lSlider.value = r.oklch.l;
    if (document.activeElement !== nodes.cSlider) nodes.cSlider.value = r.oklch.c;
    if (document.activeElement !== nodes.hSlider) nodes.hSlider.value = r.oklch.h;
  }

  // Render 16:9 Spec Preview
  const frame = document.getElementById("specFrame");
  const c = palette.roles.canvas.srgbHex;
  const s = palette.roles.surface.srgbHex;
  const ink = palette.roles.ink.srgbHex;
  const acc = palette.roles.primaryAccent.srgbHex;
  const sec = palette.roles.secondaryHighlight.srgbHex;
  frame.style.background = c;
  frame.style.color = ink;
  const accentScaleHtml = Object.entries(palette.tonalScales.primaryAccent).map(([st, col]) =>
    '<div class="scale-cell" style="background:' + col + ';color:' + (Number(st) >= 500 ? '#fff' : '#111') + '">' + st + '</div>'
  ).join("");
  const neutralScaleHtml = Object.entries(palette.tonalScales.neutral).map(([st, col]) =>
    '<div class="scale-cell" style="background:' + col + ';color:' + (Number(st) >= 500 ? '#fff' : '#111') + '">' + st + '</div>'
  ).join("");

  frame.innerHTML =
    '<div class="quad" style="background:' + s + '"><strong>A · Moodboard &amp; Anchors</strong>' +
    (MOODBOARD_URI ? '<img src="' + MOODBOARD_URI + '" style="width:100%;height:140px;object-fit:cover;border-radius:6px" />' : '<div style="opacity:0.6">No moodboard.png</div>') +
    '</div>' +
    '<div class="quad" style="background:' + s + '"><strong>B · Semantic Roles &amp; Weights</strong>' +
    '<div class="weight-bar">' + ROLE_KEYS.map((k) => '<div style="width:' + (palette.roles[k].weight * 100) + '%;background:' + palette.roles[k].srgbHex + '"></div>').join("") + '</div>' +
    '<div style="font-size:11px;font-family:monospace">' + ROLE_KEYS.map((k) => k + ': ' + palette.roles[k].srgbHex + (palette.roles[k].srgbClipped ? ' [P3]' : '')).join(' · ') + '</div></div>' +
    '<div class="quad" style="background:' + s + '"><strong>C · Oklch 50–950 Tonal Matrix</strong><div class="scale-grid">' + accentScaleHtml + '</div><div class="scale-grid">' + neutralScaleHtml + '</div></div>' +
    '<div class="quad" style="background:' + s + '"><strong>D · Contrast &amp; Material Strip</strong>' +
    '<div style="display:flex;align-items:center;gap:12px"><div class="sphere" style="background:radial-gradient(circle at 30% 30%, ' + sec + ', ' + acc + ' 55%, ' + ink + ')"></div>' +
    '<div style="display:grid;gap:4px;font-size:12px">' +
    '<div><strong>Ink/Canvas</strong> <span class="badge">APCA Lc ' + palette.contrastAudit.inkOnCanvas.apcaLc + '</span> <span class="badge">WCAG ' + palette.contrastAudit.inkOnCanvas.wcagRatio + ':1</span></div>' +
    '<div><strong>Ink/Surface</strong> <span class="badge">APCA Lc ' + palette.contrastAudit.inkOnSurface.apcaLc + '</span> <span class="badge">WCAG ' + palette.contrastAudit.inkOnSurface.wcagRatio + ':1</span></div>' +
    '<div><strong>Accent/Canvas</strong> <span class="badge">APCA Lc ' + palette.contrastAudit.accentOnCanvas.apcaLc + '</span> <span class="badge">WCAG ' + palette.contrastAudit.accentOnCanvas.wcagRatio + ':1</span></div>' +
    '</div></div>' +
    '<div class="grad-strip" style="background:linear-gradient(in oklab to right, ' + c + ', ' + acc + ', ' + sec + ')"></div></div>';

  renderPins();
}

const canvas = document.getElementById("moodCanvas");
const ctx = canvas.getContext("2d");
if (MOODBOARD_URI) {
  const img = new Image();
  img.onload = () => { canvas.width = img.width; canvas.height = img.height; ctx.drawImage(img, 0, 0); renderPins(); };
  img.src = MOODBOARD_URI;
} else {
  ctx.fillStyle = "#1a1d26";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

let draggingRole = null;
let draggingCanvas = false;

function sampleAtClientPoint(roleKey, clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const x = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  const y = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
  const px = ctx.getImageData(Math.floor(x * (canvas.width - 1)), Math.floor(y * (canvas.height - 1)), 1, 1).data;
  const lab = linToOklab(srgbToLin(px[0] / 255), srgbToLin(px[1] / 255), srgbToLin(px[2] / 255));
  const c = Math.hypot(lab.a, lab.b);
  let h = (Math.atan2(lab.b, lab.a) * 180) / Math.PI;
  if (h < 0) h += 360;
  palette.roles[roleKey].oklch = { l: Math.round(lab.L * 1000) / 1000, c: Math.round(c * 10000) / 10000, h: Math.round(h * 10) / 10 };
  palette.roles[roleKey].anchor = { x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 };
}

canvas.addEventListener("pointerdown", (e) => {
  draggingCanvas = true;
  if (canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId);
  sampleAtClientPoint(activeRole, e.clientX, e.clientY);
  render();
});
canvas.addEventListener("pointermove", (e) => {
  if (!draggingCanvas) return;
  sampleAtClientPoint(activeRole, e.clientX, e.clientY);
  render();
});
const stopCanvasDrag = (e) => {
  if (!draggingCanvas) return;
  draggingCanvas = false;
  if (canvas.releasePointerCapture) {
    try { canvas.releasePointerCapture(e.pointerId); } catch {}
  }
};
canvas.addEventListener("pointerup", stopCanvasDrag);
canvas.addEventListener("pointercancel", stopCanvasDrag);

function renderPins() {
  const wrap = document.getElementById("moodWrap");
  for (const key of ROLE_KEYS) {
    const a = palette.roles[key].anchor;
    let pin = wrap.querySelector('.pin[data-role="' + key + '"]');
    if (!a) {
      if (pin) pin.remove();
      continue;
    }
    if (!pin) {
      pin = document.createElement("div");
      pin.dataset.role = key;
      pin.title = key;
      pin.textContent = key[0].toUpperCase();
      pin.addEventListener("pointerdown", (ev) => {
        ev.stopPropagation();
        ev.preventDefault();
        activeRole = key;
        draggingRole = key;
        if (pin.setPointerCapture) pin.setPointerCapture(ev.pointerId);
        render();
      });
      pin.addEventListener("pointermove", (ev) => {
        if (draggingRole !== key) return;
        sampleAtClientPoint(key, ev.clientX, ev.clientY);
        render();
      });
      const stopPinDrag = (ev) => {
        if (draggingRole !== key) return;
        draggingRole = null;
        if (pin.releasePointerCapture) {
          try { pin.releasePointerCapture(ev.pointerId); } catch {}
        }
      };
      pin.addEventListener("pointerup", stopPinDrag);
      pin.addEventListener("pointercancel", stopPinDrag);
      wrap.appendChild(pin);
    }
    pin.className = "pin" + (key === activeRole ? " active" : "");
    pin.style.left = (a.x * 100) + "%";
    pin.style.top = (a.y * 100) + "%";
    pin.style.background = palette.roles[key].srgbHex;
  }
}

const swapSelect = document.getElementById("swapTargetSelect");
for (const k of ROLE_KEYS) {
  const opt = document.createElement("option");
  opt.value = k;
  opt.textContent = "swap -> " + k;
  swapSelect.appendChild(opt);
}
swapSelect.value = "primaryAccent";

document.getElementById("peakSlider").addEventListener("input", (e) => { palette.tonalScales.curveParams.chromaPeakL = Number(e.target.value); render(); });
document.getElementById("shiftSlider").addEventListener("input", (e) => { palette.tonalScales.curveParams.hueShiftDeg = Number(e.target.value); render(); });
document.getElementById("swapBtn").addEventListener("click", () => {
  const targetRole = swapSelect.value;
  if (!targetRole || targetRole === activeRole) return;
  const tmpOklch = palette.roles[activeRole].oklch;
  palette.roles[activeRole].oklch = palette.roles[targetRole].oklch;
  palette.roles[targetRole].oklch = tmpOklch;
  const tmpAnchor = palette.roles[activeRole].anchor;
  palette.roles[activeRole].anchor = palette.roles[targetRole].anchor;
  palette.roles[targetRole].anchor = tmpAnchor;
  render();
});
document.getElementById("saveBtn").addEventListener("click", async () => {
  const json = JSON.stringify(palette, null, 2) + "\\n";
  if (window.showSaveFilePicker) {
    try {
      const handle = await window.showSaveFilePicker({ suggestedName: "palette.json" });
      const writable = await handle.createWritable();
      await writable.write(json);
      await writable.close();
      document.getElementById("statusMsg").textContent = "Saved palette.json";
      return;
    } catch {}
  }
  const blob = new Blob([json], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "palette.json";
  a.click();
  document.getElementById("statusMsg").textContent = "Downloaded palette.json";
});

render();
</script>
</body>
</html>
`;
}

function readContainedWorkspaceBytes(wsRealRoot, filePath, expectedPng = false) {
  const lst = lstatSync(filePath);
  if (lst.isSymbolicLink() || !lst.isFile()) {
    throw new Error(`Refusing symlink or non-file workspace asset: ${filePath}`);
  }
  const realFile = realpathSync(filePath);
  if (realFile !== wsRealRoot && !realFile.startsWith(`${wsRealRoot}${path.sep}`)) {
    throw new Error(`Refusing workspace asset outside ${wsRealRoot}: ${filePath}`);
  }
  const buf = readFileSync(realFile);
  if (expectedPng) {
    const sig = [137, 80, 78, 71, 13, 10, 26, 10];
    if (buf.length < 8 || sig.some((b, idx) => buf[idx] !== b)) {
      throw new Error(`Workspace moodboard is not a valid PNG: ${filePath}`);
    }
  }
  return buf;
}

function main() {
  const args = process.argv.slice(2);
  let workspace;
  let out;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--help" || arg === "-h") {
      process.stdout.write(HELP_TEXT);
      process.exit(0);
    } else if (arg === "--workspace") {
      const val = args[++i];
      if (!val || val.startsWith("--")) {
        process.stderr.write("Usage error: --workspace requires a directory value.\n");
        process.exit(2);
      }
      workspace = val;
    } else if (arg === "--out") {
      const val = args[++i];
      if (!val || val.startsWith("--")) {
        process.stderr.write("Usage error: --out requires a file path.\n");
        process.exit(2);
      }
      out = val;
    } else {
      process.stderr.write(`Unknown argument: ${arg}. Run with --help.\n`);
      process.exit(2);
    }
  }

  if (!workspace) {
    process.stderr.write("Usage error: --workspace <dir> is required.\n");
    process.exit(2);
  }

  const wsDir = path.resolve(workspace);
  const wsRealRoot = realpathSync(wsDir);
  const palettePath = path.join(wsDir, "palette.json");
  if (!existsSync(palettePath)) {
    process.stderr.write(
      `Missing palette.json at ${palettePath}. Run palette-engine.mjs extract first.\n`,
    );
    process.exit(1);
  }

  let palette;
  let moodboardUri = "";
  try {
    palette = JSON.parse(readContainedWorkspaceBytes(wsRealRoot, palettePath).toString("utf8"));
    const moodboardPath = path.join(wsDir, "moodboard.png");
    if (existsSync(moodboardPath)) {
      moodboardUri = `data:image/png;base64,${readContainedWorkspaceBytes(wsRealRoot, moodboardPath, true).toString("base64")}`;
    }
  } catch (err) {
    process.stderr.write(
      `build-studio input error: ${err instanceof Error ? err.message : String(err)}\n`,
    );
    process.exit(1);
  }

  const outPath = path.resolve(out ?? path.join(wsDir, "studio.html"));
  try {
    if (lstatSync(outPath).isSymbolicLink()) {
      process.stderr.write(`Refusing to overwrite symlink output target: ${outPath}\n`);
      process.exit(1);
    }
  } catch (err) {
    if (!(err && typeof err === "object" && "code" in err && err.code === "ENOENT")) {
      throw err;
    }
  }
  mkdirSync(path.dirname(outPath), { recursive: true });
  writeFileSync(outPath, buildStudioHtml(palette, moodboardUri));
  process.stdout.write(
    `${JSON.stringify({ ok: true, out: outPath, hasMoodboard: Boolean(moodboardUri) })}\n`,
  );
}

main();
