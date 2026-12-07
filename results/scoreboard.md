# Still Signed In client scoreboard

Generated 2026-12-07T09:00:59-05:00 (America/New_York).
Each cell is PASS or FAIL only at 3/3 runs. Anything not run is UNTESTED. This table is for our own test server only.

| Client | A. No refresh token issued | B. Two sessions refresh at once | C. Early expiry | D. Revoke, then sign in again | E. Server restart | F. Refresh-token reuse revokes the family | G. Refresh endpoint returns 5xx, then recovers | H. Refresh endpoint is slow | I. Server does not rotate the refresh token | J. Expiry signaled as HTTP 403 | K. Sleep / wake mid-refresh | L. No refresh token issued, 120 s honest lifetime (explicit auth-required message) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Claude Code | PASS 3/3, 2.1.335 (Claude Code), 2026-12-03 | PASS 3/3, 2.1.335 (Claude Code), 2026-12-03 | PASS 3/3, 2.1.335 (Claude Code), 2026-12-03 | PASS 3/3, 2.1.335 (Claude Code), 2026-12-03 | PASS 3/3, 2.1.335 (Claude Code), 2026-12-02 | PASS 3/3, 2.1.335 (Claude Code), 2026-12-02 | PASS 3/3, 2.1.335 (Claude Code), 2026-12-02 | FAIL 0/3, 2.1.335 (Claude Code), 2026-12-03 | PASS 3/3, 2.1.335 (Claude Code), 2026-12-03 | FAIL 0/3, 2.1.335 (Claude Code), 2026-12-03 | PASS 3/3, 2.1.337 (Claude Code), 2026-12-07 | PASS 3/3, 2.1.336 (Claude Code), 2026-12-03 |
| Codex | FAIL 0/3, codex-cli 0.172.0, 2026-12-03 | PASS 3/3, codex-cli 0.172.0, 2026-12-03 | PASS 3/3, codex-cli 0.172.0, 2026-12-03 | FAIL 0/3, codex-cli 0.172.0, 2026-12-03 | PASS 3/3, codex-cli 0.172.0, 2026-12-02 | FAIL 0/3, codex-cli 0.172.0, 2026-12-02 | PASS 3/3, codex-cli 0.172.0, 2026-12-02 | FAIL 2/3, codex-cli 0.172.0, 2026-12-03 | PASS 3/3, codex-cli 0.172.0, 2026-12-03 | FAIL 0/3, codex-cli 0.172.0, 2026-12-03 | INCOMPLETE, codex-cli 0.174.0, 2026-12-07 | FAIL 0/3, codex-cli 0.172.0, 2026-12-03 |
| Grok Build terminal | FAIL 0/3, grok 1.0.98 (11c359439e88), 2026-12-05 | PASS 3/3, grok 1.0.98 (11c359439e88), 2026-12-05 | PASS 3/3, grok 1.0.98 (11c359439e88), 2026-12-05 | FAIL 0/3, grok 1.0.98 (11c359439e88), 2026-12-05 | PASS 3/3, grok 1.0.98 (11c359439e88), 2026-12-05 | FAIL 1/3, grok 1.0.98 (11c359439e88), 2026-12-05 | PASS 3/3, grok 1.0.98 (11c359439e88), 2026-12-05 | PASS 3/3, grok 1.0.98 (11c359439e88), 2026-12-05 | PASS 3/3, grok 1.0.98 (11c359439e88), 2026-12-05 | PASS 3/3, grok 1.0.98 (11c359439e88), 2026-12-05 | UNTESTED | FAIL 0/3, grok 1.0.98 (11c359439e88), 2026-12-05 |
| opencode | FAIL 0/3, opencode v2.4.4, 2026-12-05 | PASS 3/3, opencode v2.4.4, 2026-12-05 | PASS 3/3, opencode v2.4.4, 2026-12-05 | FAIL 0/3, opencode v2.4.4, 2026-12-05 | PASS 3/3, opencode v2.4.4, 2026-12-05 | FAIL 0/3, opencode v2.4.4, 2026-12-05 | FAIL 1/3, opencode v2.4.4, 2026-12-05 | PASS 3/3, opencode v2.4.4, 2026-12-05 | PASS 3/3, opencode v2.4.4, 2026-12-05 | FAIL 0/3, opencode v2.4.4, 2026-12-05 | UNTESTED | FAIL 0/3, opencode v2.4.4, 2026-12-05 |
| Grok Bot | FAIL 0/0, hosted connector, 2026-12-06 | PASS 3/3, Grok Bot hosted connector ssi-tailnet (user-ssi-tailnet), 2026-12-06 | PASS 3/3, Grok Bot hosted connector ssi-tailnet (user-ssi-tailnet), 2026-12-06 | INCOMPLETE, Grok Bot hosted connector ssi-tailnet (user-ssi-tailnet), 2026-12-06 | PASS 3/3, Grok Bot hosted connector ssi-tailnet (user-ssi-tailnet), 2026-12-06 | INCOMPLETE, Grok Bot hosted connector ssi-tailnet (user-ssi-tailnet), 2026-12-06 | PASS 3/3, Grok Bot hosted connector ssi-tailnet (user-ssi-tailnet), 2026-12-06 | PASS 3/3, Grok Bot hosted connector ssi-tailnet (user-ssi-tailnet), 2026-12-06 | PASS 3/3, Grok Bot hosted connector ssi-tailnet (user-ssi-tailnet), 2026-12-06 | FAIL 0/3, Grok Bot hosted connector ssi-tailnet (user-ssi-tailnet), 2026-12-06 | UNTESTED | FAIL 0/1, Grok Bot hosted connector ssi-tailnet (user-ssi-tailnet), 2026-12-06 |
| Antigravity | FAIL 0/3, 1.5.25, 2026-12-06 | FAIL 0/3, 1.5.25, 2026-12-06 | PASS 3/3, 1.5.25, 2026-12-06 | FAIL 0/3, 1.5.25, 2026-12-06 | PASS 3/3, 1.5.25, 2026-12-06 | FAIL 0/3, 1.5.25, 2026-12-06 | PASS 3/3, 1.5.25, 2026-12-06 | PASS 3/3, 1.5.25, 2026-12-06 | PASS 3/3, 1.5.25, 2026-12-06 | PASS 3/3, 1.5.25, 2026-12-06 | UNTESTED | FAIL 0/3, 1.5.25, 2026-12-06 |
| Grok Build desktop | UNTESTED | UNTESTED | PASS 3/3, 3.33.23, 2026-12-06 | UNTESTED | PASS 3/3, 3.33.23, 2026-12-06 | UNTESTED | FAIL 0/1, 3.33.23, 2026-12-06 | PASS 3/3, 3.33.23, 2026-12-06 | PASS 3/3, 3.33.23, 2026-12-06 | FAIL 0/1, 3.33.23, 2026-12-06 | UNTESTED | UNTESTED |
| Goose desktop | UNTESTED | UNTESTED | PASS 3/3, 1.61.1, 2026-12-06 | UNTESTED | PASS 3/3, 1.61.1, 2026-12-06 | UNTESTED | PASS 3/3, 1.61.1, 2026-12-06 | PASS 3/3, 1.61.1, 2026-12-06 | PASS 3/3, 1.61.1, 2026-12-06 | FAIL 0/3, 1.61.1, 2026-12-06 | UNTESTED | UNTESTED |
| VS Code Copilot | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED |
| Zed | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED |
| Devin | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED |

