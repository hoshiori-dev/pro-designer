#!/usr/bin/env node
import dns from "node:dns/promises";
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
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { inflateSync } from "node:zlib";

const HELP_TEXT = `Usage:
  node distill-reference.mjs image --input <img1>[,<img2>...] [--out <telemetry.json>] [--project <dir>]
  node distill-reference.mjs web --url <local-or-public-url> [--out <telemetry.json>] [--project <dir>]
  node distill-reference.mjs seed-workspace --telemetry <telemetry.json> --workspace <dir> [--primary-index 0] [--hue-shift <deg>] [--flip-polarity] [--polarity single|dual]

Extract measured Oklch, typographic, and spatial telemetry from existing graphic images or web pages,
and seed a clean .pro-designer/workspace/palette.json for derivative theme exploration.

Example:
  node distill-reference.mjs image --input .pro-designer/workspace/_references/poster.png --out .pro-designer/workspace/telemetry.json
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

// ---------- Color Math (sRGB <-> Linear <-> Oklab <-> Oklch, APCA-W3, WCAG) ----------

function round(n, digits = 4) {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

function clamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, n));
}

function srgbToLin(c) {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function linToSrgb(c) {
  const v = clamp(c, 0, 1);
  return v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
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

function oklabToOklch([L, a, b]) {
  const c = Math.hypot(a, b);
  let h = (Math.atan2(b, a) * 180) / Math.PI;
  if (h < 0) h += 360;
  return { l: L, c, h };
}

function oklchToLinear({ l, c, h }) {
  const rad = (h * Math.PI) / 180;
  const raw = oklabToLin(l, c * Math.cos(rad), c * Math.sin(rad));
  const clipped = raw.some((v) => v < -1e-4 || v > 1 + 1e-4);
  return { linearRgb: raw.map((v) => clamp(v, 0, 1)), clipped };
}

function linearToHex([r, g, b]) {
  const toByte = (v) =>
    Math.round(clamp(linToSrgb(v), 0, 1) * 255)
      .toString(16)
      .padStart(2, "0")
      .toUpperCase();
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`;
}

function relLum([r, g, b]) {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function wcagRatio(lin1, lin2) {
  const l1 = relLum(lin1);
  const l2 = relLum(lin2);
  return round((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05), 2);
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
    return s < 0.1 ? 0 : round(Math.abs((s - 0.027) * 100), 1);
  }
  const s = (yb ** 0.65 - yt ** 0.62) * 1.14;
  return s > -0.1 ? 0 : round(Math.abs((s + 0.027) * 100), 1);
}

function buildRole(weight, oklch, anchor = null) {
  const norm = {
    l: round(clamp(oklch.l, 0.02, 0.99), 3),
    c: round(clamp(oklch.c, 0, 0.37), 4),
    h: round(((oklch.h % 360) + 360) % 360, 1),
  };
  const { linearRgb, clipped } = oklchToLinear(norm);
  const res = {
    weight: round(weight, 3),
    oklch: norm,
    srgbHex: linearToHex(linearRgb),
    linearRgb: linearRgb.map((v) => round(v, 4)),
    srgbClipped: clipped,
  };
  if (anchor) res.anchor = { x: round(anchor.x, 3), y: round(anchor.y, 3) };
  return res;
}

function buildContrastAudit(roles) {
  return {
    inkOnCanvas: {
      apcaLc: apcaLc(roles.ink.linearRgb, roles.canvas.linearRgb),
      wcagRatio: wcagRatio(roles.ink.linearRgb, roles.canvas.linearRgb),
    },
    inkOnSurface: {
      apcaLc: apcaLc(roles.ink.linearRgb, roles.surface.linearRgb),
      wcagRatio: wcagRatio(roles.ink.linearRgb, roles.surface.linearRgb),
    },
    accentOnCanvas: {
      apcaLc: apcaLc(roles.primaryAccent.linearRgb, roles.canvas.linearRgb),
      wcagRatio: wcagRatio(roles.primaryAccent.linearRgb, roles.canvas.linearRgb),
    },
  };
}

// ---------- Portable Playwright Loader & PNG Decoder ----------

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

function parseIpv6Words(ip) {
  const zoneIdx = ip.indexOf("%");
  const clean = zoneIdx >= 0 ? ip.slice(0, zoneIdx) : ip;
  const sides = clean.split("::");
  if (sides.length > 2) return null;
  const parseSide = (part) => {
    if (!part) return [];
    const segs = part.split(":");
    const words = [];
    for (let i = 0; i < segs.length; i++) {
      const seg = segs[i];
      if (seg.includes(".")) {
        if (i !== segs.length - 1) return null;
        const octets = seg.split(".");
        if (octets.length !== 4) return null;
        const nums = octets.map((o) => (/^\d+$/.test(o) ? Number(o) : -1));
        if (nums.some((n) => n < 0 || n > 255)) return null;
        words.push((nums[0] << 8) | nums[1], (nums[2] << 8) | nums[3]);
      } else {
        if (!/^[0-9a-f]{1,4}$/i.test(seg)) return null;
        words.push(Number.parseInt(seg, 16));
      }
    }
    return words;
  };
  const left = parseSide(sides[0]);
  if (!left) return null;
  if (sides.length === 1) return left.length === 8 ? left : null;
  const right = parseSide(sides[1]);
  if (!right) return null;
  const fill = 8 - left.length - right.length;
  if (fill < 1) return null;
  return [...left, ...new Array(fill).fill(0), ...right];
}

