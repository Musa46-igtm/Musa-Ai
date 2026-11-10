#!/usr/bin/env bash
# Local/CI gate: rebuild, run unit specs, and fail if the committed artifacts
# are stale or the source split no longer reproduces the bundle.
set -euo pipefail
cd "$(dirname "$0")/.."

bash tools/build.sh

if command -v node >/dev/null 2>&1; then
  node --test tests/run.mjs
else
  echo "node not found — skipping unit specs (CI runs them)"
fi

if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  git diff --exit-code -- main.js styles.css index.html sw.js
  echo "artifacts are up to date"
fi