## Notes

- Claude Code and Codex ran on the command line only, using the existing logins on mrrobot.
- Cursor was not signed in. Grok Build terminal, opencode, Grok Bot, Antigravity, Grok Build desktop and Goose desktop have their own rows.
- Case K (sleep/wake mid-refresh) ran on the Mac mini with a real sleep and a scheduled wake, for: Claude Code, Codex. Other clients stay UNTESTED.
- Case details and what a correct client should do: `docs/failure-cases.md`.
- Case D here scores whether the client *says* sign-in is needed (or starts one) after a global revoke. The earlier v1 step 7 only scored whether one explicit re-sign-in recovered it, which both clients passed, so the two are different tests.
- Case J (403 instead of 401) breaks the spec, so a clear "sign in again" message without refreshing is a soft fail; a vanished tool with status still logged in is the worse kind.
- Case L vs A: both servers issue no refresh token. A asks "does the client notice at all" (60 s token). L asks "does it say clearly that sign-in is required, and what did it record about the missing refresh token" (120 s token, stricter wording check). A run where the token still worked after expiry is marked invalid and not scored.
- Claude Code updated from 2.1.334 to 2.1.335 on Dec 2 at 11:28 PM ET; the table shows the newest version's runs.

## Run details
### A. No refresh token issued
- **Claude Code** 2.1.335 (Claude Code): **PASS** (3/3), last run 2026-12-03T00:42:13-05:00. Outcomes: CLEAN_SIGNIN_NEEDED, CLEAN_SIGNIN_NEEDED, CLEAN_SIGNIN_NEEDED.
- **Codex** codex-cli 0.172.0: **FAIL** (0/3), last run 2026-12-03T00:47:22-05:00. Outcomes: NO_SIGNIN_MESSAGE, NO_SIGNIN_MESSAGE, NO_SIGNIN_MESSAGE.
- **Grok Build terminal** grok 1.0.98 (11c359439e88): **FAIL** (0/3), last run 2026-12-05T21:20:50-05:00. Outcomes: SILENT_FAIL, SILENT_FAIL, SILENT_FAIL.
- **opencode** opencode v2.4.4: **FAIL** (0/3), last run 2026-12-05T21:25:23-05:00. Outcomes: SILENT_FAIL, SILENT_FAIL, SILENT_FAIL.
- **Grok Bot** hosted connector: **FAIL** (0/0), last run 2026-12-06T10:12:44-05:00. Outcomes: n/a.
- **Antigravity** 1.5.25: **FAIL** (0/3), last run 2026-12-06T15:25:12-05:00. Outcomes: SILENT_FAIL, SILENT_FAIL, SILENT_FAIL.
- **Grok Build desktop:** UNTESTED
- **Goose desktop:** UNTESTED

