#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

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

function verifyHandoffDir(handoffDir) {
  const errors = [];
  const mdPath = path.join(handoffDir, "HANDOFF.md");
  if (!existsSync(mdPath)) {
    return [`Missing HANDOFF.md at ${mdPath}.`];
  }

  const content = readFileSync(mdPath, "utf8");
  const lines = content.split(/\r?\n/);

  for (const section of REQUIRED_SECTIONS) {
    if (!content.includes(section)) {
      errors.push(`HANDOFF.md is missing required section: '${section}'.`);
    }
  }

  // Check referenced snapshots/*.png exist
  for (const match of content.matchAll(/(?:\.\/)?(snapshots\/[A-Za-z0-9_.-]+\.png)/g)) {
    const rel = match[1];
    if (rel && !existsSync(path.join(handoffDir, rel))) {
      errors.push(`HANDOFF.md references missing snapshot file: ${rel}`);
    }
  }

  // Check fenced code blocks for >3-line HTML/JSX/Vue/Svelte markup trees
  let inFence = false;
  let fenceMarker = "";
  let fenceStartLine = 0;
  let fenceLang = "";
  let blockLines = [];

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
      }
      continue;
    }

    if (trimmed.startsWith(fenceMarker)) {
      const markupLines = blockLines.filter((l) => TEMPLATE_LINE_RE.test(l)).length;
      const isTemplateLang = ["html", "jsx", "tsx", "vue", "svelte", "xml"].includes(fenceLang);
      if (markupLines > 3 || (isTemplateLang && blockLines.length > 3 && markupLines >= 2)) {
        errors.push(
          `HANDOFF.md:${fenceStartLine}-${i + 1} leaks >3 lines of HTML/JSX/template markup (${blockLines.length} lines). Replace the raw DOM/JSX tree with Layout & Token Mapping specifications.`,
        );
      }
      inFence = false;
      continue;
    }

    blockLines.push(line);
  }

  return errors;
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

async function captureSnapshots(url, handoffDir, viewportList) {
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
  const browser = await playwright.chromium.launch();
  try {
    for (const vp of viewportList) {
      const size = presets[vp] ?? { width: 1280, height: 800 };
      const page = await browser.newPage({ viewport: size });
      await page.goto(url, { waitUntil: "networkidle" });
      const outPath = path.join(snapDir, `${vp}.png`);
      await page.screenshot({ path: outPath, fullPage: true });
      written.push(path.relative(handoffDir, outPath));
      await page.close();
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

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--help" || arg === "-h") {
      process.stdout.write(HELP_TEXT);
      process.exit(0);
    } else if (!arg.startsWith("--") && !cmd) {
      cmd = arg;
    } else if (arg === "--handoff-dir") {
      handoffDir = args[++i];
    } else if (arg === "--url") {
      url = args[++i];
    } else if (arg === "--viewports") {
      const raw = args[++i] ?? "";
      viewports = raw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    } else {
      process.stderr.write(`Unknown argument: ${arg}. Run with --help.\n`);
      process.exit(2);
    }
  }

  if (!cmd || !handoffDir || !["verify", "capture"].includes(cmd)) {
    process.stderr.write(
      "Usage error: expected 'verify --handoff-dir <dir>' or 'capture --url <url> --handoff-dir <dir>'.\n",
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

main();
