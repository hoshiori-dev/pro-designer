import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..", "..");

export async function runOpenRouterMcpSmokeTest() {
  const mcpConfig = JSON.parse(readFileSync(path.join(repoRoot, "mcp.json"), "utf8"));
  const serverCfg = mcpConfig.mcpServers["openrouter-image"];
  assert.ok(serverCfg, "mcp.json must declare openrouter-image");
  assert.equal(serverCfg.transport, "stdio");

  const tempDataDir = mkdtempSync(path.join(os.tmpdir(), "pds-mcp-data-"));
  const pluginRootVar = ["$", "{PLUGIN_ROOT}"].join("");
  const pluginDataVar = ["$", "{PLUGIN_DATA}"].join("");
  const expand = (val) =>
    val.replaceAll(pluginRootVar, repoRoot).replaceAll(pluginDataVar, tempDataDir);

  const command = serverCfg.command;
  const args = (serverCfg.args ?? []).map(expand);
  const cleanEnv = { ...process.env };
  delete cleanEnv.OPENROUTER_API_KEY;

  const child = spawn(command, args, {
    cwd: repoRoot,
    env: cleanEnv,
    stdio: ["pipe", "pipe", "pipe"],
  });

  const stderrChunks = [];
  child.stderr.on("data", (chunk) => stderrChunks.push(chunk.toString("utf8")));

  const rl = readline.createInterface({ input: child.stdout });
  const pending = new Map();
  rl.on("line", (line) => {
    const msg = JSON.parse(line);
    if (msg.id !== undefined && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    }
  });

  const request = (id, method, params = {}) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Timeout waiting for ${method}`)), 5000);
      pending.set(id, (msg) => {
        clearTimeout(timer);
        resolve(msg);
      });
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    });

  try {
    const initResp = await request(1, "initialize", {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "smoke-test", version: "1.0.0" },
    });
    assert.equal(initResp.result.serverInfo.name, "openrouter-image");

    child.stdin.write(
      `${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`,
    );

    const listResp = await request(2, "tools/list");
    assert.equal(listResp.result.tools.length, 1);
    const tool = listResp.result.tools[0];
    assert.equal(tool.name, "generate_image");
    assert.deepEqual(tool.inputSchema.required, ["prompt", "output_path"]);

    const callNoKey = await request(3, "tools/call", {
      name: "generate_image",
      arguments: { prompt: "test", output_path: path.join(tempDataDir, "out.png") },
    });
    assert.equal(callNoKey.result.isError, true);
    assert.match(callNoKey.result.content[0].text, /OPENROUTER_API_KEY/);

    child.stdin.end();
    await new Promise((resolve) => child.once("close", resolve));
    assert.equal(stderrChunks.join(""), "");
  } finally {
    rl.close();
    child.kill();
    rmSync(tempDataDir, { recursive: true, force: true });
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runOpenRouterMcpSmokeTest()
    .then(() => {
      process.stdout.write('{"ok":true,"server":"openrouter-image","liveApiSkipped":true}\n');
    })
    .catch((err) => {
      process.stderr.write(
        `smoke test failed: ${err instanceof Error ? err.message : String(err)}\n`,
      );
      process.exit(1);
    });
}