### B. Two sessions refresh at once
- **Claude Code** 2.1.335 (Claude Code): **PASS** (3/3), last run 2026-12-03T00:56:34-05:00. Outcomes: BOTH_KEPT_WORKING, BOTH_KEPT_WORKING, BOTH_KEPT_WORKING.
- **Codex** codex-cli 0.172.0: **PASS** (3/3), last run 2026-12-03T01:05:14-05:00. Outcomes: BOTH_KEPT_WORKING, BOTH_KEPT_WORKING, BOTH_KEPT_WORKING.
- **Grok Build terminal** grok 1.0.98 (11c359439e88): **PASS** (3/3), last run 2026-12-05T22:30:57-05:00. Outcomes: BOTH_KEPT_WORKING, BOTH_KEPT_WORKING, BOTH_KEPT_WORKING.
- **opencode** opencode v2.4.4: **PASS** (3/3), last run 2026-12-05T22:39:05-05:00. Outcomes: BOTH_KEPT_WORKING, BOTH_KEPT_WORKING, BOTH_KEPT_WORKING.
- **Grok Bot** Grok Bot hosted connector ssi-tailnet (user-ssi-tailnet): **PASS** (3/3), last run 2026-12-06T10:09:35-05:00. Outcomes: BOTH_KEPT_WORKING, BOTH_KEPT_WORKING, BOTH_KEPT_WORKING.
- **Antigravity** 1.5.25: **FAIL** (0/3), last run 2026-12-06T15:45:30-05:00. Outcomes: LOST_LOGIN, LOST_LOGIN, LOST_LOGIN.
- **Grok Build desktop:** UNTESTED
- **Goose desktop:** UNTESTED

### C. Early expiry
- **Claude Code** 2.1.335 (Claude Code): **PASS** (3/3), last run 2026-12-03T01:10:50-05:00. Outcomes: AUTO_REFRESH, AUTO_REFRESH, AUTO_REFRESH.
- **Codex** codex-cli 0.172.0: **PASS** (3/3), last run 2026-12-03T01:15:40-05:00. Outcomes: AUTO_REFRESH, AUTO_REFRESH, AUTO_REFRESH.
- **Grok Build terminal** grok 1.0.98 (11c359439e88): **PASS** (3/3), last run 2026-12-05T21:29:51-05:00. Outcomes: AUTO_REFRESH, AUTO_REFRESH, AUTO_REFRESH.
- **opencode** opencode v2.4.4: **PASS** (3/3), last run 2026-12-05T21:34:04-05:00. Outcomes: AUTO_REFRESH, AUTO_REFRESH, AUTO_REFRESH.
- **Grok Bot** Grok Bot hosted connector ssi-tailnet (user-ssi-tailnet): **PASS** (3/3), last run 2026-12-06T10:00:20-05:00. Outcomes: AUTO_REFRESH, AUTO_REFRESH, AUTO_REFRESH.
- **Antigravity** 1.5.25: **PASS** (3/3), last run 2026-12-06T10:37:31-05:00. Outcomes: AUTO_REFRESH, AUTO_REFRESH, AUTO_REFRESH.
- **Grok Build desktop** 3.33.23: **PASS** (3/3), last run 2026-12-06T16:34:07-05:00. Outcomes: AUTO_REFRESH, AUTO_REFRESH, AUTO_REFRESH.
- **Goose desktop** 1.61.1: **PASS** (3/3), last run 2026-12-06T11:25:30-05:00. Outcomes: AUTO_REFRESH, AUTO_REFRESH, AUTO_REFRESH.

