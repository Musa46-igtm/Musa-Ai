#!/usr/bin/env bash
# Local/CI gate: regenerate the tags, run unit specs, and fail if the committed
# index.html/sw.js are stale relative to src/.
set -euo pipefail
cd "$(dirname "$0")/.."

bash tools/build.sh

if command -v node >/dev/null 2>&1; then
  node --test tests/run.mjs
else
  echo "node not found — skipping unit specs (CI runs them)"
fi

if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  git diff --exit-code -- index.html sw.js
  echo "generated asset wiring is up to date"
fi
