#!/usr/bin/env bash
# Generate the asset wiring for the static site.
#
# Sources are served DIRECTLY from src/ — there is no bundle. Each fragment is a
# classic <script>/<link>, so load order is the only contract: files are emitted
# in lexical order (00-, 01-, …), exactly as before. This script:
#   1. writes one <link>/<script> tag per fragment into index.html, each with a
#      content-hash ?v= so browsers never keep a stale copy;
#   2. writes the same list into the service worker SHELL;
#   3. derives the SW CACHE name from every source + index.html.
#
# Add a file to src/ and run this — never hand-edit the generated blocks.
set -euo pipefail
cd "$(dirname "$0")/.."

TMP="${TMPDIR:-/tmp}"
[ -d "$TMP" ] || TMP=/data/data/com.termux/files/usr/tmp
CSS_BLOCK="$TMP/musa-css-block.$$"
JS_BLOCK="$TMP/musa-js-block.$$"
SHELL_BLOCK="$TMP/musa-shell-block.$$"
trap 'rm -f "$CSS_BLOCK" "$JS_BLOCK" "$SHELL_BLOCK"' EXIT

hash_of() { sha256sum "$1" | cut -c1-8; }

: > "$CSS_BLOCK"
: > "$SHELL_BLOCK"
set -- src/css/*.css
[ -e "$1" ] || { echo "build: no CSS sources under src/css" >&2; exit 1; }
for f in "$@"; do
  h="$(hash_of "$f")"
  printf '  <link rel="stylesheet" href="./%s?v=%s">\n' "$f" "$h" >> "$CSS_BLOCK"
  # The SW precaches the exact versioned URL so an offline reload matches it.
  printf "  './%s?v=%s',\n" "$f" "$h" >> "$SHELL_BLOCK"
done

: > "$JS_BLOCK"
set -- src/js/*.js
[ -e "$1" ] || { echo "build: no JS sources under src/js" >&2; exit 1; }
for f in "$@"; do
  h="$(hash_of "$f")"
  printf '  <script src="./%s?v=%s"></script>\n' "$f" "$h" >> "$JS_BLOCK"
  printf "  './%s?v=%s',\n" "$f" "$h" >> "$SHELL_BLOCK"
done

# Replace everything between two marker lines, keeping the markers themselves.
replace_block() {
  local file="$1" start="$2" end="$3" block="$4"
  awk -v s="$start" -v e="$end" -v bf="$block" '
    index($0, s) { print; while ((getline line < bf) > 0) print line; close(bf); skipping = 1; next }
    index($0, e) { skipping = 0 }
    !skipping { print }
  ' "$file" > "$file.build.tmp"
  mv "$file.build.tmp" "$file"
}

replace_block index.html '<!-- build:css -->'    '<!-- /build:css -->' "$CSS_BLOCK"
replace_block index.html '<!-- build:js -->'     '<!-- /build:js -->'  "$JS_BLOCK"
replace_block sw.js      '/* build:src */'       '/* /build:src */'    "$SHELL_BLOCK"

SW_V="musa-ai-$(cat src/css/*.css src/js/*.js index.html | sha256sum | cut -c1-10)"
sed -i -E "s#const CACHE = 'musa-ai-[^']+';#const CACHE = '${SW_V}';#" sw.js

echo "css    $(ls src/css/*.css | wc -l | tr -d ' ') fragments"
echo "js     $(ls src/js/*.js | wc -l | tr -d ' ') fragments"
echo "sw     ${SW_V}"