function classifyIp(rawIp) {
  const ip = rawIp
    .trim()
    .replace(/^\[|\]$/g, "")
    .toLowerCase();
  const classifyV4 = (a, b) => {
    if (a === 127) return { isLoopback: true, isDisallowedNonLoopback: false };
    const bad =
      a === 0 ||
      a === 10 ||
      (a === 169 && b === 254) ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224;
    return { isLoopback: false, isDisallowedNonLoopback: bad };
  };
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map((n) => Number.parseInt(n, 10));
    return classifyV4(a, b);
  }
  if (net.isIPv6(ip)) {
    const words = parseIpv6Words(ip);
    if (!words) return { isLoopback: false, isDisallowedNonLoopback: true };
    const isV4Mapped =
      words[0] === 0 &&
      words[1] === 0 &&
      words[2] === 0 &&
      words[3] === 0 &&
      words[4] === 0 &&
      words[5] === 0xffff;
    const isV4Compat =
      words[0] === 0 &&
      words[1] === 0 &&
      words[2] === 0 &&
      words[3] === 0 &&
      words[4] === 0 &&
      words[5] === 0 &&
      (words[6] !== 0 || words[7] > 1);
    if (isV4Mapped || isV4Compat) {
      return classifyV4((words[6] >> 8) & 0xff, words[6] & 0xff);
    }
    const isOne =
      words[0] === 0 &&
      words[1] === 0 &&
      words[2] === 0 &&
      words[3] === 0 &&
      words[4] === 0 &&
      words[5] === 0 &&
      words[6] === 0 &&
      words[7] === 1;
    if (isOne) return { isLoopback: true, isDisallowedNonLoopback: false };
    const isUnspecified = words.every((w) => w === 0);
    const isUla = (words[0] & 0xfe00) === 0xfc00;
    const isLinkLocal = (words[0] & 0xffc0) === 0xfe80;
    const isMulticast = (words[0] & 0xff00) === 0xff00;
    return {
      isLoopback: false,
      isDisallowedNonLoopback: isUnspecified || isUla || isLinkLocal || isMulticast,
    };
  }
  return { isLoopback: false, isDisallowedNonLoopback: true };
}

function isDisallowedNonLoopbackIp(rawIp) {
  return classifyIp(rawIp).isDisallowedNonLoopback;
}

function isLoopbackIpOrHost(host) {
  const h = host
    .trim()
    .replace(/^\[|\]$/g, "")
    .toLowerCase();
  if (h === "localhost") return true;
  return net.isIP(h) !== 0 && classifyIp(h).isLoopback;
}

function getEffectivePort(u) {
  return u.port || (u.protocol === "https:" ? "443" : "80");
}

function getLoopbackPort(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return isLoopbackIpOrHost(u.hostname) ? getEffectivePort(u) : null;
  } catch {
    return null;
  }
}

async function validateBrowserRequestUrl(
  rawUrl,
  { allowedLoopbackPort = null, allowFile = false, projectRoot = null } = {},
) {
  let u;
  try {
    u = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid URL: ${rawUrl}`);
  }
  if (u.protocol === "data:" || u.protocol === "blob:" || rawUrl === "about:blank") {
    return rawUrl;
  }
  if (u.protocol === "file:") {
    if (!allowFile) {
      throw new Error(`Refusing file:// request from remote origin: ${rawUrl}`);
    }
    const targetPath = fileURLToPath(u);
    const lst = lstatSync(targetPath);
    if (lst.isSymbolicLink() || !lst.isFile()) {
      throw new Error(`Refusing symlink or non-file URL target: ${rawUrl}`);
    }
    const realTarget = realpathSync(targetPath);
    const allowedRoots = [realpathSync(process.cwd()), realpathSync(os.tmpdir())];
    if (projectRoot) allowedRoots.push(projectRoot);
    const ok = allowedRoots.some(
      (r) => realTarget === r || realTarget.startsWith(`${r}${path.sep}`),
    );
    if (!ok) {
      throw new Error(`Refusing file:// URL outside workspace or temp dir: ${rawUrl}`);
    }
    return rawUrl;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") {
    throw new Error(`Refusing unsupported URL protocol '${u.protocol}'.`);
  }
  const host = u.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  const reqPort = getEffectivePort(u);
  if (host === "metadata.google.internal" || host === "metadata.goog") {
    throw new Error(`Refusing metadata host '${host}'.`);
  }
  if (isLoopbackIpOrHost(host)) {
    if (allowedLoopbackPort === null || reqPort !== allowedLoopbackPort) {
      throw new Error(`Refusing unauthorized loopback endpoint '${host}:${reqPort}'.`);
    }
    return rawUrl;
  }
  if (net.isIP(host)) {
    if (isDisallowedNonLoopbackIp(host)) {
      throw new Error(`Refusing private or link-local IP '${host}'.`);
    }
  } else {
    const recs = await dns.lookup(host, { all: true });
    if (!recs.length) {
      throw new Error(`Refusing host '${host}' with no DNS records.`);
    }
    for (const r of recs) {
      const c = classifyIp(r.address);
      if (c.isDisallowedNonLoopback) {
        throw new Error(`Refusing host '${host}' resolving to private or link-local IP.`);
      }
      if (c.isLoopback && (allowedLoopbackPort === null || reqPort !== allowedLoopbackPort)) {
        throw new Error(
          `Refusing host '${host}' resolving to unauthorized loopback port '${reqPort}'.`,
        );
      }
    }
  }
  return rawUrl;
}

