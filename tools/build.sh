#!/usr/bin/env bash
# Generate the asset wiring for the static site.
#
# CSS stays as individual stylesheets; JavaScript is served as one classic
# bundle generated from the TypeScript ports. This script:
#   1. writes one <link> per CSS file and one <script> for src/js/app.bundle.js,
#      each with a content-hash ?v= so browsers never keep a stale copy;
#   2. writes the same list into the service worker SHELL;
#   3. derives the SW CACHE name from every source + index.html.
#
# Run npm run build:classic first so the bundle matches src/ts, then run this —
# never hand-edit the generated blocks.
set -euo pipefail
# Byte-order sorting for globs and `sort`. Without this the SW cache hash (and
# the CSS <link> order) depends on the caller's locale — e.g. en_US.UTF-8 puts
# `01a-ai-dispatch.js` before `01-usage-model-catalog.js`, while the JS side
# (build-app.mjs) sorts by code unit. Pin it so every machine builds the same.
export LC_ALL=C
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
BUNDLE=src/js/app.bundle.js
[ -e "$BUNDLE" ] || { echo "build: $BUNDLE missing — run npm run build:classic" >&2; exit 1; }
h="$(hash_of "$BUNDLE")"
printf '  <script src="./%s?v=%s"></script>\n' "$BUNDLE" "$h" >> "$JS_BLOCK"
printf "  './%s?v=%s',\n" "$BUNDLE" "$h" >> "$SHELL_BLOCK"

# The auth illustration is loaded dynamically so the main bundle stays focused,
# but it must still be available on the first offline revisit.
for f in vendor/lottie/lottie.min.js src/media/login-character.json; do
  [ -e "$f" ] || continue
  printf "  './%s',\n" "$f" >> "$SHELL_BLOCK"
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

# Cover every precached static asset — icon/manifest/vendor-only deploys must
# also invalidate the SW cache, otherwise old icons are served forever.
SW_V="musa-ai-$( { cat src/css/*.css src/js/*.js src/local/*.js src/media/*.webp index.html manifest.webmanifest apple-touch-icon.png icon-192.png icon-512.png icon-maskable-512.png; find vendor -type f -print | sort | xargs cat; sed -E '/^const (CACHE|HTML_HASH) = /d' sw.js; } | sha256sum | cut -c1-10)"
sed -i -E "s#const CACHE = 'musa-ai-[^']+';#const CACHE = '${SW_V}';#" sw.js
HTML_HASH="$(sha256sum index.html | cut -c1-16)"
sed -i -E "s#const HTML_HASH = '[^']*';#const HTML_HASH = '${HTML_HASH}';#" sw.js

echo "css    $(ls src/css/*.css | wc -l | tr -d ' ') fragments"
echo "js     app.bundle.js ($(( $(ls src/js/*.js | wc -l | tr -d ' ') - 1 )) fragments)"
echo "sw     ${SW_V}"