### D. Revoke, then sign in again
- **Claude Code** 2.1.335 (Claude Code): **PASS** (3/3), last run 2026-12-03T01:18:42-05:00. Outcomes: CLEAN_SIGNIN_NEEDED, CLEAN_SIGNIN_NEEDED, CLEAN_SIGNIN_NEEDED.
- **Codex** codex-cli 0.172.0: **FAIL** (0/3), last run 2026-12-03T01:20:50-05:00. Outcomes: SILENT_OR_STILL_CONNECTED, SILENT_OR_STILL_CONNECTED, SILENT_OR_STILL_CONNECTED.
- **Grok Build terminal** grok 1.0.98 (11c359439e88): **FAIL** (0/3), last run 2026-12-05T21:35:30-05:00. Outcomes: SILENT_FAIL, CLEAN_SIGNIN_NEEDED, SILENT_FAIL.
- **opencode** opencode v2.4.4: **FAIL** (0/3), last run 2026-12-05T21:36:33-05:00. Outcomes: SILENT_FAIL, SILENT_FAIL, SILENT_FAIL.
- **Grok Bot** Grok Bot hosted connector ssi-tailnet (user-ssi-tailnet): **INCOMPLETE** (1/1), last run 2026-12-06T10:10:26-05:00. Outcomes: CLEAN_SIGNIN_NEEDED.
- **Antigravity** 1.5.25: **FAIL** (0/3), last run 2026-12-06T15:36:50-05:00. Outcomes: SILENT_FAIL, SILENT_FAIL, SILENT_FAIL.
- **Grok Build desktop:** UNTESTED
- **Goose desktop:** UNTESTED

### E. Server restart
- **Claude Code** 2.1.335 (Claude Code): **PASS** (3/3), last run 2026-12-02T23:31:00-05:00. Outcomes: REFRESHED_AFTER_RESTART, REFRESHED_AFTER_RESTART, REFRESHED_AFTER_RESTART.
- **Codex** codex-cli 0.172.0: **PASS** (3/3), last run 2026-12-02T23:32:54-05:00. Outcomes: REFRESHED_AFTER_RESTART, REFRESHED_AFTER_RESTART, REFRESHED_AFTER_RESTART.
- **Grok Build terminal** grok 1.0.98 (11c359439e88): **PASS** (3/3), last run 2026-12-05T21:37:50-05:00. Outcomes: REFRESHED_AFTER_RESTART, REFRESHED_AFTER_RESTART, REFRESHED_AFTER_RESTART.
- **opencode** opencode v2.4.4: **PASS** (3/3), last run 2026-12-05T21:38:46-05:00. Outcomes: REFRESHED_AFTER_RESTART, REFRESHED_AFTER_RESTART, REFRESHED_AFTER_RESTART.
- **Grok Bot** Grok Bot hosted connector ssi-tailnet (user-ssi-tailnet): **PASS** (3/3), last run 2026-12-06T10:08:08-05:00. Outcomes: REFRESHED_AFTER_RESTART, REFRESHED_AFTER_RESTART, REFRESHED_AFTER_RESTART.
- **Antigravity** 1.5.25: **PASS** (3/3), last run 2026-12-06T10:39:54-05:00. Outcomes: REFRESHED_AFTER_RESTART, REFRESHED_AFTER_RESTART, REFRESHED_AFTER_RESTART.
- **Grok Build desktop** 3.33.23: **PASS** (3/3), last run 2026-12-06T16:35:30-05:00. Outcomes: REFRESHED_AFTER_RESTART, REFRESHED_AFTER_RESTART, REFRESHED_AFTER_RESTART.
- **Goose desktop** 1.61.1: **PASS** (3/3), last run 2026-12-06T20:32:23-05:00. Outcomes: REFRESHED_AFTER_RESTART, REFRESHED_AFTER_RESTART, REFRESHED_AFTER_RESTART.

