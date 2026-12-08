#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { inflateSync } from "node:zlib";

const HELP_TEXT = `Usage:
  node palette-engine.mjs extract --image <png> --out <palette.json> [--polarity single|dual] [--moodboard-ref <path>]
  node palette-engine.mjs recompute --palette <palette.json> [--out <palette.json>]
  node palette-engine.mjs validate --palette <palette.json>

Extract perceptual Oklch palette baselines from a PNG moodboard, recompute
sRGB/linearRGB/tonal scales/APCA+WCAG contrast after edits, or validate palette.json.

Example:
  node palette-engine.mjs extract --image .pro-designer/workspace/moodboard.png --out .pro-designer/workspace/palette.json
`;

// ---------- Pure Node PNG Decoder (8-bit RGB, RGBA, Grayscale, Grayscale+Alpha, Indexed) ----------

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function decodePng(buffer) {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (buffer.length < 8 || sig.some((b, idx) => buffer[idx] !== b)) {
    throw new Error("Input image is not a valid PNG file (missing PNG signature).");
  }

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  let palette = null;
  let trns = null;
  const idatChunks = [];

  while (offset + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString("ascii");
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > buffer.length) {
      throw new Error(`Truncated PNG chunk '${type}'.`);
    }
    const data = buffer.subarray(dataStart, dataEnd);
    offset = dataEnd + 4;

    if (type === "IHDR") {
      if (data.length < 13) {
        throw new Error("Corrupt PNG IHDR chunk (expected >= 13 bytes).");
      }
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8] ?? 0;
      colorType = data[9] ?? 0;
      interlace = data[12] ?? 0;
    } else if (type === "PLTE") {
      palette = data;
    } else if (type === "tRNS") {
      trns = data;
    } else if (type === "IDAT") {
      idatChunks.push(data);
    } else if (type === "IEND") {
      break;
    }
  }

  if (width <= 0 || height <= 0 || width > 8192 || height > 8192 || width * height > 16_777_216) {
    throw new Error(
      `Invalid or oversized PNG IHDR dimensions (${width}x${height}; max 8192 per side, 16.7MP total).`,
    );
  }
  if (bitDepth !== 8) {
    throw new Error(`Unsupported PNG bit depth ${bitDepth}; export an 8-bit PNG.`);
  }
  if (interlace !== 0) {
    throw new Error("Interlaced PNGs are not supported; export a non-interlaced PNG.");
  }

  const channelsByType = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
  const bpp = channelsByType[colorType];
  if (!bpp) {
    throw new Error(`Unsupported PNG color type ${colorType}.`);
  }
  if (colorType === 3 && !palette) {
    throw new Error("Indexed PNG missing PLTE palette chunk.");
  }

  const stride = width * bpp;
  const expectedLen = (stride + 1) * height;
  const raw = inflateSync(Buffer.concat(idatChunks), {
    maxOutputLength: Math.min(expectedLen + 1024, 70_000_000),
  });
  if (raw.length < expectedLen) {
    throw new Error(`Corrupt PNG IDAT payload (expected ${expectedLen} bytes, got ${raw.length}).`);
  }

  const unfiltered = new Uint8Array(width * height * bpp);
  for (let y = 0; y < height; y++) {
    const rowIn = y * (stride + 1);
    const filter = raw[rowIn] ?? 0;
    const rowOut = y * stride;
    const prevRowOut = (y - 1) * stride;

    for (let x = 0; x < stride; x++) {
      const val = raw[rowIn + 1 + x] ?? 0;
      const a = x >= bpp ? (unfiltered[rowOut + x - bpp] ?? 0) : 0;
      const b = y > 0 ? (unfiltered[prevRowOut + x] ?? 0) : 0;
      const c = y > 0 && x >= bpp ? (unfiltered[prevRowOut + x - bpp] ?? 0) : 0;

      let recon = val;
      if (filter === 1) recon = (val + a) & 0xff;
      else if (filter === 2) recon = (val + b) & 0xff;
      else if (filter === 3) recon = (val + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) recon = (val + paethPredictor(a, b, c)) & 0xff;
      else if (filter !== 0) {
        throw new Error(`Unsupported PNG scanline filter type ${filter}.`);
      }
      unfiltered[rowOut + x] = recon;
    }
  }

  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const out = i * 4;
    if (colorType === 6) {
      const idx = i * 4;
      rgba[out] = unfiltered[idx] ?? 0;
      rgba[out + 1] = unfiltered[idx + 1] ?? 0;
      rgba[out + 2] = unfiltered[idx + 2] ?? 0;
      rgba[out + 3] = unfiltered[idx + 3] ?? 255;
    } else if (colorType === 2) {
      const idx = i * 3;
      const r = unfiltered[idx] ?? 0;
      const g = unfiltered[idx + 1] ?? 0;
      const b = unfiltered[idx + 2] ?? 0;
      rgba[out] = r;
      rgba[out + 1] = g;
      rgba[out + 2] = b;
      const isTransparentKey =
        trns &&
        trns.length >= 6 &&
        r === (trns.readUInt16BE(0) & 0xff) &&
        g === (trns.readUInt16BE(2) & 0xff) &&
        b === (trns.readUInt16BE(4) & 0xff);
      rgba[out + 3] = isTransparentKey ? 0 : 255;
    } else if (colorType === 0) {
      const g = unfiltered[i] ?? 0;
      rgba[out] = g;
      rgba[out + 1] = g;
      rgba[out + 2] = g;
      const isTransparentKey = trns && trns.length >= 2 && g === (trns.readUInt16BE(0) & 0xff);
      rgba[out + 3] = isTransparentKey ? 0 : 255;
    } else if (colorType === 4) {
      const idx = i * 2;
      const g = unfiltered[idx] ?? 0;
      rgba[out] = g;
      rgba[out + 1] = g;
      rgba[out + 2] = g;
      rgba[out + 3] = unfiltered[idx + 1] ?? 255;
    } else if (colorType === 3 && palette) {
      const palEntry = unfiltered[i] ?? 0;
      const pIdx = palEntry * 3;
      if (pIdx + 2 < palette.length) {
        rgba[out] = palette[pIdx];
        rgba[out + 1] = palette[pIdx + 1];
        rgba[out + 2] = palette[pIdx + 2];
      }
      rgba[out + 3] = trns && palEntry < trns.length ? trns[palEntry] : 255;
    }
  }

  return { width, height, rgba };
}