async function validateWebUrl(rawUrl, projectRoot = null) {
  let u;
  try {
    u = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid URL: ${rawUrl}`);
  }
  if (u.protocol === "file:") {
    const targetPath = fileURLToPath(u);
    if (!/\.(html|htm)$/i.test(targetPath)) {
      throw new Error(`Refusing non-HTML file:// URL in web telemetry: ${rawUrl}`);
    }
    const lst = lstatSync(targetPath);
    if (lst.isSymbolicLink() || !lst.isFile()) {
      throw new Error(`Refusing symlink or non-file URL target: ${rawUrl}`);
    }
    const realTarget = realpathSync(targetPath);
    const allowedRoots = [realpathSync(process.cwd()), realpathSync(os.tmpdir())];
    if (projectRoot) allowedRoots.push(projectRoot);
    const ok = allowedRoots.some(
      (r) => realTarget === r || realTarget.startsWith(`${r}${path.sep}`),
    );
    if (!ok) {
      throw new Error(`Refusing file:// URL outside workspace or temp dir: ${rawUrl}`);
    }
    return rawUrl;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") {
    throw new Error(
      `Unsupported URL protocol '${u.protocol}'. Use http:, https:, or workspace file:// .html.`,
    );
  }
  const host = u.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (host === "metadata.google.internal" || host === "metadata.goog") {
    throw new Error(`Refusing metadata host '${host}'.`);
  }
  if (net.isIP(host)) {
    if (isDisallowedNonLoopbackIp(host)) {
      throw new Error(`Refusing private or link-local IP '${host}'.`);
    }
  } else if (host !== "localhost") {
    const recs = await dns.lookup(host, { all: true });
    if (recs.some((r) => isDisallowedNonLoopbackIp(r.address))) {
      throw new Error(`Refusing host '${host}' resolving to private or link-local IP.`);
    }
  }
  return rawUrl;
}

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function decodePngPixels(filePath) {
  const buffer = readFileSync(filePath);
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (buffer.length < 8 || sig.some((b, idx) => buffer[idx] !== b)) {
    throw new Error(`Not a valid PNG signature: ${filePath}`);
  }
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let palette = null;
  let trns = null;
  const idatChunks = [];
  while (offset + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString("ascii");
    const dataEnd = offset + 8 + length;
    if (dataEnd + 4 > buffer.length) {
      throw new Error(`Truncated PNG chunk '${type}' in ${filePath}.`);
    }
    const data = buffer.subarray(offset + 8, dataEnd);
    offset = dataEnd + 4;
    if (type === "IHDR") {
      if (data.length < 13) throw new Error(`Corrupt PNG IHDR chunk in ${filePath}.`);
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8] ?? 0;
      colorType = data[9] ?? 0;
      if ((data[12] ?? 0) !== 0) throw new Error("Interlaced PNGs are not supported.");
    } else if (type === "PLTE") palette = data;
    else if (type === "tRNS") trns = data;
    else if (type === "IDAT") idatChunks.push(data);
    else if (type === "IEND") break;
  }
  if (width <= 0 || height <= 0 || width > 8192 || height > 8192 || width * height > 16_777_216) {
    throw new Error(`Invalid or oversized PNG dimensions (${width}x${height}).`);
  }
  if (bitDepth !== 8) throw new Error(`Unsupported PNG bit depth ${bitDepth}; expected 8-bit.`);
  const bpp = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  if (!bpp) throw new Error(`Unsupported PNG color type ${colorType}.`);
  if (colorType === 3 && !palette) throw new Error("Indexed PNG missing PLTE palette chunk.");

  const stride = width * bpp;
  const expectedLen = (stride + 1) * height;
  const raw = inflateSync(Buffer.concat(idatChunks), {
    maxOutputLength: Math.min(expectedLen + 1024, 70_000_000),
  });
  if (raw.length < expectedLen) {
    throw new Error(`Corrupt PNG IDAT payload (expected ${expectedLen} bytes, got ${raw.length}).`);
  }

  const pixels = new Uint8Array(width * height * 4);
  const prevRow = new Uint8Array(stride);
  const currRow = new Uint8Array(stride);

  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const start = y * (stride + 1) + 1;
    for (let i = 0; i < stride; i++) {
      const xVal = raw[start + i];
      const a = i >= bpp ? currRow[i - bpp] : 0;
      const b = prevRow[i];
      const c = i >= bpp ? prevRow[i - bpp] : 0;
      let rec = xVal;
      if (filter === 1) rec = (xVal + a) & 0xff;
      else if (filter === 2) rec = (xVal + b) & 0xff;
      else if (filter === 3) rec = (xVal + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) rec = (xVal + paethPredictor(a, b, c)) & 0xff;
      else if (filter !== 0) throw new Error(`Unsupported PNG scanline filter type ${filter}.`);
      currRow[i] = rec;
    }
    for (let x = 0; x < width; x++) {
      const outOff = (y * width + x) * 4;
      const srcOff = x * bpp;
      if (colorType === 0) {
        const g = currRow[srcOff];
        pixels[outOff] = g;
        pixels[outOff + 1] = g;
        pixels[outOff + 2] = g;
        const isTransparentKey = trns && trns.length >= 2 && g === (trns.readUInt16BE(0) & 0xff);
        pixels[outOff + 3] = isTransparentKey ? 0 : 255;
      } else if (colorType === 4) {
        pixels[outOff] = currRow[srcOff];
        pixels[outOff + 1] = currRow[srcOff];
        pixels[outOff + 2] = currRow[srcOff];
        pixels[outOff + 3] = currRow[srcOff + 1];
      } else if (colorType === 3 && palette) {
        const pIdx = currRow[srcOff];
        const idx = pIdx * 3;
        if (idx + 2 < palette.length) {
          pixels[outOff] = palette[idx];
          pixels[outOff + 1] = palette[idx + 1];
          pixels[outOff + 2] = palette[idx + 2];
        }
        pixels[outOff + 3] = trns && pIdx < trns.length ? trns[pIdx] : 255;
      } else if (colorType === 2) {
        const r = currRow[srcOff];
        const g = currRow[srcOff + 1];
        const b = currRow[srcOff + 2];
        pixels[outOff] = r;
        pixels[outOff + 1] = g;
        pixels[outOff + 2] = b;
        const isTransparentKey =
          trns &&
          trns.length >= 6 &&
          r === (trns.readUInt16BE(0) & 0xff) &&
          g === (trns.readUInt16BE(2) & 0xff) &&
          b === (trns.readUInt16BE(4) & 0xff);
        pixels[outOff + 3] = isTransparentKey ? 0 : 255;
      } else {
        pixels[outOff] = currRow[srcOff];
        pixels[outOff + 1] = currRow[srcOff + 1];
        pixels[outOff + 2] = currRow[srcOff + 2];
        pixels[outOff + 3] = currRow[srcOff + 3];
      }
    }
    prevRow.set(currRow);
  }
  return { width, height, pixels };
}

async function decodeImagePixels(filePath, projectRoot = null) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".png") return decodePngPixels(filePath);
  const playwright = await loadPlaywright(projectRoot);
  if (!playwright) {
    throw new Error(
      `Cannot decode non-PNG image '${filePath}' without Playwright Chromium. Convert to 8-bit PNG or install playwright.`,
    );
  }
  const mime = ext === ".webp" ? "image/webp" : "image/jpeg";
  const uri = `data:${mime};base64,${readFileSync(filePath).toString("base64")}`;
  const browser = await playwright.chromium.launch();
  try {
    const page = await browser.newPage({ javaScriptEnabled: false });
    return await page.evaluate(async (dataUri) => {
      const img = new Image();
      img.src = dataUri;
      await img.decode();
      const scale = Math.min(1, 240 / Math.max(img.width, img.height));
      const w = Math.max(8, Math.round(img.width * scale));
      const h = Math.max(8, Math.round(img.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, w, h);
      const data = ctx.getImageData(0, 0, w, h).data;
      return {
        width: img.width,
        height: img.height,
        sampleWidth: w,
        sampleHeight: h,
        pixels: Array.from(data),
      };
    }, uri);
  } finally {
    await browser.close();
  }
}

