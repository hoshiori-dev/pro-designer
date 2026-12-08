import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";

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

describe("shipped runtime scripts and openrouter-image MCP", () => {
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

  it("passes openrouter-image MCP stdio tools/list smoke test without API key", () => {
    const out = execFileSync("node", ["mcp/openrouter-image/smoke.test.mjs"], {
      encoding: "utf8",
    });
    const parsed = JSON.parse(out) as { ok: boolean; server: string };
    assert.equal(parsed.ok, true);
    assert.equal(parsed.server, "openrouter-image");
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
});
