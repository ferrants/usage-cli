#!/usr/bin/env node

import { readFileSync } from "node:fs";

const DEFAULT_API_URL = "http://localhost:3456/api/usage";

function getLastAssistantUsage(transcriptPath) {
  try {
    const data = readFileSync(transcriptPath, "utf-8");
    const lines = data.trimEnd().split("\n");
    // Walk backwards to find the last assistant message with usage
    for (let i = lines.length - 1; i >= 0; i--) {
      const entry = JSON.parse(lines[i]);
      if (entry.message?.role === "assistant" && entry.message?.usage) {
        const u = entry.message.usage;
        return {
          model: entry.message.model || "unknown",
          tokens_in: (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0),
          tokens_out: u.output_tokens || 0,
        };
      }
    }
  } catch {
    // transcript unreadable, fall through
  }
  return null;
}

function getLastSkillName(transcriptPath) {
  try {
    const data = readFileSync(transcriptPath, "utf-8");
    const lines = data.trimEnd().split("\n");
    for (let i = lines.length - 1; i >= 0; i--) {
      const entry = JSON.parse(lines[i]);
      if (entry.message?.role === "assistant" && Array.isArray(entry.message.content)) {
        const skillBlock = entry.message.content.find(
          (b) => b.type === "tool_use" && b.name === "Skill" && b.input?.skill
        );
        if (skillBlock) return skillBlock.input.skill;
      }
    }
  } catch {
    // transcript unreadable, fall through
  }
  return null;
}

async function readStdin() {
  // Return empty string if stdin is a TTY (no piped input)
  if (process.stdin.isTTY) return "";

  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf-8");
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--tokens" && argv[i + 1]) {
      args.tokens = parseInt(argv[i + 1], 10);
      i++;
    } else if (argv[i] === "--model" && argv[i + 1]) {
      args.model = argv[i + 1];
      i++;
    } else if (argv[i] === "--session" && argv[i + 1]) {
      args.session = argv[i + 1];
      i++;
    } else if (argv[i] === "--url" && argv[i + 1]) {
      args.url = argv[i + 1];
      i++;
    } else if (argv[i] === "--stop") {
      args.stop = true;
    }
  }
  return args;
}

async function main() {
  const command = process.argv[2];
  if (command !== "report") {
    console.error(`Unknown command: ${command ?? "(none)"}. Usage: usage-cli report`);
    process.exit(0);
  }

  const flags = parseArgs(process.argv.slice(3));
  const stdinData = await readStdin();

  let session_id = flags.session || "unknown";
  let tokens_in = 0;
  let tokens_out = 0;
  let model = flags.model || "unknown";
  let event = flags.stop ? "stop" : "tool_use";
  let tool_name = undefined;
  let skill_name = undefined;

  // Try to parse stdin JSON (from Claude Code hook)
  if (stdinData.trim()) {
    try {
      const json = JSON.parse(stdinData);
      if (json.session_id) session_id = json.session_id;
      if (json.tool_name) tool_name = json.tool_name;

      // Read actual token usage from the transcript file
      if (json.transcript_path) {
        const usage = getLastAssistantUsage(json.transcript_path);
        if (usage) {
          tokens_in = usage.tokens_in;
          tokens_out = usage.tokens_out;
          model = usage.model;
        }

        // Extract specific skill name when tool is Skill
        if (tool_name === "Skill") {
          skill_name = getLastSkillName(json.transcript_path);
        }
      }
    } catch {
      console.error("usage-cli: failed to parse stdin JSON, using flags only");
    }
  }

  // Manual flags override stdin values
  if (flags.tokens) {
    tokens_out = flags.tokens;
  }

  const body = {
    session_id,
    tokens_in,
    tokens_out,
    model,
    event,
    timestamp: new Date().toISOString(),
  };

  if (tool_name) body.tool_name = tool_name;
  if (skill_name) body.skill_name = skill_name;

  try {
    const apiUrl = flags.url || process.env.USAGE_SERVER_URL || DEFAULT_API_URL;
    const res = await fetch(apiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      console.error(`usage-cli: server responded ${res.status}`);
    }
  } catch (err) {
    console.error(`usage-cli: could not reach server — ${err.message}`);
  }

  process.exit(0);
}

main();