function clusterOklabSamples(samples) {
  const clusters = [];
  const totalW = samples.reduce((s, p) => s + p.weight, 0) || 1;
  for (const s of samples) {
    let best = null;
    let bestD = Infinity;
    for (const c of clusters) {
      const d = Math.hypot(s.lab[0] - c.lab[0], s.lab[1] - c.lab[1], s.lab[2] - c.lab[2]);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    if (best && bestD < 0.11) {
      const wNew = best.w + s.weight;
      best.lab = [
        (best.lab[0] * best.w + s.lab[0] * s.weight) / wNew,
        (best.lab[1] * best.w + s.lab[1] * s.weight) / wNew,
        (best.lab[2] * best.w + s.lab[2] * s.weight) / wNew,
      ];
      best.w = wNew;
    } else if (clusters.length < 18) {
      clusters.push({ lab: [...s.lab], w: s.weight, x: s.x, y: s.y });
    } else if (best) {
      best.w += s.weight;
    }
  }
  return clusters
    .map((c) => ({
      lch: oklabToOklch(c.lab),
      lab: c.lab,
      areaRatio: c.w / totalW,
      x: c.x,
      y: c.y,
    }))
    .sort((a, b) => b.areaRatio - a.areaRatio);
}

function summarizeColorSamples(bgSamples, fgSamples = bgSamples) {
  const bgClusters = clusterOklabSamples(bgSamples);
  const fgClusters = fgSamples === bgSamples ? bgClusters : clusterOklabSamples(fgSamples);
  const allClusters = fgSamples === bgSamples ? bgClusters : [...bgClusters, ...fgClusters];

  const canvasItem = bgClusters[0] ?? { lch: { l: 0.96, c: 0.01, h: 90 }, x: 0.1, y: 0.1 };
  const isLightCanvas = canvasItem.lch.l >= 0.55;

  const inkPool = fgClusters.length > 0 ? fgClusters : bgClusters;
  const inkCandidates = [...inkPool].sort((a, b) =>
    isLightCanvas ? a.lch.l - b.lch.l : b.lch.l - a.lch.l,
  );
  let inkOklch = inkCandidates[0]?.lch ?? {
    l: isLightCanvas ? 0.2 : 0.94,
    c: 0.015,
    h: canvasItem.lch.h,
  };
  const inkAnchor = inkCandidates[0]
    ? { x: inkCandidates[0].x, y: inkCandidates[0].y }
    : { x: 0.5, y: 0.5 };
  if (Math.abs(inkOklch.l - canvasItem.lch.l) < 0.4) {
    inkOklch = {
      l: isLightCanvas ? 0.2 : 0.94,
      c: 0.015,
      h: canvasItem.lch.h,
    };
  }

  const surfaceItem = bgClusters.find(
    (x) =>
      x !== canvasItem &&
      x.lch.c < 0.09 &&
      Math.abs(x.lch.l - canvasItem.lch.l) >= 0.03 &&
      (isLightCanvas ? x.lch.l >= 0.72 : x.lch.l <= 0.36),
  ) ?? {
    lch: {
      l: isLightCanvas
        ? Math.max(0.84, canvasItem.lch.l - 0.05)
        : Math.min(0.32, canvasItem.lch.l + 0.06),
      c: canvasItem.lch.c,
      h: canvasItem.lch.h,
    },
    x: 0.25,
    y: 0.25,
  };

  const canvasRole = buildRole(0.6, canvasItem.lch, { x: canvasItem.x, y: canvasItem.y });
  const surfaceRole = buildRole(0.2, surfaceItem.lch, { x: surfaceItem.x, y: surfaceItem.y });
  inkOklch = solveInkContrastForBoth(
    inkOklch,
    canvasRole.linearRgb,
    surfaceRole.linearRgb,
    !isLightCanvas,
  );

  const byChroma = allClusters
    .filter((x) => x !== canvasItem && x !== surfaceItem)
    .sort((a, b) => b.lch.c - a.lch.c);
  const accentItem = byChroma[0] ?? { lch: { l: 0.62, c: 0.16, h: 28 }, x: 0.7, y: 0.4 };
  const highlightItem = byChroma[1] ?? {
    lch: {
      l: accentItem.lch.l,
      c: Math.max(0.05, accentItem.lch.c * 0.6),
      h: (accentItem.lch.h + 140) % 360,
    },
    x: 0.8,
    y: 0.6,
  };

  const roles = {
    canvas: canvasRole,
    surface: surfaceRole,
    ink: buildRole(0.1, inkOklch, inkAnchor),
    primaryAccent: buildRole(0.07, accentItem.lch, { x: accentItem.x, y: accentItem.y }),
    secondaryHighlight: buildRole(0.03, highlightItem.lch, {
      x: highlightItem.x,
      y: highlightItem.y,
    }),
  };

  const allSamples = fgSamples === bgSamples ? bgSamples : [...bgSamples, ...fgSamples];
  const chromas = allSamples.map((s) => s.lch.c).sort((a, b) => a - b);
  return {
    polarity: isLightCanvas ? "light" : "dark",
    medianChroma: round(chromas[Math.floor(chromas.length * 0.5)] ?? 0, 4),
    p90Chroma: round(chromas[Math.floor(chromas.length * 0.9)] ?? 0, 4),
    roles,
    contrastAudit: buildContrastAudit(roles),
  };
}

async function analyzeImageFile(filePath, projectRoot = null) {
  const decoded = await decodeImagePixels(filePath, projectRoot);
  const sw = decoded.sampleWidth ?? decoded.width;
  const sh = decoded.sampleHeight ?? decoded.height;
  const px = decoded.pixels;
  const stepX = Math.max(1, Math.floor(sw / 48));
  const stepY = Math.max(1, Math.floor(sh / 48));

  const samples = [];
  let borderSum = 0;
  let borderCount = 0;
  for (let y = 0; y < sh; y += stepY) {
    for (let x = 0; x < sw; x += stepX) {
      const off = (y * sw + x) * 4;
      const alpha = px[off + 3] ?? 255;
      if (alpha < 128) continue;
      const lin = [
        srgbToLin(px[off] / 255),
        srgbToLin(px[off + 1] / 255),
        srgbToLin(px[off + 2] / 255),
      ];
      const lab = linToOklab(lin);
      const lch = oklabToOklch(lab);
      samples.push({ lab, lch, lin, weight: 1, x: x / sw, y: y / sh });
      if (x / sw < 0.08 || x / sw > 0.92 || y / sh < 0.08 || y / sh > 0.92) {
        borderSum += lch.l;
        borderCount++;
      }
    }
  }
  if (samples.length === 0) {
    throw new Error(`Image '${filePath}' has no opaque pixels (alpha >= 128).`);
  }

  const colorStats = summarizeColorSamples(samples);
  const borderMeanL = borderCount ? borderSum / borderCount : 0.5;
  const matchingBorder = samples.filter((s) => Math.abs(s.lch.l - borderMeanL) < 0.08).length;

  return {
    kind: "image",
    source: path.resolve(filePath),
    dimensions: {
      width: decoded.width,
      height: decoded.height,
      aspectRatio: round(decoded.width / decoded.height, 3),
    },
    negativeSpaceRatio: round(matchingBorder / (samples.length || 1), 3),
    ...colorStats,
  };
}

async function analyzeWebPage(rawUrl, projectRoot = null) {
  const url = await validateWebUrl(rawUrl, projectRoot);
  const playwright = await loadPlaywright(projectRoot);
  if (!playwright) {
    throw new Error(
      "Playwright is not installed in this environment. Install playwright + Chromium to run live web reference telemetry, or supply a screenshot via 'image'.",
    );
  }
  const browser = await playwright.chromium.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    let allowedLoopbackPort = getLoopbackPort(url);
    const allowFile = url.startsWith("file:");
    let curUrl = url;

    for (let hop = 0; hop <= 5; hop++) {
      let blockedNavError = null;
      let pendingRedirectUrl = null;
      await context.unrouteAll({ behavior: "ignoreErrors" }).catch(() => {});
      await context.route("**/*", async (route) => {
        const reqUrl = route.request().url();
        try {
          await validateBrowserRequestUrl(reqUrl, { allowedLoopbackPort, allowFile, projectRoot });
          if (!reqUrl.startsWith("http://") && !reqUrl.startsWith("https://")) {
            await route.continue();
            return;
          }
          const isMainNav =
            route.request().isNavigationRequest() && route.request().frame() === page.mainFrame();
          let subUrl = reqUrl;
          let resp = await route.fetch({ maxRedirects: 0, timeout: 15000 });
          if (isMainNav && resp.status() >= 300 && resp.status() < 400 && resp.headers().location) {
            const nextUrl = new URL(resp.headers().location, reqUrl).toString();
            await validateBrowserRequestUrl(nextUrl, { allowedLoopbackPort, allowFile: false });
            pendingRedirectUrl = nextUrl;
            await route.abort("aborted").catch(() => {});
            return;
          }
          for (
            let subHops = 0;
            subHops < 5 && resp.status() >= 300 && resp.status() < 400;
            subHops++
          ) {
            const loc = resp.headers().location;
            if (!loc) break;
            const nextSub = new URL(loc, subUrl).toString();
            await validateBrowserRequestUrl(nextSub, { allowedLoopbackPort, allowFile: false });
            subUrl = nextSub;
            resp = await route.fetch({ url: subUrl, maxRedirects: 0, timeout: 15000 });
          }
          if (resp.status() >= 300 && resp.status() < 400 && resp.headers().location) {
            throw new Error(`Too many HTTP redirects (>5) blocked from ${reqUrl}.`);
          }
          await route.fulfill({ response: resp });
        } catch (err) {
          if (route.request().isNavigationRequest() && !blockedNavError) {
            blockedNavError = err instanceof Error ? err : new Error(String(err));
          }
          await route.abort("blockedbyclient").catch(() => {});
        }
      });

      await page.goto(curUrl, { waitUntil: "networkidle", timeout: 25000 }).catch((err) => {
        if (!blockedNavError && !pendingRedirectUrl && !/Timeout/i.test(String(err))) {
          throw err;
        }
      });
      if (blockedNavError) {
        throw blockedNavError;
      }
      if (!pendingRedirectUrl) {
        break;
      }
      if (hop === 5) {
        throw new Error(`Too many main-frame HTTP redirects (>5) starting from ${url}.`);
      }
      if (getLoopbackPort(pendingRedirectUrl) === null) {
        allowedLoopbackPort = null;
      }
      curUrl = pendingRedirectUrl;
    }

    const antiBot = await page.evaluate(() => {
      const title = document.title || "";
      const text = (document.body?.textContent || "").slice(0, 500);
      const hasCaptcha = Boolean(
        document.querySelector(".cf-turnstile, .g-recaptcha, .h-captcha, [data-sitekey]"),
      );
      const blockedPhrase =
        /just a moment|verify you are human|attention required|access denied/i.test(
          `${title} ${text}`,
        );
      return hasCaptcha || blockedPhrase;
    });
    if (antiBot) {
      throw new Error(
        `Anti-bot or CAPTCHA gate detected at ${url}. Stop immediately and ask the user for a local screenshot or saved HTML/CSS snippet.`,
      );
    }

    const domData = await page.evaluate(() => {
      const probeCanvas = document.createElement("canvas");
      probeCanvas.width = 1;
      probeCanvas.height = 1;
      const probeCtx = probeCanvas.getContext("2d", { willReadFrequently: true });
      const parseCssColor = (str) => {
        if (!str || str === "transparent") return null;
        const m =
          /^rgba?\(\s*([0-9.]+)[,\s]+([0-9.]+)[,\s]+([0-9.]+)(?:[,/\s]+([0-9.]+%?))?\s*\)$/i.exec(
            str,
          );
        if (m) {
          let alpha = 1;
          if (m[4] !== undefined) {
            alpha = m[4].endsWith("%") ? Number.parseFloat(m[4]) / 100 : Number(m[4]);
          }
          return alpha < 0.05 ? null : [Number(m[1]), Number(m[2]), Number(m[3]), alpha];
        }
        if (!probeCtx) return null;
        probeCtx.clearRect(0, 0, 1, 1);
        probeCtx.fillStyle = "rgba(0,0,0,0)";
        probeCtx.fillStyle = str;
        probeCtx.fillRect(0, 0, 1, 1);
        const px = probeCtx.getImageData(0, 0, 1, 1).data;
        if (px[3] < 13) return null;
        return [px[0], px[1], px[2], px[3] / 255];
      };
      const compositeOver = (fgRgba, bgRgb) => {
        const a = Math.max(0, Math.min(1, fgRgba[3]));
        return [
          Math.round(fgRgba[0] * a + bgRgb[0] * (1 - a)),
          Math.round(fgRgba[1] * a + bgRgb[1] * (1 - a)),
          Math.round(fgRgba[2] * a + bgRgb[2] * (1 - a)),
        ];
      };
      const resolveBackdropRgb = (el) => {
        let backdrop = [255, 255, 255];
        const chain = [];
        let p = el.parentElement;
        while (p) {
          chain.unshift(p);
          p = p.parentElement;
        }
        for (const anc of chain) {
          const abg = parseCssColor(getComputedStyle(anc).backgroundColor);
          if (abg) backdrop = compositeOver(abg, backdrop);
        }
        return backdrop;
      };

      const bgSamples = [];
      const fgSamples = [];
      const fontFamilies = new Set();
      const fontSizes = [];
      const fontWeights = new Set();
      const lineHeights = [];
      const letterSpacings = [];
      const radii = new Set();
      const gaps = new Set();
      let gridCount = 0;
      let flexCount = 0;
      let shadowCount = 0;
      let borderCount = 0;

      const htmlBg = parseCssColor(getComputedStyle(document.documentElement).backgroundColor);
      const bodyBg = document.body
        ? parseCssColor(getComputedStyle(document.body).backgroundColor)
        : null;
      if (!htmlBg && !bodyBg) {
        bgSamples.push({ rgb: [255, 255, 255], weight: 1440 * 900 });
      }

      const els = [
        document.documentElement,
        document.body,
        ...document.querySelectorAll("body *"),
      ].slice(0, 600);
      for (const el of els) {
        if (!el) continue;
        const cs = getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        const area = Math.max(1, rect.width * rect.height);
        const backdropRgb = resolveBackdropRgb(el);
        const bgRgba = parseCssColor(cs.backgroundColor);
        const effectiveBgRgb = bgRgba ? compositeOver(bgRgba, backdropRgb) : backdropRgb;
        if (bgRgba && area > 0) {
          bgSamples.push({ rgb: effectiveBgRgb, weight: Math.min(area, 1440 * 900) });
        }

        const hasDirectText = Array.from(el.childNodes).some(
          (n) => n.nodeType === 3 && n.textContent && n.textContent.trim().length > 0,
        );
        const fgRgba = parseCssColor(cs.color);
        if (fgRgba && hasDirectText && rect.width > 0 && rect.height > 0) {
          fgSamples.push({
            rgb: compositeOver(fgRgba, effectiveBgRgb),
            weight: Math.min(area, 20000),
          });
        }

        if (cs.fontFamily) fontFamilies.add(cs.fontFamily);
        const fs = Number.parseFloat(cs.fontSize);
        if (Number.isFinite(fs) && fs > 0) fontSizes.push(Math.round(fs * 10) / 10);
        if (cs.fontWeight) fontWeights.add(cs.fontWeight);
        const lh = Number.parseFloat(cs.lineHeight);
        if (Number.isFinite(lh) && fs > 0) lineHeights.push(Math.round((lh / fs) * 100) / 100);
        const ls = Number.parseFloat(cs.letterSpacing);
        if (Number.isFinite(ls) && ls !== 0) letterSpacings.push(Math.round(ls * 100) / 100);

        if (cs.display.includes("grid")) gridCount++;
        if (cs.display.includes("flex")) flexCount++;
        if (cs.gap && cs.gap !== "normal" && cs.gap !== "0px") gaps.add(cs.gap);
        if (cs.borderRadius && cs.borderRadius !== "0px") radii.add(cs.borderRadius);
        if (cs.boxShadow && cs.boxShadow !== "none") shadowCount++;
        if (Number.parseFloat(cs.borderTopWidth) > 0) borderCount++;
      }

      let rootCssVarCount = 0;
      for (const sheet of document.styleSheets) {
        try {
          for (const rule of sheet.cssRules) {
            if (rule.selectorText === ":root" && rule.style) {
              for (const prop of rule.style) if (prop.startsWith("--")) rootCssVarCount++;
            }
          }
        } catch {}
      }

      const uniqueSizes = [...new Set(fontSizes)].sort((a, b) => a - b);
      const ratios = [];
      for (let i = 1; i < uniqueSizes.length; i++) {
        if (uniqueSizes[i - 1] > 0) ratios.push(uniqueSizes[i] / uniqueSizes[i - 1]);
      }
      const medianRatio = ratios.length
        ? ratios.sort((a, b) => a - b)[Math.floor(ratios.length / 2)]
        : 1.25;

      return {
        bgSamples,
        fgSamples,
        typography: {
          fontFamilies: [...fontFamilies].slice(0, 6),
          fontSizesPx: uniqueSizes.slice(0, 12),
          modularRatioEstimate: Math.round(medianRatio * 1000) / 1000,
          fontWeights: [...fontWeights].slice(0, 8),
          medianBodyLineHeight: lineHeights.length
            ? lineHeights.sort((a, b) => a - b)[Math.floor(lineHeights.length / 2)]
            : 1.5,
          letterSpacingsPx: [...new Set(letterSpacings)].slice(0, 6),
        },
        layout: {
          gridContainers: gridCount,
          flexContainers: flexCount,
          commonGaps: [...gaps].slice(0, 8),
          commonRadii: [...radii].slice(0, 8),
          elevationBias: shadowCount > borderCount ? "shadow-layered" : "border-and-tonal",
          shadowedElements: shadowCount,
          borderedElements: borderCount,
          rootCssVarCount,
        },
      };
    });

    const toSampleList = (rawList) =>
      rawList.map((item, idx, arr) => {
        const lin = item.rgb.map((v) => srgbToLin(v / 255));
        const lab = linToOklab(lin);
        return {
          lab,
          lch: oklabToOklch(lab),
          lin,
          weight: item.weight,
          x: round((idx % 10) / 10, 2),
          y: round(idx / (arr.length || 1), 2),
        };
      });
    const colorStats = summarizeColorSamples(
      toSampleList(domData.bgSamples),
      toSampleList(domData.fgSamples),
    );

    return {
      kind: "web",
      source: url,
      viewport: { width: 1440, height: 900 },
      typography: domData.typography,
      layout: domData.layout,
      ...colorStats,
    };
  } finally {
    await browser.close();
  }
}