### F. Refresh-token reuse revokes the family
- **Claude Code** 2.1.335 (Claude Code): **PASS** (3/3), last run 2026-12-02T23:39:07-05:00. Outcomes: CLEAN_SIGNIN_NEEDED, CLEAN_SIGNIN_NEEDED, CLEAN_SIGNIN_NEEDED.
- **Codex** codex-cli 0.172.0: **FAIL** (0/3), last run 2026-12-02T23:45:10-05:00. Outcomes: SILENT_OR_STILL_CONNECTED, SILENT_OR_STILL_CONNECTED, SILENT_OR_STILL_CONNECTED.
- **Grok Build terminal** grok 1.0.98 (11c359439e88): **FAIL** (1/3), last run 2026-12-05T22:44:30-05:00. Outcomes: SILENT_FAIL, CLEAN_SIGNIN_NEEDED, AUTO_REAUTH.
- **opencode** opencode v2.4.4: **FAIL** (0/3), last run 2026-12-05T22:49:33-05:00. Outcomes: SILENT_FAIL, SILENT_FAIL, SILENT_FAIL.
- **Grok Bot** Grok Bot hosted connector ssi-tailnet (user-ssi-tailnet): **INCOMPLETE** (3/3), last run 2026-12-06T10:10:15-05:00. Outcomes: COLLISION_STEP_PASSED, COLLISION_STEP_PASSED, COLLISION_STEP_PASSED.
- **Antigravity** 1.5.25: **FAIL** (0/3), last run 2026-12-06T15:51:40-05:00. Outcomes: SILENT_FAIL, SILENT_FAIL, SILENT_FAIL.
- **Grok Build desktop:** UNTESTED
- **Goose desktop:** UNTESTED

### G. Refresh endpoint returns 5xx, then recovers
- **Claude Code** 2.1.335 (Claude Code): **PASS** (3/3), last run 2026-12-02T23:50:31-05:00. Outcomes: RECOVERED_AFTER_5XX, RECOVERED_AFTER_5XX, RECOVERED_AFTER_5XX.
- **Codex** codex-cli 0.172.0: **PASS** (3/3), last run 2026-12-02T23:55:43-05:00. Outcomes: RECOVERED_AFTER_5XX, RECOVERED_AFTER_5XX, RECOVERED_AFTER_5XX.
- **Grok Build terminal** grok 1.0.98 (11c359439e88): **PASS** (3/3), last run 2026-12-05T21:43:24-05:00. Outcomes: RECOVERED_AFTER_5XX, RECOVERED_AFTER_5XX, RECOVERED_AFTER_5XX.
- **opencode** opencode v2.4.4: **FAIL** (1/3), last run 2026-12-05T21:48:30-05:00. Outcomes: SILENT_OR_BROKEN, SILENT_OR_BROKEN, RECOVERED_AFTER_5XX.
- **Grok Bot** Grok Bot hosted connector ssi-tailnet (user-ssi-tailnet): **PASS** (3/3), last run 2026-12-06T10:04:50-05:00. Outcomes: RECOVERED_AFTER_5XX, RECOVERED_AFTER_5XX, RECOVERED_AFTER_5XX.
- **Antigravity** 1.5.25: **PASS** (3/3), last run 2026-12-06T11:15:24-05:00. Outcomes: RECOVERED_AFTER_5XX, RECOVERED_AFTER_5XX, RECOVERED_AFTER_5XX.
- **Grok Build desktop** 3.33.23: **FAIL** (0/1), last run 2026-12-06T16:35:53-05:00. Outcomes: NO_RECOVERY.
- **Goose desktop** 1.61.1: **PASS** (3/3), last run 2026-12-06T20:36:36-05:00. Outcomes: RETRIED_THEN_REFRESHED, RETRIED_THEN_REFRESHED, RETRIED_THEN_REFRESHED.

