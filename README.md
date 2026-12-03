# Still Signed In

A local test kit that checks whether MCP clients stay signed in after a restart, a token refresh, a revoke, or a server that cuts a login short.

Public repository: [https://github.com/mandalarules/still-signed-in](https://github.com/mandalarules/still-signed-in).

The site is live at [https://stillsignedin.com](https://stillsignedin.com), linked from [mandalarules.com](https://mandalarules.com). Submitting a directory listing and posting still need Anthony Mandala's yes.


## Failure-case pack

After the first sign-in, we also run a pack of real-world failure cases (no refresh token, two windows refreshing at once, early expiry, revoke, server restart, refresh-token family revocation, a slow or failing refresh endpoint, and a few server quirks). Each case is a switch on our own test server. Details are in [`docs/failure-cases.md`](docs/failure-cases.md). The client scoreboard is generated in [`results/scoreboard.md`](results/scoreboard.md). A case passes only at 3/3 runs, and the badge only shows what ran.

## What it is

Still Signed In runs a **reference OAuth MCP server** (a standard OAuth sign-in server we run ourselves, with fake data, bound to `127.0.0.1` only) and a **harness** that drives Claude Code and Codex through a fixed set of steps. A step passes when it succeeds on 3 of 3 runs. Flaky runs are recorded with their count.

The results here cover **only this reference server**. They do not prove that any other MCP server handles sign-in correctly.

The person approving sign-in during a run is not a human. An `open` shim follows the test server's authorize URL. Everything else is the real client doing the real OAuth flow (discovery, dynamic client registration, PKCE S256, rotating refresh tokens).

## Results (2026-12-02, America/New_York)

Clients and versions:

| Client | Version | 7-step runs (120s tokens) | Early expiry (advertise 600s, cut off at 60s) | Server restart |
| --- | --- | --- | --- | --- |
| Claude Code | 2.1.334 | 3/3, every step | 3/3 outcome (a): refreshed on the 401 and the call succeeded in the same attempt | 1/1 outcome (a) |
| Codex | codex-cli 0.172.0 | 3/3, every step | 3/3 outcome (a) | 1/1 outcome (a) |

The 7 steps:

1. Add the server
2. Sign in
3. Call a tool
4. Restart the client
5. Call again
6. Wait past expiry, then call (refresh)
7. Revoke, confirm the next call fails cleanly, re-sign-in, call works

Extra cases, not part of the 3/3:

- **10-minute token variant:** Claude Code refreshed after expiry without ever presenting the expired access token, so a 401 was not observed.
- **Early expiry:** the server advertised `expires_in=600` but invalidated access tokens after 60 seconds. Both clients presented a token they still believed was valid, got a 401, refreshed, and the call succeeded automatically.
- **Server restart:** access tokens live only in memory, so they disappeared. Refresh-token hashes (never raw tokens) were reloaded, and both clients recovered the same way.

The dated report is in [`report.md`](report.md). The badge is in [`badge.svg`](badge.svg). Raw run files are in [`results/`](results/).

## How to run it

Clone the repo:

```bash
git clone https://github.com/mandalarules/still-signed-in.git
cd still-signed-in
```

To install the skill into a coding agent (Claude Code, Codex, or Cursor):

```bash
npx skills add mandalarules/still-signed-in
```

That command works for this public repo. The skills.sh repo page is at https://www.skills.sh/mandalarules/still-signed-in (search indexing can lag).

The original passing runs were on macOS, with Claude Code, Codex, and `tmux` already installed, using the operator's existing logins. The harness is still aimed at that setup.


1. Start the reference server (our own test server only):

   ```bash
   ./horizons-test/start.sh
   ```

   It listens on `http://127.0.0.1:8788`. Control endpoints need the token written to `logs/control-token.txt` (that file is gitignored).

2. Optional smoke test of the server itself:

   ```bash
   node smoke.mjs
   ```

3. Put this repo's `shim/` directory first on `PATH` so the harness, not the real `open`, approves sign-in.

4. Claude Code, one 7-step pass (uses the `claude` CLI on your `PATH`, or set `SSI_CLAUDE`):

   ```bash
   python3 harness/claude_run.py 1
   ```

   Point `SSI_KEYCHAIN_SERVICE` (and `SSI_KEYCHAIN_ACCOUNT` if needed) at the isolated-config keychain item if you want `reset()` to delete it. Leave them unset to skip keychain cleanup. Claude Code runs with `CLAUDE_CONFIG_DIR` set to `claude-home/` in this repo, so the real Claude Code config is left alone. You will need a `claude-template/` directory for that isolated config; it is not committed.

5. Codex, one 7-step pass:

   ```bash
   python3 harness/codex_run.py --backup-only   # backs up the Codex config first
   python3 harness/codex_run.py 1
   python3 harness/codex_run.py --restore       # required when you are done
   ```

   This adds a temporary test server entry to the real Codex config. It never reads the Codex credentials file. After the run, restore the backup and confirm the test entry is gone.

6. Early expiry and server-restart variants:

   ```bash
   python3 harness/early_expiry_run.py claude 1
   python3 harness/early_expiry_run.py claude 1 --restart
   python3 harness/early_expiry_run.py codex 1
   python3 harness/early_expiry_run.py codex 1 --restart
   ```

7. Rebuild the report and badge from `results/*.json`:

   ```bash
   python3 harness/make_report.py
   ```

## Limits

- This proves clients against **our reference server only**.
- Sign-in approval is simulated by the `open` shim.
- A 120-second access token is not enough to observe an expired-token 401, because both clients refresh first. The early-expiry test is what forces that 401.
- No dedicated test accounts were used.
- See `report.md` for the full limitations list.

## License

MIT. See [`LICENSE`](LICENSE).

The tool implementation under `horizons-test/src/` comes from another of Anthony's repositories. Details, including license questions, are in [`NOTICE.md`](NOTICE.md).

## MCP Registry and skills

The honest registry listing is the **reference OAuth test server**, not this harness. Notes on `server.json`, namespaces, and whether a test kit qualifies are in [`REGISTRY-NOTES.md`](REGISTRY-NOTES.md). A draft skill for the Vercel skills installer and skills.sh is in [`skills/still-signed-in/SKILL.md`](skills/still-signed-in/SKILL.md).

Submitting a registry listing or publishing an npm package still needs Anthony's yes. Those have not been done. The skill is already installable from this public repo with `npx skills add mandalarules/still-signed-in`.

Claude Code can add this repository as a plugin marketplace with `/plugin marketplace add mandalarules/still-signed-in`, then install `still-signed-in@still-signed-in`. On Claude Code 2.1.275 or later, this one-step command also works:

```
/plugin install still-signed-in --marketplace mandalarules/still-signed-in
```

## Cost of this public-ready draft

Recorded in [`SCRUB.md`](SCRUB.md).