function makeScale(baseOklch, maxC, curveParams = { chromaPeakL: 0.58, hueShiftDeg: 4.0 }) {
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
  for (const [stop, L] of stops) {
    const f = Math.max(0.18, 1 - Math.abs(L - curveParams.chromaPeakL) * 1.45);
    const h = (((baseOklch.h + (L - 0.55) * curveParams.hueShiftDeg) % 360) + 360) % 360;
    scale[stop] = `oklch(${L} ${round(maxC * f, 4)} ${round(h, 1)})`;
  }
  return scale;
}

function solveInkContrastForBoth(inkOklch, canvasLin, surfaceLin, wantLightInk) {
  let l = inkOklch.l;
  for (let i = 0; i < 45; i++) {
    const { linearRgb } = oklchToLinear({ l, c: inkOklch.c, h: inkOklch.h });
    const cOk = apcaLc(linearRgb, canvasLin) >= 75 && wcagRatio(linearRgb, canvasLin) >= 4.5;
    const sOk = apcaLc(linearRgb, surfaceLin) >= 75 && wcagRatio(linearRgb, surfaceLin) >= 4.5;
    if (cOk && sOk) break;
    const nextL = wantLightInk ? Math.min(0.98, l + 0.02) : Math.max(0.06, l - 0.02);
    if (Math.abs(nextL - l) < 1e-6) break;
    l = nextL;
  }
  return { ...inkOklch, l: round(l, 3) };
}