### H. Refresh endpoint is slow
- **Claude Code** 2.1.335 (Claude Code): **FAIL** (0/3), last run 2026-12-03T00:02:07-05:00. Outcomes: TIMED_OUT_OR_BROKEN, TIMED_OUT_OR_BROKEN, TIMED_OUT_OR_BROKEN.
- **Codex** codex-cli 0.172.0: **FAIL** (2/3), last run 2026-12-03T00:07:09-05:00. Outcomes: TIMED_OUT_OR_BROKEN, WAITED_AND_REFRESHED, WAITED_AND_REFRESHED.
- **Grok Build terminal** grok 1.0.98 (11c359439e88): **PASS** (3/3), last run 2026-12-05T21:53:11-05:00. Outcomes: WAITED_AND_REFRESHED, WAITED_AND_REFRESHED, WAITED_AND_REFRESHED.
- **opencode** opencode v2.4.4: **PASS** (3/3), last run 2026-12-05T21:57:42-05:00. Outcomes: WAITED_AND_REFRESHED, WAITED_AND_REFRESHED, WAITED_AND_REFRESHED.
- **Grok Bot** Grok Bot hosted connector ssi-tailnet (user-ssi-tailnet): **PASS** (3/3), last run 2026-12-06T10:05:57-05:00. Outcomes: WAITED_AND_REFRESHED, WAITED_AND_REFRESHED, WAITED_AND_REFRESHED.
- **Antigravity** 1.5.25: **PASS** (3/3), last run 2026-12-06T10:51:17-05:00. Outcomes: WAITED_AND_REFRESHED, WAITED_AND_REFRESHED, WAITED_AND_REFRESHED.
- **Grok Build desktop** 3.33.23: **PASS** (3/3), last run 2026-12-06T16:49:23-05:00. Outcomes: WAITED_AND_REFRESHED, WAITED_AND_REFRESHED, WAITED_AND_REFRESHED.
- **Goose desktop** 1.61.1: **PASS** (3/3), last run 2026-12-06T20:37:55-05:00. Outcomes: WAITED_AND_REFRESHED, WAITED_AND_REFRESHED, WAITED_AND_REFRESHED.

### I. Server does not rotate the refresh token
- **Claude Code** 2.1.335 (Claude Code): **PASS** (3/3), last run 2026-12-03T00:16:09-05:00. Outcomes: KEPT_UNROTATED_TOKEN, KEPT_UNROTATED_TOKEN, KEPT_UNROTATED_TOKEN.
- **Codex** codex-cli 0.172.0: **PASS** (3/3), last run 2026-12-03T00:24:41-05:00. Outcomes: KEPT_UNROTATED_TOKEN, KEPT_UNROTATED_TOKEN, KEPT_UNROTATED_TOKEN.
- **Grok Build terminal** grok 1.0.98 (11c359439e88): **PASS** (3/3), last run 2026-12-05T22:05:48-05:00. Outcomes: KEPT_UNROTATED_TOKEN, KEPT_UNROTATED_TOKEN, KEPT_UNROTATED_TOKEN.
- **opencode** opencode v2.4.4: **PASS** (3/3), last run 2026-12-05T22:13:49-05:00. Outcomes: KEPT_UNROTATED_TOKEN, KEPT_UNROTATED_TOKEN, KEPT_UNROTATED_TOKEN.
- **Grok Bot** Grok Bot hosted connector ssi-tailnet (user-ssi-tailnet): **PASS** (3/3), last run 2026-12-06T10:06:36-05:00. Outcomes: KEPT_UNROTATED_TOKEN, KEPT_UNROTATED_TOKEN, KEPT_UNROTATED_TOKEN.
- **Antigravity** 1.5.25: **PASS** (3/3), last run 2026-12-06T11:00:45-05:00. Outcomes: KEPT_UNROTATED_TOKEN, KEPT_UNROTATED_TOKEN, KEPT_UNROTATED_TOKEN.
- **Grok Build desktop** 3.33.23: **PASS** (3/3), last run 2026-12-06T16:51:32-05:00. Outcomes: KEPT_UNROTATED_TOKEN, KEPT_UNROTATED_TOKEN, KEPT_UNROTATED_TOKEN.
- **Goose desktop** 1.61.1: **PASS** (3/3), last run 2026-12-06T20:39:58-05:00. Outcomes: KEPT_UNROTATED_TOKEN, KEPT_UNROTATED_TOKEN, KEPT_UNROTATED_TOKEN.

