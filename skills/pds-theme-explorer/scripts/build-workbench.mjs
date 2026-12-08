#!/usr/bin/env node
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const HELP_TEXT = `Usage:
  node build-workbench.mjs --workspace <dir> [--out <workbench.html>]

Scan <workspace> (moodboard.png, palette.json, studio.html, aesthetic-decisions.md,
and _cases_sandbox/*) and emit a single panoramic workbench.html overview page.

Example:
  node build-workbench.mjs --workspace .pro-designer/workspace
`;

function escapeHtml(s) {
  return s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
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
      workspace = args[++i];
    } else if (arg === "--out") {
      out = args[++i];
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
  const outPath = path.resolve(out ?? path.join(wsDir, "workbench.html"));
  const palettePath = path.join(wsDir, "palette.json");
  const decisionsPath = path.join(wsDir, "aesthetic-decisions.md");
  const sandboxDir = path.join(wsDir, "_cases_sandbox");

  const palette = existsSync(palettePath) ? JSON.parse(readFileSync(palettePath, "utf8")) : null;
  const decisionsText = existsSync(decisionsPath) ? readFileSync(decisionsPath, "utf8") : "";
  const cases = [];

  if (existsSync(sandboxDir)) {
    for (const entry of readdirSync(sandboxDir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      if (!entry.isDirectory()) continue;
      const caseDir = path.join(sandboxDir, entry.name);
      const files = readdirSync(caseDir).sort();
      const preview =
        files.find((f) => f === "index.html") ??
        files.find((f) => f.endsWith(".html")) ??
        files.find((f) => f.endsWith(".png")) ??
        files.find((f) => f.endsWith(".mp4") || f.endsWith(".webm")) ??
        files[0] ??
        "";
      cases.push({
        id: entry.name,
        previewRel: preview ? `_cases_sandbox/${entry.name}/${preview}` : "",
        isImage: preview.endsWith(".png"),
        isHtml: preview.endsWith(".html"),
        files,
      });
    }
  }

  const swatchesHtml = palette?.roles
    ? Object.entries(palette.roles)
        .map(
          ([k, v]) =>
            `<div style="flex:${v.weight};background:${escapeHtml(v.srgbHex)};padding:10px;border-radius:8px;min-width:110px">` +
            `<div style="font-size:11px;font-weight:700">${escapeHtml(k)}</div>` +
            `<div style="font-size:11px;font-family:monospace">${escapeHtml(v.srgbHex)}</div>` +
            `</div>`,
        )
        .join("")
    : "<div>No palette.json yet</div>";

  const casesHtml =
    cases.length > 0
      ? cases
          .map((c) => {
            const media = c.isImage
              ? `<img src="${escapeHtml(c.previewRel)}" alt="${escapeHtml(c.id)}" style="width:100%;height:260px;object-fit:cover;border-radius:8px" />`
              : c.isHtml
                ? `<iframe src="${escapeHtml(c.previewRel)}" style="width:100%;height:260px;border:0;border-radius:8px;background:#fff"></iframe>`
                : `<div style="padding:16px;opacity:0.7">Preview file: ${escapeHtml(c.previewRel || "none")}</div>`;
            return (
              `<article class="case-card"><div class="case-head"><strong>${escapeHtml(c.id)}</strong>` +
              (c.previewRel ? `<a href="${escapeHtml(c.previewRel)}">Open</a>` : "") +
              `</div>${media}<div class="files">Files: ${escapeHtml(c.files.join(", "))}</div></article>`
            );
          })
          .join("")
      : `<div class="empty">No cases built under _cases_sandbox/ yet.</div>`;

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
      ${existsSync(path.join(wsDir, "moodboard.png")) ? '<a href="./moodboard.png">moodboard.png</a>' : ""}
      ${existsSync(path.join(wsDir, "studio.html")) ? '<a href="./studio.html">Open Oklch Studio</a>' : ""}
    </div>
  </header>
  <section class="strip">${swatchesHtml}</section>
  ${decisionsText ? `<details open style="margin-bottom:18px"><summary style="cursor:pointer;font-weight:600;margin-bottom:8px">aesthetic-decisions.md</summary><pre>${escapeHtml(decisionsText)}</pre></details>` : ""}
  <section class="grid">${casesHtml}</section>
</body>
</html>
`;

  mkdirSync(path.dirname(outPath), { recursive: true });
  writeFileSync(outPath, html);
  process.stdout.write(
    `${JSON.stringify({ ok: true, out: outPath, cases: cases.map((c) => c.id) })}\n`,
  );
}

main();