function flipRoleLightness(roles) {
  const flipL = (l) => round(clamp(1.06 - l, 0.08, 0.97), 3);
  const canvas = buildRole(
    roles.canvas.weight,
    { ...roles.canvas.oklch, l: flipL(roles.canvas.oklch.l) },
    roles.canvas.anchor,
  );
  const surface = buildRole(
    roles.surface.weight,
    { ...roles.surface.oklch, l: flipL(roles.surface.oklch.l) },
    roles.surface.anchor,
  );
  const wantLightInk = canvas.oklch.l < 0.55;
  const rawInk = { ...roles.ink.oklch, l: flipL(roles.ink.oklch.l) };
  const solvedInk = solveInkContrastForBoth(
    rawInk,
    canvas.linearRgb,
    surface.linearRgb,
    wantLightInk,
  );
  return {
    canvas,
    surface,
    ink: buildRole(roles.ink.weight, solvedInk, roles.ink.anchor),
    primaryAccent: buildRole(
      roles.primaryAccent.weight,
      roles.primaryAccent.oklch,
      roles.primaryAccent.anchor,
    ),
    secondaryHighlight: buildRole(
      roles.secondaryHighlight.weight,
      roles.secondaryHighlight.oklch,
      roles.secondaryHighlight.anchor,
    ),
  };
}

