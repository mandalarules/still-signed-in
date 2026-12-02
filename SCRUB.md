# Scrub log (2026-12-02, America/New_York)

This public-ready draft was copied from the private local tree at commit `7fdbced`, into a fresh git repository with no history from that tree. `NOTES.md` and the trademark research file were not copied.

## What was stripped or generalized

- Hardcoded private project-root paths in the harness, report builder, and `open` shim. The root is now the repository directory.
- Private CLI path used to invoke Claude Code. The harness now uses the `claude` binary on `PATH`, or `SSI_CLAUDE`.
- A local macOS keychain account name, and a keychain service string derived from a machine-specific config path. Cleanup is now opt-in through `SSI_KEYCHAIN_SERVICE` and `SSI_KEYCHAIN_ACCOUNT`.
- Homebrew path `/opt/homebrew/bin` in `horizons-test/start.sh`. The script now expects `node` on `PATH`. Shebangs were changed from `/bin/zsh` to `env bash`.
- A forced `/bin/zsh` shell in the harness helper. Commands now use the default shell.
- Mentions of a private Claude Code wrapper in result JSON `login_used` fields, `report.md`, and harness output strings.
- Dated Codex backup filenames from the original machine. The default backup is now `~/.codex/config.toml.bak-ssi` (overridable with `SSI_CODEX_BACKUP`).
- Hostnames and private working-copy paths. They were only in files that were not copied.

Standard paths such as `127.0.0.1:8788` and the Codex config location (`~/.codex/config.toml`) were kept, because the harness still works that way. Result JSON files were otherwise left intact, including tool-call cost figures and model replies, which do not contain tokens.

## Secret scan

Run on December 2, 2026 (America/New_York), against `/workspace/still-signed-in-public` after the scrub:

- gitleaks 8.30.1 (`detect --no-git`): no leaks found, exit 0, 0 findings, about 205 KB scanned.
- Regex scan: no access tokens, refresh tokens, authorization codes, emails, or private host or home-directory paths in the public tree.
- Result JSON values were walked for token-like strings (JWT shapes, common token prefixes, 40+ character secrets). None were found.
- Regex hits that were reviewed and treated as false positives: the 40-character git commit hash in `NOTICE.md` and `horizons-test/COPIED_FROM_COMMIT.txt`; long GitHub documentation URLs in `REGISTRY-NOTES.md`; the public site name mandalarules.com in `README.md`, `SECURITY.md`, and the site footer.

trufflehog was not installed; gitleaks plus the regex scan were used instead.

## License flags

Documented in `NOTICE.md`. Short version: the Horizons `src/` copy is Anthony's code; `package.json` at the source commit says ISC, there is no LICENSE file, and the repo is marked private. No third-party license headers were found in the copied files. Two tool strings still mention "Anthony."

## Cost of this draft, and what is left

Time spent preparing this public-ready draft, the static site, the registry notes, the listing drafts, and the scans: this pass on December 2, 2026, from 11:26 AM to 11:35 AM ET (America/New_York).

Still left, and not done here:

- The license is MIT. Other choices still listed here at the time of this note: GitHub user or org, whether to buy stillsignedin.com, npm scope if a package is published.
- Packaging the reference server as a published npm (or other) package, which the official MCP Registry needs unless a public remote URL is used.
- A command that points the harness at someone else's server (later).
- Every gated step: buy the domain, create or push a GitHub remote, make the repo public, deploy the site, submit any listing, post, or spend money.
