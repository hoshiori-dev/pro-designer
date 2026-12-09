#!/usr/bin/env node
import dns from "node:dns/promises";
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HELP_TEXT = `Usage:
  node capture-and-verify.mjs verify --handoff-dir <dir>
  node capture-and-verify.mjs capture --url <local-url> --handoff-dir <dir> [--viewports desktop,mobile] [--project <dir>]

Capture multi-viewport prototype snapshots via Playwright Chromium and verify that
HANDOFF.md contains all 5 required sections with zero >3-line HTML/JSX/Vue/Svelte template blocks.

Example:
  node capture-and-verify.mjs verify --handoff-dir .pro-designer/handoff/dashboard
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

const REQUIRED_SECTIONS = [
  "Visual Truth Snapshots",
  "Verified Stack & Base Primitives",
  "Layout & Token Mapping",
  "Motion & Material Parameter Dictionary",
  "Unprototyped Edge-Case Fallback",
];

const TEMPLATE_LINE_RE = /<\/?[A-Za-z][A-Za-z0-9.:_-]*(?:\s|>|\/>)/;
const ANY_TAG_RE = /<\/?[A-Za-z][A-Za-z0-9.:_-]*(?:\s[^<>]*?)?\/?>/g;
const CLOSE_OR_SELF_TAG_RE = /<\/[A-Za-z][A-Za-z0-9.:_-]*\s*>|\/>/;
const VIEWPORT_NAME_RE = /^[A-Za-z0-9_-]{1,32}$/;

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function inspectCodeBlock(blockLines, fenceLang, fenceStartLine, endLine, errors) {
  const joined = blockLines.join("\n");
  const hasCloseOrSelf = CLOSE_OR_SELF_TAG_RE.test(joined);
  if (["ts", "typescript", "json"].includes(fenceLang) && !hasCloseOrSelf) {
    return;
  }

  const markupLines = blockLines.filter((l) => TEMPLATE_LINE_RE.test(l)).length;
  const isTemplateLang = ["html", "jsx", "tsx", "vue", "svelte", "xml"].includes(fenceLang);
  const totalTags = isTemplateLang || hasCloseOrSelf ? (joined.match(ANY_TAG_RE) ?? []).length : 0;

  if (
    markupLines > 3 ||
    totalTags > 6 ||
    (isTemplateLang && blockLines.length > 3 && markupLines >= 2)
  ) {
    errors.push(
      `HANDOFF.md:${fenceStartLine}-${endLine} leaks HTML/JSX/template markup (${blockLines.length} lines, ${totalTags} tags). Replace the raw DOM/JSX tree with Layout & Token Mapping specifications.`,
    );
  }
}

function verifyHandoffDir(handoffDir) {
  const errors = [];
  const mdPath = path.join(handoffDir, "HANDOFF.md");
  if (!existsSync(mdPath)) {
    return [`Missing HANDOFF.md at ${mdPath}.`];
  }

  const content = readFileSync(mdPath, "utf8");
  const lines = content.split(/\r?\n/);

  // Scan fences once so headings/snapshots outside fences and block markup inside fences are checked cleanly
  let inFence = false;
  let fenceMarker = "";
  let fenceStartLine = 0;
  let fenceLang = "";
  let blockLines = [];
  const outsideFenceLines = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    const trimmed = line.trim();
    if (!inFence) {
      const openMatch = /^(```|~~~)\s*([A-Za-z0-9_-]*)/.exec(trimmed);
      if (openMatch) {
        inFence = true;
        fenceMarker = openMatch[1] ?? "```";
        fenceLang = (openMatch[2] ?? "").toLowerCase();
        fenceStartLine = i + 1;
        blockLines = [];
      } else {
        outsideFenceLines.push(line);
      }
      continue;
    }

    if (trimmed.startsWith(fenceMarker)) {
      inspectCodeBlock(blockLines, fenceLang, fenceStartLine, i + 1, errors);
      inFence = false;
      continue;
    }

    blockLines.push(line);
  }

  if (inFence) {
    errors.push(`HANDOFF.md:${fenceStartLine} has an unclosed code fence.`);
    inspectCodeBlock(blockLines, fenceLang, fenceStartLine, lines.length, errors);
  }

  const outsideContent = outsideFenceLines.join("\n");
  for (const section of REQUIRED_SECTIONS) {
    const headingRe = new RegExp(`^#{2,3}\\s+.*${escapeRegex(section)}`, "im");
    if (!headingRe.test(outsideContent)) {
      errors.push(`HANDOFF.md is missing required Markdown heading (##/###): '${section}'.`);
    }
  }

  // Check referenced snapshots/**/*.png exist and at least 1 valid snapshot is referenced
  const snapshotsRoot = path.resolve(handoffDir, "snapshots");
  let validSnapshotRefs = 0;
  for (const match of outsideContent.matchAll(/(?:\.\/)?(snapshots\/[A-Za-z0-9_./-]+\.png)/g)) {
    const rel = match[1];
    if (!rel) continue;
    if (rel.split("/").some((seg) => seg === "..")) {
      errors.push(`HANDOFF.md contains snapshot path traversal: ${rel}`);
      continue;
    }
    const resolved = path.resolve(handoffDir, rel);
    if (!resolved.startsWith(`${snapshotsRoot}${path.sep}`)) {
      errors.push(`HANDOFF.md snapshot link escapes snapshots/: ${rel}`);
      continue;
    }
    if (!existsSync(resolved)) {
      errors.push(`HANDOFF.md references missing snapshot file: ${rel}`);
      continue;
    }
    validSnapshotRefs++;
  }
  if (validSnapshotRefs === 0) {
    errors.push("HANDOFF.md must reference at least one existing snapshot under snapshots/*.png.");
  }

  return errors;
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

