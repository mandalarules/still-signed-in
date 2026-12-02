# Notices

## Horizons / music-discovery copy

The TypeScript under `horizons-test/src/` is a copy of Anthony Mandala's Horizons MCP server (the `music-discovery` repository), taken from commit `5c5bdcf5233332994e9ef95da2101704d697a45e`. One file was edited for the test copy: `src/spotify.ts` (constructor parameter properties expanded into explicit fields so Node can run the TypeScript without a compiler). The edit is behavior-preserving. See `horizons-test/COPIED_FROM_COMMIT.txt` and `horizons-test/COPY_EDITS.txt`.

The OAuth authorization server, revoke switch, early-expiry controls, in-memory store, and fake Spotify backend in `horizons-test/server.mjs` are Still Signed In test-kit code. They are not the live Horizons server and cannot reach it.

### License of the copied code

At that commit, `music-discovery/package.json` declares `"license": "ISC"` and `"private": true`. There is no `LICENSE` file in that repository at that commit, and the `author` field is empty. The copied `src/` files have no third-party license headers.

ISC is a permissive license, compatible with the draft MIT license for this kit. Before a public release, Anthony should:

1. Confirm he is the sole copyright holder of the copied `src/` files (they appear to be original Horizons code, not a vendored SDK).
2. Either add an ISC license file covering `horizons-test/src/`, or relicense that copy to match this repository.
3. Confirm the draft MIT license for the rest of Still Signed In.

The copied code talks to the Spotify Web API through a small client written for Horizons. It is not a copy of Spotify's own SDK. The test server never calls Spotify; it uses a fake in-memory backend.

### Personal wording left in the copy

Two tool strings in the Horizons copy still mention "Anthony" (`quick_rate` in `src/mcp.ts`, and an unmatched-item note in `src/tools.ts`). They were left unchanged so the test copy stays faithful to the source. They can be generalized later without changing test behavior.

## What this kit is not

This public repository was started from a fresh git history with no commits from the private working copy. Buying stillsignedin.com, submitting a directory listing, and posting still need Anthony's yes.