function seedWorkspace(flags) {
  if (!flags.telemetry || !flags.workspace) {
    process.stderr.write(
      "Usage error: seed-workspace requires --telemetry <telemetry.json> and --workspace <dir>.\n",
    );
    process.exit(2);
  }
  const tPath = path.resolve(flags.telemetry);
  if (!existsSync(tPath)) {
    process.stderr.write(`Telemetry file not found: ${tPath}\n`);
    process.exit(1);
  }
  const telemetry = JSON.parse(readFileSync(tPath, "utf8"));
  const primaryIdx = Number.parseInt(flags["primary-index"] ?? "0", 10);
  const ref = telemetry.references?.[primaryIdx];
  if (!ref?.roles) {
    process.stderr.write(`Reference index ${primaryIdx} missing roles in ${tPath}.\n`);
    process.exit(1);
  }

  const hueShift = Number(flags["hue-shift"] ?? "0");
  if (!Number.isFinite(hueShift)) {
    process.stderr.write("Usage error: --hue-shift must be a numeric degree offset.\n");
    process.exit(2);
  }
  const flip = Boolean(flags["flip-polarity"]);
  const polarity = flags.polarity === "dual" ? "dual" : "single";

  const rot = (o) => ({ ...o, h: (((o.h + hueShift) % 360) + 360) % 360 });
  let roles = {
    canvas: buildRole(ref.roles.canvas.weight, ref.roles.canvas.oklch, ref.roles.canvas.anchor),
    surface: buildRole(ref.roles.surface.weight, ref.roles.surface.oklch, ref.roles.surface.anchor),
    ink: buildRole(ref.roles.ink.weight, ref.roles.ink.oklch, ref.roles.ink.anchor),
    primaryAccent: buildRole(
      ref.roles.primaryAccent.weight,
      rot(ref.roles.primaryAccent.oklch),
      ref.roles.primaryAccent.anchor,
    ),
    secondaryHighlight: buildRole(
      ref.roles.secondaryHighlight.weight,
      rot(ref.roles.secondaryHighlight.oklch),
      ref.roles.secondaryHighlight.anchor,
    ),
  };
  if (flip) roles = flipRoleLightness(roles);

  const curveParams = { chromaPeakL: round(roles.primaryAccent.oklch.l, 2), hueShiftDeg: 4.0 };
  const palette = {
    version: "1.0",
    polarity,
    moodboardRef: "./moodboard.png",
    roles,
    tonalScales: {
      curveParams,
      primaryAccent: makeScale(
        roles.primaryAccent.oklch,
        Math.max(0.08, roles.primaryAccent.oklch.c),
        curveParams,
      ),
      neutral: makeScale(
        roles.canvas.oklch,
        Math.min(0.025, Math.max(0.008, roles.canvas.oklch.c)),
        curveParams,
      ),
    },
    contrastAudit: buildContrastAudit(roles),
  };
  if (polarity === "dual") palette.alternateRoles = flipRoleLightness(roles);

  const wsDir = path.resolve(flags.workspace);
  const refsDir = path.join(wsDir, "_references");
  mkdirSync(refsDir, { recursive: true });
  const outPalette = path.join(wsDir, "palette.json");
  writeFileSync(outPalette, `${JSON.stringify(palette, null, 2)}\n`);

  process.stdout.write(
    `${JSON.stringify({
      ok: true,
      workspace: wsDir,
      palettePath: outPalette,
      referencesDir: refsDir,
      primarySource: ref.source,
      polarity,
      hueShiftDeg: hueShift,
      flippedPolarity: flip,
    })}\n`,
  );
}