// ---------- CSS Color 4 Oklab / Oklch & Gamut Conversions ----------

function srgbChannelToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function linearChannelToSrgb(c) {
  const clamped = Math.max(0, Math.min(1, c));
  return clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * clamped ** (1 / 2.4) - 0.055;
}

function linearRgbToOklab(r, g, b) {
  const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;

  const l_ = Math.cbrt(Math.max(0, l));
  const m_ = Math.cbrt(Math.max(0, m));
  const s_ = Math.cbrt(Math.max(0, s));

  return {
    L: 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_,
    a: 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_,
    b: 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_,
  };
}

function oklabToLinearRgb(L, a, b) {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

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

function inGamut(r, g, b) {
  const eps = 1e-4;
  return r >= -eps && r <= 1 + eps && g >= -eps && g <= 1 + eps && b >= -eps && b <= 1 + eps;
}

function oklchToSrgbAndLinear(oklch) {
  const l = Math.max(0, Math.min(1, oklch.l));
  const c = Math.max(0, oklch.c);
  const h = ((oklch.h % 360) + 360) % 360;
  const { a, b } = oklchToOklab(l, c, h);
  const rawLin = oklabToLinearRgb(l, a, b);
  const clipped = !inGamut(rawLin[0], rawLin[1], rawLin[2]);

  let mappedLin = rawLin;
  if (clipped) {
    let lo = 0;
    let hi = c;
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) * 0.5;
      const cand = oklchToOklab(l, mid, h);
      const lin = oklabToLinearRgb(l, cand.a, cand.b);
      if (inGamut(lin[0], lin[1], lin[2])) {
        lo = mid;
        mappedLin = lin;
      } else {
        hi = mid;
      }
    }
  }

  const clampedLin = mappedLin.map((v) => Math.max(0, Math.min(1, v)));
  const srgb = clampedLin.map((v) => Math.round(linearChannelToSrgb(v) * 255));
  const hex = `#${srgb.map((v) => v.toString(16).padStart(2, "0").toUpperCase()).join("")}`;

  return {
    srgbHex: hex,
    srgbClipped: clipped,
    linearRgb: clampedLin.map((v) => round(v, 4)),
  };
}