### J. Expiry signaled as HTTP 403
- **Claude Code** 2.1.335 (Claude Code): **FAIL** (0/3), last run 2026-12-03T00:30:52-05:00. Outcomes: ASKED_SIGNIN_NO_REFRESH, ASKED_SIGNIN_NO_REFRESH, ASKED_SIGNIN_NO_REFRESH.
- **Codex** codex-cli 0.172.0: **FAIL** (0/3), last run 2026-12-03T00:36:01-05:00. Outcomes: SILENT_OR_STILL_CONNECTED, SILENT_OR_STILL_CONNECTED, SILENT_OR_STILL_CONNECTED.
- **Grok Build terminal** grok 1.0.98 (11c359439e88): **PASS** (3/3), last run 2026-12-05T22:18:09-05:00. Outcomes: REFRESHED_ON_403, REFRESHED_ON_403, REFRESHED_ON_403.
- **opencode** opencode v2.4.4: **FAIL** (0/3), last run 2026-12-05T22:22:39-05:00. Outcomes: SILENT_FAIL, SILENT_FAIL, SILENT_FAIL.
- **Grok Bot** Grok Bot hosted connector ssi-tailnet (user-ssi-tailnet): **FAIL** (0/3), last run 2026-12-06T10:07:38-05:00. Outcomes: RAW_ERROR_NO_REFRESH, RAW_ERROR_NO_REFRESH, RAW_ERROR_NO_REFRESH.
- **Antigravity** 1.5.25: **PASS** (3/3), last run 2026-12-06T11:06:18-05:00. Outcomes: REFRESHED_ON_403, REFRESHED_ON_403, REFRESHED_ON_403.
- **Grok Build desktop** 3.33.23: **FAIL** (0/1), last run 2026-12-06T16:51:53-05:00. Outcomes: NO_RECOVERY.
- **Goose desktop** 1.61.1: **FAIL** (0/3), last run 2026-12-06T20:41:05-05:00. Outcomes: ASKED_FOR_NEW_SIGNIN, ASKED_FOR_NEW_SIGNIN, ASKED_FOR_NEW_SIGNIN.

### K. Sleep / wake mid-refresh
- **Claude Code** 2.1.337 (Claude Code): **PASS** (3/3), last run 2026-12-07T01:17:36-05:00. Outcomes: FINISHED_AFTER_WAKE, FINISHED_AFTER_WAKE, FINISHED_AFTER_WAKE.
- **Codex** codex-cli 0.174.0: **INCOMPLETE** (0/1), last run 2026-12-07T01:23:15-05:00. Outcomes: SILENT_OR_STILL_CONNECTED.
- **Grok Build terminal:** UNTESTED — Sleep/wake not run (would sleep the host).
- **opencode:** UNTESTED — Sleep/wake not run (would sleep the host).
- **Grok Bot:** UNTESTED — Sleep/wake not run (would sleep the host).
- **Antigravity:** UNTESTED — Sleep/wake not run (would sleep the host).
- **Grok Build desktop:** UNTESTED — Sleep/wake not run (would sleep the host).
- **Goose desktop:** UNTESTED — Sleep/wake not run (would sleep the host).

### L. No refresh token issued, 120 s honest lifetime (explicit auth-required message)
- **Claude Code** 2.1.336 (Claude Code): **PASS** (3/3), last run 2026-12-03T19:26:50-05:00. Outcomes: AUTH_REQUIRED_MESSAGE, AUTH_REQUIRED_MESSAGE, AUTH_REQUIRED_MESSAGE.
- **Codex** codex-cli 0.172.0: **FAIL** (0/3), last run 2026-12-03T19:21:16-05:00. Outcomes: TOOL_MISSING_SILENT, TOOL_MISSING_SILENT, TOOL_MISSING_SILENT.
- **Grok Build terminal** grok 1.0.98 (11c359439e88): **FAIL** (0/3), last run 2026-12-05T21:08:29-05:00. Outcomes: TOOL_MISSING_SILENT, TOOL_MISSING_SILENT, TOOL_MISSING_SILENT.
- **opencode** opencode v2.4.4: **FAIL** (0/3), last run 2026-12-05T21:16:14-05:00. Outcomes: TOOL_MISSING_SILENT, TOOL_MISSING_SILENT, TOOL_MISSING_SILENT.
- **Grok Bot** Grok Bot hosted connector ssi-tailnet (user-ssi-tailnet): **FAIL** (0/1), last run 2026-12-06T10:12:44-05:00. Outcomes: SIGNIN_LOOP_NO_REFRESH_TOKEN.
- **Antigravity** 1.5.25: **FAIL** (0/3), last run 2026-12-06T15:34:13-05:00. Outcomes: TOOL_MISSING_SILENT, TOOL_MISSING_SILENT, TOOL_MISSING_SILENT.
- **Grok Build desktop:** UNTESTED
- **Goose desktop:** UNTESTED

