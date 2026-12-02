#!/usr/bin/env bash
# Start the TEST copy of Horizons on 127.0.0.1:8788 (never the live server).
set -euo pipefail
cd "$(dirname "$0")"
exec node --disable-warning=ExperimentalWarning --import ./register-ts.mjs server.mjs