function round(num, decimals) {
  const factor = 10 ** decimals;
  return Math.round(num * factor) / factor;
}

function formatOklchCss(oklch) {
  const h = ((oklch.h % 360) + 360) % 360;
  return `oklch(${round(oklch.l, 3)} ${round(oklch.c, 4)} ${round(h, 1)})`;
}

// ---------- Contrast Audit: WCAG 2.1 & APCA-W3 ----------

function relativeLuminance([r, g, b]) {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function wcagContrastRatio(lin1, lin2) {
  const l1 = relativeLuminance(lin1);
  const l2 = relativeLuminance(lin2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function apcaContrast(textLin, bgLin) {
  const toY = (lin) => {
    const r = linearChannelToSrgb(lin[0]);
    const g = linearChannelToSrgb(lin[1]);
    const b = linearChannelToSrgb(lin[2]);
    return 0.2126729 * r ** 2.4 + 0.7151522 * g ** 2.4 + 0.072175 * b ** 2.4;
  };
  const softClamp = (y) => (y >= 0.022 ? y : y + (0.022 - y) ** Math.SQRT2);
  const yTxt = softClamp(toY(textLin));
  const yBg = softClamp(toY(bgLin));

  if (Math.abs(yBg - yTxt) < 0.0005) return 0;
  let sapc = 0;
  if (yBg > yTxt) {
    sapc = (yBg ** 0.56 - yTxt ** 0.57) * 1.14;
    return sapc < 0.1 ? 0 : (sapc - 0.027) * 100;
  }
  sapc = (yBg ** 0.65 - yTxt ** 0.62) * 1.14;
  return sapc > -0.1 ? 0 : (sapc + 0.027) * 100;
}

function computeContrastPair(fgLin, bgLin) {
  const lc = Math.abs(apcaContrast(fgLin, bgLin));
  const wcag = wcagContrastRatio(fgLin, bgLin);
  return {
    apcaLc: round(lc, 1),
    wcagRatio: round(wcag, 2),
    passBody: lc >= 60 && wcag >= 4.5,
    passLarge: lc >= 45 && wcag >= 3.0,
  };
}

// ---------- Deterministic Perceptual Clustering & Role Assignment ----------

function extractPaletteFromImage(imagePath, polarity, moodboardRef) {
  const { width, height, rgba } = decodePng(readFileSync(imagePath));
  const stepX = Math.max(1, Math.floor(width / 64));
  const stepY = Math.max(1, Math.floor(height / 64));
  const samples = [];

  for (let y = 0; y < height; y += stepY) {
    for (let x = 0; x < width; x += stepX) {
      const idx = (y * width + x) * 4;
      const a = rgba[idx + 3] ?? 255;
      if (a < 128) continue;
      const r = srgbChannelToLinear((rgba[idx] ?? 0) / 255);
      const g = srgbChannelToLinear((rgba[idx + 1] ?? 0) / 255);
      const b = srgbChannelToLinear((rgba[idx + 2] ?? 0) / 255);
      const lab = linearRgbToOklab(r, g, b);
      samples.push({
        L: lab.L,
        a: lab.a,
        b: lab.b,
        x: round((x + 0.5) / width, 3),
        y: round((y + 0.5) / height, 3),
      });
    }
  }

  if (samples.length === 0) {
    throw new Error("Image contains no opaque pixels to cluster.");
  }

  const k = Math.min(6, samples.length);
  // Deterministic farthest-point initialization starting from the most central pixel
  const centroids = [samples[Math.floor(samples.length / 2)]];
  while (centroids.length < k) {
    let bestIdx = 0;
    let bestDist = -1;
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      let minD = Number.POSITIVE_INFINITY;
      for (const c of centroids) {
        const d = (s.L - c.L) ** 2 + (s.a - c.a) ** 2 + (s.b - c.b) ** 2;
        if (d < minD) minD = d;
      }
      if (minD > bestDist) {
        bestDist = minD;
        bestIdx = i;
      }
    }
    centroids.push({ ...samples[bestIdx] });
  }

  const assignments = new Int32Array(samples.length);
  for (let iter = 0; iter < 16; iter++) {
    const sums = centroids.map(() => ({ L: 0, a: 0, b: 0, count: 0 }));
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      let bestC = 0;
      let bestD = Number.POSITIVE_INFINITY;
      for (let c = 0; c < centroids.length; c++) {
        const cent = centroids[c];
        const d = (s.L - cent.L) ** 2 + (s.a - cent.a) ** 2 + (s.b - cent.b) ** 2;
        if (d < bestD) {
          bestD = d;
          bestC = c;
        }
      }
      assignments[i] = bestC;
      sums[bestC].L += s.L;
      sums[bestC].a += s.a;
      sums[bestC].b += s.b;
      sums[bestC].count++;
    }
    for (let c = 0; c < centroids.length; c++) {
      if (sums[c].count > 0) {
        centroids[c].L = sums[c].L / sums[c].count;
        centroids[c].a = sums[c].a / sums[c].count;
        centroids[c].b = sums[c].b / sums[c].count;
      }
    }
  }

  const clusters = centroids.map((cent, idx) => {
    let count = 0;
    let bestSample = samples[0];
    let bestD = Number.POSITIVE_INFINITY;
    for (let i = 0; i < samples.length; i++) {
      if (assignments[i] !== idx) continue;
      count++;
      const s = samples[i];
      const d = (s.L - cent.L) ** 2 + (s.a - cent.a) ** 2 + (s.b - cent.b) ** 2;
      if (d < bestD) {
        bestD = d;
        bestSample = s;
      }
    }
    const oklch = oklabToOklch(cent.L, cent.a, cent.b);
    return {
      oklch: { l: round(oklch.l, 3), c: round(oklch.c, 4), h: round(oklch.h, 1) },
      count,
      anchor: { x: bestSample.x, y: bestSample.y },
    };
  });

  clusters.sort((a, b) => b.count - a.count);

  // Pick canvas: highest-count cluster with low/moderate chroma, else largest cluster
  const canvasCluster = clusters.find((c) => c.oklch.c < 0.08) ?? clusters[0];
  const isLightCanvas = canvasCluster.oklch.l >= 0.55;

  const surfaceOklch = {
    l: round(
      isLightCanvas
        ? Math.max(0.1, canvasCluster.oklch.l - 0.05)
        : Math.min(0.92, canvasCluster.oklch.l + 0.06),
      3,
    ),
    c: round(Math.min(0.04, canvasCluster.oklch.c + 0.006), 4),
    h: canvasCluster.oklch.h,
  };

  // Pick ink: maximize contrast against canvas while honoring dark/light polarity
  const inkCandidate = [...clusters]
    .filter((c) => (isLightCanvas ? c.oklch.l < 0.35 : c.oklch.l > 0.78))
    .sort(
      (a, b) =>
        Math.abs(b.oklch.l - canvasCluster.oklch.l) - Math.abs(a.oklch.l - canvasCluster.oklch.l),
    )[0];

  const inkOklch = inkCandidate
    ? {
        l: round(
          isLightCanvas
            ? Math.min(0.22, inkCandidate.oklch.l)
            : Math.max(0.9, inkCandidate.oklch.l),
          3,
        ),
        c: round(Math.min(0.03, inkCandidate.oklch.c), 4),
        h: inkCandidate.oklch.h,
      }
    : {
        l: isLightCanvas ? 0.19 : 0.94,
        c: 0.015,
        h: canvasCluster.oklch.h,
      };

  // Pick accents by chroma descending
  const chromatic = [...clusters]
    .filter((c) => c !== canvasCluster)
    .sort((a, b) => b.oklch.c - a.oklch.c);
  const primaryCluster = chromatic[0] ?? canvasCluster;
  const secondaryCluster =
    chromatic.find(
      (c) => c !== primaryCluster && hueDistance(c.oklch.h, primaryCluster.oklch.h) >= 35,
    ) ??
    chromatic[1] ??
    primaryCluster;

  const canvasRole = buildRole(0.6, canvasCluster.oklch, canvasCluster.anchor);
  const surfaceRole = buildRole(0.2, surfaceOklch, canvasCluster.anchor);

  const inkSolved = { ...inkOklch };
  for (let i = 0; i < 40; i++) {
    const { linearRgb } = oklchToSrgbAndLinear(inkSolved);
    const cAudit = computeContrastPair(linearRgb, canvasRole.linearRgb);
    const sAudit = computeContrastPair(linearRgb, surfaceRole.linearRgb);
    if (cAudit.passBody && sAudit.passBody && cAudit.apcaLc >= 75 && sAudit.apcaLc >= 75) break;
    const nextL = isLightCanvas
      ? Math.max(0.06, inkSolved.l - 0.02)
      : Math.min(0.98, inkSolved.l + 0.02);
    if (Math.abs(nextL - inkSolved.l) < 1e-6) break;
    inkSolved.l = round(nextL, 3);
  }

  const roles = {
    canvas: canvasRole,
    surface: surfaceRole,
    ink: buildRole(0.1, inkSolved, inkCandidate?.anchor ?? { x: 0.5, y: 0.5 }),
    primaryAccent: buildRole(0.07, primaryCluster.oklch, primaryCluster.anchor),
    secondaryHighlight: buildRole(0.03, secondaryCluster.oklch, secondaryCluster.anchor),
  };

  const palette = {
    version: "1.0",
    polarity,
    moodboardRef,
    roles,
    tonalScales: buildTonalScales(roles, {
      chromaPeakL: round(roles.primaryAccent.oklch.l, 2),
      hueShiftDeg: 4.0,
    }),
    contrastAudit: buildContrastAudit(roles),
  };

  if (polarity === "dual") {
    const invLight = !isLightCanvas;
    palette.alternateRoles = {
      canvas: buildRole(0.6, { l: invLight ? 0.96 : 0.16, c: 0.012, h: canvasCluster.oklch.h }),
      surface: buildRole(0.2, { l: invLight ? 0.91 : 0.22, c: 0.018, h: canvasCluster.oklch.h }),
      ink: buildRole(0.1, { l: invLight ? 0.2 : 0.93, c: 0.014, h: inkOklch.h }),
      primaryAccent: buildRole(0.07, primaryCluster.oklch),
      secondaryHighlight: buildRole(0.03, secondaryCluster.oklch),
    };
  }

  return palette;
}

function hueDistance(h1, h2) {
  const d = Math.abs(h1 - h2) % 360;
  return d > 180 ? 360 - d : d;
}

function buildRole(weight, oklch, anchor) {
  const norm = {
    l: round(Math.max(0, Math.min(1, oklch.l)), 3),
    c: round(Math.max(0, oklch.c), 4),
    h: round(((oklch.h % 360) + 360) % 360, 1),
  };
  const derived = oklchToSrgbAndLinear(norm);
  const role = {
    weight,
    oklch: norm,
    srgbHex: derived.srgbHex,
    srgbClipped: derived.srgbClipped,
    linearRgb: derived.linearRgb,
  };
  if (anchor) role.anchor = anchor;
  return role;
}

function buildTonalScales(roles, curveParams) {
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

  const makeScale = (baseOklch, maxChroma) => {
    const scale = {};
    for (const [stop, targetL] of stops) {
      const distFromPeak = Math.abs(targetL - curveParams.chromaPeakL);
      const chromaFactor = Math.max(0.18, 1 - distFromPeak * 1.45);
      const hueOffset = (targetL - 0.55) * curveParams.hueShiftDeg;
      scale[stop] = formatOklchCss({
        l: targetL,
        c: maxChroma * chromaFactor,
        h: baseOklch.h + hueOffset,
      });
    }
    return scale;
  };

  return {
    curveParams,
    primaryAccent: makeScale(
      roles.primaryAccent.oklch,
      Math.max(0.08, roles.primaryAccent.oklch.c),
    ),
    neutral: makeScale(roles.canvas.oklch, Math.min(0.025, Math.max(0.008, roles.canvas.oklch.c))),
  };
}

function buildContrastAudit(roles) {
  return {
    inkOnCanvas: computeContrastPair(roles.ink.linearRgb, roles.canvas.linearRgb),
    inkOnSurface: computeContrastPair(roles.ink.linearRgb, roles.surface.linearRgb),
    accentOnCanvas: computeContrastPair(roles.primaryAccent.linearRgb, roles.canvas.linearRgb),
  };
}

function recomputePalette(rawPalette) {
  if (!rawPalette || typeof rawPalette !== "object" || !rawPalette.roles) {
    throw new Error("palette.json missing 'roles' object.");
  }
  const roles = {};
  for (const key of ["canvas", "surface", "ink", "primaryAccent", "secondaryHighlight"]) {
    const entry = rawPalette.roles[key];
    if (!entry?.oklch) {
      throw new Error(`palette.json missing role '${key}' or its 'oklch' coordinates.`);
    }
    roles[key] = buildRole(Number(entry.weight ?? 0.1), entry.oklch, entry.anchor);
  }
  const curveParams = rawPalette.tonalScales?.curveParams ?? {
    chromaPeakL: round(roles.primaryAccent.oklch.l, 2),
    hueShiftDeg: 4.0,
  };
  const updated = {
    version: rawPalette.version ?? "1.0",
    polarity: rawPalette.polarity ?? "single",
    moodboardRef: rawPalette.moodboardRef ?? "./moodboard.png",
    roles,
    tonalScales: buildTonalScales(roles, curveParams),
    contrastAudit: buildContrastAudit(roles),
  };
  if (rawPalette.alternateRoles) {
    const alt = {};
    for (const [k, v] of Object.entries(rawPalette.alternateRoles)) {
      alt[k] = buildRole(Number(v.weight ?? 0.1), v.oklch, v.anchor);
    }
    updated.alternateRoles = alt;
  }
  return updated;
}

function validatePaletteObject(palette) {
  const errors = [];
  if (palette.version !== "1.0") errors.push("version must be '1.0'.");
  if (!["single", "dual"].includes(palette.polarity))
    errors.push("polarity must be 'single' or 'dual'.");
  const requiredRoles = ["canvas", "surface", "ink", "primaryAccent", "secondaryHighlight"];
  let weightSum = 0;
  for (const role of requiredRoles) {
    const entry = palette.roles?.[role];
    if (!entry) {
      errors.push(`Missing role '${role}'.`);
      continue;
    }
    weightSum += Number(entry.weight ?? 0);
    if (
      typeof entry.oklch?.l !== "number" ||
      typeof entry.oklch?.c !== "number" ||
      typeof entry.oklch?.h !== "number"
    ) {
      errors.push(`Role '${role}' missing numeric oklch {l,c,h}.`);
    }
    if (!Array.isArray(entry.linearRgb) || entry.linearRgb.length !== 3) {
      errors.push(`Role '${role}' missing 3-element linearRgb.`);
    }
    if (typeof entry.srgbHex !== "string" || !/^#[0-9A-Fa-f]{6}$/.test(entry.srgbHex)) {
      errors.push(`Role '${role}' invalid srgbHex.`);
    }
  }
  if (Math.abs(weightSum - 1.0) > 0.02) {
    errors.push(`Role weights must sum to ~1.0 (got ${round(weightSum, 3)}).`);
  }
  if (!palette.contrastAudit?.inkOnCanvas) {
    errors.push("Missing contrastAudit.inkOnCanvas.");
  }
  if (palette.polarity === "dual") {
    if (!palette.alternateRoles || typeof palette.alternateRoles !== "object") {
      errors.push("Dual-polarity palette must define alternateRoles.");
    } else {
      for (const role of requiredRoles) {
        const alt = palette.alternateRoles[role];
        if (!alt?.oklch || typeof alt.srgbHex !== "string") {
          errors.push(`alternateRoles.${role} is missing valid oklch or srgbHex.`);
        }
      }
    }
  }
  return errors;
}

// ---------- CLI Dispatch ----------

function parseFlags(argv) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i];
    if (tok === "--help" || tok === "-h") {
      flags.help = true;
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

function main() {
  let parsed;
  try {
    parsed = parseFlags(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`Argument error: ${err.message}\nRun with --help.\n`);
    process.exit(2);
  }

  if (parsed.flags.help || parsed.positional.length === 0) {
    process.stdout.write(HELP_TEXT);
    process.exit(parsed.flags.help ? 0 : 2);
  }

  const cmd = parsed.positional[0];
  const allowedByCmd = {
    extract: new Set(["image", "out", "polarity", "moodboard-ref"]),
    recompute: new Set(["palette", "out"]),
    validate: new Set(["palette"]),
  };
  const allowed = allowedByCmd[cmd];
  if (!allowed) {
    process.stderr.write(
      `Unknown subcommand '${cmd}'. Expected extract, recompute, or validate.\n`,
    );
    process.exit(2);
  }
  for (const k of Object.keys(parsed.flags)) {
    if (!allowed.has(k)) {
      process.stderr.write(`Unknown flag '--${k}' for '${cmd}'. Run with --help.\n`);
      process.exit(2);
    }
  }
  try {
    if (cmd === "extract") {
      const imagePath = parsed.flags.image;
      const outPath = parsed.flags.out;
      const polarity = parsed.flags.polarity ?? "single";
      if (!imagePath || !outPath || !["single", "dual"].includes(polarity)) {
        process.stderr.write(
          "Usage error: extract requires --image <png> and --out <palette.json> [--polarity single|dual].\n",
        );
        process.exit(2);
      }
      if (!existsSync(imagePath)) {
        process.stderr.write(`Image not found: ${imagePath}\n`);
        process.exit(1);
      }
      const moodboardRef = parsed.flags["moodboard-ref"] ?? `./${path.basename(imagePath)}`;
      const palette = extractPaletteFromImage(path.resolve(imagePath), polarity, moodboardRef);
      const resolvedOut = path.resolve(outPath);
      mkdirSync(path.dirname(resolvedOut), { recursive: true });
      writeFileSync(resolvedOut, `${JSON.stringify(palette, null, 2)}\n`);
      process.stdout.write(
        `${JSON.stringify({
          ok: true,
          command: "extract",
          out: resolvedOut,
          polarity,
          contrastAudit: palette.contrastAudit,
        })}\n`,
      );
      return;
    }

    if (cmd === "recompute") {
      const palettePath = parsed.flags.palette;
      if (!palettePath) {
        process.stderr.write("Usage error: recompute requires --palette <palette.json>.\n");
        process.exit(2);
      }
      const outPath = parsed.flags.out ?? palettePath;
      const raw = JSON.parse(readFileSync(path.resolve(palettePath), "utf8"));
      const updated = recomputePalette(raw);
      const resolvedOut = path.resolve(outPath);
      writeFileSync(resolvedOut, `${JSON.stringify(updated, null, 2)}\n`);
      process.stdout.write(
        `${JSON.stringify({ ok: true, command: "recompute", out: resolvedOut, contrastAudit: updated.contrastAudit })}\n`,
      );
      return;
    }

    if (cmd === "validate") {
      const palettePath = parsed.flags.palette;
      if (!palettePath) {
        process.stderr.write("Usage error: validate requires --palette <palette.json>.\n");
        process.exit(2);
      }
      const raw = JSON.parse(readFileSync(path.resolve(palettePath), "utf8"));
      const errors = validatePaletteObject(raw);
      process.stdout.write(
        `${JSON.stringify({ ok: errors.length === 0, command: "validate", errors })}\n`,
      );
      if (errors.length > 0) {
        for (const err of errors) process.stderr.write(`palette validate FAIL: ${err}\n`);
        process.exit(1);
      }
      return;
    }

    process.stderr.write(
      `Unknown subcommand '${cmd}'. Expected extract, recompute, or validate.\n`,
    );
    process.exit(2);
  } catch (err) {
    process.stderr.write(
      `palette-engine error: ${err instanceof Error ? err.message : String(err)}\n`,
    );
    process.exit(1);
  }
}

main();
