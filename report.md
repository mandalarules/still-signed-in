# Still Signed In: report

Generated 2026-12-02T11:13:12-05:00 (America/New_York).

Server under test: a TEST copy of the Horizons MCP server (copied from music-discovery commit in `horizons-test/COPIED_FROM_COMMIT.txt`), real OAuth (discovery, dynamic client registration, PKCE S256, rotating refresh tokens), revoke switch, fake Spotify data. Local only, 127.0.0.1:8788. Never the live server.

## Claude Code (2.1.334 (Claude Code))

Full passes: **3/3 runs** (3/3 needed for a pass). Access token TTL 120s.

| Step | Run 1 | Run 2 | Run 3 | Pass count |
|---|---|---|---|---|
| 1. add server | PASS | PASS | PASS | **3/3** |
| 2. sign in | PASS | PASS | PASS | **3/3** |
| 3. call a tool | PASS | PASS | PASS | **3/3** |
| 4. restart client | PASS | PASS | PASS | **3/3** |
| 5. call again | PASS | PASS | PASS | **3/3** |
| 6. expiry + refresh | PASS | PASS | PASS | **3/3** |
| 7. revoke + re-sign-in | PASS | PASS | PASS | **3/3** |

## Codex (codex-cli 0.172.0)

Full passes: **3/3 runs** (3/3 needed for a pass). Access token TTL 120s.

| Step | Run 1 | Run 2 | Run 3 | Pass count |
|---|---|---|---|---|
| 1. add server | PASS | PASS | PASS | **3/3** |
| 2. sign in | PASS | PASS | PASS | **3/3** |
| 3. call a tool | PASS | PASS | PASS | **3/3** |
| 4. restart client | PASS | PASS | PASS | **3/3** |
| 5. call again | PASS | PASS | PASS | **3/3** |
| 6. expiry + refresh | PASS | PASS | PASS | **3/3** |
| 7. revoke + re-sign-in | PASS | PASS | PASS | **3/3** |

## 10-minute token variant (not part of the 3/3)

This run uses a 600s access token so the expiry step can test recovery from a real expired-token 401, which the 120s runs do not (both clients refresh first). In the run below, Claude Code refreshed 16 seconds after expiry without ever presenting the expired access token, so a 401 was not observed.

| Client | Result | Step 6 (expiry + refresh) | Saw expired-token 401? | Note |
|---|---|---|---|---|
| Claude Code (2.1.334 (Claude Code)) | PASS all 7 steps | PASS | no | waited 593s (ttl 600s); refresh mode: client refreshed before sending the call |

## Server-side early expiry (step 6b, not part of the 3/3)

The test server advertised `expires_in=600` but invalidated access tokens after 60 seconds, so the client presented a token it still believed was valid and got a 401. Outcomes: (a) refreshed on the 401 and the call succeeded automatically; (b) needed a retry prompt; (c) required a re-sign-in; (d) broke.

| Client | Run 1 | Run 2 | Run 3 | Saw a 401 | False failures |
|---|---|---|---|---|---|
| Claude Code | a  -  refreshed on the 401 and the call succeeded automatically | a  -  refreshed on the 401 and the call succeeded automatically | a  -  refreshed on the 401 and the call succeeded automatically | 3/3 | 0 |
| Codex | a  -  refreshed on the 401 and the call succeeded automatically | a  -  refreshed on the 401 and the call succeeded automatically | a  -  refreshed on the 401 and the call succeeded automatically | 3/3 | 0 |

## Server-restart variant (access tokens gone, refresh hashes kept)

The in-memory server was restarted mid-session. Access tokens live only in memory, so they disappeared. Refresh-token hashes (never raw tokens) were reloaded from a local mode-600 store so the client could refresh without a new sign-in. A true restart without that store would drop refresh tokens too.

| Client | Outcome | Saw a 401 | Note |
|---|---|---|---|
| Claude Code | a  -  refreshed on the 401 and the call succeeded automatically | yes | one run |
| Codex | a  -  refreshed on the 401 and the call succeeded automatically | yes | one run |

## Known limitations
- Uses the operator's existing Claude Code and Codex logins. No dedicated test accounts.
- Claude Code runs in an isolated config dir (`claude-home`), so the real Claude Code config and its keychain entry are left untouched.
- Codex uses a temporary entry in the real Codex config (backed up first, removed after the runs, and restored from that backup). The Codex credentials file is never read or copied. `codex mcp add` may also drop an empty `args = []` on an unrelated server entry, so a plain remove is not always a byte-identical restore; the backup is copied back.
- The 'user' approving sign-in is the harness: an `open` shim follows the test server's authorize URL for both Claude Code's /mcp menu and `codex mcp login`. Everything else is the real client doing the real flow.
- With a 120s access token, both clients refresh before sending a request, so the 3/3 expiry step passes without seeing an expired-token 401. The 10-minute variant still didn't produce a 401 (Claude Code refreshed after expiry rather than sending the expired token). The early-expiry test (advertise 600s, invalidate at 60s) is what forces the 401.
- Test server only. It says nothing about any other MCP server.
