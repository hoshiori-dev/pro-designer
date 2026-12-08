#!/usr/bin/env node
import dns from "node:dns/promises";
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HELP_TEXT = `Usage:
  node capture-and-verify.mjs verify --handoff-dir <dir>
  node capture-and-verify.mjs capture --url <local-url> --handoff-dir <dir> [--viewports desktop,mobile]

Capture multi-viewport prototype snapshots via Playwright Chromium and verify that
HANDOFF.md contains all 5 required sections with zero >3-line HTML/JSX/Vue/Svelte template blocks.

Example:
  node capture-and-verify.mjs verify --handoff-dir .pro-designer/handoff/dashboard
`;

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

async function loadPlaywright() {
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
    const cwdHit = await tryReq(path.join(process.cwd(), "package.json"));
    if (cwdHit) return cwdHit;
  }
  return null;
}

function isDisallowedNonLoopbackIp(rawIp) {
  let ip = rawIp.trim().toLowerCase();
  if (ip.startsWith("::ffff:")) {
    const tail = ip.slice(7);
    if (net.isIPv4(tail)) ip = tail;
    else {
      const hm = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(tail);
      if (hm) {
        const hi = Number.parseInt(hm[1], 16);
        const lo = Number.parseInt(hm[2], 16);
        ip = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      }
    }
  }
  if (net.isIPv4(ip)) {
    if (ip.startsWith("127.")) return false;
    const [a, b] = ip.split(".").map((n) => Number.parseInt(n, 10));
    if (a === 0 || a === 10 || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127)) {
      return true;
    }
    if ((a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    if (ip === "::1") return false;
    if (
      ip === "::" ||
      ip.startsWith("fc") ||
      ip.startsWith("fd") ||
      ip.startsWith("fe8") ||
      ip.startsWith("fe9") ||
      ip.startsWith("fea") ||
      ip.startsWith("feb") ||
      ip.startsWith("ff")
    ) {
      return true;
    }
    return false;
  }
  return true;
}

function isLoopbackIpOrHost(host) {
  const h = host.replace(/^\[|\]$/g, "").toLowerCase();
  if (h === "localhost" || h === "::1") return true;
  const unmapped = h.startsWith("::ffff:") && net.isIPv4(h.slice(7)) ? h.slice(7) : h;
  return net.isIPv4(unmapped) && unmapped.startsWith("127.");
}

function isLoopbackUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    return isLoopbackIpOrHost(u.hostname);
  } catch {
    return false;
  }
}

async function validateBrowserRequestUrl(
  rawUrl,
  { allowLoopback = false, allowFile = false } = {},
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
  if (host === "metadata.google.internal" || host === "metadata.goog") {
    throw new Error(`Refusing metadata host '${host}'.`);
  }
  if (!allowLoopback && isLoopbackIpOrHost(host)) {
    throw new Error(`Refusing unauthorized loopback host '${host}'.`);
  }
  if (net.isIP(host)) {
    if (isDisallowedNonLoopbackIp(host)) {
      throw new Error(`Refusing private or link-local IP '${host}'.`);
    }
  } else if (host !== "localhost") {
    const recs = await dns.lookup(host, { all: true });
    if (
      !recs.length ||
      recs.some(
        (r) =>
          isDisallowedNonLoopbackIp(r.address) || (!allowLoopback && isLoopbackIpOrHost(r.address)),
      )
    ) {
      throw new Error(`Refusing host '${host}' resolving to disallowed or unauthorized IP.`);
    }
  }
  return rawUrl;
}

async function validateCaptureUrl(rawUrl) {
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

async function captureSnapshots(url, handoffDir, viewportList) {
  await validateCaptureUrl(url);
  const playwright = await loadPlaywright();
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
  const allowLoopback = isLoopbackUrl(url);
  const allowFile = url.startsWith("file:");
  const browser = await playwright.chromium.launch();
  try {
    for (const vp of viewportList) {
      const size = presets[vp] ?? { width: 1280, height: 800 };
      const context = await browser.newContext({ viewport: size });
      let blockedNavError = null;
      await context.route("**/*", async (route) => {
        const reqUrl = route.request().url();
        try {
          await validateBrowserRequestUrl(reqUrl, { allowLoopback, allowFile });
          if (!reqUrl.startsWith("http://") && !reqUrl.startsWith("https://")) {
            await route.continue();
            return;
          }
          let curUrl = reqUrl;
          let resp = await route.fetch({ maxRedirects: 0, timeout: 15000 });
          for (let hops = 0; hops < 5 && resp.status() >= 300 && resp.status() < 400; hops++) {
            const loc = resp.headers().location;
            if (!loc) break;
            const nextUrl = new URL(loc, curUrl).toString();
            await validateBrowserRequestUrl(nextUrl, { allowLoopback, allowFile: false });
            curUrl = nextUrl;
            resp = await route.fetch({ url: curUrl, maxRedirects: 0, timeout: 15000 });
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
      const page = await context.newPage();
      try {
        await page.goto(url, { waitUntil: "networkidle" });
      } catch (err) {
        if (blockedNavError) throw blockedNavError;
        throw err;
      }
      if (blockedNavError) throw blockedNavError;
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

  if (cmd === "verify" && (url !== undefined || viewportsExplicit)) {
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
    const captured = await captureSnapshots(url, resolvedHandoff, viewports);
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