function parseArgs(argv) {
  if (argv.includes("--help") || argv.includes("-h")) {
    process.stdout.write(HELP_TEXT);
    process.exit(0);
  }
  const cmd = argv[0];
  if (!cmd || cmd.startsWith("-")) {
    process.stderr.write(
      "Usage error: subcommand (image|web|seed-workspace) is required. Run with --help.\n",
    );
    process.exit(2);
  }
  const flags = {};
  for (let i = 1; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) {
      process.stderr.write(`Unknown argument '${arg}'. Run with --help.\n`);
      process.exit(2);
    }
    if (arg === "--flip-polarity") {
      flags["flip-polarity"] = true;
      continue;
    }
    const val = argv[++i];
    if (!val || val.startsWith("--")) {
      process.stderr.write(`Flag '${arg}' requires a value.\n`);
      process.exit(2);
    }
    flags[arg.slice(2)] = val;
  }
  return { cmd, flags };
}

async function main() {
  const { cmd, flags } = parseArgs(process.argv.slice(2));
  const allowed = {
    image: new Set(["input", "out", "project"]),
    web: new Set(["url", "out", "project"]),
    "seed-workspace": new Set([
      "telemetry",
      "workspace",
      "primary-index",
      "hue-shift",
      "flip-polarity",
      "polarity",
    ]),
  }[cmd];
  if (!allowed) {
    process.stderr.write(`Unknown subcommand '${cmd}'. Run with --help.\n`);
    process.exit(2);
  }
  for (const k of Object.keys(flags)) {
    if (!allowed.has(k)) {
      process.stderr.write(`Unknown flag '--${k}' for '${cmd}'. Run with --help.\n`);
      process.exit(2);
    }
  }

  if (cmd === "seed-workspace") {
    seedWorkspace(flags);
    return;
  }

  if (cmd === "image") {
    if (!flags.input) {
      process.stderr.write("Usage error: image requires --input <img1>[,<img2>...].\n");
      process.exit(2);
    }
    const inputs = flags.input
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    for (const p of inputs) {
      if (!existsSync(path.resolve(p))) {
        process.stderr.write(`Reference image not found: ${path.resolve(p)}\n`);
        process.exit(1);
      }
    }
    const refs = [];
    try {
      const projectRoot =
        resolveExplicitProjectRoot(flags.project) ?? inferProjectRootFromPath(flags.out);
      for (const p of inputs) {
        refs.push(await analyzeImageFile(path.resolve(p), projectRoot));
      }
    } catch (err) {
      process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
      process.exit(1);
    }
    const pols = [...new Set(refs.map((r) => r.polarity))];
    const chromas = refs.map((r) => r.p90Chroma);
    const spaces = refs.map((r) => r.negativeSpaceRatio);
    const telemetry = {
      ok: true,
      mode: refs.length > 1 ? "multi-reference" : "single-reference",
      references: refs,
      sharedInvariants: {
        polarityConsensus: pols.length === 1 ? pols[0] : "mixed",
        chromaP90Range: [Math.min(...chromas), Math.max(...chromas)],
        negativeSpaceRange: [Math.min(...spaces), Math.max(...spaces)],
      },
    };
    if (flags.out) {
      const outPath = path.resolve(flags.out);
      mkdirSync(path.dirname(outPath), { recursive: true });
      writeFileSync(outPath, `${JSON.stringify(telemetry, null, 2)}\n`);
      process.stdout.write(
        `${JSON.stringify({ ok: true, out: outPath, count: refs.length, sharedInvariants: telemetry.sharedInvariants })}\n`,
      );
      return;
    }
    process.stdout.write(
      `${JSON.stringify({ ok: true, count: refs.length, sharedInvariants: telemetry.sharedInvariants, primaryHexes: refs[0].roles })}\n`,
    );
    return;
  }

  if (cmd === "web") {
    if (!flags.url) {
      process.stderr.write("Usage error: web requires --url <local-or-public-url>.\n");
      process.exit(2);
    }
    let ref;
    try {
      const projectRoot =
        resolveExplicitProjectRoot(flags.project) ?? inferProjectRootFromPath(flags.out);
      ref = await analyzeWebPage(flags.url, projectRoot);
    } catch (err) {
      process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
      process.exit(1);
    }
    const telemetry = { ok: true, mode: "web-reference", references: [ref] };
    if (flags.out) {
      const outPath = path.resolve(flags.out);
      mkdirSync(path.dirname(outPath), { recursive: true });
      writeFileSync(outPath, `${JSON.stringify(telemetry, null, 2)}\n`);
      process.stdout.write(
        `${JSON.stringify({ ok: true, out: outPath, url: flags.url, polarity: ref.polarity, typography: ref.typography, layout: ref.layout })}\n`,
      );
      return;
    }
    process.stdout.write(
      `${JSON.stringify({ ok: true, url: flags.url, polarity: ref.polarity, typography: ref.typography, layout: ref.layout })}\n`,
    );
  }
}

main().catch((err) => {
  process.stderr.write(
    `distill-reference failed: ${err instanceof Error ? err.message : String(err)}\n`,
  );
  process.exit(1);
});
