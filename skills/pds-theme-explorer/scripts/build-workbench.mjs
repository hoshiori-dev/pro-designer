#!/usr/bin/env node
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

const HELP_TEXT = `Usage:
  node build-workbench.mjs --workspace <dir> [--out <workbench.html>]

Scan <workspace> (moodboard.png, palette.json, studio.html, aesthetic-decisions.md,
and _cases_sandbox/*) and emit a single panoramic workbench.html overview page.

Example:
  node build-workbench.mjs --workspace .pro-designer/workspace
`;

function escapeHtml(s) {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function safeHex(hex) {
  return typeof hex === "string" && /^#[0-9A-Fa-f]{6}$/.test(hex) ? hex : "#262b38";
}

function encodeRelUrl(relPath) {
  return relPath
    .split("/")
    .map((seg) => (seg === "." || seg === ".." ? seg : encodeURIComponent(seg)))
    .join("/");
}

function toPosixRel(fromDir, targetPath) {
  return path.relative(fromDir, targetPath).split(path.sep).join("/");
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
  const outPath = path.resolve(out ?? path.join(wsDir, "workbench.html"));
  const outDir = path.dirname(outPath);
  const palettePath = path.join(wsDir, "palette.json");
  const decisionsPath = path.join(wsDir, "aesthetic-decisions.md");
  const sandboxDir = path.join(wsDir, "_cases_sandbox");

  const assertSafeWsFile = (p) => {
    const lst = lstatSync(p);
    if (lst.isSymbolicLink() || !lst.isFile()) {
      throw new Error(`Refusing symlink or non-file workspace asset: ${p}`);
    }
    const real = realpathSync(p);
    if (real !== wsRealRoot && !real.startsWith(`${wsRealRoot}${path.sep}`)) {
      throw new Error(`Refusing workspace asset outside ${wsRealRoot}: ${p}`);
    }
    return real;
  };

  let palette = null;
  let decisionsText = "";
  const cases = [];

  try {
    try {
      if (lstatSync(outPath).isSymbolicLink()) {
        throw new Error(`Refusing to overwrite symlink output target: ${outPath}`);
      }
    } catch (err) {
      if (!(err && typeof err === "object" && "code" in err && err.code === "ENOENT")) {
        throw err;
      }
    }
    if (existsSync(palettePath)) {
      palette = JSON.parse(readFileSync(assertSafeWsFile(palettePath), "utf8"));
    }
    if (existsSync(decisionsPath)) {
      decisionsText = readFileSync(assertSafeWsFile(decisionsPath), "utf8");
    }
    if (existsSync(sandboxDir)) {
      const sbLst = lstatSync(sandboxDir);
      if (sbLst.isSymbolicLink() || !sbLst.isDirectory()) {
        throw new Error(`Refusing symlink _cases_sandbox: ${sandboxDir}`);
      }
      for (const entry of readdirSync(sandboxDir, { withFileTypes: true }).sort((a, b) =>
        a.name.localeCompare(b.name),
      )) {
        if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
        const caseDir = path.join(sandboxDir, entry.name);
        const caseReal = realpathSync(caseDir);
        if (!caseReal.startsWith(`${wsRealRoot}${path.sep}`)) {
          throw new Error(`Refusing out-of-workspace case directory: ${caseDir}`);
        }
        const files = readdirSync(caseDir, { withFileTypes: true })
          .filter((f) => f.isFile() && !f.isSymbolicLink())
          .map((f) => f.name)
          .sort();
        const preview =
          files.find((f) => f === "index.html") ??
          files.find((f) => f.endsWith(".html")) ??
          files.find((f) => /\.(png|jpe?g|webp|svg)$/i.test(f)) ??
          files.find((f) => /\.(mp4|webm)$/i.test(f)) ??
          files[0] ??
          "";
        const previewAbs = preview ? path.join(caseDir, preview) : "";
        const previewRel = previewAbs ? toPosixRel(outDir, previewAbs) : "";
        cases.push({
          id: entry.name,
          previewRel,
          isImage: /\.(png|jpe?g|webp|svg)$/i.test(preview),
          isHtml: preview.endsWith(".html"),
          isVideo: /\.(mp4|webm)$/i.test(preview),
          files,
        });
      }
    }
  } catch (err) {
    process.stderr.write(
      `build-workbench error: ${err instanceof Error ? err.message : String(err)}\n`,
    );
    process.exit(1);
  }

  const swatchesHtml = palette?.roles
    ? Object.entries(palette.roles)
        .map(([k, v]) => {
          const weight = Number.isFinite(Number(v.weight)) ? Number(v.weight) : 0.1;
          const hex = safeHex(v.srgbHex);
          const textCol = Number(v.oklch?.l ?? 0.5) >= 0.62 ? "#111827" : "#f8fafc";
          return (
            `<div style="flex:${weight};background:${hex};color:${textCol};padding:10px;border-radius:8px;min-width:110px">` +
            `<div style="font-size:11px;font-weight:700">${escapeHtml(k)}</div>` +
            `<div style="font-size:11px;font-family:monospace">${escapeHtml(hex)}</div>` +
            `</div>`
          );
        })
        .join("")
    : "<div>No palette.json yet</div>";

  const casesHtml =
    cases.length > 0
      ? cases
          .map((c) => {
            const href = encodeRelUrl(c.previewRel);
            const media = c.isImage
              ? `<img src="${escapeHtml(href)}" alt="${escapeHtml(c.id)}" style="width:100%;height:260px;object-fit:cover;border-radius:8px" />`
              : c.isVideo
                ? `<video controls loop muted playsinline src="${escapeHtml(href)}" style="width:100%;height:260px;border-radius:8px;background:#000"></video>`
                : c.isHtml
                  ? `<iframe sandbox="allow-scripts" src="${escapeHtml(href)}" style="width:100%;height:260px;border:0;border-radius:8px;background:#fff"></iframe>`
                  : `<div style="padding:16px;opacity:0.7">Preview file: ${escapeHtml(c.previewRel || "none")}</div>`;
            return (
              `<article class="case-card"><div class="case-head"><strong>${escapeHtml(c.id)}</strong>` +
              (c.previewRel ? `<a href="${escapeHtml(href)}">Open</a>` : "") +
              `</div>${media}<div class="files">Files: ${escapeHtml(c.files.join(", "))}</div></article>`
            );
          })
          .join("")
      : `<div class="empty">No cases built under _cases_sandbox/ yet.</div>`;

  const moodRel = toPosixRel(outDir, path.join(wsDir, "moodboard.png"));
  const studioRel = toPosixRel(outDir, path.join(wsDir, "studio.html"));

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Pro Designer — Workbench Overview</title>
<style>
  body { margin: 0; font-family: ui-sans-serif, system-ui, sans-serif; background: #101218; color: #eef1f7; padding: 20px; }
  header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 18px; }
  a { color: #3ed18c; text-decoration: none; font-size: 13px; }
  .strip { display: flex; gap: 10px; flex-wrap: wrap; margin-bottom: 18px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(360px, 1fr)); gap: 16px; }
  .case-card { background: #181c24; border: 1px solid #2b3140; border-radius: 12px; padding: 14px; display: flex; flex-direction: column; gap: 10px; }
  .case-head { display: flex; justify-content: space-between; align-items: center; }
  .files { font-size: 11px; color: #98a2b3; font-family: ui-monospace, monospace; }
  pre { background: #181c24; border: 1px solid #2b3140; border-radius: 10px; padding: 12px; white-space: pre-wrap; font-size: 12px; max-height: 220px; overflow: auto; }
</style>
</head>
<body>
  <header>
    <h1 style="margin:0;font-size:18px">Pro Designer — Cross-Medium Workbench</h1>
    <div style="display:flex;gap:14px">
      ${existsSync(path.join(wsDir, "moodboard.png")) ? `<a href="${escapeHtml(encodeRelUrl(moodRel))}">moodboard.png</a>` : ""}
      ${existsSync(path.join(wsDir, "studio.html")) ? `<a href="${escapeHtml(encodeRelUrl(studioRel))}">Open Oklch Studio</a>` : ""}
    </div>
  </header>
  <section class="strip">${swatchesHtml}</section>
  ${decisionsText ? `<details open style="margin-bottom:18px"><summary style="cursor:pointer;font-weight:600;margin-bottom:8px">aesthetic-decisions.md</summary><pre>${escapeHtml(decisionsText)}</pre></details>` : ""}
  <section class="grid">${casesHtml}</section>
</body>
</html>
`;

  mkdirSync(outDir, { recursive: true });
  writeFileSync(outPath, html);
  process.stdout.write(
    `${JSON.stringify({ ok: true, out: outPath, cases: cases.map((c) => c.id) })}\n`,
  );
}

main();
