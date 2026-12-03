# Still Signed In trial: two real-world failure cases (Dec 2 2026, 8:35 to 9:25 PM ET)

Server: our own reference test server only (a test copy of Horizons on 127.0.0.1:8789, fake data). Never a live server.
Clients: Claude Code 2.1.334, Codex CLI 0.172.0, each using its existing login. Harness: `harness/failure_cases_run.py`.
Judged from the server's own event log and the client's own replies and status. Client token stores were never read.

## Case A: the server never gives out a refresh token
Server mode `SSI_NO_REFRESH=1`, access token dies after 60 s. Sign in, call the tool, wait 75 s, call again.
Good behavior: the client re-signs in by itself, or says clearly "sign in again" and doesn't claim to be connected.

| Client | Run 1 | Run 2 | Run 3 | Evidence |
|---|---|---|---|---|
| Claude Code | PASS | PASS | PASS | Knew the token had expired, didn't loop, replied "the server needs authorization, run /mcp"; `claude mcp list` said "Needs authentication"; one sign-in fixed it |
| Codex | FAIL | FAIL | FAIL | The tool just disappeared. The reply said "the tool isn't available in this session" and never mentioned signing in. No warning in the output (checked with and without `--json`). `codex mcp list` did say `not_logged_in`. One sign-in fixed it |

Extra run (1 each): no refresh token, and the server kills the token early (the client is told 10 min, but it dies at 60 s).
- Claude Code: PASS. It gave the same clear "needs authorization" reply. Its /mcp screen showed mixed signals ("needs sign-in" next to "Auth: authenticated"), and the cursor started on "Reconnect", which doesn't fix it. "Re-authenticate" did fix it.
- Codex: FAIL. Same vanished-tool reply, and `codex mcp list` still said logged in (`o_auth`).

## Case B: two windows refresh at the same time
Refresh tokens are one-time use: reusing an old one fails, as on many real servers. Sign in once and call. Wait until the token is dead, then start two copies of the client at the same moment on the same saved sign-in. After the next expiry, one more call checks the saved login survived.
For the 3 scored runs, the server pretends the token lasts 10 min but kills it at 60 s, and takes 1.5 s to answer a refresh. Both copies therefore hit a dead token within about 40 ms of each other, and the window for a collision is wide.

| Client | Run 1 | Run 2 | Run 3 | Evidence |
|---|---|---|---|---|
| Claude Code | PASS | PASS | PASS | Collided every time. Both copies sent the same refresh token, and the server rejected the second as already used. The losing copy picked up the winner's new sign-in, refreshed again and worked. Both tool calls worked, and the follow-up worked with no new sign-in |
| Codex | PASS | PASS | PASS | Never collided. Only one copy refreshed. The second waited about 1.5 s for it to finish, then used the newly saved token, so the server saw 0 rejected refreshes. Both tool calls worked, and the follow-up worked with no new sign-in |

Extra run (Claude Code only): natural timing, where the client is told the real 60 s lifetime and the server answers instantly. PASS, but no collision happened. Claude refreshes before every request when a token is that short-lived (10 refreshes in one window), and the two copies were about 1 s apart.

## Not tested
- A server that cancels the whole sign-in when an old refresh token is reused ("refresh token family" revocation). Here, a reused token only fails that one request.
- Other clients: Cursor, Grok Build, Antigravity, Grok Bot.
- Desktop apps and IDE windows. Only the command-line clients ran.
