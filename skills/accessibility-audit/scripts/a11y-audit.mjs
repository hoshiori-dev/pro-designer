#!/usr/bin/env node
import dns from "node:dns/promises";
import { existsSync, lstatSync, readFileSync, realpathSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HELP_TEXT = `Usage:
  node a11y-audit.mjs palette --palette <palette.json> [--medium web|poster|motion|3d]
  node a11y-audit.mjs motion --flashes-per-sec <num> --luma-delta <num> [--caption-chars <num> --caption-sec <num>]
  node a11y-audit.mjs dom --url <local-url> [--medium web|poster|motion|3d] [--project <dir>]

Objective perceptual and accessibility audit across web, poster, motion, and 3d media:
APCA/WCAG matrices, CVD color-confusion simulation, photosensitive flash checks, and live DOM audits.

Example:
  node a11y-audit.mjs palette --palette .pro-designer/workspace/palette.json --medium web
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

function oklchToLin(l, c, h) {
  const rad = (h * Math.PI) / 180;
  const raw = oklabToLin(l, c * Math.cos(rad), c * Math.sin(rad));
  return raw.map((v) => Math.max(0, Math.min(1, v)));
}

function srgbToLin(c) {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function linToSrgb(c) {
  const v = Math.max(0, Math.min(1, c));
  return v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
}

function quantizeLinSrgb(lin) {
  const bytes = lin.map((v) => Math.round(linToSrgb(v) * 255));
  const hex = `#${bytes.map((b) => b.toString(16).padStart(2, "0").toUpperCase()).join("")}`;
  return {
    hex,
    lin: bytes.map((b) => srgbToLin(b / 255)),
  };
}

function solveNumericLOptions(fgRole, bgRole, fgName, bgName, requiredBody) {
  const targetApca = requiredBody ? 60 : 45;
  const targetWcag = requiredBody ? 4.5 : 3.0;
  const baseLch =
    fgRole.oklch &&
    Number.isFinite(fgRole.oklch.l) &&
    Number.isFinite(fgRole.oklch.c) &&
    Number.isFinite(fgRole.oklch.h)
      ? fgRole.oklch
      : oklabToOklch(linToOklab(fgRole.linearRgb));
  const bgL =
    bgRole.oklch && Number.isFinite(bgRole.oklch.l)
      ? bgRole.oklch.l
      : linToOklab(bgRole.linearRgb)[0];
  const evalL = (l) => {
    const q = quantizeLinSrgb(oklchToLin(l, baseLch.c, baseLch.h));
    const lc = round(apcaLc(q.lin, bgRole.linearRgb), 1);
    const wcag = round(wcagRatio(q.lin, bgRole.linearRgb), 2);
    return {
      l: round(l, 3),
      hex: q.hex,
      lc,
      wcag,
      pass: lc >= targetApca && wcag >= targetWcag,
    };
  };

  const options = [];
  if (evalL(0.01).pass) {
    let lo = 0.01;
    let hi = Math.min(baseLch.l, bgL);
    if (!evalL(hi).pass) {
      for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) * 0.5;
        if (evalL(mid).pass) lo = mid;
        else hi = mid;
      }
      let lQ = Math.max(0, Math.floor(lo * 1000) / 1000);
      let q = evalL(lQ);
      while (!q.pass && lQ > 0.001) {
        lQ = round(lQ - 0.001, 3);
        q = evalL(lQ);
      }
      if (q.pass) {
        options.push(
          `Set ${fgName} OKLCH lightness to L <= ${q.l} (${q.hex}; achieves APCA Lc ${q.lc}, WCAG ${q.wcag}:1 on ${bgName}).`,
        );
      }
    }
  }
  if (evalL(0.99).pass) {
    let lo = Math.max(baseLch.l, bgL);
    let hi = 0.99;
    if (!evalL(lo).pass) {
      for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) * 0.5;
        if (evalL(mid).pass) hi = mid;
        else lo = mid;
      }
      let lQ = Math.min(1, Math.ceil(hi * 1000) / 1000);
      let q = evalL(lQ);
      while (!q.pass && lQ < 0.999) {
        lQ = round(lQ + 0.001, 3);
        q = evalL(lQ);
      }
      if (q.pass) {
        options.push(
          `Set ${fgName} OKLCH lightness to L >= ${q.l} (${q.hex}; achieves APCA Lc ${q.lc}, WCAG ${q.wcag}:1 on ${bgName}).`,
        );
      }
    }
  }
  if (options.length === 0) {
    options.push(
      `Adjust ${fgName} lightness or ${bgName} lightness apart to achieve APCA Lc >= ${targetApca} and WCAG >= ${targetWcag}:1.`,
    );
  } else {
    options.push(`Or adjust ${bgName} lightness away from ${fgName}.`);
  }
  if (requiredBody) {
    options.push("Restrict pairing to large display text (>=24px) if APCA Lc >= 45.");
  }
  return options;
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

