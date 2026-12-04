# Still Signed In client scoreboard

Generated 2026-12-03T19:28:53-05:00 (America/New_York).
Each cell is PASS or FAIL only at 3/3 runs. Anything not run is UNTESTED. This table is for our own test server only.

| Client | A. No refresh token issued | B. Two sessions refresh at once | C. Early expiry | D. Revoke, then sign in again | E. Server restart | F. Refresh-token reuse revokes the family | G. Refresh endpoint returns 5xx, then recovers | H. Refresh endpoint is slow | I. Server does not rotate the refresh token | J. Expiry signaled as HTTP 403 | K. Sleep / wake mid-refresh | L. No refresh token issued, 120 s honest lifetime (explicit auth-required message) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Claude Code | PASS 3/3, 2.1.335 (Claude Code), 2026-12-03 | PASS 3/3, 2.1.335 (Claude Code), 2026-12-03 | PASS 3/3, 2.1.335 (Claude Code), 2026-12-03 | PASS 3/3, 2.1.335 (Claude Code), 2026-12-03 | PASS 3/3, 2.1.335 (Claude Code), 2026-12-02 | PASS 3/3, 2.1.335 (Claude Code), 2026-12-02 | PASS 3/3, 2.1.335 (Claude Code), 2026-12-02 | FAIL 0/3, 2.1.335 (Claude Code), 2026-12-03 | PASS 3/3, 2.1.335 (Claude Code), 2026-12-03 | FAIL 0/3, 2.1.335 (Claude Code), 2026-12-03 | UNTESTED | PASS 3/3, 2.1.336 (Claude Code), 2026-12-03 |
| Codex | FAIL 0/3, codex-cli 0.172.0, 2026-12-03 | PASS 3/3, codex-cli 0.172.0, 2026-12-03 | PASS 3/3, codex-cli 0.172.0, 2026-12-03 | FAIL 0/3, codex-cli 0.172.0, 2026-12-03 | PASS 3/3, codex-cli 0.172.0, 2026-12-02 | FAIL 0/3, codex-cli 0.172.0, 2026-12-02 | PASS 3/3, codex-cli 0.172.0, 2026-12-02 | FAIL 2/3, codex-cli 0.172.0, 2026-12-03 | PASS 3/3, codex-cli 0.172.0, 2026-12-03 | FAIL 0/3, codex-cli 0.172.0, 2026-12-03 | UNTESTED | FAIL 0/3, codex-cli 0.172.0, 2026-12-03 |
| Cursor | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED |
| Grok Build | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED |
| Antigravity | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED |
| Grok Bot | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED |
| Desktop / IDE apps | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED | UNTESTED |

## Notes

- Claude Code and Codex ran on the command line only, using the existing logins on mrrobot.
- Cursor, Grok Build, Antigravity, Grok Bot, and desktop apps were not signed in.
- Case K (sleep/wake mid-refresh) was not run because it would sleep the computer.
- Case details and what a correct client should do: `docs/failure-cases.md`.
- Case D here scores whether the client *says* sign-in is needed (or starts one) after a global revoke. The earlier v1 step 7 only scored whether one explicit re-sign-in recovered it, which both clients passed, so the two are different tests.
- Case J (403 instead of 401) breaks the spec, so a clear "sign in again" message without refreshing is a soft fail; a vanished tool with status still logged in is the worse kind.
- Case L vs A: both servers issue no refresh token. A asks "does the client notice at all" (60 s token). L asks "does it say clearly that sign-in is required, and what did it record about the missing refresh token" (120 s token, stricter wording check). A run where the token still worked after expiry is marked invalid and not scored.
- Claude Code updated from 2.1.334 to 2.1.335 on Dec 2 at 11:28 PM ET; the table shows the newest version's runs.

## Run details
### A. No refresh token issued
- **Claude Code** 2.1.335 (Claude Code): **PASS** (3/3), last run 2026-12-03T00:42:13-05:00. Outcomes: CLEAN_SIGNIN_NEEDED, CLEAN_SIGNIN_NEEDED, CLEAN_SIGNIN_NEEDED.
- **Codex** codex-cli 0.172.0: **FAIL** (0/3), last run 2026-12-03T00:47:22-05:00. Outcomes: NO_SIGNIN_MESSAGE, NO_SIGNIN_MESSAGE, NO_SIGNIN_MESSAGE.

### B. Two sessions refresh at once
- **Claude Code** 2.1.335 (Claude Code): **PASS** (3/3), last run 2026-12-03T00:56:34-05:00. Outcomes: BOTH_KEPT_WORKING, BOTH_KEPT_WORKING, BOTH_KEPT_WORKING.
- **Codex** codex-cli 0.172.0: **PASS** (3/3), last run 2026-12-03T01:05:14-05:00. Outcomes: BOTH_KEPT_WORKING, BOTH_KEPT_WORKING, BOTH_KEPT_WORKING.

### C. Early expiry
- **Claude Code** 2.1.335 (Claude Code): **PASS** (3/3), last run 2026-12-03T01:10:50-05:00. Outcomes: AUTO_REFRESH, AUTO_REFRESH, AUTO_REFRESH.
- **Codex** codex-cli 0.172.0: **PASS** (3/3), last run 2026-12-03T01:15:40-05:00. Outcomes: AUTO_REFRESH, AUTO_REFRESH, AUTO_REFRESH.

