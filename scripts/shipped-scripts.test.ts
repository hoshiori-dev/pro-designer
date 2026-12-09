import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import { deflateSync } from "node:zlib";
import { crc32 } from "./lib/zip.ts";

const SHIPPED_SCRIPTS = [
  "skills/pds-theme-explorer/scripts/palette-engine.mjs",
  "skills/pds-theme-explorer/scripts/build-studio.mjs",
  "skills/pds-theme-explorer/scripts/build-workbench.mjs",
  "skills/pds-theme-compiler/scripts/compile-theme.mjs",
  "skills/pds-theme-compiler/scripts/render-palette-card.mjs",
  "skills/pds-handoff/scripts/capture-and-verify.mjs",
  "skills/typography-mechanics/scripts/type-engine.mjs",
  "skills/oklch-color-ops/scripts/color-ops.mjs",
  "skills/accessibility-audit/scripts/a11y-audit.mjs",
  "skills/design-md/scripts/design-md.mjs",
  "skills/pds-design-distiller/scripts/distill-reference.mjs",
  "skills/pds-workspace/scripts/resolve-workspace.mjs",
];

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

function makeRgbaPng(
  width: number,
  height: number,
  pixelFn: (x: number, y: number) => [number, number, number, number],
): Buffer {
  const rows: Buffer[] = [];
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * 4);
    row[0] = 0; // filter None
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = pixelFn(x, y);
      const off = 1 + x * 4;
      row[off] = r;
      row[off + 1] = g;
      row[off + 2] = b;
      row[off + 3] = a;
    }
    rows.push(row);
  }
  const chunk = (type: string, data: Buffer): Buffer => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, "ascii");
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([len, typeBuf, data, crcBuf]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const idat = deflateSync(Buffer.concat(rows));
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function makeIndexedTrnsPng(
  width: number,
  height: number,
  indexFn: (x: number, y: number) => number,
): Buffer {
  const rows: Buffer[] = [];
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width);
    row[0] = 0;
    for (let x = 0; x < width; x++) row[1 + x] = indexFn(x, y) & 0xff;
    rows.push(row);
  }
  const chunk = (type: string, data: Buffer): Buffer => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, "ascii");
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([len, typeBuf, data, crcBuf]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 3; // indexed
  const plte = Buffer.from([255, 0, 0, 0, 80, 220]); // 0: red, 1: blue
  const trns = Buffer.from([0, 255]); // 0: alpha 0, 1: alpha 255
  const idat = deflateSync(Buffer.concat(rows));
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("PLTE", plte),
    chunk("tRNS", trns),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

describe("shipped runtime scripts", () => {
  it("enforces --help and exit code 2 on invalid arguments for every shipped script", () => {
    for (const script of SHIPPED_SCRIPTS) {
      const helpOut = execFileSync("node", [script, "--help"], { encoding: "utf8" });
      assert.match(helpOut, /Usage:/, `${script} --help missing Usage`);
      assert.match(helpOut, /Example:/, `${script} --help missing Example`);

      assert.throws(
        () => execFileSync("node", [script, "--nonexistent-flag"], { stdio: "pipe" }),
        (err: unknown) =>
          typeof err === "object" && err !== null && "status" in err && err.status === 2,
        `${script} should exit 2 on unknown flag`,
      );
    }
  });

  it("runs palette-engine, studio, workbench, compiler, and card HTML emitter end-to-end idempotently", () => {
    const tmp = makeTempDir("pds-e2e-");
    const wsDir = path.join(tmp, ".pro-designer", "workspace");
    mkdirSync(path.join(wsDir, "_cases_sandbox", "01-poster"), { recursive: true });
    copyFileSync("assets/icon.png", path.join(wsDir, "moodboard.png"));
    writeFileSync(
      path.join(wsDir, "aesthetic-decisions.md"),
      "# Decisions\n- Editorial Swiss grid.\n",
    );
    writeFileSync(
      path.join(wsDir, "_cases_sandbox", "01-poster", "index.html"),
      "<html><body>Poster</body></html>",
    );

    const palettePath = path.join(wsDir, "palette.json");
    const extract1 = JSON.parse(
      execFileSync(
        "node",
        [
          "skills/pds-theme-explorer/scripts/palette-engine.mjs",
          "extract",
          "--image",
          path.join(wsDir, "moodboard.png"),
          "--out",
          palettePath,
        ],
        { encoding: "utf8" },
      ),
    ) as { ok: boolean; polarity: string };
    assert.equal(extract1.ok, true);
    assert.equal(extract1.polarity, "single");
    const firstJson = readFileSync(palettePath, "utf8");

    // Repeated run is idempotent
    execFileSync("node", [
      "skills/pds-theme-explorer/scripts/palette-engine.mjs",
      "extract",
      "--image",
      path.join(wsDir, "moodboard.png"),
      "--out",
      palettePath,
    ]);
    assert.equal(readFileSync(palettePath, "utf8"), firstJson);

    const valRes = JSON.parse(
      execFileSync(
        "node",
        [
          "skills/pds-theme-explorer/scripts/palette-engine.mjs",
          "validate",
          "--palette",
          palettePath,
        ],
        { encoding: "utf8" },
      ),
    ) as { ok: boolean };
    assert.equal(valRes.ok, true);

    execFileSync("node", [
      "skills/pds-theme-explorer/scripts/palette-engine.mjs",
      "recompute",
      "--palette",
      palettePath,
    ]);

    const studioRes = JSON.parse(
      execFileSync(
        "node",
        ["skills/pds-theme-explorer/scripts/build-studio.mjs", "--workspace", wsDir],
        { encoding: "utf8" },
      ),
    ) as { ok: boolean; out: string; hasMoodboard: boolean };
    assert.equal(studioRes.ok, true);
    assert.equal(studioRes.hasMoodboard, true);
    const studioHtml = readFileSync(studioRes.out, "utf8");
    assert.ok(studioHtml.includes("Pro Designer — Oklch Palette Studio"));
    assert.ok(studioHtml.includes("pointermove"));
    assert.ok(studioHtml.includes("swapTargetSelect"));
    assert.ok(studioHtml.includes("apcaLc"));

    const wbRes = JSON.parse(
      execFileSync(
        "node",
        ["skills/pds-theme-explorer/scripts/build-workbench.mjs", "--workspace", wsDir],
        { encoding: "utf8" },
      ),
    ) as { ok: boolean; out: string; cases: string[] };
    assert.equal(wbRes.ok, true);
    assert.deepEqual(wbRes.cases, ["01-poster"]);
    assert.ok(readFileSync(wbRes.out, "utf8").includes("01-poster"));

    // Compile theme
    const themeDir = path.join(tmp, "compiled-theme");
    const compRes = JSON.parse(
      execFileSync(
        "node",
        [
          "skills/pds-theme-compiler/scripts/compile-theme.mjs",
          "--workspace",
          wsDir,
          "--out",
          themeDir,
          "--name",
          "swiss-ember",
        ],
        { encoding: "utf8" },
      ),
    ) as { ok: boolean };
    assert.equal(compRes.ok, true);
    assert.ok(existsSync(path.join(themeDir, "tokens", "theme.css")));
    assert.ok(existsSync(path.join(themeDir, "DESIGN.md")));
    assert.ok(existsSync(path.join(themeDir, "visuals", "moodboard.png")));

    const designMdText = readFileSync(path.join(themeDir, "DESIGN.md"), "utf8");
    assert.ok(designMdText.includes("Area Weight"));
    assert.ok(designMdText.includes("APCA Lc"));
    assert.ok(designMdText.includes("chromaPeakL"));
    const lintCompiled = JSON.parse(
      execFileSync(
        "node",
        [
          "skills/design-md/scripts/design-md.mjs",
          "lint",
          "--file",
          path.join(themeDir, "DESIGN.md"),
        ],
        { encoding: "utf8" },
      ),
    ) as { ok: boolean; summary: { errors: number } };
    assert.equal(lintCompiled.ok, true);
    assert.equal(lintCompiled.summary.errors, 0);

    // Render card --emit-html
    const cardHtmlPath = path.join(tmp, "card.html");
    const cardRes = JSON.parse(
      execFileSync(
        "node",
        [
          "skills/pds-theme-compiler/scripts/render-palette-card.mjs",
          "--palette",
          path.join(themeDir, "tokens", "palette.json"),
          "--emit-html",
          cardHtmlPath,
        ],
        { encoding: "utf8" },
      ),
    ) as { ok: boolean };
    assert.equal(cardRes.ok, true);
    assert.ok(readFileSync(cardHtmlPath, "utf8").includes("Oklch 50–950 Tonal Scales"));

    // Verify theme skill passes with SKILL.md, then fails if template code leaks in
    writeFileSync(
      path.join(themeDir, "SKILL.md"),
      "---\nname: swiss-ember\ndescription: Swiss ember theme.\n---\n# Theme\n",
    );
    const verifyOk = JSON.parse(
      execFileSync(
        "node",
        ["skills/pds-theme-compiler/scripts/compile-theme.mjs", "--verify-only", "--dir", themeDir],
        { encoding: "utf8" },
      ),
    ) as { ok: boolean };
    assert.equal(verifyOk.ok, true);

    writeFileSync(path.join(themeDir, "leaked.tsx"), "export const Bad = () => <div />;");
    assert.throws(
      () =>
        execFileSync(
          "node",
          [
            "skills/pds-theme-compiler/scripts/compile-theme.mjs",
            "--verify-only",
            "--dir",
            themeDir,
          ],
          { stdio: "pipe" },
        ),
      (err: unknown) =>
        typeof err === "object" && err !== null && "status" in err && err.status === 1,
    );
    rmSync(path.join(themeDir, "leaked.tsx"));
    mkdirSync(path.join(themeDir, "_references"), { recursive: true });
    copyFileSync("assets/icon.png", path.join(themeDir, "_references", "raw.png"));
    assert.throws(
      () =>
        execFileSync(
          "node",
          [
            "skills/pds-theme-compiler/scripts/compile-theme.mjs",
            "--verify-only",
            "--dir",
            themeDir,
          ],
          { stdio: "pipe" },
        ),
      (err: unknown) =>
        typeof err === "object" && err !== null && "status" in err && err.status === 1,
    );
  });

  it("enforces HANDOFF.md 5-section structure and blocks >3-line HTML/JSX template trees", () => {
    const tmp = makeTempDir("pds-handoff-");
    const handoffDir = path.join(tmp, "handoff");
    mkdirSync(path.join(handoffDir, "snapshots"), { recursive: true });
    copyFileSync("assets/icon.png", path.join(handoffDir, "snapshots", "desktop.png"));

    const validHandoff = [
      "# Dashboard Handoff",
      "",
      "## Visual Truth Snapshots",
      "- Desktop: [snapshots/desktop.png](./snapshots/desktop.png)",
      "",
      "## Verified Stack & Base Primitives",
      "- React 19 + Tailwind CSS + `@/components/ui/card`",
      "",
      "## Layout & Token Mapping",
      "- Header grid uses `--pds-canvas` and `--pds-ink`",
      "",
      "## Motion & Material Parameter Dictionary",
      "```json",
      '{ "stiffness": 280, "damping": 26, "mass": 1 }',
      "```",
      "",
      "## Unprototyped Edge-Case Fallback",
      "- Empty/error states follow the mounted Theme Skill rationale and tokens.",
    ].join("\n");

    writeFileSync(path.join(handoffDir, "HANDOFF.md"), validHandoff);
    const okOut = JSON.parse(
      execFileSync(
        "node",
        [
          "skills/pds-handoff/scripts/capture-and-verify.mjs",
          "verify",
          "--handoff-dir",
          handoffDir,
        ],
        { encoding: "utf8" },
      ),
    ) as { ok: boolean };
    assert.equal(okOut.ok, true);

    const leakyHandoff = `${validHandoff}\n\n\`\`\`tsx\n<div>\n  <header>\n    <h1>Title</h1>\n  </header>\n</div>\n\`\`\`\n`;
    writeFileSync(path.join(handoffDir, "HANDOFF.md"), leakyHandoff);
    assert.throws(
      () =>
        execFileSync(
          "node",
          [
            "skills/pds-handoff/scripts/capture-and-verify.mjs",
            "verify",
            "--handoff-dir",
            handoffDir,
          ],
          { stdio: "pipe" },
        ),
      (err: unknown) =>
        typeof err === "object" && err !== null && "status" in err && err.status === 1,
    );
  });

  it("runs typography-mechanics type-engine filter, scale, metrics, and specimen", () => {
    const tmp = makeTempDir("pds-type-");
    const filterRes = JSON.parse(
      execFileSync(
        "node",
        [
          "skills/typography-mechanics/scripts/type-engine.mjs",
          "filter",
          "--script",
          "cjk-sc",
          "--variable",
          "true",
        ],
        { encoding: "utf8" },
      ),
    ) as { ok: boolean; count: number };
    assert.equal(filterRes.ok, true);
    assert.ok(filterRes.count >= 2);

    const scaleCss = path.join(tmp, "type-scale.css");
    const scaleRes = JSON.parse(
      execFileSync(
        "node",
        [
          "skills/typography-mechanics/scripts/type-engine.mjs",
          "scale",
          "--base-px",
          "16",
          "--max-px",
          "20",
          "--ratio",
          "1.25",
          "--out-css",
          scaleCss,
        ],
        { encoding: "utf8" },
      ),
    ) as { ok: boolean };
    assert.equal(scaleRes.ok, true);
    assert.ok(readFileSync(scaleCss, "utf8").includes("clamp("));

    const metricsRes = JSON.parse(
      execFileSync(
        "node",
        [
          "skills/typography-mechanics/scripts/type-engine.mjs",
          "metrics",
          "--primary-x-height",
          "0.545",
          "--fallback-x-height",
          "0.518",
        ],
        { encoding: "utf8" },
      ),
    ) as { ok: boolean; css: string };
    assert.equal(metricsRes.ok, true);
    assert.ok(metricsRes.css.includes("size-adjust:"));

    const specPath = path.join(tmp, "type-specimen.html");
    const specRes = JSON.parse(
      execFileSync(
        "node",
        [
          "skills/typography-mechanics/scripts/type-engine.mjs",
          "specimen",
          "--fonts",
          "Inter,Newsreader",
          "--out",
          specPath,
        ],
        { encoding: "utf8" },
      ),
    ) as { ok: boolean };
    assert.equal(specRes.ok, true);
    assert.ok(readFileSync(specPath, "utf8").includes("Pro Designer — Type Specimen"));
  });

  it("runs oklch-color-ops solve-contrast, derive, and audit-css", () => {
    const tmp = makeTempDir("pds-color-ops-");
    const solveRes = JSON.parse(
      execFileSync(
        "node",
        [
          "skills/oklch-color-ops/scripts/color-ops.mjs",
          "solve-contrast",
          "--fg",
          "#F0562A",
          "--bg",
          "#F6F3EC",
          "--target-apca",
          "60",
        ],
        { encoding: "utf8" },
      ),
    ) as { ok: boolean; solutions: Array<{ direction: string; apcaLc: number }> };
    assert.equal(solveRes.ok, true);
    assert.ok(solveRes.solutions.some((s) => s.direction === "darker" && s.apcaLc >= 60));

    const outCss = path.join(tmp, "derived.css");
    const deriveRes = JSON.parse(
      execFileSync(
        "node",
        [
          "skills/oklch-color-ops/scripts/color-ops.mjs",
          "derive",
          "--anchor",
          "#2563EB",
          "--chart-count",
          "6",
          "--out-css",
          outCss,
        ],
        { encoding: "utf8" },
      ),
    ) as { ok: boolean; chart: unknown[] };
    assert.equal(deriveRes.ok, true);
    assert.equal(deriveRes.chart.length, 6);
    assert.ok(readFileSync(outCss, "utf8").includes("--pds-chart-1:"));

    writeFileSync(
      path.join(tmp, "legacy.css"),
      ".a { color: #777777; } .b { color: #797979; } .c { color: #111111; }\n",
    );
    const auditRes = JSON.parse(
      execFileSync(
        "node",
        ["skills/oklch-color-ops/scripts/color-ops.mjs", "audit-css", "--dir", tmp],
        { encoding: "utf8" },
      ),
    ) as { ok: boolean; clusterCount: number };
    assert.equal(auditRes.ok, true);
    assert.equal(auditRes.clusterCount, 1);
  });

  it("runs accessibility-audit palette CVD/contrast checks and motion flash checks", () => {
    const tmp = makeTempDir("pds-a11y-");
    const palettePath = path.join(tmp, "palette.json");
    copyFileSync("assets/icon.png", path.join(tmp, "moodboard.png"));
    execFileSync("node", [
      "skills/pds-theme-explorer/scripts/palette-engine.mjs",
      "extract",
      "--image",
      path.join(tmp, "moodboard.png"),
      "--out",
      palettePath,
    ]);

    const palOut = JSON.parse(
      execFileSync(
        "node",
        [
          "skills/accessibility-audit/scripts/a11y-audit.mjs",
          "palette",
          "--palette",
          palettePath,
          "--medium",
          "web",
        ],
        { encoding: "utf8" },
      ),
    ) as { ok: boolean; contrastResults: unknown[] };
    assert.equal(palOut.ok, true);
    assert.ok(palOut.contrastResults.length >= 3);

    assert.throws(
      () =>
        execFileSync(
          "node",
          [
            "skills/accessibility-audit/scripts/a11y-audit.mjs",
            "motion",
            "--flashes-per-sec",
            "5",
            "--luma-delta",
            "0.4",
          ],
          { stdio: "pipe" },
        ),
      (err: unknown) =>
        typeof err === "object" && err !== null && "status" in err && err.status === 1,
    );
  });

  it("runs design-md scaffold, lint, diff, and export cleanly", () => {
    const tmp = makeTempDir("pds-designmd-");
    const doc1 = path.join(tmp, "DESIGN.md");
    const doc2 = path.join(tmp, "DESIGN-v2.md");

    execFileSync("node", [
      "skills/design-md/scripts/design-md.mjs",
      "scaffold",
      "--name",
      "Swiss Craft",
      "--out",
      doc1,
    ]);
    const lint1 = JSON.parse(
      execFileSync("node", ["skills/design-md/scripts/design-md.mjs", "lint", "--file", doc1], {
        encoding: "utf8",
      }),
    ) as { ok: boolean; summary: { errors: number } };
    assert.equal(lint1.ok, true);
    assert.equal(lint1.summary.errors, 0);

    const updated = readFileSync(doc1, "utf8").replace(
      'ink: "#14161D"',
      'ink: "#14161D"\n  accent: "{colors.primary}"',
    );
    writeFileSync(doc2, updated);
    const diffRes = JSON.parse(
      execFileSync(
        "node",
        ["skills/design-md/scripts/design-md.mjs", "diff", "--before", doc1, "--after", doc2],
        { encoding: "utf8" },
      ),
    ) as { ok: boolean; regression: boolean; tokens: { colors: { added: string[] } } };
    assert.equal(diffRes.ok, true);
    assert.equal(diffRes.regression, false);
    assert.deepEqual(diffRes.tokens.colors.added, ["accent"]);

    for (const fmt of ["dtcg", "css-tailwind", "json-tailwind", "css-vars"]) {
      const expRes = JSON.parse(
        execFileSync(
          "node",
          ["skills/design-md/scripts/design-md.mjs", "export", "--file", doc2, "--format", fmt],
          { encoding: "utf8" },
        ),
      ) as { ok: boolean; content: string };
      assert.equal(expRes.ok, true);
      assert.ok(expRes.content.length > 20);
    }

    const badDoc = path.join(tmp, "BAD.md");
    writeFileSync(
      badDoc,
      [
        "---",
        "name: Broken",
        "colors:",
        '  primary-light: "#eee"',
        "  primary:",
        '    light: "#fff"',
        '  accent: "{colors.does-not-exist}"',
        "---",
        "",
        "## Colors",
        "## Overview",
      ].join("\n"),
    );
    assert.throws(
      () =>
        execFileSync("node", ["skills/design-md/scripts/design-md.mjs", "lint", "--file", badDoc], {
          stdio: "pipe",
        }),
      (err: unknown) =>
        typeof err === "object" && err !== null && "status" in err && err.status === 1,
    );
  });

  it("runs pds-design-distiller image telemetry (single and multi-ref) and seed-workspace", () => {
    const tmp = makeTempDir("pds-distill-");
    const wsDir = path.join(tmp, ".pro-designer", "workspace");
    const refImg = path.join(tmp, "poster.png");
    copyFileSync("assets/icon.png", refImg);
    const telemetryPath = path.join(tmp, "telemetry.json");

    const imgRes = JSON.parse(
      execFileSync(
        "node",
        [
          "skills/pds-design-distiller/scripts/distill-reference.mjs",
          "image",
          "--input",
          `${refImg},${refImg}`,
          "--out",
          telemetryPath,
        ],
        { encoding: "utf8" },
      ),
    ) as { ok: boolean; count: number };
    assert.equal(imgRes.ok, true);
    assert.equal(imgRes.count, 2);

    const telemetry = JSON.parse(readFileSync(telemetryPath, "utf8")) as {
      mode: string;
      references: unknown[];
    };
    assert.equal(telemetry.mode, "multi-reference");
    assert.equal(telemetry.references.length, 2);

    const seedRes = JSON.parse(
      execFileSync(
        "node",
        [
          "skills/pds-design-distiller/scripts/distill-reference.mjs",
          "seed-workspace",
          "--telemetry",
          telemetryPath,
          "--workspace",
          wsDir,
          "--hue-shift",
          "35",
          "--flip-polarity",
          "--polarity",
          "dual",
        ],
        { encoding: "utf8" },
      ),
    ) as { ok: boolean; palettePath: string; referencesDir: string; polarity: string };
    assert.equal(seedRes.ok, true);
    assert.equal(seedRes.polarity, "dual");
    assert.ok(existsSync(seedRes.referencesDir));

    const valRes = JSON.parse(
      execFileSync(
        "node",
        [
          "skills/pds-theme-explorer/scripts/palette-engine.mjs",
          "validate",
          "--palette",
          seedRes.palettePath,
        ],
        { encoding: "utf8" },
      ),
    ) as { ok: boolean };
    assert.equal(valRes.ok, true);
    const seededPal = JSON.parse(readFileSync(seedRes.palettePath, "utf8")) as {
      contrastAudit: { inkOnSurface: { apcaLc: number } };
    };
    assert.ok(seededPal.contrastAudit.inkOnSurface.apcaLc >= 60);
  });

  it("hardens design-md against unquoted hex, empty groups, cycles, @google exemption, and >10k stdout", () => {
    const tmp = makeTempDir("pds-designmd-sec-");

    // 1. Unquoted hex color, empty group, and circular token reference
    const badYaml = path.join(tmp, "BAD-TOKENS.md");
    writeFileSync(
      badYaml,
      [
        "---",
        "name: Bad Tokens",
        "colors:",
        "  raw: #ff00aa",
        "  empty:",
        '  a: "{colors.b}"',
        '  b: "{colors.a}"',
        "---",
        "",
        "## Overview",
        "## Colors",
        "## Typography",
        "## Layout",
        "## Elevation & Depth",
        "## Shapes",
        "## Motion & Micro-interaction",
        "## Voice & Content Strategy",
        "## Components",
        "## Do's and Don'ts",
      ].join("\n"),
    );
    let stderrOrStdout = "";
    assert.throws(
      () =>
        execFileSync(
          "node",
          ["skills/design-md/scripts/design-md.mjs", "lint", "--file", badYaml],
          {
            encoding: "utf8",
            stdio: "pipe",
          },
        ),
      (err: unknown) => {
        if (typeof err === "object" && err !== null && "stdout" in err) {
          stderrOrStdout = String((err as { stdout?: unknown }).stdout ?? "");
        }
        return typeof err === "object" && err !== null && "status" in err && err.status === 1;
      },
    );
    assert.match(stderrOrStdout, /unquoted-hex-color/);
    assert.match(stderrOrStdout, /empty-token-group/);
    assert.match(stderrOrStdout, /circular-token-ref/);

    // 2. Indentless list item + @google/design.md exemption + typography/motion export + bounded stdout
    const okDoc = path.join(tmp, "OK.md");
    const extraColors = Array.from({ length: 160 }, (_, i) => `  swatch-${i}: "#112233"`).join(
      "\n",
    );
    writeFileSync(
      okDoc,
      [
        "---",
        "name: Google Spec Test",
        "omitted:",
        "- components",
        "colors:",
        '  primary: "#0F172A"',
        extraColors,
        "typography:",
        "  display:",
        '    fontFamily: "Inter"',
        '    fontSize: "2rem"',
        '    lineHeight: "1.1"',
        "motion:",
        "  easeStandard:",
        '    duration: "200ms"',
        '    easing: "cubic-bezier(0.2, 0, 0, 1)"',
        "---",
        "",
        "Inherits base primitives from @google/design.md.",
        "",
        "## Overview",
        "## Colors",
        "## Typography",
        "## Layout",
        "## Elevation & Depth",
        "## Shapes",
        "## Motion & Micro-interaction",
        "## Voice & Content Strategy",
        "## Do's and Don'ts",
      ].join("\n"),
    );
    const lintRes = JSON.parse(
      execFileSync("node", ["skills/design-md/scripts/design-md.mjs", "lint", "--file", okDoc], {
        encoding: "utf8",
      }),
    ) as { ok: boolean; summary: { errors: number } };
    assert.equal(lintRes.ok, true);
    assert.equal(lintRes.summary.errors, 0);

    for (const fmt of ["dtcg", "css-vars", "css-tailwind"]) {
      const expRaw = execFileSync(
        "node",
        ["skills/design-md/scripts/design-md.mjs", "export", "--file", okDoc, "--format", fmt],
        { encoding: "utf8" },
      );
      assert.ok(expRaw.length <= 10_000, `${fmt} stdout exceeded 10k chars (${expRaw.length})`);
      const expJson = JSON.parse(expRaw) as { ok: boolean; content: string };
      assert.equal(expJson.ok, true);
    }

    const outCss = path.join(tmp, "out.css");
    execFileSync("node", [
      "skills/design-md/scripts/design-md.mjs",
      "export",
      "--file",
      okDoc,
      "--format",
      "css-vars",
      "--out",
      outCss,
    ]);
    const cssText = readFileSync(outCss, "utf8");
    assert.match(cssText, /--typography-display-font-family|--typo-display|Inter/);
    assert.match(cssText, /ease-standard|200ms/);
  });

  it("hardens explorer, compiler, card renderer, and distiller against XSS, leakage, transparency, and polarity bugs", () => {
    const tmp = makeTempDir("pds-core-sec-");
    const ws = path.join(tmp, ".pro-designer", "workspace");
    mkdirSync(path.join(ws, "_cases_sandbox", "motion-vid"), { recursive: true });
    mkdirSync(path.join(ws, "_cases_sandbox", "web-preview"), { recursive: true });
    writeFileSync(
      path.join(ws, "_cases_sandbox", "motion-vid", "loop.mp4"),
      Buffer.from("fake-mp4"),
    );
    writeFileSync(path.join(ws, "_cases_sandbox", "web-preview", "index.html"), "<h1>Web</h1>\n");
    copyFileSync("assets/icon.png", path.join(ws, "moodboard.png"));

    // 1. palette-engine extract + dual polarity validate
    const palPath = path.join(ws, "palette.json");
    execFileSync("node", [
      "skills/pds-theme-explorer/scripts/palette-engine.mjs",
      "extract",
      "--image",
      path.join(ws, "moodboard.png"),
      "--out",
      palPath,
      "--polarity",
      "dual",
    ]);
    const pal = JSON.parse(readFileSync(palPath, "utf8")) as {
      polarity: string;
      roles: Record<string, unknown>;
      alternateRoles: Record<string, { oklch: { l: number; c: number; h: number } }>;
      themeName?: string;
    };
    assert.equal(pal.polarity, "dual");
    assert.ok(pal.alternateRoles?.ink);
    pal.themeName = '</script><img src=x onerror="alert(1)">';
    writeFileSync(palPath, JSON.stringify(pal, null, 2));

    // 2. build-studio & build-workbench XSS + video handling
    const studioPath = path.join(ws, "studio.html");
    const wbPath = path.join(ws, "workbench.html");
    execFileSync("node", [
      "skills/pds-theme-explorer/scripts/build-studio.mjs",
      "--workspace",
      ws,
      "--out",
      studioPath,
    ]);
    execFileSync("node", [
      "skills/pds-theme-explorer/scripts/build-workbench.mjs",
      "--workspace",
      ws,
      "--out",
      wbPath,
    ]);
    const studioHtml = readFileSync(studioPath, "utf8");
    const wbHtml = readFileSync(wbPath, "utf8");
    assert.equal(studioHtml.includes('<img src=x onerror="alert(1)">'), false);
    assert.equal(studioHtml.includes("</script><img"), false);
    assert.match(wbHtml, /<video[^>]+loop\.mp4/);
    assert.match(wbHtml, /sandbox="allow-scripts"/);

    // 3. compile-theme: dark-first dual polarity + quoted YAML name + .cjs leakage detection
    const darkFirstPal = JSON.parse(readFileSync(palPath, "utf8")) as {
      polarity: string;
      roles: Record<string, { oklch: { l: number; c: number; h: number } }>;
      alternateRoles: Record<string, { oklch: { l: number; c: number; h: number } }>;
    };
    const origRoles = darkFirstPal.roles;
    darkFirstPal.roles = darkFirstPal.alternateRoles;
    darkFirstPal.alternateRoles = origRoles;
    if ((darkFirstPal.roles.canvas?.oklch.l ?? 0.2) >= 0.55) {
      darkFirstPal.roles.canvas = {
        ...(darkFirstPal.roles.canvas as object),
        oklch: { l: 0.14, c: 0.01, h: 240 },
      } as {
        oklch: { l: number; c: number; h: number };
      };
    }
    writeFileSync(palPath, JSON.stringify(darkFirstPal, null, 2));
    writeFileSync(
      path.join(ws, "aesthetic-decisions.md"),
      "Notes from _cases_sandbox.\n```yaml\nkey: value\n```\n",
    );
    const themeDir = path.join(tmp, "compiled-theme");
    execFileSync("node", [
      "skills/pds-theme-compiler/scripts/compile-theme.mjs",
      "--workspace",
      ws,
      "--out",
      themeDir,
      "--name",
      "Obsidian: #01 Edition",
    ]);
    const themeCss = readFileSync(path.join(themeDir, "tokens", "theme.css"), "utf8");
    assert.match(themeCss, /\[data-theme="light"\]/);
    const compiledDesignMd = readFileSync(path.join(themeDir, "DESIGN.md"), "utf8");
    assert.match(compiledDesignMd, /name:\s*"Obsidian: #01 Edition"/);
    assert.equal(compiledDesignMd.includes("_cases_sandbox"), false);
    assert.equal(compiledDesignMd.includes("```yaml\nkey: value"), false);

    // .cjs leakage fails --verify-only
    writeFileSync(
      path.join(themeDir, "SKILL.md"),
      "---\nname: obsidian-01-edition\ndescription: Obsidian theme. Not for unrelated apps.\n---\n# Obsidian\n",
    );
    writeFileSync(path.join(themeDir, "bad-helper.cjs"), "module.exports = {};\n");
    assert.throws(
      () =>
        execFileSync(
          "node",
          [
            "skills/pds-theme-compiler/scripts/compile-theme.mjs",
            "--verify-only",
            "--dir",
            themeDir,
          ],
          { stdio: "pipe" },
        ),
      (err: unknown) =>
        typeof err === "object" && err !== null && "status" in err && err.status === 1,
    );

    // 4. render-palette-card rejects out-of-workspace moodboardRef
    const outsidePng = path.join(tmp, "outside.png");
    copyFileSync("assets/icon.png", outsidePng);
    const cardPal = JSON.parse(readFileSync(palPath, "utf8")) as { moodboardRef?: string };
    cardPal.moodboardRef = "../../outside.png";
    writeFileSync(palPath, JSON.stringify(cardPal, null, 2));
    assert.throws(
      () =>
        execFileSync(
          "node",
          [
            "skills/pds-theme-compiler/scripts/render-palette-card.mjs",
            "--palette",
            palPath,
            "--emit-html",
            path.join(ws, "card.html"),
          ],
          { stdio: "pipe" },
        ),
      (err: unknown) =>
        typeof err === "object" && err !== null && "status" in err && err.status === 1,
    );

    // 5. distill-reference skips alpha === 0 pixels in RGBA PNGs
    const rgbaPngPath = path.join(tmp, "transparent-red-opaque-blue.png");
    const pngBuf = makeRgbaPng(16, 16, (x) => (x < 12 ? [255, 0, 0, 0] : [0, 80, 220, 255]));
    writeFileSync(rgbaPngPath, pngBuf);
    const telPath = path.join(tmp, "rgba-tel.json");
    execFileSync("node", [
      "skills/pds-design-distiller/scripts/distill-reference.mjs",
      "image",
      "--input",
      rgbaPngPath,
      "--out",
      telPath,
    ]);
    const tel = JSON.parse(readFileSync(telPath, "utf8")) as {
      references: Array<{ roles: Record<string, { srgbHex: string; oklch: { h: number } }> }>;
    };
    const hexes = Object.values(tel.references[0]?.roles ?? {}).map((r) => r.srgbHex.toUpperCase());
    assert.ok(hexes.includes("#0050DC"));
    assert.equal(
      hexes.some((h) => h === "#FF0000"),
      false,
    );
  });

  it("hardens craft scripts and handoff verifier against injection, math edge cases, and bypasses", () => {
    const tmp = makeTempDir("pds-craft-sec-");

    // 1. type-engine: CSS injection rejection, non-inverting negative steps, static vs variable <head> links
    assert.throws(
      () =>
        execFileSync(
          "node",
          [
            "skills/typography-mechanics/scripts/type-engine.mjs",
            "metrics",
            "--primary-x-height",
            "0.5",
            "--fallback-x-height",
            "0.5",
            "--family",
            'Bad";*{}/*',
          ],
          { stdio: "pipe" },
        ),
      (err: unknown) =>
        typeof err === "object" && err !== null && "status" in err && err.status === 2,
    );

    const negScale = JSON.parse(
      execFileSync(
        "node",
        [
          "skills/typography-mechanics/scripts/type-engine.mjs",
          "scale",
          "--base-px",
          "16",
          "--max-px",
          "16",
          "--ratio",
          "1.25",
        ],
        { encoding: "utf8" },
      ),
    ) as { tokens: Record<string, { minPx: number; maxPx: number; clamp: string }> };
    const neg2 = negScale.tokens["--pds-type-step--2"];
    assert.ok(neg2);
    assert.ok(neg2.minPx <= neg2.maxPx);
    assert.equal(neg2.clamp.includes("+ -"), false);

    const specHtmlPath = path.join(tmp, "spec.html");
    execFileSync("node", [
      "skills/typography-mechanics/scripts/type-engine.mjs",
      "specimen",
      "--fonts",
      "Inter,Instrument Serif",
      "--out",
      specHtmlPath,
    ]);
    const specHtml = readFileSync(specHtmlPath, "utf8");
    const headEnd = specHtml.indexOf("</head>");
    assert.ok(specHtml.slice(0, headEnd).includes("family=Inter:wght@300..800"));
    assert.ok(specHtml.slice(0, headEnd).includes("family=Instrument+Serif&display=swap"));

    // 2. color-ops: signed hue + quantized sRGB check + #RRGGBBAA matching
    const deriv = JSON.parse(
      execFileSync(
        "node",
        [
          "skills/oklch-color-ops/scripts/color-ops.mjs",
          "derive",
          "--anchor",
          "oklch(0.6 0.14 -25)",
        ],
        { encoding: "utf8" },
      ),
    ) as { ok: boolean; chart: Array<{ oklch: string }> };
    assert.equal(deriv.ok, true);
    assert.match(deriv.chart[0]?.oklch ?? "", /335/);

    const solve = JSON.parse(
      execFileSync(
        "node",
        [
          "skills/oklch-color-ops/scripts/color-ops.mjs",
          "solve-contrast",
          "--fg",
          "#808080",
          "--bg",
          "#FFFFFF",
          "--target-apca",
          "60",
          "--target-wcag",
          "4.5",
        ],
        { encoding: "utf8" },
      ),
    ) as { solutions: Array<{ direction: string; apcaLc: number; wcagRatio: number }> };
    assert.ok(solve.solutions.some((s) => s.apcaLc >= 60 && s.wcagRatio >= 4.5));

    const cssAlphaDir = path.join(tmp, "css-alpha");
    mkdirSync(cssAlphaDir, { recursive: true });
    writeFileSync(path.join(cssAlphaDir, "a.css"), ".x{color:#11223380;} .y{color:#112233ff;}\n");
    const alphaAudit = JSON.parse(
      execFileSync(
        "node",
        ["skills/oklch-color-ops/scripts/color-ops.mjs", "audit-css", "--dir", cssAlphaDir],
        { encoding: "utf8" },
      ),
    ) as { uniqueLiterals: number };
    assert.equal(alphaAudit.uniqueLiterals, 2);

    // 3. a11y-audit palette: numeric L fixOptions & alternateRoles auditing
    const dualPalPath = path.join(tmp, "dual-pal.json");
    writeFileSync(
      dualPalPath,
      JSON.stringify({
        polarity: "dual",
        roles: {
          ink: { oklch: { l: 0.2, c: 0, h: 0 }, linearRgb: [0.015, 0.015, 0.015] },
          canvas: { oklch: { l: 0.98, c: 0, h: 0 }, linearRgb: [0.95, 0.95, 0.95] },
          surface: { oklch: { l: 0.95, c: 0, h: 0 }, linearRgb: [0.89, 0.89, 0.89] },
        },
        alternateRoles: {
          ink: { oklch: { l: 0.52, c: 0.02, h: 240 }, linearRgb: [0.14, 0.14, 0.16] },
          canvas: { oklch: { l: 0.45, c: 0.01, h: 240 }, linearRgb: [0.09, 0.09, 0.1] },
          surface: { oklch: { l: 0.48, c: 0.01, h: 240 }, linearRgb: [0.11, 0.11, 0.12] },
        },
      }),
    );
    let a11yStdout = "";
    assert.throws(
      () =>
        execFileSync(
          "node",
          [
            "skills/accessibility-audit/scripts/a11y-audit.mjs",
            "palette",
            "--palette",
            dualPalPath,
          ],
          { encoding: "utf8", stdio: "pipe" },
        ),
      (err: unknown) => {
        if (typeof err === "object" && err !== null && "stdout" in err) {
          a11yStdout = String((err as { stdout?: unknown }).stdout ?? "");
        }
        return typeof err === "object" && err !== null && "status" in err && err.status === 1;
      },
    );
    const a11yJson = JSON.parse(a11yStdout) as {
      contrastResults: Array<{ pair: string; status: string; fixOptions: string[] }>;
    };
    const altFail = a11yJson.contrastResults.find(
      (r) => r.pair === "alternate.ink on alternate.canvas",
    );
    assert.ok(altFail);
    assert.equal(altFail.status, "fail_body");
    assert.ok(altFail.fixOptions.some((o) => /L\s*[<>]=?\s*0\.\d+/.test(o)));

    // 4. capture-and-verify: headings, snapshot requirement, TS generics, 1-line HTML, unclosed fence, --viewports traversal
    const handoffDir = path.join(tmp, "handoff-sec");
    mkdirSync(path.join(handoffDir, "snapshots", "nested"), { recursive: true });
    copyFileSync("assets/icon.png", path.join(handoffDir, "snapshots", "nested", "mobile.png"));

    const goodTsDoc = [
      "# Handoff",
      "",
      "## Visual Truth Snapshots",
      "![mobile](snapshots/nested/mobile.png)",
      "",
      "## Verified Stack & Base Primitives",
      "```ts",
      "const items: Array<string> = [];",
      "type MapBox = Record<string, Promise<number>>;",
      "const fn = (a: Map<string, Set<number>>) => a;",
      "return items;",
      "```",
      "",
      "## Layout & Token Mapping",
      "- Grid specs",
      "",
      "## Motion & Material Parameter Dictionary",
      "- Spring defaults",
      "",
      "## Unprototyped Edge-Case Fallback",
      "- Fallback rules",
    ].join("\n");
    writeFileSync(path.join(handoffDir, "HANDOFF.md"), goodTsDoc);
    const tsOk = JSON.parse(
      execFileSync(
        "node",
        [
          "skills/pds-handoff/scripts/capture-and-verify.mjs",
          "verify",
          "--handoff-dir",
          handoffDir,
        ],
        { encoding: "utf8" },
      ),
    ) as { ok: boolean };
    assert.equal(tsOk.ok, true);

    const oneLineHtmlDoc = `${goodTsDoc}\n\n\`\`\`html\n<div><header><nav><a><b><span>x</span></b></a></nav></header></div>\n\`\`\`\n`;
    writeFileSync(path.join(handoffDir, "HANDOFF.md"), oneLineHtmlDoc);
    assert.throws(
      () =>
        execFileSync(
          "node",
          [
            "skills/pds-handoff/scripts/capture-and-verify.mjs",
            "verify",
            "--handoff-dir",
            handoffDir,
          ],
          { stdio: "pipe" },
        ),
      (err: unknown) =>
        typeof err === "object" && err !== null && "status" in err && err.status === 1,
    );

    const unclosedDoc = `${goodTsDoc}\n\n\`\`\`ts\nconst x = 1;\n`;
    writeFileSync(path.join(handoffDir, "HANDOFF.md"), unclosedDoc);
    assert.throws(
      () =>
        execFileSync(
          "node",
          [
            "skills/pds-handoff/scripts/capture-and-verify.mjs",
            "verify",
            "--handoff-dir",
            handoffDir,
          ],
          { stdio: "pipe" },
        ),
      (err: unknown) =>
        typeof err === "object" && err !== null && "status" in err && err.status === 1,
    );

    assert.throws(
      () =>
        execFileSync(
          "node",
          [
            "skills/pds-handoff/scripts/capture-and-verify.mjs",
            "capture",
            "--url",
            "http://127.0.0.1:3000",
            "--handoff-dir",
            handoffDir,
            "--viewports",
            "../evil",
          ],
          { stdio: "pipe" },
        ),
      (err: unknown) =>
        typeof err === "object" && err !== null && "status" in err && err.status === 2,
    );
  });

  it("enforces tRNS PNG transparency, APCA-W3 ^2.4 accuracy, fail-closed a11y, lint bounds, and atomic compiler writes", () => {
    const tmp = makeTempDir("pds-audit-v2-");

    // 1. Indexed PNG tRNS skipped in both distiller and palette-engine
    const trnsPng = path.join(tmp, "indexed-trns.png");
    writeFileSync(
      trnsPng,
      makeIndexedTrnsPng(16, 16, (x) => (x < 12 ? 0 : 1)),
    );
    const telOut = path.join(tmp, "trns-tel.json");
    execFileSync("node", [
      "skills/pds-design-distiller/scripts/distill-reference.mjs",
      "image",
      "--input",
      trnsPng,
      "--out",
      telOut,
    ]);
    const tel = JSON.parse(readFileSync(telOut, "utf8")) as {
      references: Array<{ roles: Record<string, { srgbHex: string }> }>;
    };
    const telHexes = Object.values(tel.references[0]?.roles ?? {}).map((r) =>
      r.srgbHex.toUpperCase(),
    );
    assert.ok(telHexes.includes("#0050DC"));
    assert.equal(telHexes.includes("#FF0000"), false);

    const palOut = path.join(tmp, "trns-pal.json");
    execFileSync("node", [
      "skills/pds-theme-explorer/scripts/palette-engine.mjs",
      "extract",
      "--image",
      trnsPng,
      "--out",
      palOut,
    ]);
    const extPal = JSON.parse(readFileSync(palOut, "utf8")) as {
      roles: Record<string, { srgbHex: string }>;
    };
    const extHexes = Object.values(extPal.roles).map((r) => r.srgbHex.toUpperCase());
    assert.ok(extHexes.includes("#0050DC"));
    assert.equal(extHexes.includes("#FF0000"), false);

    // 2. a11y-audit fails closed on {} and uses APCA-W3 ^2.4 curve (#ADADAD on #000000 -> ~57.9 < 60)
    const emptyPalPath = path.join(tmp, "empty-pal.json");
    writeFileSync(emptyPalPath, "{}");
    assert.throws(
      () =>
        execFileSync(
          "node",
          [
            "skills/accessibility-audit/scripts/a11y-audit.mjs",
            "palette",
            "--palette",
            emptyPalPath,
          ],
          { stdio: "pipe" },
        ),
      (err: unknown) =>
        typeof err === "object" && err !== null && "status" in err && err.status === 1,
    );

    const c = 0xad / 255;
    const lin = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    const apcaEdgePath = path.join(tmp, "apca-edge.json");
    writeFileSync(
      apcaEdgePath,
      JSON.stringify({
        polarity: "single",
        roles: {
          canvas: { linearRgb: [0, 0, 0] },
          surface: { linearRgb: [0, 0, 0] },
          ink: { linearRgb: [lin, lin, lin] },
        },
      }),
    );
    let edgeStdout = "";
    assert.throws(
      () =>
        execFileSync(
          "node",
          [
            "skills/accessibility-audit/scripts/a11y-audit.mjs",
            "palette",
            "--palette",
            apcaEdgePath,
          ],
          { encoding: "utf8", stdio: "pipe" },
        ),
      (err: unknown) => {
        if (typeof err === "object" && err !== null && "stdout" in err) {
          edgeStdout = String((err as { stdout?: unknown }).stdout ?? "");
        }
        return typeof err === "object" && err !== null && "status" in err && err.status === 1;
      },
    );
    const edgeJson = JSON.parse(edgeStdout) as {
      contrastResults: Array<{ pair: string; apcaLc: number; status: string }>;
    };
    const edgeRow = edgeJson.contrastResults.find((r) => r.pair === "ink on canvas");
    assert.ok(edgeRow);
    assert.ok(
      edgeRow.apcaLc < 60,
      `Expected APCA-W3 Lc < 60 for #ADADAD on #000000, got ${edgeRow.apcaLc}`,
    );
    assert.equal(edgeRow.status, "fail_body");

    // 3a. design-md lint: invalid color/dimension/typography values
    const badTokensDoc = path.join(tmp, "INVALID-VALS.md");
    writeFileSync(
      badTokensDoc,
      [
        "---",
        "name: Invalid Values",
        "colors:",
        '  primary: "not-a-color"',
        "spacing:",
        '  md: "banana"',
        "typography:",
        "  heading:",
        '    fontSize: "huge"',
        '    fontWeight: "superheavy"',
        '    lineHeight: "-2"',
        "---",
        "",
        "## Overview",
        "## Colors",
        "## Typography",
        "## Layout",
        "## Elevation & Depth",
        "## Shapes",
        "## Motion & Micro-interaction",
        "## Voice & Content Strategy",
        "## Components",
        "## Do's and Don'ts",
      ].join("\n"),
    );
    let lintOutA = "";
    assert.throws(
      () =>
        execFileSync(
          "node",
          ["skills/design-md/scripts/design-md.mjs", "lint", "--file", badTokensDoc],
          { encoding: "utf8", stdio: "pipe" },
        ),
      (err: unknown) => {
        if (typeof err === "object" && err !== null && "stdout" in err) {
          lintOutA = String((err as { stdout?: unknown }).stdout ?? "");
        }
        return typeof err === "object" && err !== null && "status" in err && err.status === 1;
      },
    );
    const lintParsedA = JSON.parse(lintOutA) as {
      ok: boolean;
      findings: Array<{ rule: string }>;
    };
    assert.equal(lintParsedA.ok, false);
    assert.ok(lintParsedA.findings.some((f) => f.rule === "invalid-color-value"));
    assert.ok(lintParsedA.findings.some((f) => f.rule === "invalid-dimension-value"));
    assert.ok(lintParsedA.findings.some((f) => f.rule === "invalid-typography-value"));

    // 3b. design-md lint: <= 10k stdout bound with truncated: true on large finding sets
    const longPad = Array.from(
      { length: 48 },
      (_, i) => `  bad-${i}-extremely-long-token-name-to-inflate-finding-payload: "not-a-color"`,
    ).join("\n");
    const hugeFindingsDoc = path.join(tmp, "HUGE-FINDINGS.md");
    writeFileSync(
      hugeFindingsDoc,
      [
        "---",
        "name: Huge Findings",
        "colors:",
        '  primary: "not-a-color"',
        longPad,
        "---",
        "",
        "## Overview",
      ].join("\n"),
    );
    let lintOutB = "";
    assert.throws(
      () =>
        execFileSync(
          "node",
          ["skills/design-md/scripts/design-md.mjs", "lint", "--file", hugeFindingsDoc],
          { encoding: "utf8", stdio: "pipe" },
        ),
      (err: unknown) => {
        if (typeof err === "object" && err !== null && "stdout" in err) {
          lintOutB = String((err as { stdout?: unknown }).stdout ?? "");
        }
        return typeof err === "object" && err !== null && "status" in err && err.status === 1;
      },
    );
    assert.ok(lintOutB.length <= 10_000, `lint stdout exceeded 10k chars (${lintOutB.length})`);
    const lintParsedB = JSON.parse(lintOutB) as {
      ok: boolean;
      truncated: boolean;
      summary: { errors: number };
    };
    assert.equal(lintParsedB.ok, false);
    assert.equal(lintParsedB.truncated, true);
    assert.ok(lintParsedB.summary.errors >= 48);

    // 4. compile-theme preserves prior valid files when invalid oklch aborts re-compile, and rejects symlink moodboard
    const ws = path.join(tmp, "ws-atomic");
    mkdirSync(ws, { recursive: true });
    copyFileSync("assets/icon.png", path.join(ws, "moodboard.png"));
    const wsPalPath = path.join(ws, "palette.json");
    execFileSync("node", [
      "skills/pds-theme-explorer/scripts/palette-engine.mjs",
      "extract",
      "--image",
      path.join(ws, "moodboard.png"),
      "--out",
      wsPalPath,
    ]);
    const compiledDir = path.join(tmp, "compiled-atomic");
    execFileSync("node", [
      "skills/pds-theme-compiler/scripts/compile-theme.mjs",
      "--workspace",
      ws,
      "--out",
      compiledDir,
    ]);
    const origPal = readFileSync(path.join(compiledDir, "tokens", "palette.json"), "utf8");
    const origCss = readFileSync(path.join(compiledDir, "tokens", "theme.css"), "utf8");

    const brokenPal = JSON.parse(readFileSync(wsPalPath, "utf8")) as {
      roles: { ink: { oklch: { l: string } } };
    };
    brokenPal.roles.ink.oklch.l = "NaN";
    writeFileSync(wsPalPath, JSON.stringify(brokenPal));
    assert.throws(
      () =>
        execFileSync(
          "node",
          [
            "skills/pds-theme-compiler/scripts/compile-theme.mjs",
            "--workspace",
            ws,
            "--out",
            compiledDir,
          ],
          { stdio: "pipe" },
        ),
      (err: unknown) =>
        typeof err === "object" && err !== null && "status" in err && err.status === 1,
    );
    assert.equal(readFileSync(path.join(compiledDir, "tokens", "palette.json"), "utf8"), origPal);
    assert.equal(readFileSync(path.join(compiledDir, "tokens", "theme.css"), "utf8"), origCss);

    // 5. build-studio & compile-theme reject symlink moodboard.png
    const wsSym = path.join(tmp, "ws-sym");
    mkdirSync(wsSym, { recursive: true });
    execFileSync("node", [
      "skills/pds-theme-explorer/scripts/palette-engine.mjs",
      "extract",
      "--image",
      "assets/icon.png",
      "--out",
      path.join(wsSym, "palette.json"),
    ]);
    const outsideImg = path.join(tmp, "outside.png");
    copyFileSync("assets/icon.png", outsideImg);
    symlinkSync(outsideImg, path.join(wsSym, "moodboard.png"));
    assert.throws(
      () =>
        execFileSync(
          "node",
          ["skills/pds-theme-explorer/scripts/build-studio.mjs", "--workspace", wsSym],
          { stdio: "pipe" },
        ),
      (err: unknown) =>
        typeof err === "object" && err !== null && "status" in err && err.status === 1,
    );
    assert.throws(
      () =>
        execFileSync(
          "node",
          [
            "skills/pds-theme-compiler/scripts/compile-theme.mjs",
            "--workspace",
            wsSym,
            "--out",
            path.join(tmp, "sym-out"),
          ],
          { stdio: "pipe" },
        ),
      (err: unknown) =>
        typeof err === "object" && err !== null && "status" in err && err.status === 1,
    );

    // 6. design-md accepts orange, display-p3, and letterSpacing: normal; rejects negative fontSize & trailing garbage; bounds diff stdout
    const validExtraDoc = path.join(tmp, "VALID-CSS4.md");
    writeFileSync(
      validExtraDoc,
      [
        "---",
        "name: CSS4 Support",
        "colors:",
        '  primary: "orange"',
        '  accent: "color(display-p3 0.2 0.6 0.9)"',
        "typography:",
        "  body:",
        '    fontSize: "16px"',
        "    fontWeight: 400",
        '    lineHeight: "1.5"',
        '    letterSpacing: "normal"',
        "---",
        "",
        "## Overview",
        "## Colors",
        "## Typography",
      ].join("\n"),
    );
    const validExtraLint = JSON.parse(
      execFileSync(
        "node",
        ["skills/design-md/scripts/design-md.mjs", "lint", "--file", validExtraDoc],
        { encoding: "utf8" },
      ),
    ) as { ok: boolean; summary: { errors: number } };
    assert.equal(validExtraLint.ok, true);
    assert.equal(validExtraLint.summary.errors, 0);

    const negFontDoc = path.join(tmp, "NEG-FONT.md");
    writeFileSync(
      negFontDoc,
      [
        "---",
        "name: Bad Neg Font",
        "colors:",
        '  primary: "oklch(0.5 0.1 20 garbage)"',
        "typography:",
        "  body:",
        '    fontSize: "-16px"',
        "---",
        "",
        "## Overview",
      ].join("\n"),
    );
    let negOut = "";
    assert.throws(
      () =>
        execFileSync(
          "node",
          ["skills/design-md/scripts/design-md.mjs", "lint", "--file", negFontDoc],
          { encoding: "utf8", stdio: "pipe" },
        ),
      (err: unknown) => {
        if (typeof err === "object" && err !== null && "stdout" in err) {
          negOut = String((err as { stdout?: unknown }).stdout ?? "");
        }
        return typeof err === "object" && err !== null && "status" in err && err.status === 1;
      },
    );
    assert.match(negOut, /invalid-color-value/);
    assert.match(negOut, /invalid-typography-value/);

    const diffBase = path.join(tmp, "DIFF-A.md");
    const diffNext = path.join(tmp, "DIFF-B.md");
    writeFileSync(diffBase, '---\nname: A\ncolors:\n  primary: "#111111"\n---\n\n## Overview\n');
    const manyAdded = Array.from(
      { length: 220 },
      (_, i) => `  token-extremely-verbose-name-number-${i}-padding: "#223344"`,
    ).join("\n");
    writeFileSync(
      diffNext,
      `---\nname: B\ncolors:\n  primary: "#111111"\n${manyAdded}\n---\n\n## Overview\n`,
    );
    const diffStdout = execFileSync(
      "node",
      ["skills/design-md/scripts/design-md.mjs", "diff", "--before", diffBase, "--after", diffNext],
      { encoding: "utf8" },
    );
    assert.ok(diffStdout.length <= 10_000, `diff stdout exceeded 10k chars (${diffStdout.length})`);
    assert.equal((JSON.parse(diffStdout) as { truncated?: boolean }).truncated, true);

    // 7. compile-theme rejects missing roles.ink WITHOUT clobbering existing compiled tokens/palette.json
    copyFileSync("assets/icon.png", path.join(ws, "moodboard.png"));
    execFileSync("node", [
      "skills/pds-theme-explorer/scripts/palette-engine.mjs",
      "extract",
      "--image",
      path.join(ws, "moodboard.png"),
      "--out",
      wsPalPath,
    ]);
    execFileSync("node", [
      "skills/pds-theme-compiler/scripts/compile-theme.mjs",
      "--workspace",
      ws,
      "--out",
      compiledDir,
    ]);
    const validPalSnap = readFileSync(path.join(compiledDir, "tokens", "palette.json"), "utf8");
    const validCssSnap = readFileSync(path.join(compiledDir, "tokens", "theme.css"), "utf8");
    const palWithoutInk = JSON.parse(readFileSync(wsPalPath, "utf8")) as {
      roles: Record<string, unknown>;
    };
    delete palWithoutInk.roles.ink;
    writeFileSync(wsPalPath, JSON.stringify(palWithoutInk));
    assert.throws(
      () =>
        execFileSync(
          "node",
          [
            "skills/pds-theme-compiler/scripts/compile-theme.mjs",
            "--workspace",
            ws,
            "--out",
            compiledDir,
          ],
          { stdio: "pipe" },
        ),
      (err: unknown) =>
        typeof err === "object" && err !== null && "status" in err && err.status === 1,
    );
    assert.equal(
      readFileSync(path.join(compiledDir, "tokens", "palette.json"), "utf8"),
      validPalSnap,
    );
    assert.equal(readFileSync(path.join(compiledDir, "tokens", "theme.css"), "utf8"), validCssSnap);

    // 8. build-workbench rejects symlink aesthetic-decisions.md
    const wbSymWs = path.join(tmp, "wb-sym");
    mkdirSync(wbSymWs, { recursive: true });
    symlinkSync(outsideImg, path.join(wbSymWs, "aesthetic-decisions.md"));
    assert.throws(
      () =>
        execFileSync(
          "node",
          ["skills/pds-theme-explorer/scripts/build-workbench.mjs", "--workspace", wbSymWs],
          { stdio: "pipe" },
        ),
      (err: unknown) =>
        typeof err === "object" && err !== null && "status" in err && err.status === 1,
    );
  });

  it("shipped SKILL.md files use only skill-root relative scripts without PLUGIN_ROOT or cross-skill script paths", () => {
    const pluginRootToken = ["$", "{PLUGIN_ROOT}"].join("");
    const skillsRoot = path.resolve("skills");
    for (const entry of readdirSync(skillsRoot, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const skillDir = path.join(skillsRoot, entry.name);
      const skillMd = readFileSync(path.join(skillDir, "SKILL.md"), "utf8");
      assert.equal(
        skillMd.includes(pluginRootToken),
        false,
        `skills/${entry.name}/SKILL.md must not reference ${pluginRootToken}`,
      );
      assert.equal(
        /\.\.[/\\].*scripts[/\\]/.test(skillMd),
        false,
        `skills/${entry.name}/SKILL.md must not escape via ../.../scripts/`,
      );
      for (const match of skillMd.matchAll(/skills\/([a-z0-9-]+)\/scripts\//g)) {
        assert.fail(
          `skills/${entry.name}/SKILL.md must not reference cross-skill or repo-root path skills/${match[1]}/scripts/`,
        );
      }
      for (const match of skillMd.matchAll(/\bscripts\/([a-zA-Z0-9._-]+\.mjs)\b/g)) {
        const scriptFile = match[1];
        assert.ok(scriptFile);
        assert.equal(
          existsSync(path.join(skillDir, "scripts", scriptFile)),
          true,
          `skills/${entry.name}/SKILL.md references missing scripts/${scriptFile}`,
        );
      }
      const joinedCmds = skillMd.replace(/\\\r?\n\s*/g, " ");
      const bareRelArgRe =
        /node\s+scripts\/[^\n]*\s(?:--workspace|--out|--input|--palette|--handoff-dir|--file|--dir|--project)\s+(?:\.pro-designer\b|DESIGN\.md\b|tokens\/|theme\.css\b|\.(?:\s|$))/;
      assert.equal(
        bareRelArgRe.test(joinedCmds),
        false,
        `skills/${entry.name}/SKILL.md must pass absolute project/workspace paths (not bare relative args) to node scripts/*.mjs`,
      );
    }
  });

  it("resolves multi-tier workspace configs, discovers assets, checks gitignore read-only, and persists preferences safely", () => {
    const tmp = makeTempDir("pds-ws-cfg-");
    const projectDir = path.join(tmp, "repo");
    const xdgDir = path.join(tmp, "xdg");
    const pluginDataDir = path.join(tmp, "plugin-data");
    const outsideDir = path.join(tmp, "outside");
    mkdirSync(projectDir, { recursive: true });
    mkdirSync(path.join(xdgDir, "pro-designer"), { recursive: true });
    mkdirSync(pluginDataDir, { recursive: true });
    mkdirSync(outsideDir, { recursive: true });

    const baseEnv = {
      ...process.env,
      XDG_CONFIG_HOME: xdgDir,
      PLUGIN_DATA: pluginDataDir,
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_TEMPLATE_DIR: "",
    };
    const script = "skills/pds-workspace/scripts/resolve-workspace.mjs";

    // 1. Unset baseline
    const unsetRaw = execFileSync("node", [script, "resolve", "--project", projectDir], {
      encoding: "utf8",
      env: baseEnv,
    });
    const unsetJson = JSON.parse(unsetRaw) as {
      paths: {
        themesDir: { value: string | null; source: string; withinProject: boolean | null };
        casesDir: { value: string | null; source: string; withinProject: boolean | null };
        prototypesDir: { value: string | null; source: string; withinProject: boolean | null };
      };
      git: { isGitRepo: boolean; shouldSuggestGitignore: boolean };
    };
    assert.equal(unsetJson.paths.themesDir.source, "unset");
    assert.equal(unsetJson.paths.casesDir.source, "unset");
    assert.equal(unsetJson.paths.prototypesDir.source, "unset");
    assert.equal(unsetJson.git.isGitRepo, false);
    assert.equal(unsetJson.git.shouldSuggestGitignore, false);

    // 2. Cascade precedence: PLUGIN_DATA < XDG global < .pro-designer.json < .pro-designer/config.json < repeatable --config
    writeFileSync(
      path.join(pluginDataDir, "config.json"),
      JSON.stringify({ themesDir: "pd-themes", casesDir: "pd-cases", prototypesDir: "pd-protos" }),
    );
    writeFileSync(
      path.join(xdgDir, "pro-designer", "config.json"),
      JSON.stringify({ themesDir: "xdg-themes", casesDir: "xdg-cases" }),
    );
    writeFileSync(
      path.join(projectDir, ".pro-designer.json"),
      JSON.stringify({ themesDir: "../outside/shared-themes", prototypesDir: "design/prototypes" }),
    );
    mkdirSync(path.join(projectDir, ".pro-designer"), { recursive: true });
    writeFileSync(
      path.join(projectDir, ".pro-designer", "config.json"),
      JSON.stringify({ casesDir: "design/cases" }),
    );
    const custom1 = path.join(tmp, "custom1.json");
    const custom2 = path.join(tmp, "custom2.json");
    writeFileSync(custom1, JSON.stringify({ prototypesDir: "custom/proto-1" }));
    writeFileSync(custom2, JSON.stringify({ prototypesDir: "design/contracts/prototypes" }));

    // Seed discoverable assets (external theme must NOT be auto-scanned; in-project symlinked case MUST be scanned)
    mkdirSync(path.join(outsideDir, "shared-themes", "aurora"), { recursive: true });
    writeFileSync(path.join(outsideDir, "shared-themes", "aurora", "DESIGN.md"), "# Aurora\n");
    mkdirSync(path.join(projectDir, "design", "themes", "in-repo-theme"), { recursive: true });
    writeFileSync(
      path.join(projectDir, "design", "themes", "in-repo-theme", "DESIGN.md"),
      "# InRepo\n",
    );
    mkdirSync(path.join(projectDir, "design", "cases", "suite-core", "cases"), { recursive: true });
    writeFileSync(
      path.join(projectDir, "design", "cases", "suite-core", "cases", "01-poster.md"),
      "# Case\n",
    );
    mkdirSync(path.join(projectDir, ".agents", "skills", "suite-legacy", "cases"), {
      recursive: true,
    });
    writeFileSync(
      path.join(projectDir, ".agents", "skills", "suite-legacy", "cases", "01-web.md"),
      "# Legacy\n",
    );
    mkdirSync(path.join(projectDir, "design", "extra-cases", "suite-linked", "cases"), {
      recursive: true,
    });
    writeFileSync(
      path.join(projectDir, "design", "extra-cases", "suite-linked", "cases", "01-motion.md"),
      "# Linked\n",
    );
    symlinkSync(
      "../../design/extra-cases/suite-linked",
      path.join(projectDir, ".agents", "skills", "suite-linked"),
    );
    mkdirSync(path.join(projectDir, "design", "contracts", "prototypes", "pricing"), {
      recursive: true,
    });

    const cascadeRaw = execFileSync(
      "node",
      [script, "resolve", "--project", projectDir, "--config", custom1, "--config", custom2],
      { encoding: "utf8", env: baseEnv },
    );
    assert.ok(cascadeRaw.length <= 10_000);
    const cascade = JSON.parse(cascadeRaw) as {
      paths: {
        themesDir: {
          value: string | null;
          resolved: string | null;
          source: string;
          withinProject: boolean;
        };
        casesDir: {
          value: string | null;
          resolved: string | null;
          source: string;
          withinProject: boolean;
        };
        prototypesDir: {
          value: string | null;
          resolved: string | null;
          source: string;
          withinProject: boolean;
        };
      };
      discovered: {
        themes: { items: { name: string }[]; skippedExternal: boolean };
        cases: { items: { name: string; caseCount: number }[]; skippedExternal: boolean };
        prototypes: { items: { name: string }[]; skippedExternal: boolean };
      };
    };
    assert.equal(cascade.paths.themesDir.value, "../outside/shared-themes");
    assert.equal(cascade.paths.themesDir.source, "project");
    assert.equal(cascade.paths.themesDir.withinProject, false);
    assert.equal(cascade.paths.casesDir.value, "design/cases");
    assert.equal(cascade.paths.casesDir.source, "local");
    assert.equal(cascade.paths.casesDir.withinProject, true);
    assert.equal(cascade.paths.prototypesDir.value, "design/contracts/prototypes");
    assert.equal(cascade.paths.prototypesDir.source, "custom-config");
    assert.equal(cascade.paths.prototypesDir.withinProject, true);
    assert.deepEqual(cascade.discovered.themes.items, []);
    assert.equal(cascade.discovered.themes.skippedExternal, true);
    assert.deepEqual(
      cascade.discovered.cases.items.map((c) => c.name),
      ["suite-core", "suite-legacy", "suite-linked"],
    );
    assert.deepEqual(
      cascade.discovered.prototypes.items.map((p) => p.name),
      ["pricing"],
    );

    // 2b. Verify in-project themesDir discovers themes and dangling symlink escaping repo reports withinProject: false
    const inRepoCustom = path.join(tmp, "in-repo-theme-cfg.json");
    const danglingLink = path.join(projectDir, "design", "dangling-proto");
    symlinkSync(path.join(outsideDir, "nonexistent-target"), danglingLink);
    writeFileSync(
      inRepoCustom,
      JSON.stringify({ themesDir: "design/themes", prototypesDir: "design/dangling-proto" }),
    );
    const inRepoResolved = JSON.parse(
      execFileSync("node", [script, "resolve", "--project", projectDir, "--config", inRepoCustom], {
        encoding: "utf8",
        env: baseEnv,
      }),
    ) as {
      paths: { prototypesDir: { withinProject: boolean } };
      discovered: {
        themes: { items: { name: string }[]; skippedExternal: boolean };
        prototypes: { items: { name: string }[]; skippedExternal: boolean };
      };
    };
    assert.deepEqual(
      inRepoResolved.discovered.themes.items.map((t) => t.name),
      ["in-repo-theme"],
    );
    assert.equal(inRepoResolved.discovered.themes.skippedExternal, false);
    assert.equal(inRepoResolved.paths.prototypesDir.withinProject, false);
    assert.deepEqual(inRepoResolved.discovered.prototypes.items, []);
    assert.equal(inRepoResolved.discovered.prototypes.skippedExternal, true);

    // 3. Read-only Git ignore detection without mutating .gitignore (including before .pro-designer/ exists)
    execFileSync("git", ["init", "--template="], {
      cwd: projectDir,
      env: baseEnv,
      stdio: "ignore",
    });
    const gitUnignored = JSON.parse(
      execFileSync("node", [script, "resolve", "--project", projectDir], {
        encoding: "utf8",
        env: baseEnv,
      }),
    ) as {
      git: { isGitRepo: boolean; proDesignerIgnored: boolean; shouldSuggestGitignore: boolean };
    };
    assert.equal(gitUnignored.git.isGitRepo, true);
    assert.equal(gitUnignored.git.proDesignerIgnored, false);
    assert.equal(gitUnignored.git.shouldSuggestGitignore, true);
    assert.equal(existsSync(path.join(projectDir, ".gitignore")), false);

    writeFileSync(path.join(projectDir, ".gitignore"), ".pro-designer/\n");
    const gitIgnored = JSON.parse(
      execFileSync("node", [script, "resolve", "--project", projectDir], {
        encoding: "utf8",
        env: baseEnv,
      }),
    ) as {
      git: { isGitRepo: boolean; proDesignerIgnored: boolean; shouldSuggestGitignore: boolean };
    };
    assert.equal(gitIgnored.git.proDesignerIgnored, true);
    assert.equal(gitIgnored.git.shouldSuggestGitignore, false);

    // Verify .pro-designer/ in .gitignore reports proDesignerIgnored: true even before .pro-designer/ exists
    const freshGitRepo = path.join(tmp, "fresh-git");
    mkdirSync(freshGitRepo, { recursive: true });
    execFileSync("git", ["init", "--template="], {
      cwd: freshGitRepo,
      env: baseEnv,
      stdio: "ignore",
    });
    writeFileSync(path.join(freshGitRepo, ".gitignore"), ".pro-designer/\n");
    const preExistGit = JSON.parse(
      execFileSync("node", [script, "resolve", "--project", freshGitRepo], {
        encoding: "utf8",
        env: baseEnv,
      }),
    ) as {
      git: {
        proDesignerExists: boolean;
        proDesignerIgnored: boolean;
        shouldSuggestGitignore: boolean;
      };
    };
    assert.equal(preExistGit.git.proDesignerExists, false);
    assert.equal(preExistGit.git.proDesignerIgnored, true);
    assert.equal(preExistGit.git.shouldSuggestGitignore, false);

    // 4. set subcommand: idempotent atomic write + unset does NOT resurrect $PLUGIN_DATA + fail-closed checks
    const setOut = JSON.parse(
      execFileSync(
        "node",
        [
          script,
          "set",
          "--project",
          projectDir,
          "--scope",
          "global",
          "--prototypes-dir",
          "design/prototypes",
          "--unset",
          "casesDir",
        ],
        { encoding: "utf8", env: baseEnv },
      ),
    ) as { ok: boolean; scope: string; config: Record<string, string> };
    assert.equal(setOut.ok, true);
    assert.equal(setOut.scope, "global");
    assert.deepEqual(setOut.config, {
      themesDir: "xdg-themes",
      prototypesDir: "design/prototypes",
    });

    // When XDG global config exists, unset casesDir stays unset (never falls back to $PLUGIN_DATA)
    const afterUnset = JSON.parse(
      execFileSync("node", [script, "resolve", "--project", freshGitRepo], {
        encoding: "utf8",
        env: baseEnv,
      }),
    ) as {
      paths: { casesDir: { source: string; value: string | null } };
    };
    assert.equal(afterUnset.paths.casesDir.source, "unset");
    assert.equal(afterUnset.paths.casesDir.value, null);

    const symTarget = path.join(tmp, "sym-config.json");
    symlinkSync(custom2, symTarget);
    assert.throws(
      () =>
        execFileSync(
          "node",
          [script, "set", "--config", symTarget, "--themes-dir", "design/themes"],
          { stdio: "pipe", env: baseEnv },
        ),
      (err: unknown) =>
        typeof err === "object" && err !== null && "status" in err && err.status === 1,
    );
    assert.throws(
      () =>
        execFileSync(
          "node",
          [script, "resolve", "--project", path.join(projectDir, ".gitignore")],
          {
            stdio: "pipe",
            env: baseEnv,
          },
        ),
      (err: unknown) =>
        typeof err === "object" && err !== null && "status" in err && err.status === 1,
    );
    assert.throws(
      () =>
        execFileSync(
          "node",
          [
            script,
            "set",
            "--project",
            path.join(tmp, "nonexistent-project"),
            "--scope",
            "project",
            "--themes-dir",
            "design/themes",
          ],
          { stdio: "pipe", env: baseEnv },
        ),
      (err: unknown) =>
        typeof err === "object" && err !== null && "status" in err && err.status === 1,
    );
    assert.throws(
      () =>
        execFileSync("node", [script, "set", "--project", projectDir, "--scope", "project"], {
          stdio: "pipe",
          env: baseEnv,
        }),
      (err: unknown) =>
        typeof err === "object" && err !== null && "status" in err && err.status === 2,
    );

    // 5. $PLUGIN_DATA fallback loads when XDG config is absent
    const xdgEmpty = path.join(tmp, "xdg-empty");
    mkdirSync(xdgEmpty, { recursive: true });
    const pluginFallback = JSON.parse(
      execFileSync("node", [script, "resolve", "--project", freshGitRepo], {
        encoding: "utf8",
        env: { ...baseEnv, XDG_CONFIG_HOME: xdgEmpty },
      }),
    ) as {
      paths: { themesDir: { source: string; value: string | null } };
    };
    assert.equal(pluginFallback.paths.themesDir.source, "global");
    assert.equal(pluginFallback.paths.themesDir.value, "pd-themes");

    // 6. POSIX symlink/.. escape and src/ physical isolation checks
    const escapeRepo = path.join(tmp, "escape-repo");
    mkdirSync(path.join(escapeRepo, "design"), { recursive: true });
    mkdirSync(path.join(escapeRepo, "src", "prototypes"), { recursive: true });
    symlinkSync(outsideDir, path.join(escapeRepo, "design", "escape"));
    symlinkSync("../src", path.join(escapeRepo, "design", "src-alias"));
    writeFileSync(
      path.join(escapeRepo, ".pro-designer.json"),
      JSON.stringify({ prototypesDir: "design/escape/.." }),
    );
    const escapedRes = JSON.parse(
      execFileSync("node", [script, "resolve", "--project", escapeRepo], {
        encoding: "utf8",
        env: { ...baseEnv, XDG_CONFIG_HOME: xdgEmpty },
      }),
    ) as {
      paths: {
        prototypesDir: { withinProject: boolean | null; insideSrc: boolean | null };
      };
      discovered: { prototypes: { skippedExternal: boolean } };
    };
    assert.equal(escapedRes.paths.prototypesDir.withinProject, false);
    assert.equal(escapedRes.discovered.prototypes.skippedExternal, true);

    for (const badProto of ["src/prototypes", "design/src-alias/nested"]) {
      writeFileSync(
        path.join(escapeRepo, ".pro-designer.json"),
        JSON.stringify({ prototypesDir: badProto }),
      );
      const srcRes = JSON.parse(
        execFileSync("node", [script, "resolve", "--project", escapeRepo], {
          encoding: "utf8",
          env: { ...baseEnv, XDG_CONFIG_HOME: xdgEmpty },
        }),
      ) as { paths: { prototypesDir: { insideSrc: boolean | null } } };
      assert.equal(srcRes.paths.prototypesDir.insideSrc, true);
    }
    assert.throws(
      () =>
        execFileSync(
          "node",
          [
            script,
            "set",
            "--project",
            escapeRepo,
            "--scope",
            "project",
            "--prototypes-dir",
            "src/prototypes",
          ],
          { stdio: "pipe", env: baseEnv },
        ),
      (err: unknown) =>
        typeof err === "object" && err !== null && "status" in err && err.status === 1,
    );

    // 7. In-repo --config via symlinked parent dir (direct, symlink/.. escape, and in-repo redirect) is refused
    writeFileSync(
      path.join(outsideDir, "sub.json"),
      JSON.stringify({ themesDir: "design/themes" }),
    );
    mkdirSync(path.join(escapeRepo, "nested", "deep"), { recursive: true });
    writeFileSync(
      path.join(escapeRepo, "nested", "sub.json"),
      JSON.stringify({ themesDir: "design/nested-themes" }),
    );
    writeFileSync(
      path.join(escapeRepo, "design", "sub.json"),
      JSON.stringify({ themesDir: "design/lexical-themes" }),
    );
    symlinkSync("../nested/deep", path.join(escapeRepo, "design", "redirect"));
    symlinkSync(outsideDir, path.join(escapeRepo, "configs"));
    for (const symCfg of [
      "configs/sub.json",
      "design/escape/../outside/sub.json",
      "design/redirect/../sub.json",
    ]) {
      assert.throws(
        () =>
          execFileSync("node", [script, "resolve", "--project", escapeRepo, "--config", symCfg], {
            stdio: "pipe",
            env: baseEnv,
          }),
        (err: unknown) => {
          const statusOk =
            typeof err === "object" && err !== null && "status" in err && err.status === 1;
          const stderr =
            typeof err === "object" && err !== null && "stderr" in err
              ? String((err as { stderr: Buffer }).stderr)
              : "";
          return statusOk && stderr.includes("Refusing");
        },
      );
    }
    assert.throws(
      () =>
        execFileSync(
          "node",
          [
            script,
            "set",
            "--project",
            escapeRepo,
            "--config",
            "design/redirect/../sub.json",
            "--themes-dir",
            "design/should-not-write",
          ],
          { stdio: "pipe", env: baseEnv },
        ),
      (err: unknown) => {
        const statusOk =
          typeof err === "object" && err !== null && "status" in err && err.status === 1;
        const stderr =
          typeof err === "object" && err !== null && "stderr" in err
            ? String((err as { stderr: Buffer }).stderr)
            : "";
        return statusOk && stderr.includes("Refusing");
      },
    );

    // 8. Repeated set --scope project idempotence (with identical args + on-disk verify) & missing flag value exits 2
    for (const themesDir of ["design/themes-v1", "design/themes-v2", "design/themes-v2"]) {
      const projSet = JSON.parse(
        execFileSync(
          "node",
          [
            script,
            "set",
            "--project",
            freshGitRepo,
            "--scope",
            "project",
            "--themes-dir",
            themesDir,
          ],
          { encoding: "utf8", env: baseEnv },
        ),
      ) as { ok: boolean; scope: string; config: { themesDir?: string } };
      assert.equal(projSet.ok, true);
      assert.equal(projSet.scope, "project");
      assert.equal(projSet.config.themesDir, themesDir);
    }
    assert.deepEqual(
      JSON.parse(readFileSync(path.join(freshGitRepo, ".pro-designer.json"), "utf8")),
      { themesDir: "design/themes-v2" },
    );
    assert.throws(
      () =>
        execFileSync(
          "node",
          [script, "set", "--project", "--scope", "project", "--themes-dir", "design/themes"],
          {
            stdio: "pipe",
            env: baseEnv,
          },
        ),
      (err: unknown) =>
        typeof err === "object" && err !== null && "status" in err && err.status === 2,
    );

    // 8b. Unset default design/prototypes -> ../src/prototypes reports discovered.prototypes.insideSrc: true,
    //     and nested multi-hop symlink/.. theme under .agents/skills/ is NOT enumerated
    const defaultProtoRepo = path.join(tmp, "default-proto-repo");
    mkdirSync(path.join(defaultProtoRepo, "design"), { recursive: true });
    mkdirSync(path.join(defaultProtoRepo, "src", "prototypes"), { recursive: true });
    symlinkSync("../src/prototypes", path.join(defaultProtoRepo, "design", "prototypes"));
    const evilBase = path.join(outsideDir, "evil-base");
    mkdirSync(path.join(evilBase, "sub"), { recursive: true });
    writeFileSync(path.join(evilBase, "DESIGN.md"), "# Outside Evil Theme\n");
    writeFileSync(path.join(defaultProtoRepo, "design", "DESIGN.md"), "# Bait\n");
    symlinkSync(path.join(evilBase, "sub"), path.join(defaultProtoRepo, "design", "evil-hop"));
    mkdirSync(path.join(defaultProtoRepo, ".agents", "skills"), { recursive: true });
    symlinkSync(
      "../../design/evil-hop/..",
      path.join(defaultProtoRepo, ".agents", "skills", "evil-theme"),
    );
    const defaultProtoRes = JSON.parse(
      execFileSync("node", [script, "resolve", "--project", defaultProtoRepo], {
        encoding: "utf8",
        env: { ...baseEnv, XDG_CONFIG_HOME: xdgEmpty, PLUGIN_DATA: "" },
      }),
    ) as {
      paths: { prototypesDir: { source: string } };
      discovered: {
        themes: { items: Array<{ name: string }> };
        prototypes: { insideSrc: boolean };
      };
    };
    assert.equal(defaultProtoRes.paths.prototypesDir.source, "unset");
    assert.equal(defaultProtoRes.discovered.prototypes.insideSrc, true);
    assert.deepEqual(defaultProtoRes.discovered.themes.items, []);

    // 9. compile-theme.mjs refuses existing symlinked outDir/tokens and ..themes symlink ancestors before writing
    const themeWs = path.join(escapeRepo, ".pro-designer", "workspace");
    mkdirSync(themeWs, { recursive: true });
    copyFileSync("assets/icon.png", path.join(themeWs, "moodboard.png"));
    execFileSync("node", [
      "skills/pds-theme-explorer/scripts/palette-engine.mjs",
      "extract",
      "--image",
      path.join(themeWs, "moodboard.png"),
      "--out",
      path.join(themeWs, "palette.json"),
    ]);
    const symThemeOut = path.join(escapeRepo, "design", "themes", "sym-theme");
    mkdirSync(symThemeOut, { recursive: true });
    symlinkSync(outsideDir, path.join(symThemeOut, "tokens"));
    assert.throws(
      () =>
        execFileSync(
          "node",
          [
            "skills/pds-theme-compiler/scripts/compile-theme.mjs",
            "--workspace",
            themeWs,
            "--out",
            symThemeOut,
          ],
          { stdio: "pipe" },
        ),
      (err: unknown) =>
        typeof err === "object" && err !== null && "status" in err && err.status === 1,
    );
    assert.equal(existsSync(path.join(outsideDir, "palette.json")), false);

    mkdirSync(path.join(escapeRepo, "..themes"), { recursive: true });
    symlinkSync(outsideDir, path.join(escapeRepo, "..themes", "bad"));
    assert.throws(
      () =>
        execFileSync(
          "node",
          [
            "skills/pds-theme-compiler/scripts/compile-theme.mjs",
            "--workspace",
            themeWs,
            "--out",
            path.join(escapeRepo, "..themes", "bad", "aurora"),
          ],
          { stdio: "pipe" },
        ),
      (err: unknown) =>
        typeof err === "object" && err !== null && "status" in err && err.status === 1,
    );
    assert.equal(existsSync(path.join(outsideDir, "aurora")), false);
  });
  it("allows project-scoped file:// URLs and loads project Playwright when browser scripts run from skill root", () => {
    const outerTmp = makeTempDir("pds-skill-cwd-");
    const childTmp = path.join(outerTmp, "child-tmp");
    mkdirSync(childTmp, { recursive: true });
    const childEnv = { ...process.env, TMPDIR: childTmp, TEMP: childTmp, TMP: childTmp };

    const projectDir = path.join(outerTmp, "user-app");
    mkdirSync(path.join(projectDir, "node_modules", "playwright"), { recursive: true });
    writeFileSync(
      path.join(projectDir, "package.json"),
      JSON.stringify({ name: "user-app", private: true }),
    );
    writeFileSync(
      path.join(projectDir, "node_modules", "playwright", "package.json"),
      JSON.stringify({ name: "playwright", main: "./index.js" }),
    );
    writeFileSync(
      path.join(projectDir, "node_modules", "playwright", "index.js"),
      'module.exports = { chromium: { async launch() { throw new Error("MOCK_PROJECT_PLAYWRIGHT_LOADED"); } } };\n',
    );
    const inProjHtml = path.join(projectDir, "ref.html");
    writeFileSync(inProjHtml, "<html><body><h1>Ref</h1></body></html>");
    const fakeJpg = path.join(projectDir, "ref.jpg");
    writeFileSync(fakeJpg, Buffer.from([0xff, 0xd8, 0xff, 0xd9]));

    const skillDir = path.resolve("skills/pds-design-distiller");

    // 1. Without --project or .pro-designer --out, file:// outside skillDir & childTmp is refused
    assert.throws(
      () =>
        execFileSync(
          "node",
          ["scripts/distill-reference.mjs", "web", "--url", `file://${inProjHtml}`],
          {
            cwd: skillDir,
            env: childEnv,
            stdio: "pipe",
          },
        ),
      (err: unknown) => {
        const msg =
          typeof err === "object" && err !== null && "stderr" in err
            ? String((err as { stderr: Buffer }).stderr)
            : "";
        return msg.includes("Refusing file:// URL outside workspace or temp dir");
      },
    );

    // 2. With --out inside <project>/.pro-designer, web URL check passes and loads project Playwright
    assert.throws(
      () =>
        execFileSync(
          "node",
          [
            "scripts/distill-reference.mjs",
            "web",
            "--url",
            `file://${inProjHtml}`,
            "--out",
            path.join(projectDir, ".pro-designer", "workspace", "telemetry.json"),
          ],
          { cwd: skillDir, env: childEnv, stdio: "pipe" },
        ),
      (err: unknown) => {
        const msg =
          typeof err === "object" && err !== null && "stderr" in err
            ? String((err as { stderr: Buffer }).stderr)
            : "";
        return msg.includes("MOCK_PROJECT_PLAYWRIGHT_LOADED");
      },
    );

    // 3. Non-PNG image decoding loads project Playwright via inferred .pro-designer --out OR explicit --project
    for (const args of [
      [
        "scripts/distill-reference.mjs",
        "image",
        "--input",
        fakeJpg,
        "--out",
        path.join(projectDir, ".pro-designer", "workspace", "telemetry.json"),
      ],
      ["scripts/distill-reference.mjs", "image", "--input", fakeJpg, "--project", projectDir],
    ]) {
      assert.throws(
        () => execFileSync("node", args, { cwd: skillDir, env: childEnv, stdio: "pipe" }),
        (err: unknown) => {
          const msg =
            typeof err === "object" && err !== null && "stderr" in err
              ? String((err as { stderr: Buffer }).stderr)
              : "";
          return msg.includes("MOCK_PROJECT_PLAYWRIGHT_LOADED");
        },
      );
    }
  });
});
