#!/usr/bin/env bash
# Build Musa AI's served assets from src/.
#
# There is deliberately no bundler and no Node dependency: the source is split
# into ordered fragments that concatenate into the exact same classic scripts
# the browser already runs. This keeps runtime behaviour identical while making
# the 7k-line file editable in reviewable chunks.
#
# It also derives the cache-busting ?v= values in index.html and the service
# worker CACHE name from file contents, so a deploy can never serve stale CSS
# or JS again (the foot-gun documented in index.html).
set -euo pipefail
cd "$(dirname "$0")/.."

cat src/js/*.js  > main.js
cat src/css/*.css > styles.css

hash_of() { sha256sum "$1" | cut -c1-10; }

JS_V=$(hash_of main.js)
CSS_V=$(hash_of styles.css)

# Rewrite (or insert) the ?v= query on the two local asset references.
sed -i -E "s#(main\.js\?v=)[A-Za-z0-9._-]+#\1${JS_V}#" index.html
sed -i -E "s#(styles\.css\?v=)[A-Za-z0-9._-]+#\1${CSS_V}#" index.html

# Service-worker cache name: covers the shell plus both built assets, so every
# content change purges the old cache on the next visit.
SW_V="musa-ai-$(cat main.js styles.css index.html | sha256sum | cut -c1-10)"
sed -i -E "s#const CACHE = 'musa-ai-[^']+';#const CACHE = '${SW_V}';#" sw.js

echo "built  main.js      $(hash_of main.js)  ($(wc -l < main.js) lines)"
echo "built  styles.css   $(hash_of styles.css)  ($(wc -l < styles.css) lines)"
echo "index  main.js?v=${JS_V}  styles.css?v=${CSS_V}"
echo "sw     ${SW_V}"
