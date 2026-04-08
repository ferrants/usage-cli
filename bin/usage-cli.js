#!/usr/bin/env node

const API_URL = "http://localhost:3456/api/usage";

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

  // Try to parse stdin JSON (from Claude Code hook)
  if (stdinData.trim()) {
    try {
      const json = JSON.parse(stdinData);
      if (json.session_id) session_id = json.session_id;
      if (json.usage) {
        tokens_in = json.usage.input_tokens || 0;
        tokens_out = json.usage.output_tokens || 0;
      }
      if (json.tool_name) tool_name = json.tool_name;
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

  try {
    const res = await fetch(API_URL, {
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
