# Listing drafts (not submitted)

Status: draft only. Do not submit, post, or publish these until Anthony says yes to that exact listing.

The installable skill already lives at `skills/still-signed-in/SKILL.md`. Official MCP Registry notes and a draft `server.json` are in `REGISTRY-NOTES.md` and `server.json.example`. This file is the rest of the day-one listing prep.

## skills.sh and the Vercel skills installer

There is no submission form and no publish API. A public GitHub repository with `skills/still-signed-in/SKILL.md` is enough for:

```
npx skills add <github-owner>/still-signed-in
```

A listing on skills.sh is expected to follow from install telemetry after that repo is public, not from a form. Confirm with `npx skills add <owner>/still-signed-in --list` once the repo exists (this only lists skills; it does not submit anything). Requires Node.js 22.20 or later.

Draft one-line description (also in the skill frontmatter):

> Run the Still Signed In test kit against its reference OAuth MCP server to check whether Claude Code or Codex stay signed in after restart, refresh, revoke, or early token expiry.

Do not claim the skill tests anyone else's server.

## Claude Code plugin marketplace

Not submitted. After the repo is public, a later pass can add a Claude Code marketplace entry (a `marketplace.json` plus plugin manifest in the repo, then a listing in a marketplace directory). This is a later gated step, after skills.sh.

Draft marketplace blurb:

> Still Signed In is a local test kit for MCP client sign-in. It runs Claude Code against a reference OAuth server and checks restart, refresh, revoke, and early expiry. Results cover that reference server only.

## Cursor Marketplace

Not submitted. Plugin-marketplace submission is a later gated step, after skills.sh. The Vercel skills installer already targets Cursor once the skill is installable from the public repo (`npx skills add ... -a cursor` or the installer's Cursor option). That is the day-one Cursor path. A Cursor Marketplace listing, if we want one, needs its own Anthony yes.

## Official MCP Registry

Not submitted, and not a fit for the test kit itself. If we later publish the reference OAuth server as an npm package or a public remote, use `server.json.example` and the steps in `REGISTRY-NOTES.md`. Namespace is either `io.github.<owner>/oauth-reference` (GitHub login) or `com.stillsignedin/oauth-reference` (DNS, only after stillsignedin.com is purchased and a TXT record is set).

## Install command placeholder

Until the GitHub owner and repo URL are real:

```
{INSTALL_COMMAND}
```

Expected shape once public: `npx skills add <github-owner>/still-signed-in`
