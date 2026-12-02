# Security

## What this project does with secrets

Still Signed In is a local test kit. The reference server binds to `127.0.0.1` only. It issues short-lived OAuth tokens for the test and never logs raw tokens (only a short hash fingerprint, when events are recorded).

Rules for anyone running the harness:

- Do not commit `logs/`, `control-token.txt`, `refresh-store.json`, `.env` files, or client config directories.
- Do not print access tokens, refresh tokens, authorization codes, or control tokens.
- Do not read or copy Claude Code or Codex credential files. The harness does not need them.
- The Codex run adds a temporary test server entry to the real Codex config. Back that file up first and restore it after the run. Confirm the test entry is gone.
- Claude Code should run with `CLAUDE_CONFIG_DIR` pointed at this repo's `claude-home/`, not at the real Claude Code config.
- The `open` shim only follows authorize URLs for the local test server (`http://127.0.0.1:8788/authorize...`). Anything else is refused.

## Reporting a vulnerability

Please do not open a public issue for a security problem. Email Anthony through the contact path on [mandalarules.com](https://mandalarules.com) and describe the issue. Do not include live tokens in the report.

This file is part of a local draft. There is no public repository yet.
