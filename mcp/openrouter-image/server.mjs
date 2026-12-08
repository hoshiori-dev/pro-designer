#!/usr/bin/env node
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import readline from "node:readline";

const SERVER_INFO = {
  name: "openrouter-image",
  version: "0.1.0",
};

const PROTOCOL_VERSION = "2024-11-05";

const TOOLS = [
  {
    name: "generate_image",
    description:
      "Generate a moodboard or visual reference image via OpenRouter when the host lacks a native image tool.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["prompt", "output_path"],
      properties: {
        prompt: {
          type: "string",
          description:
            "Detailed visual prompt describing style, palette mood, composition, and texture.",
        },
        model: {
          type: "string",
          description: "OpenRouter image-capable model ID.",
          default: "black-forest-labs/flux.2-pro",
        },
        aspect_ratio: {
          type: "string",
          description: "Target aspect ratio (e.g. 16:9, 1:1, 4:3, 3:4).",
          default: "16:9",
        },
        output_path: {
          type: "string",
          description: "Workspace-relative or absolute path where the generated image is written.",
        },
      },
    },
  },
];

function send(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

function sendResult(id, result) {
  send({ jsonrpc: "2.0", id, result });
}

function sendError(id, code, message) {
  send({ jsonrpc: "2.0", id, error: { code, message } });
}

function decodeDataUrl(url) {
  const match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(url);
  if (!match) return null;
  const isBase64 = Boolean(match[2]);
  const payload = match[3] ?? "";
  return isBase64
    ? Buffer.from(payload, "base64")
    : Buffer.from(decodeURIComponent(payload), "utf8");
}

async function handleGenerateImage(args) {
  const apiKey = (process.env.OPENROUTER_API_KEY ?? "").trim();
  if (!apiKey || apiKey === "$" + "{OPENROUTER_API_KEY}") {
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: "OPENROUTER_API_KEY is not set in the MCP process environment. Configure OPENROUTER_API_KEY in your host MCP settings and retry.",
        },
      ],
    };
  }

  const prompt = typeof args?.prompt === "string" ? args.prompt.trim() : "";
  const outputPath = typeof args?.output_path === "string" ? args.output_path.trim() : "";
  const model =
    typeof args?.model === "string" && args.model.trim()
      ? args.model.trim()
      : "black-forest-labs/flux.2-pro";
  const aspectRatio =
    typeof args?.aspect_ratio === "string" && args.aspect_ratio.trim()
      ? args.aspect_ratio.trim()
      : "16:9";

  if (!prompt || !outputPath) {
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: "Both 'prompt' and 'output_path' must be non-empty strings.",
        },
      ],
    };
  }

  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      modalities: ["image", "text"],
      image_config: { aspect_ratio: aspectRatio },
      messages: [{ role: "user", content: prompt }],
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: `OpenRouter API error (${response.status}): ${errText.slice(0, 800)}`,
        },
      ],
    };
  }

  const data = await response.json();
  const message = data?.choices?.[0]?.message;
  const imageUrl =
    message?.images?.[0]?.image_url?.url ??
    (Array.isArray(message?.content)
      ? message.content.find((part) => part?.type === "image_url")?.image_url?.url
      : undefined);

  if (typeof imageUrl !== "string" || !imageUrl) {
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: "OpenRouter response did not include a generated image URL or data URI.",
        },
      ],
    };
  }

  let imageBuffer = decodeDataUrl(imageUrl);
  if (!imageBuffer) {
    const imgResp = await fetch(imageUrl);
    if (!imgResp.ok) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: `Failed to fetch generated image asset (${imgResp.status}).`,
          },
        ],
      };
    }
    imageBuffer = Buffer.from(await imgResp.arrayBuffer());
  }

  const resolvedOut = path.resolve(outputPath);
  mkdirSync(path.dirname(resolvedOut), { recursive: true });
  writeFileSync(resolvedOut, imageBuffer);

  return {
    content: [
      {
        type: "text",
        text: JSON.stringify({
          output_path: resolvedOut,
          model,
          aspect_ratio: aspectRatio,
          bytes: imageBuffer.length,
        }),
      },
    ],
  };
}

async function handleRequest(msg) {
  const { id, method, params } = msg;
  if (method === "initialize") {
    sendResult(id, {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: { tools: {} },
      serverInfo: SERVER_INFO,
    });
    return;
  }
  if (method === "notifications/initialized") {
    return;
  }
  if (method === "ping") {
    sendResult(id, {});
    return;
  }
  if (method === "tools/list") {
    sendResult(id, { tools: TOOLS });
    return;
  }
  if (method === "tools/call") {
    const name = params?.name;
    if (name !== "generate_image") {
      sendResult(id, {
        isError: true,
        content: [{ type: "text", text: `Unknown tool: ${String(name)}` }],
      });
      return;
    }
    try {
      const result = await handleGenerateImage(params?.arguments ?? {});
      sendResult(id, result);
    } catch (err) {
      sendResult(id, {
        isError: true,
        content: [
          {
            type: "text",
            text: `openrouter-image failure: ${err instanceof Error ? err.message : String(err)}`,
          },
        ],
      });
    }
    return;
  }

  if (id !== undefined && id !== null) {
    sendError(id, -32601, `Method not found: ${String(method)}`);
  }
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Number.POSITIVE_INFINITY });
rl.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    process.stderr.write(`openrouter-image invalid JSON: ${String(err)}\n`);
    return;
  }
  void handleRequest(parsed);
});
