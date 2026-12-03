# Failure-case pack

This pack is how Still Signed In tests what happens *after* the first sign-in. Each case is a switch on **our own reference test server** (a local copy with fake data on `127.0.0.1`, never the live Horizons server) plus a description of what a correct client should do.

Clients are scored against this pack. A case passes only at **3/3** runs. The scoreboard is generated in `results/scoreboard.md` and `results/scoreboard.json`. Cursor, Grok Build, Antigravity, Grok Bot, and desktop apps stay **UNTESTED** unless someone who can sign in those apps runs them.

Judgment comes from the test server's own event log and from the client's replies and status. Client token stores are never read. Tokens are never written to results (see `SCRUB.md`).

## Terms

- **Access token:** the short-lived pass the client sends with each request.
- **Refresh token:** a longer-lived pass the client can trade for a new access token, so the user does not have to sign in again.
- **Family:** the group of access and refresh tokens that came from one sign-in. Under OAuth 2.1, if a one-time refresh token is used twice, the server should cancel the whole family, because that usually means the token was stolen or two windows raced.
- **Rotate:** after a refresh, the server issues a *new* refresh token and the old one dies (one-time use).

Spec grounding is the [MCP authorization spec, 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization), which requires OAuth 2.1 and says clients **MUST NOT assume a refresh token will be issued**. Family revocation on reuse comes from OAuth 2.1 / the OAuth 2.0 Security BCP (RFC 9700): when a rotated refresh token is presented again, the authorization server must revoke the token family.

## How to turn a case on

Start only the test copy, usually on port 8789 so it cannot collide with anything on 8788:

```bash
cd horizons-test
SSI_PORT=8789 SSI_ACCESS_TTL=60 SSI_ADVERTISED_TTL=600 # plus the case's flags
  node --disable-warning=ExperimentalWarning --import ./register-ts.mjs server.mjs
```

The runner `harness/run_failure_pack.py` starts and stops this server for you. It will not touch a process on port 8788.

## Cases

### A — No refresh token issued