async function validateCaptureUrl(rawUrl, projectRoot = null) {
  let u;
  try {
    u = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid URL: ${rawUrl}`);
  }
  if (u.protocol === "file:") {
    const targetPath = fileURLToPath(u);
    if (!/\.(html|htm)$/i.test(targetPath)) {
      throw new Error(`Refusing non-HTML file:// URL in capture: ${rawUrl}`);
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

async function captureSnapshots(url, handoffDir, viewportList, projectRoot = null) {
  await validateCaptureUrl(url, projectRoot);
  const playwright = await loadPlaywright(projectRoot);
  if (!playwright) {
    process.stderr.write(
      "Playwright is not installed in this environment. Install playwright + Chromium (`npx playwright install chromium`) before running capture.\n",
    );
    process.exit(1);
  }

  const snapDir = path.join(handoffDir, "snapshots");
  mkdirSync(snapDir, { recursive: true });

  const presets = {
    desktop: { width: 1440, height: 900 },
    mobile: { width: 390, height: 844 },
  };

  const written = [];
  const allowFile = url.startsWith("file:");
  const browser = await playwright.chromium.launch();
  try {
    for (const vp of viewportList) {
      const size = presets[vp] ?? { width: 1280, height: 800 };
      const context = await browser.newContext({ viewport: size });
      const page = await context.newPage();
      let allowedLoopbackPort = getLoopbackPort(url);
      let curUrl = url;

      for (let hop = 0; hop <= 5; hop++) {
        let blockedNavError = null;
        let pendingRedirectUrl = null;
        await context.unrouteAll({ behavior: "ignoreErrors" }).catch(() => {});
        await context.route("**/*", async (route) => {
          const reqUrl = route.request().url();
          try {
            await validateBrowserRequestUrl(reqUrl, {
              allowedLoopbackPort,
              allowFile,
              projectRoot,
            });
            if (!reqUrl.startsWith("http://") && !reqUrl.startsWith("https://")) {
              await route.continue();
              return;
            }
            const isMainNav =
              route.request().isNavigationRequest() && route.request().frame() === page.mainFrame();
            let subUrl = reqUrl;
            let resp = await route.fetch({ maxRedirects: 0, timeout: 15000 });
            if (
              isMainNav &&
              resp.status() >= 300 &&
              resp.status() < 400 &&
              resp.headers().location
            ) {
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

      const outPath = path.join(snapDir, `${vp}.png`);
      await page.screenshot({ path: outPath, fullPage: true });
      written.push(path.relative(handoffDir, outPath));
      await context.close();
    }
  } finally {
    await browser.close();
  }
  return written;
}

async function main() {
  const args = process.argv.slice(2);
  let cmd;
  let handoffDir;
  let url;
  let projectArg;
  let viewports = ["desktop", "mobile"];
  let viewportsExplicit = false;

  const takeValue = (flag, idx) => {
    const val = args[idx];
    if (!val || val.startsWith("--")) {
      process.stderr.write(`Flag '${flag}' requires a value.\n`);
      process.exit(2);
    }
    return val;
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? "";
    if (arg === "--help" || arg === "-h") {
      process.stdout.write(HELP_TEXT);
      process.exit(0);
    } else if (!arg.startsWith("--") && !cmd) {
      cmd = arg;
    } else if (arg === "--handoff-dir") {
      handoffDir = takeValue(arg, ++i);
    } else if (arg === "--url") {
      url = takeValue(arg, ++i);
    } else if (arg === "--project") {
      projectArg = takeValue(arg, ++i);
    } else if (arg === "--viewports") {
      const raw = takeValue(arg, ++i);
      viewportsExplicit = true;
      viewports = raw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    } else {
      process.stderr.write(`Unknown or unexpected argument: ${arg}. Run with --help.\n`);
      process.exit(2);
    }
  }

  if (!cmd || !handoffDir || !["verify", "capture"].includes(cmd)) {
    process.stderr.write(
      "Usage error: expected 'verify --handoff-dir <dir>' or 'capture --url <url> --handoff-dir <dir>'.\n",
    );
    process.exit(2);
  }

  if (cmd === "verify" && (url !== undefined || viewportsExplicit || projectArg !== undefined)) {
    process.stderr.write("Usage error: 'verify' only accepts --handoff-dir <dir>.\n");
    process.exit(2);
  }

  if (viewports.length === 0 || viewports.some((vp) => !VIEWPORT_NAME_RE.test(vp))) {
    process.stderr.write(
      `Invalid --viewports value '${viewports.join(",")}': each name must match /^[A-Za-z0-9_-]{1,32}$/.\n`,
    );
    process.exit(2);
  }

  const resolvedHandoff = path.resolve(handoffDir);
  if (cmd === "capture") {
    if (!url) {
      process.stderr.write("Usage error: capture requires --url <local-url>.\n");
      process.exit(2);
    }
    const projectRoot =
      resolveExplicitProjectRoot(projectArg) ?? inferProjectRootFromPath(resolvedHandoff);
    const captured = await captureSnapshots(url, resolvedHandoff, viewports, projectRoot);
    const errors = existsSync(path.join(resolvedHandoff, "HANDOFF.md"))
      ? verifyHandoffDir(resolvedHandoff)
      : [];
    process.stdout.write(`${JSON.stringify({ ok: errors.length === 0, captured, errors })}\n`);
    if (errors.length > 0) {
      for (const err of errors) process.stderr.write(`handoff verify FAIL: ${err}\n`);
      process.exit(1);
    }
    return;
  }

  const errors = verifyHandoffDir(resolvedHandoff);
  process.stdout.write(
    `${JSON.stringify({ ok: errors.length === 0, handoffDir: resolvedHandoff, errors })}\n`,
  );
  if (errors.length > 0) {
    for (const err of errors) process.stderr.write(`handoff verify FAIL: ${err}\n`);
    process.exit(1);
  }
}

main().catch((err) => {
  process.stderr.write(
    `capture-and-verify error: ${err instanceof Error ? err.message : String(err)}\n`,
  );
  process.exit(1);
});
