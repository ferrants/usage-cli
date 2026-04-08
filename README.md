# usage-cli

A Node.js CLI that Claude Code hooks call to report token usage to a usage-server instance.

## Install

```bash
npm install
npm link
```

## Usage

Called automatically by Claude Code hooks via stdin JSON:

```bash
usage-cli report
```

Manual test:

```bash
usage-cli report --tokens 1500 --model "claude-sonnet-4-6" --session "test-123"
```

## Hook Configuration

Add to your Claude Code `settings.json`:

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "",
        "hooks": [
          {
            "type": "command",
            "command": "echo '$CLAUDE_TOOL_USE_RESULT' | usage-cli report"
          }
        ]
      }
    ],
    "Stop": [
      {
        "matcher": "",
        "hooks": [
          {
            "type": "command",
            "command": "usage-cli report --stop"
          }
        ]
      }
    ]
  }
}
```

## API

Posts usage events to `http://localhost:3456/api/usage`:

```json
{
  "session_id": "abc-123",
  "tokens_in": 500,
  "tokens_out": 1000,
  "model": "claude-sonnet-4-6",
  "event": "tool_use",
  "timestamp": "2026-04-07T12:00:00Z"
}
```
