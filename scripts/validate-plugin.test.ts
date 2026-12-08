import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import { buildDistArchive } from "./build-dist.ts";
import { createZip } from "./lib/zip.ts";
import { markInternalSkills } from "./mark-internal-skills.ts";
import { validateDistArchive, validatePlugin } from "./validate-plugin.ts";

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

describe("validate-plugin and build-dist", () => {
  it("passes on the current repository root and dist archive", () => {
    const report = validatePlugin(".", { distCheck: true });
    assert.equal(report.ok, true, report.errors.join("; "));
    assert.equal(report.distChecked, true);
  });

  it("rejects PLUGIN_ROOT inside mcp.json command", () => {
    const tmp = makeTempDir("pds-mcp-bad-");
    const pluginRootVar = ["$", "{PLUGIN_ROOT}"].join("");
    writeFileSync(
      path.join(tmp, "plugin.json"),
      JSON.stringify({
        $schema: "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json",
        name: "demo",
        version: "0.1.0",
        description: "Demo plugin",
      }),
    );
    writeFileSync(
      path.join(tmp, "mcp.json"),
      JSON.stringify({
        $schema: "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json",
        mcpServers: {
          bad: { type: "stdio", command: `${pluginRootVar}/bin/run` },
        },
      }),
    );

    const report = validatePlugin(tmp);
    assert.equal(report.ok, false);
    assert.ok(report.errors.some((e) => e.includes(`command must not contain ${pluginRootVar}`)));
  });

  it("rejects missing $schema, disallowed top-level icon in plugin.json, and legacy transport key in mcp.json", () => {
    const tmp = makeTempDir("pds-schema-bad-");
    writeFileSync(
      path.join(tmp, "plugin.json"),
      JSON.stringify({
        name: "demo",
        version: "0.1.0",
        description: "Demo plugin",
        icon: "./assets/icon.png",
      }),
    );
    writeFileSync(
      path.join(tmp, "mcp.json"),
      JSON.stringify({
        mcpServers: {
          bad: { transport: "stdio", command: "node" },
        },
      }),
    );

    const report = validatePlugin(tmp);
    assert.equal(report.ok, false);
    assert.ok(report.errors.some((e) => e.includes("plugin.json#$schema")));
    assert.ok(report.errors.some((e) => e.includes("disallowed top-level key 'icon'")));
    assert.ok(report.errors.some((e) => e.includes("mcp.json#$schema")));
    assert.ok(report.errors.some((e) => e.includes("mcp.json#mcpServers.bad.type")));
  });

  it("rejects internal skills lacking metadata.internal and name collisions", () => {
    const tmp = makeTempDir("pds-internal-bad-");
    writeFileSync(
      path.join(tmp, "plugin.json"),
      JSON.stringify({
        $schema: "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json",
        name: "demo",
        version: "0.1.0",
        description: "Demo plugin",
      }),
    );
    mkdirSync(path.join(tmp, "skills", "alpha"), { recursive: true });
    writeFileSync(
      path.join(tmp, "skills", "alpha", "SKILL.md"),
      "---\nname: alpha\ndescription: Shipped skill alpha.\n---\n# Alpha\n",
    );
    mkdirSync(path.join(tmp, ".agents", "skills", "alpha"), { recursive: true });
    writeFileSync(
      path.join(tmp, ".agents", "skills", "alpha", "SKILL.md"),
      "---\nname: alpha\ndescription: Internal skill colliding.\n---\n# Internal\n",
    );

    const report = validatePlugin(tmp);
    assert.equal(report.ok, false);
    assert.ok(report.errors.some((e) => e.includes('metadata.internal: "true"')));
    assert.ok(report.errors.some((e) => e.includes("collides with shipped skill")));
  });

  it("rejects symlinks in buildDistArchive and disallowed entries in validateDistArchive", () => {
    const tmp = makeTempDir("pds-dist-bad-");
    writeFileSync(
      path.join(tmp, "plugin.json"),
      JSON.stringify({ name: "demo", version: "0.1.0", description: "Demo plugin" }),
    );
    mkdirSync(path.join(tmp, "skills", "s1"), { recursive: true });
    writeFileSync(path.join(tmp, "secret.txt"), "internal-only");
    symlinkSync(path.join(tmp, "secret.txt"), path.join(tmp, "skills", "s1", "leak.txt"));

    assert.throws(() => buildDistArchive(tmp), /Refusing symlink/);

    const badZipPath = path.join(tmp, "bad.zip");
    const badZip = createZip([
      { name: "plugin.json", data: Buffer.from("{}") },
      { name: ".agents/knowledge/secret.md", data: Buffer.from("leak") },
      { name: "skills/s1/link", data: Buffer.from("../secret"), mode: 0o120777 },
    ]);
    writeFileSync(badZipPath, badZip);

    const errors: string[] = [];
    validateDistArchive(badZipPath, errors);
    assert.ok(errors.some((e) => e.includes("leaks internal/excluded file")));
    assert.ok(errors.some((e) => e.includes("forbidden symlink entry")));
  });

  it("returns exit code 2 on invalid CLI arguments and 0 on --help", () => {
    const helpOut = execFileSync("node", ["scripts/validate-plugin.ts", "--help"], {
      encoding: "utf8",
    });
    assert.match(helpOut, /Usage:/);

    assert.throws(
      () =>
        execFileSync("node", ["scripts/validate-plugin.ts", "--unknown-flag"], {
          stdio: "pipe",
        }),
      (err: unknown) =>
        typeof err === "object" && err !== null && "status" in err && err.status === 2,
    );
  });

  it("keeps dist archive clean of internal files when built", () => {
    const tmp = makeTempDir("pds-dist-ok-");
    const outZip = path.join(tmp, "out.zip");
    const res = buildDistArchive(".", outZip);
    assert.ok(res.bytes > 0);
    assert.ok(readFileSync(outZip).subarray(0, 2).toString("ascii") === "PK");
    const errors: string[] = [];
    validateDistArchive(outZip, errors);
    assert.deepEqual(errors, []);
  });

  it("idempotently marks .agents/skills/*/SKILL.md with metadata.internal: true", () => {
    const tmp = makeTempDir("pds-mark-int-");
    mkdirSync(path.join(tmp, ".agents", "skills", "s1"), { recursive: true });
    mkdirSync(path.join(tmp, ".agents", "skills", "s2"), { recursive: true });
    writeFileSync(
      path.join(tmp, ".agents", "skills", "s1", "SKILL.md"),
      "---\nname: s1\ndescription: One\nmetadata:\n  author: test\n---\n# S1\n",
    );
    writeFileSync(
      path.join(tmp, ".agents", "skills", "s2", "SKILL.md"),
      "---\nname: s2\ndescription: Two\n---\n# S2\n",
    );

    const failCheck = markInternalSkills(tmp, { checkOnly: true });
    assert.equal(failCheck.ok, false);
    assert.equal(failCheck.missing.length, 2);

    const stamped = markInternalSkills(tmp);
    assert.equal(stamped.ok, true);
    assert.equal(stamped.updated.length, 2);

    const passCheck = markInternalSkills(tmp, { checkOnly: true });
    assert.equal(passCheck.ok, true);
    assert.equal(passCheck.missing.length, 0);
  });
});
