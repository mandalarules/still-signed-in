---
name: still-signed-in
description: Run the Still Signed In test kit against its reference OAuth MCP server to check whether Claude Code or Codex stay signed in after restart, refresh, revoke, or early token expiry. Use when the user wants to verify MCP client sign-in, OAuth refresh, or token recovery. This skill tests clients against the bundled reference server only; it does not test some other server's OAuth until the harness supports a target URL.
license: MIT
compatibility: Requires a clone of the full still-signed-in repository, Node.js, Python 3, macOS-style Claude Code and Codex CLIs, and tmux. The reference server binds to 127.0.0.1 only.
metadata:
  version: "0.1.0"
  website: "https://stillsignedin.com"
---

# Still Signed In

Run the Still Signed In test kit. The kit starts a local reference OAuth MCP server and drives Claude Code or Codex through a fixed set of steps.

This plugin folder contains the skill only. The harness, reference server, and shim live in the full repository: https://github.com/mandalarules/still-signed-in. Clone that repo and run the commands below from its root. Do not look for `harness/` or the reference server inside this plugin folder.

## When to use

Use this skill when the user wants to:

- Check that Claude Code or Codex can add an MCP server, sign in, call a tool, survive a restart, refresh a token, and recover after a revoke
- Force an expired-token 401 (the server advertises a long lifetime, then cuts the access token short)
- Rebuild the dated report and badge from result files

Do not claim the results prove anything about some other MCP server. Do not point this harness at a live or production server. Do not buy, deploy, push, or publish anything unless the user has already approved that exact step.

## Limits you must keep visible

- Results cover the bundled reference server only.
- Sign-in approval is simulated by the `open` shim in `shim/` of the full repository. The shim only follows `http://127.0.0.1:8788/authorize...`.
- Never read or print credential files, access tokens, refresh tokens, or the control token in `logs/control-token.txt`.
- For Codex, back up the real Codex config first and restore it after the run.

## Steps

1. Confirm the working directory is a clone of https://github.com/mandalarules/still-signed-in (the full repository, not this plugin folder).
2. Start the reference server: `./horizons-test/start.sh`. It must listen on `http://127.0.0.1:8788`.
3. Optional: `node smoke.mjs` to confirm the server's own OAuth flow.
4. Put `shim/` first on `PATH` for the run so the harness, not the real `open`, approves sign-in.
5. Claude Code, 7-step pass: `python3 harness/claude_run.py <n>`. Uses `claude` on PATH, or `SSI_CLAUDE`. Runs inside `claude-home/` so the real Claude Code config is left alone.
6. Codex, 7-step pass: `python3 harness/codex_run.py --backup-only`, then `python3 harness/codex_run.py <n>`, then `python3 harness/codex_run.py --restore`. Confirm the temporary test entry is gone from the Codex config.
7. Early expiry: `python3 harness/early_expiry_run.py claude <n>` or `... codex <n>`. Add `--restart` for the server-restart variant.
8. A step passes at 3/3 runs. Record flaky runs with their count. Rebuild the report with `python3 harness/make_report.py`.
9. When reporting results, include client names, versions, dates, the 3/3 counts, the early-expiry outcomes, and the limit that this only covers the reference server.

## Done when

The chosen client has finished the requested runs, result JSON is in `results/`, and the report matches those files. The reference server can then be stopped. Codex config is restored if it was used.
