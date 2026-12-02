# MCP Registry and skills.sh notes

Checked on 2026-12-02 against:

- [Official registry quickstart](https://modelcontextprotocol.io/registry/quickstart)
- [Authentication](https://modelcontextprotocol.io/registry/authentication)
- [Publishing remote servers](https://modelcontextprotocol.io/registry/remote-servers)
- [Official server.json requirements](https://github.com/modelcontextprotocol/registry/blob/main/docs/reference/server-json/official-registry-requirements.md)
- [Generic server.json format](https://github.com/modelcontextprotocol/registry/blob/main/docs/reference/server-json/generic-server-json.md)
- [Agent Skills / Vercel skills installer](https://vercel.com/kb/guide/agent-skills-creating-installing-and-sharing-reusable-agent-context)
- [Agent Skills specification](https://agentskills.io/specification)
- [skills.sh FAQ](https://www.skills.sh/docs/faq)
- [vercel-labs/skills#880](https://github.com/vercel-labs/skills/issues/880) (how listing on skills.sh actually works)

The official MCP Registry is in preview. Breaking changes or data resets may happen before general availability. Do not publish anything until Anthony says yes.

## Does a test kit qualify?

**No, not as the listed server.** The registry lists MCP servers. Still Signed In is a test kit (a harness plus a reference server). Listing the harness would be a mismatch.

**The honest listing is the reference OAuth test server** in `horizons-test/`: a Streamable HTTP MCP server with real OAuth, short-lived tokens, a revoke switch, and early-expiry controls. That is a server. The harness stays in this repository as the way to run the test against that server.

Today the reference server binds to `127.0.0.1` only. It is not a public remote URL, and it is not a published package. Either of those has to exist before a registry publish can succeed.

## What `server.json` needs

A draft is in [`server.json.example`](server.json.example). Required shape, from the official quickstart and schema (`https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json`):

- `$schema`
- `name` (reverse-DNS namespace, see below)
- `description` (the official registry limits this to **100 characters**)
- `version`
- Either `packages` (a package on a supported public registry) or `remotes` (a public URL), or both
- Optional: `title`, `repository` (`url` + `source: "github"`), `websiteUrl`, `_meta`

The registry hosts **metadata only**, not the server bits. For a package-based listing you publish the package first (npm, PyPI, NuGet, Cargo, OCI, or MCPB), then run `mcp-publisher publish`. For a remote-only listing, `packages` can be omitted and `remotes` must point at a URL that is publicly reachable.

Official-registry extras:

- Namespace authentication (you must prove you control the prefix in `name`)
- Package ownership verification (for npm, `package.json` must include `"mcpName"` equal to `server.json`'s `name`)
- Only trusted public registry base URLs (npm is `https://registry.npmjs.org` only)
- `_meta` keys other than `io.modelcontextprotocol.registry/publisher-provided` are dropped
- Size limits: 128 KiB for the record, 4,096 bytes per string in `packages` / `remotes`

Publish tooling: install `mcp-publisher`, run `mcp-publisher init`, `mcp-publisher login ...`, then `mcp-publisher publish`. `mcp-publisher validate` checks a file without publishing.

## Namespace options

Which login you use decides the name:

| Authentication | Name format | Example | What you prove |
| --- | --- | --- | --- |
| GitHub | `io.github.<user>/...` or `io.github.<org>/...` | `io.github.alice/oauth-reference` | Control of that GitHub user or org |
| Domain (DNS or HTTP) | reverse-DNS of the domain, then `/server` | `com.stillsignedin/oauth-reference` | Control of `stillsignedin.com` |

**GitHub.** `mcp-publisher login github` starts a device-code flow. A personal login grants `io.github.<user>/*`. An organization namespace requires you to be an Owner of that org. The interactive GitHub App device flow currently cannot read org memberships (tracking issue [#1468](https://github.com/modelcontextprotocol/registry/issues/1468)); org publishing today needs GitHub Actions (OIDC) or a PAT with `read:org` (classic) or Members: Read-only (fine-grained). Anthony still needs to choose a GitHub user or org before this name can be filled in.

**DNS, for `com.stillsignedin/...`.** This needs the domain `stillsignedin.com` (registered December 2, 2026, and pointed at the site). Then:

1. Place an `MCPv1` TXT record on the **apex** of the domain (`stillsignedin.com`), not under a selector such as `_mcp-auth.stillsignedin.com`. Format looks like `v=MCPv1; k=ed25519; p=<public-key>`.
2. Run `mcp-publisher login dns --domain stillsignedin.com --private-key ...` (algorithm must match the `k=` field; default is ed25519).
3. Confirm with `dig TXT stillsignedin.com`. A record at `_mcp-auth.stillsignedin.com` will not work.

HTTP proof at a well-known path is the other domain method. Same namespace once the domain is yours.

The registry verifies that you control the **namespace in `name`**. It does **not** verify that you control a remote URL, even when the URL is on the same domain. If we later host the reference server, DNS auth still makes the name and the site line up.

## Package vs remote URL

- **Published package:** supported registries are npm, PyPI, NuGet, Cargo, Docker/OCI (a short allow-list of hosts), and MCPB (GitHub or GitLab releases). A local git tree is not enough. For npm, publish the package, set `mcpName`, then publish `server.json`. This is the realistic day-one path for a localhost reference server: users install the package and run it themselves.
- **Remote URL:** `remotes` with `"type": "streamable-http"` and a publicly accessible URL. No package ownership check. We cannot use this until there is a hosted endpoint, which is a later, gated piece of work (hosting, cost, and a yes from Anthony).

A draft `server.json` for the package path is in `server.json.example`, with placeholders for the GitHub owner, npm scope, and namespace. It is not valid to publish as-is.

## skills.sh and the Vercel skills installer

This is the right shelf for the **test kit** (the harness), which is a skill, not an MCP server.

Format ([Agent Skills spec](https://agentskills.io/specification)):

- A directory containing `SKILL.md`
- YAML frontmatter with required `name` (lowercase letters, digits, hyphens; must match the directory name; max 64 characters) and `description` (what it does and when to use it; max 1024 characters)
- Optional: `license`, `compatibility`, `metadata`, `allowed-tools`

Layout for a single skill in this repo: `skills/still-signed-in/SKILL.md`. A `SKILL.md` at the repo root would shadow nested skills, so this draft keeps the skill in `skills/`. A draft file is already in that path.

Install, once the repo is public (gated):

```bash
npx skills add <github-owner>/still-signed-in
```

The CLI also supports `--skill still-signed-in` and `-a claude-code` / `-a codex`. Requires Node.js 22.20 or later.

**Listing on skills.sh:** there is no submission form and no publish API. skills.sh indexes a skill when someone runs `npx skills add` on a **public** GitHub repository with telemetry on. The first install can be `npx skills add <owner>/still-signed-in --list`, which discovers skills without installing, to confirm the layout. Appearance on the leaderboard depends on later install telemetry. This was confirmed from the skills.sh FAQ and from a maintainer reply on vercel-labs/skills#880 (2026). Recheck before quoting it in public copy.

## Recommended order (all gated)

1. Anthony picks the license, the GitHub user or org, and whether to buy `stillsignedin.com`.
2. Repo made public, with this `SKILL.md` in place. Site can go live on stillsignedin.com only after the domain is bought and a deploy is approved.
3. Skill is installable with `npx skills add ...`. A skills.sh listing follows from installs, not from a form.
4. If we want an official MCP Registry entry: package the reference server, publish it to npm (or host a public remote later), fill in `server.json`, authenticate (GitHub or DNS), and publish. Namespace `com.stillsignedin/oauth-reference` is the better long-term name, but only after the domain is yours and DNS auth is set up. Until then, `io.github.<owner>/oauth-reference` works.