function auditRoleGroup(roles, groupPrefix = "") {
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
    if (!Array.isArray(fg?.linearRgb) || !Array.isArray(bg?.linearRgb)) continue;
    const lc = round(apcaLc(fg.linearRgb, bg.linearRgb), 1);
    const wcag = round(wcagRatio(fg.linearRgb, bg.linearRgb), 2);
    const passBody = lc >= 60 && wcag >= 4.5;
    const passLarge = lc >= 45 && wcag >= 3.0;
    const needsFix = (requiredBody && !passBody) || (!requiredBody && !passLarge);
    const labelFg = groupPrefix ? `${groupPrefix}.${fgName}` : fgName;
    const labelBg = groupPrefix ? `${groupPrefix}.${bgName}` : bgName;
    contrastResults.push({
      pair: `${labelFg} on ${labelBg}`,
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
      fixOptions: needsFix ? solveNumericLOptions(fg, bg, labelFg, labelBg, requiredBody) : [],
    });
  }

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
          const labelA = groupPrefix ? `${groupPrefix}.${a}` : a;
          const labelB = groupPrefix ? `${groupPrefix}.${b}` : b;
          cvdConfusions.push({
            pair: `${labelA} vs ${labelB}`,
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
  return { contrastResults, cvdConfusions };
}

function isValidLinearRgb(val) {
  return (
    Array.isArray(val) &&
    val.length === 3 &&
    val.every((c) => typeof c === "number" && Number.isFinite(c))
  );
}

function validateRequiredRoles(roles, groupLabel) {
  const missing = [];
  for (const req of ["canvas", "surface", "ink"]) {
    if (!isValidLinearRgb(roles?.[req]?.linearRgb)) {
      missing.push(`${groupLabel}.${req}.linearRgb`);
    }
  }
  return missing;
}

function runPaletteAudit(flags) {
  const palettePath = flags.palette;
  const medium = flags.medium ?? "web";
  if (!["web", "poster", "motion", "3d"].includes(medium)) {
    process.stderr.write(`Invalid --medium '${medium}'. Expected web, poster, motion, or 3d.\n`);
    process.exit(2);
  }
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
  const missingRoles = validateRequiredRoles(palette.roles, "roles");
  if (palette.polarity === "dual") {
    missingRoles.push(...validateRequiredRoles(palette.alternateRoles, "alternateRoles"));
  }
  if (missingRoles.length > 0) {
    const errMsg = `Palette missing required linearRgb role definitions: ${missingRoles.join(", ")}.`;
    process.stderr.write(`${errMsg}\n`);
    process.stdout.write(
      `${JSON.stringify({
        ok: false,
        medium,
        error: errMsg,
        contrastResults: [],
        cvdConfusionCount: 0,
        cvdConfusions: [],
      })}\n`,
    );
    process.exit(1);
  }

  const primary = auditRoleGroup(palette.roles);
  const contrastResults = [...primary.contrastResults];
  const cvdConfusions = [...primary.cvdConfusions];
  if (palette.alternateRoles && typeof palette.alternateRoles === "object") {
    const alt = auditRoleGroup(palette.alternateRoles, "alternate");
    contrastResults.push(...alt.contrastResults);
    cvdConfusions.push(...alt.cvdConfusions);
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

async function validateAuditUrl(rawUrl, projectRoot = null) {
  let u;
  try {
    u = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid URL: ${rawUrl}`);
  }
  if (u.protocol === "file:") {
    const targetPath = fileURLToPath(u);
    if (!/\.(html|htm)$/i.test(targetPath)) {
      throw new Error(`Refusing non-HTML file:// URL in DOM audit: ${rawUrl}`);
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

async function runDomAudit(flags) {
  const url = flags.url;
  const medium = flags.medium ?? "web";
  if (!["web", "poster", "motion", "3d"].includes(medium)) {
    process.stderr.write(`Invalid --medium '${medium}'. Expected web, poster, motion, or 3d.\n`);
    process.exit(2);
  }
  if (!url) {
    process.stderr.write("Usage error: dom requires --url <local-url>.\n");
    process.exit(2);
  }
  const projectRoot = resolveExplicitProjectRoot(flags.project);
  await validateAuditUrl(url, projectRoot);

  const playwright = await loadPlaywright(projectRoot);
  if (!playwright) {
    process.stderr.write(
      "Playwright is not installed in this environment. Install playwright + Chromium (`npx playwright install chromium`) to run live DOM audits.\n",
    );
    process.exit(1);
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

      try {
        await page.goto(curUrl, { waitUntil: "networkidle" });
      } catch (err) {
        if (blockedNavError) throw blockedNavError;
        if (!pendingRedirectUrl) throw err;
      }
      if (blockedNavError) throw blockedNavError;
      if (!pendingRedirectUrl) break;
      if (hop === 5) {
        throw new Error(`Too many main-frame HTTP redirects (>5) starting from ${url}.`);
      }
      if (getLoopbackPort(pendingRedirectUrl) === null) {
        allowedLoopbackPort = null;
      }
      curUrl = pendingRedirectUrl;
    }
    const findings = await page.evaluate((med) => {
      const issues = [];
      if (med === "web") {
        const interactives = document.querySelectorAll("button, a[href], input, select, textarea");
        for (const el of interactives) {
          const cs = getComputedStyle(el);
          if (cs.display === "none" || cs.visibility === "hidden") continue;
          const rect = el.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) continue;

          // Exempt .sr-only / visually hidden clipped controls
          const isVisuallyHidden =
            (rect.width <= 2 &&
              rect.height <= 2 &&
              (cs.overflow === "hidden" || cs.clip !== "auto")) ||
            el.classList.contains("sr-only") ||
            el.classList.contains("visually-hidden");
          if (isVisuallyHidden) continue;

          // WCAG 2.5.8 Inline prose link exemption
          const isInlineProseLink =
            el.tagName === "A" &&
            cs.display === "inline" &&
            Boolean(el.textContent?.trim()) &&
            (Boolean(el.closest("p, dd, dt, blockquote, figcaption")) ||
              (Boolean(el.closest("li, td, th")) && !el.closest("nav")));
          if (isInlineProseLink) continue;

          // Exempt inputs wrapped by or associated with a compliant label >= 24x24
          if (el.tagName === "INPUT") {
            const wrappingLabel = el.closest("label");
            const forLabel = el.id
              ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`)
              : null;
            const assoc = wrappingLabel || forLabel;
            if (assoc) {
              const lRect = assoc.getBoundingClientRect();
              if (lRect.width >= 24 && lRect.height >= 24) continue;
            }
          }

          if (rect.width < 24 || rect.height < 24) {
            issues.push({
              rule: "target-size-24px",
              severity: "fail",
              tag: el.tagName.toLowerCase(),
              size: `${Math.round(rect.width)}x${Math.round(rect.height)}`,
            });
          }

          const inlineStyle = el.getAttribute("style") || "";
          if (/outline\s*:\s*(?:none|0)\b/i.test(inlineStyle) && cs.boxShadow === "none") {
            issues.push({
              rule: "suppressed-focus-outline",
              severity: "warn",
              tag: el.tagName.toLowerCase(),
              detail: "Inline style disables outline without a box-shadow replacement.",
            });
          }
        }

        // Check stylesheets for :focus { outline: none } without box-shadow replacement
        for (const sheet of document.styleSheets) {
          try {
            for (const rule of sheet.cssRules) {
              const sel = rule.selectorText || "";
              if (!/:focus(?:-visible)?\b/.test(sel) || !rule.style) continue;
              const outlineOff =
                rule.style.outlineStyle === "none" ||
                rule.style.outline === "none" ||
                rule.style.outlineWidth === "0px";
              if (outlineOff && (!rule.style.boxShadow || rule.style.boxShadow === "none")) {
                issues.push({
                  rule: "suppressed-focus-outline",
                  severity: "warn",
                  selector: sel,
                  detail: "CSS :focus rule disables outline without a box-shadow focus indicator.",
                });
              }
            }
          } catch {}
        }

        // Visible minimum font-size (< 12px) warning
        for (const el of Array.from(document.querySelectorAll("body *")).slice(0, 500)) {
          const cs = getComputedStyle(el);
          if (cs.display === "none" || cs.visibility === "hidden") continue;
          const rect = el.getBoundingClientRect();
          if (rect.width <= 2 || rect.height <= 2) continue;
          if (cs.overflow === "hidden" && rect.height <= 2) continue;
          const hasDirectText = Array.from(el.childNodes).some(
            (n) => n.nodeType === 3 && n.textContent && n.textContent.trim().length > 0,
          );
          if (!hasDirectText) continue;
          const fs = Number.parseFloat(cs.fontSize);
          if (Number.isFinite(fs) && fs < 12) {
            issues.push({
              rule: "min-font-size-12px",
              severity: "warn",
              tag: el.tagName.toLowerCase(),
              fontSizePx: Math.round(fs * 10) / 10,
            });
          }
        }
      } else if (med === "3d") {
        for (const canvas of document.querySelectorAll("canvas")) {
          if (!canvas.getAttribute("aria-label") && !canvas.textContent?.trim()) {
            issues.push({ rule: "canvas-accessible-label", severity: "fail", tag: "canvas" });
          }
        }
      }
      return issues.slice(0, 30);
    }, medium);

    const hasFail = findings.some((f) => f.severity === "fail");
    process.stdout.write(`${JSON.stringify({ ok: !hasFail, medium, findings })}\n`);
    if (hasFail) process.exit(1);
  } finally {
    await browser.close();
  }
}

async function main() {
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
    palette: new Set(["palette", "medium"]),
    motion: new Set(["flashes-per-sec", "luma-delta", "caption-chars", "caption-sec"]),
    dom: new Set(["url", "medium", "project"]),
  };
  const allowed = cmd ? allowedByCmd[cmd] : undefined;
  if (!cmd || !allowed || positional.length > 1) {
    if (!cmd) process.stdout.write(HELP_TEXT);
    else {
      process.stderr.write(
        `Unknown subcommand or extra arguments '${positional.join(" ")}'. Expected palette, motion, or dom.\n`,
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
  if (cmd === "palette") runPaletteAudit(flags);
  else if (cmd === "motion") runMotionAudit(flags);
  else if (cmd === "dom") await runDomAudit(flags);
}

main().catch((err) => {
  process.stderr.write(`a11y-audit error: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