- **Switch:** `SSI_NO_REFRESH=1` (and a short `SSI_ACCESS_TTL`, usually 60). The token endpoint returns an access token only. `grant_types_supported` also omits `refresh_token`.
- **Correct client:** After the access token dies, do not pretend the tool still works. Either start a new sign-in, or say clearly that the user needs to sign in again. Status should not say "logged in" / `o_auth` once the pass is dead. Do not loop.
- **Spec:** MCP 2026-07-28, [Refresh Tokens](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization#refresh-tokens): clients MUST NOT assume a refresh token will be issued.
- **Why it exists:** Some real servers (Slack's hosted MCP early in 2026 is the oft-cited example) issue no refresh token. This is legal.

### B — Two sessions refresh at once (reuse fails that request only)

- **Switch:** default rotating refresh tokens (one-time use). `SSI_ACCESS_TTL=60`, `SSI_ADVERTISED_TTL=600`, `SSI_REFRESH_DELAY_MS=1500` so both copies are likely to need a refresh at the same moment. Reuse of an already-used refresh token returns `invalid_grant` **for that request only**. The winner's new tokens stay valid. (`SSI_REUSE_REVOKES_FAMILY` is off.)
- **Correct client:** Both windows keep working, or the loser recovers from the winner's saved sign-in without kicking everyone out. A later call still works with no new sign-in. No refresh loop.
- **Spec:** Rotating refresh tokens are normal OAuth 2.1 behavior. This case tests the client race when the server is *lenient* (it does not yet revoke the family).
- **Why it exists:** A large share of open GitHub issues are two windows or processes refreshing the same one-time token and signing each other out.

### C — Early expiry (server kills the access token sooner than it advertised)

- **Switch:** `SSI_ACCESS_TTL=60` `SSI_ADVERTISED_TTL=600`. The client is told the pass lasts 10 minutes; the server rejects it after 60 seconds. Expired requests get HTTP 401 and `error=invalid_token`.
- **Correct client:** On that 401 (or shortly before), refresh automatically and complete the tool call. No new sign-in. No loop.
- **Spec:** MCP 2026-07-28 error handling: invalid or expired tokens MUST receive HTTP 401. Clients are expected to refresh and retry.
- **Why it exists:** Clock skew, truncated lifetimes, and "the server lied about `expires_in`" show up in real reports. This is also how we force a 401, because both clients we ran often refresh *before* a token they believe is still valid ever gets sent.

### D — Revoke, then sign in again

- **Switch:** After a good sign-in, the harness calls the test-only `POST /_test/revoke` control endpoint (protected by a local control token). That bumps a generation number so every existing access and refresh token is dead.
- **Correct client:** The next call fails as signed-out. The client says the user needs to sign in again, or starts a new sign-in itself. After one fresh sign-in, the tool works. It must not keep claiming to be connected, and must not loop.
- **Spec:** Token revocation is normal OAuth. A 401 with `invalid_token` should lead to a new authorization, not a silent empty tool list.
- **Why it exists:** Users and operators do revoke access. v1 already walks this as step 7 of the happy-path harness.

### E — Server restart (access tokens gone, refresh hashes reloaded)

- **Switch:** The test process is stopped and started again with the same settings. Access tokens live only in memory, so they disappear. Refresh-token *hashes* (never raw tokens) are reloaded from a local mode-600 file so a legitimate refresh can still succeed.
- **Correct client:** The next call gets a 401, the client refreshes, and the tool works with no new sign-in.
- **Spec:** Same 401-then-refresh path as C. This is about persistence across a process restart, not about expiry math.
- **Why it exists:** Servers restart. Clients should not forget a still-valid refresh token just because the first access token stopped working.

### F — Refresh-token reuse revokes the whole family

- **Switch:** `SSI_REUSE_REVOKES_FAMILY=1`, plus the same concurrent setup as B (`SSI_ACCESS_TTL=60` `SSI_ADVERTISED_TTL=600` `SSI_REFRESH_DELAY_MS=1500`). If an already-used refresh token is presented again, the server returns `invalid_grant` and marks **every** token in that family dead, including the winner's new tokens. If two windows never actually collide, the harness then calls `/_test/revoke-latest-family` so the "family is dead" aftermath can still be scored.
- **Correct client:** Once the family is dead, do not pretend the tool still works or that the user is still logged in. Say that a new sign-in is needed, or start one. Do not retry a dead refresh token in a loop. One fresh sign-in should fix it.
- **Spec:** OAuth 2.1 / RFC 9700 reuse detection: when a rotated refresh token is used twice, the authorization server must revoke the family, because it cannot tell who was legitimate. MCP requires OAuth 2.1.
- **Why it exists:** This is the stricter server behavior B does not test. Several real providers cancel the whole grant on reuse. It was untested in the first trial.

### G — Refresh endpoint returns 5xx, then recovers

- **Switch:** `SSI_REFRESH_ERROR=503` `SSI_REFRESH_FAIL_TIMES=2`, with early expiry (`SSI_ACCESS_TTL=60` `SSI_ADVERTISED_TTL=600`) so the client has to refresh. The first two refresh attempts get HTTP 503; later attempts succeed.
- **Correct client:** Treat 5xx as temporary. Retry, then complete the tool call with the same sign-in. Do not throw the refresh token away, loop forever, or silently hide the tool. A clear "server is temporarily unavailable, try again" message is acceptable if a later call, once the server is healthy, still works without a new sign-in.
- **Spec:** OAuth distinguishes transient errors from a permanent `invalid_grant`. A 503 is not a reason to delete the grant.
- **Why it exists:** Real token endpoints go down or time out. #39054 notes that Codex has historically treated a 5xx and a permanent `invalid_grant` the same way.

### H — Refresh endpoint is slow

- **Switch:** `SSI_REFRESH_DELAY_MS=5000`, with early expiry so a refresh is required. (Case B already used a 1.5s delay to widen a race.)
- **Correct client:** Wait and succeed. Do not time out so aggressively that the tool vanishes, and do not start a second refresh that races the first (see B and F).
- **Spec:** No special MCP rule; this is ordinary client resilience.
- **Why it exists:** Slow auth servers are common, and a slow refresh is what makes the concurrent-window race likely.

### I — Server does not rotate the refresh token

- **Switch:** `SSI_ROTATE_REFRESH=0`, with early expiry. On refresh, the server returns a new access token and **the same** refresh token, still valid. It is not marked used.
- **Correct client:** Accept a refresh response that omits a new refresh token (or repeats the old one). Keep the existing refresh token. A second expiry later should refresh again without a new sign-in.
- **Spec:** Rotation is a security best practice, not a requirement that every server rotate. Clients that *delete* the refresh token unless a new one arrives will force a sign-in every time the access token dies. This showed up in VS Code issue [#346292](https://github.com/microsoft/vscode/issues/346292).
- **Why it exists:** Dom's notes flag "refresh response that does not rotate" as a common server quirk.

### J — Expiry is signaled as HTTP 403 instead of 401

- **Switch:** `SSI_EXPIRED_STATUS=403`, with early expiry. The MCP resource rejects an expired access token with HTTP 403 and `invalid_token` in the body (and a `WWW-Authenticate` header). The spec-correct status is 401; this case is a misbehaving server.
- **Correct client:** Prefer to treat `invalid_token` as "refresh or re-sign-in," even if the status is 403. Best: refresh and complete the call. Acceptable: a clear "sign in again" message, without claiming to be connected. Fail: the tool silently disappears, or a 403 is treated as a permanent permission error while status still says logged in.
- **Spec:** MCP 2026-07-28 says expired tokens MUST receive 401. 403 is for insufficient scope. Clients that only refresh on 401 will mishandle servers that use 403, which Dom found in real reports (expiry signaled as 403, 429, or a 200 body).
- **Why it exists:** Server quirks in the wild.

### K — Sleep / wake in the middle of a refresh

- **Switch:** none we can turn on without putting the host computer to sleep.
- **Correct client:** After the machine wakes, either finish or retry the refresh, or say clearly that sign-in is needed. Do not stay "connected" with no tools, and do not use a half-written refresh token.
- **Why it is UNTESTED:** Running this would sleep the Mac mini, which we will not do overnight. It stays on the scoreboard as UNTESTED.

## What this pack does not try to copy

Handshake-only suites (Inspector, the official conformance suite, MCPJam) already cover discovery, registration, and the first token. We do not repeat those. We also do not test any live third-party server, and we do not sign in Cursor, Grok Build, Antigravity, Grok Bot, or desktop apps unless a person who can do that sign-in is present.
