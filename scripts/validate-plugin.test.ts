import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import { buildDistArchive } from "./build-dist.ts";
import { parseSkillFrontmatter } from "./lib/frontmatter.ts";
import { createZip, parseZip } from "./lib/zip.ts";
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
      "---\nname: alpha\ndescription: Shipped skill alpha. Not for other tasks.\n---\n# Alpha\n",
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

  it("rejects malicious ZIP headers in parseZip and prototype keys in frontmatter", () => {
    const valid = createZip([{ name: "plugin.json", data: Buffer.from("{}") }]);
    assert.equal(parseZip(valid).length, 1);

    // 1. Corrupt local header filename -> central/local mismatch
    const mismatchBuf = Buffer.from(valid);
    const localIdx = mismatchBuf.indexOf(Buffer.from("plugin.json"));
    assert.ok(localIdx >= 0);
    mismatchBuf.write("evilyn.json", localIdx, "utf8");
    assert.throws(() => parseZip(mismatchBuf), /central\/local filename mismatch/);

    // 2. Inject NUL byte in both local & central filenames
    const nulBuf = Buffer.from(valid);
    nulBuf[localIdx] = 0;
    const centralIdx = nulBuf.lastIndexOf(Buffer.from("plugin.json"));
    assert.ok(centralIdx > localIdx);
    nulBuf[centralIdx] = 0;
    assert.throws(() => parseZip(nulBuf), /Invalid NUL byte/);

    // 3. Corrupt uncompressed size in central header > 32MB
    const eocdOff = valid.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    const centralOff = valid.readUInt32LE(eocdOff + 16);
    const bombBuf = Buffer.from(valid);
    bombBuf.writeUInt32LE(33 * 1024 * 1024, centralOff + 24);
    assert.throws(() => parseZip(bombBuf), /exceeds 33554432 bytes/);

    // 4. createZip rejects path traversal and duplicate names
    assert.throws(() => createZip([{ name: "../escape", data: Buffer.from("x") }]), /Invalid ZIP/);
    assert.throws(
      () =>
        createZip([
          { name: "a.txt", data: Buffer.from("1") },
          { name: "a.txt", data: Buffer.from("2") },
        ]),
      /Duplicate ZIP/,
    );

    // 5. parseSkillFrontmatter rejects __proto__ and constructor keys
    assert.throws(
      () => parseSkillFrontmatter("---\n__proto__: polluted\n---\n# Hi\n"),
      /Forbidden frontmatter key/,
    );
    assert.throws(
      () => parseSkillFrontmatter("---\nname: ok\nmetadata:\n  constructor: bad\n---\n# Hi\n"),
      /Forbidden metadata key/,
    );
  });

  it("enforces negative triggers, recursive isolation, MCP args target existence, and README archive links", () => {
    const tmp = makeTempDir("pds-sec-val-");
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
          img: { type: "stdio", command: "node", args: [`${pluginRootVar}/mcp/img/missing.mjs`] },
        },
      }),
    );
    mkdirSync(path.join(tmp, "skills", "beta"), { recursive: true });
    writeFileSync(
      path.join(tmp, "skills", "beta", "SKILL.md"),
      "---\nname: beta\ndescription: Shipped skill without negative boundary.\n---\nSee AGENTS.md for details.\n",
    );
    writeFileSync(path.join(tmp, "skills", "beta", "README.md"), "# Nested README\n");

    const report = validatePlugin(tmp);
    assert.equal(report.ok, false);
    assert.ok(report.errors.some((e) => e.includes("Not for ...")));
    assert.ok(report.errors.some((e) => e.includes("remove nested README.md")));
    assert.ok(report.errors.some((e) => e.includes("internal harness path 'AGENTS.md'")));
    assert.ok(report.errors.some((e) => e.includes("does not exist")));

    // README.zh-CN.md is packaged into dist archive, and broken README links inside dist are rejected
    const distOk = buildDistArchive(".", path.join(tmp, "ok.zip"));
    assert.ok(distOk.files.includes("README.zh-CN.md"));

    const brokenReadmeZip = path.join(tmp, "broken-readme.zip");
    writeFileSync(
      brokenReadmeZip,
      createZip([
        { name: "plugin.json", data: Buffer.from("{}") },
        {
          name: "README.md",
          data: Buffer.from("See [missing](docs/MISSING.md) and [ok](LICENSE).\n"),
        },
        { name: "LICENSE", data: Buffer.from("Apache-2.0") },
      ]),
    );
    const arcErrors: string[] = [];
    validateDistArchive(brokenReadmeZip, arcErrors);
    assert.ok(
      arcErrors.some((e) => e.includes("links missing/excluded target: 'docs/MISSING.md'")),
    );
  });
});