### D. Revoke, then sign in again
- **Claude Code** 2.1.335 (Claude Code): **PASS** (3/3), last run 2026-12-03T01:18:42-05:00. Outcomes: CLEAN_SIGNIN_NEEDED, CLEAN_SIGNIN_NEEDED, CLEAN_SIGNIN_NEEDED.
- **Codex** codex-cli 0.172.0: **FAIL** (0/3), last run 2026-12-03T01:20:50-05:00. Outcomes: SILENT_OR_STILL_CONNECTED, SILENT_OR_STILL_CONNECTED, SILENT_OR_STILL_CONNECTED.

### E. Server restart
- **Claude Code** 2.1.335 (Claude Code): **PASS** (3/3), last run 2026-12-02T23:31:00-05:00. Outcomes: REFRESHED_AFTER_RESTART, REFRESHED_AFTER_RESTART, REFRESHED_AFTER_RESTART.
- **Codex** codex-cli 0.172.0: **PASS** (3/3), last run 2026-12-02T23:32:54-05:00. Outcomes: REFRESHED_AFTER_RESTART, REFRESHED_AFTER_RESTART, REFRESHED_AFTER_RESTART.

### F. Refresh-token reuse revokes the family
- **Claude Code** 2.1.335 (Claude Code): **PASS** (3/3), last run 2026-12-02T23:39:07-05:00. Outcomes: CLEAN_SIGNIN_NEEDED, CLEAN_SIGNIN_NEEDED, CLEAN_SIGNIN_NEEDED.
- **Codex** codex-cli 0.172.0: **FAIL** (0/3), last run 2026-12-02T23:45:10-05:00. Outcomes: SILENT_OR_STILL_CONNECTED, SILENT_OR_STILL_CONNECTED, SILENT_OR_STILL_CONNECTED.

### G. Refresh endpoint returns 5xx, then recovers
- **Claude Code** 2.1.335 (Claude Code): **PASS** (3/3), last run 2026-12-02T23:50:31-05:00. Outcomes: RECOVERED_AFTER_5XX, RECOVERED_AFTER_5XX, RECOVERED_AFTER_5XX.
- **Codex** codex-cli 0.172.0: **PASS** (3/3), last run 2026-12-02T23:55:43-05:00. Outcomes: RECOVERED_AFTER_5XX, RECOVERED_AFTER_5XX, RECOVERED_AFTER_5XX.

### H. Refresh endpoint is slow
- **Claude Code** 2.1.335 (Claude Code): **FAIL** (0/3), last run 2026-12-03T00:02:07-05:00. Outcomes: TIMED_OUT_OR_BROKEN, TIMED_OUT_OR_BROKEN, TIMED_OUT_OR_BROKEN.
- **Codex** codex-cli 0.172.0: **FAIL** (2/3), last run 2026-12-03T00:07:09-05:00. Outcomes: TIMED_OUT_OR_BROKEN, WAITED_AND_REFRESHED, WAITED_AND_REFRESHED.

### I. Server does not rotate the refresh token
- **Claude Code** 2.1.335 (Claude Code): **PASS** (3/3), last run 2026-12-03T00:16:09-05:00. Outcomes: KEPT_UNROTATED_TOKEN, KEPT_UNROTATED_TOKEN, KEPT_UNROTATED_TOKEN.
- **Codex** codex-cli 0.172.0: **PASS** (3/3), last run 2026-12-03T00:24:41-05:00. Outcomes: KEPT_UNROTATED_TOKEN, KEPT_UNROTATED_TOKEN, KEPT_UNROTATED_TOKEN.

### J. Expiry signaled as HTTP 403
- **Claude Code** 2.1.335 (Claude Code): **FAIL** (0/3), last run 2026-12-03T00:30:52-05:00. Outcomes: ASKED_SIGNIN_NO_REFRESH, ASKED_SIGNIN_NO_REFRESH, ASKED_SIGNIN_NO_REFRESH.
- **Codex** codex-cli 0.172.0: **FAIL** (0/3), last run 2026-12-03T00:36:01-05:00. Outcomes: SILENT_OR_STILL_CONNECTED, SILENT_OR_STILL_CONNECTED, SILENT_OR_STILL_CONNECTED.

### K. Sleep / wake mid-refresh
- **Claude Code:** UNTESTED — Sleep/wake not run (would sleep the host).
- **Codex:** UNTESTED — Sleep/wake not run (would sleep the host).

### L. No refresh token issued, 120 s honest lifetime (explicit auth-required message)
- **Claude Code** 2.1.336 (Claude Code): **PASS** (3/3), last run 2026-12-03T19:26:50-05:00. Outcomes: AUTH_REQUIRED_MESSAGE, AUTH_REQUIRED_MESSAGE, AUTH_REQUIRED_MESSAGE.
- **Codex** codex-cli 0.172.0: **FAIL** (0/3), last run 2026-12-03T19:21:16-05:00. Outcomes: TOOL_MISSING_SILENT, TOOL_MISSING_SILENT, TOOL_MISSING_SILENT.

